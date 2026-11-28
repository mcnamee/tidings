import { beforeEach, describe, expect, it } from 'vitest';
import { listEntries, sql, unreadCounts } from '../src/db';
import { createSubscription } from '../src/db/subscriptions';
import { setRead } from '../src/db/readstate';
import { refreshFeed } from '../src/refresh';
import { findUntagged } from '../src/recommend/tag';
import {
  count,
  createFixture,
  db,
  jobFor,
  resetData,
  rss,
  seedFeed,
  type Fixture,
  type Item,
} from './support/refresh-harness';

// QA round 3 (TID-061, ADR 0017): cases the engineer's dedup-cross-feed.test.ts does not cover,
// written by the tester. Same harness, same fixed clock, no network.

const FEED_A = 'https://a.example.com/rss.xml';
const FEED_B = 'https://b.example.com/rss.xml';
const FEED_C = 'https://c.example.com/rss.xml';
const NOW = () => Math.floor(fx.clock.now() / 1000);

let fx: Fixture;
beforeEach(async () => {
  await resetData();
  fx = createFixture();
});

async function fetchFeed(id: number, url: string, list: Item[]) {
  fx.fake.route(url, { status: 200, body: rss(list) });
  return refreshFeed(await jobFor(id), fx.deps);
}
const story = (over: Partial<Item> = {}): Item => ({
  guid: 'g1',
  title: 'Prime minister announces big new plan',
  link: 'https://news.example.com/world/articles/c1',
  ageH: 2,
  ...over,
});
async function shownTitles(
  user: string,
  view: 'all' | 'folder' | 'feed' = 'all',
  id?: string | number,
) {
  const page = await listEntries(db, user, { view, id, unreadOnly: false, limit: 100 });
  const { rows } = await db.all<{ id: number; title: string }>(
    sql('SELECT id, title FROM entries'),
  );
  const byId = new Map(rows.map((r) => [r.id, r.title]));
  return page.items.map((i) => byId.get(i.entry_id));
}

describe('TID-061 AC1 and AC4 under concurrency: two feeds refreshed at the same time', () => {
  it('AC1: the same stories fetched concurrently from A and B are linked once each, never twice and never zero times', async () => {
    const a = await seedFeed({ url: FEED_A });
    const b = await seedFeed({ url: FEED_B });
    const stories = Array.from({ length: 6 }, (_, n) =>
      story({
        guid: `s${n}`,
        link: `https://news.example.com/world/articles/c${n}`,
        title: `Story number ${n} about the very same event`,
        ageH: 2 + n,
      }),
    );
    fx.fake.route(FEED_A, {
      status: 200,
      body: rss(stories.map((s) => ({ ...s, guid: `a-${s.guid}` }))),
    });
    fx.fake.route(FEED_B, {
      status: 200,
      // Different scheme, www and tracking parameters, so only the canonical URL matches.
      body: rss(
        stories.map((s) => ({
          ...s,
          guid: `b-${s.guid}`,
          link: `http://www.${s.link!.slice('https://'.length)}?utm_source=b#x`,
        })),
      ),
    });
    await Promise.all([
      refreshFeed(await jobFor(a), fx.deps),
      refreshFeed(await jobFor(b), fx.deps),
    ]);
    expect(await count('entries')).toBe(12);
    expect(await count('user_entries')).toBe(6);
    const titles = (await shownTitles('u1')) as string[];
    expect(new Set(titles).size).toBe(6);
    expect((await unreadCounts(db, 'u1')).counts.total).toBe(6);
  });

  it('AC4: concurrent refreshes keep two users apart (u1 follows A and B, u2 only B)', async () => {
    const a = await seedFeed({ url: FEED_A, subscribers: ['u1'] });
    const b = await seedFeed({ url: FEED_B, subscribers: ['u1', 'u2'] });
    const s = story();
    fx.fake.route(FEED_A, { status: 200, body: rss([{ ...s, guid: 'a1' }]) });
    fx.fake.route(FEED_B, { status: 200, body: rss([{ ...s, guid: 'b1' }]) });
    await Promise.all([
      refreshFeed(await jobFor(a), fx.deps),
      refreshFeed(await jobFor(b), fx.deps),
    ]);
    expect(await count('user_entries', 'user_id = ?', 'u1')).toBe(1);
    expect(await count('user_entries', 'user_id = ?', 'u2')).toBe(1);
  });
});

describe('TID-061 AC1 corollaries: where the one copy shows', () => {
  it('AC1: with the two feeds in different folders the story is in the folder of the copy that arrived first, and the other folder does not repeat it', async () => {
    const a = await seedFeed({ url: FEED_A });
    const b = await seedFeed({ url: FEED_B });
    await db.run(
      sql("INSERT INTO folders (id, user_id, name, created_at) VALUES ('fa','u1','A',0)"),
    );
    await db.run(
      sql("INSERT INTO folders (id, user_id, name, created_at) VALUES ('fb','u1','B',0)"),
    );
    await db.run(sql("UPDATE subscriptions SET folder_id = 'fa' WHERE id = ?", `u1-${a}`));
    await db.run(sql("UPDATE subscriptions SET folder_id = 'fb' WHERE id = ?", `u1-${b}`));
    await fetchFeed(a, FEED_A, [story({ guid: 'a1' })]);
    await fetchFeed(b, FEED_B, [story({ guid: 'b1' })]);
    expect(await shownTitles('u1')).toHaveLength(1);
    expect(await shownTitles('u1', 'folder', 'fa')).toHaveLength(1);
    expect(await shownTitles('u1', 'folder', 'fb')).toHaveLength(0);
  });

  it('AC1: the first copy is the one that was fetched first, even when the other feed published it earlier', async () => {
    const a = await seedFeed({ url: FEED_A });
    const b = await seedFeed({ url: FEED_B });
    await fetchFeed(b, FEED_B, [story({ guid: 'b1', ageH: 1 })]); // published later, fetched first
    await fetchFeed(a, FEED_A, [story({ guid: 'a1', ageH: 5 })]); // published earlier, fetched second
    expect(await count('user_entries')).toBe(1);
    expect(await shownTitles('u1', 'feed', b)).toHaveLength(1);
    expect(await shownTitles('u1', 'feed', a)).toHaveLength(0);
  });

  it('AC3: a hidden duplicate is not resurrected by a later refresh of its feed, nor by marking the visible copy unread', async () => {
    const a = await seedFeed({ url: FEED_A });
    const b = await seedFeed({ url: FEED_B });
    await fetchFeed(a, FEED_A, [story({ guid: 'a1' })]);
    await fetchFeed(b, FEED_B, [story({ guid: 'b1' })]);
    const { rows } = await db.all<{ entry_id: number }>(sql('SELECT entry_id FROM user_entries'));
    // Feed B publishes a new, unrelated story: the hidden copy keeps its guid, so it is not new again.
    const out = await fetchFeed(b, FEED_B, [
      story({
        guid: 'b2',
        title: 'A completely unrelated report on farming',
        link: 'https://b.example.com/farm',
        ageH: 1,
      }),
      story({ guid: 'b1' }),
    ]);
    expect(out.newEntries).toBe(1);
    expect(await count('user_entries')).toBe(2);
    await setRead(db, 'u1', rows[0]!.entry_id, true, NOW());
    await setRead(db, 'u1', rows[0]!.entry_id, false, NOW());
    expect((await unreadCounts(db, 'u1')).counts.total).toBe(2);
  });

  it("ADR 0017 consequence, accepted: unsubscribing from the feed that held the visible copy does not bring the other feed's copy back", async () => {
    const a = await seedFeed({ url: FEED_A });
    const b = await seedFeed({ url: FEED_B });
    await fetchFeed(a, FEED_A, [story({ guid: 'a1' })]);
    await fetchFeed(b, FEED_B, [story({ guid: 'b1' })]);
    await db.run(sql('DELETE FROM subscriptions WHERE id = ?', `u1-${a}`));
    await db.run(sql('DELETE FROM user_entries WHERE feed_id = ?', a));
    expect(await shownTitles('u1')).toHaveLength(0);
    expect(await count('entries')).toBe(2); // nothing is lost from the store
  });

  it('AC2: three feeds, the same headline with different URLs: one copy, and a fourth unrelated story is untouched', async () => {
    const a = await seedFeed({ url: FEED_A });
    const b = await seedFeed({ url: FEED_B });
    const c = await seedFeed({ url: FEED_C });
    await fetchFeed(a, FEED_A, [story({ guid: 'a1', link: 'https://a.example.com/1', ageH: 3 })]);
    await fetchFeed(b, FEED_B, [
      story({
        guid: 'b1',
        link: 'https://b.example.com/2',
        title: 'PRIME MINISTER announces big new plan.',
        ageH: 2,
      }),
    ]);
    await fetchFeed(c, FEED_C, [
      story({
        guid: 'c1',
        link: 'https://c.example.com/3',
        title: 'Prime Minister announces "big" new plan',
        ageH: 1,
      }),
      story({
        guid: 'c2',
        link: 'https://c.example.com/4',
        title: 'An entirely different matter of state today',
        ageH: 1,
      }),
    ]);
    expect(await count('entries')).toBe(4);
    expect(await count('user_entries')).toBe(2);
  });

  it('AC2: the same headline with a different number in it is a different story', async () => {
    const a = await seedFeed({ url: FEED_A });
    const b = await seedFeed({ url: FEED_B });
    await fetchFeed(a, FEED_A, [
      story({
        guid: 'a1',
        link: 'https://a.example.com/1',
        title: 'Arsenal 2-1 Chelsea: match report',
      }),
    ]);
    await fetchFeed(b, FEED_B, [
      story({
        guid: 'b1',
        link: 'https://b.example.com/2',
        title: 'Arsenal 1-2 Chelsea: match report',
      }),
    ]);
    expect(await count('user_entries')).toBe(2);
  });

  it('AC2: a headline with markup entities and a CDATA title still matches the plain one', async () => {
    const a = await seedFeed({ url: FEED_A });
    const b = await seedFeed({ url: FEED_B });
    await fetchFeed(a, FEED_A, [
      story({
        guid: 'a1',
        link: 'https://a.example.com/1',
        title: 'Tom &amp; Jerry: the film that nobody saw coming',
      }),
    ]);
    fx.fake.route(FEED_B, {
      status: 200,
      body:
        '<?xml version="1.0"?><rss version="2.0"><channel><title>B</title><link>https://b.example.com/</link>' +
        '<item><title><![CDATA[Tom & Jerry: the film that nobody saw coming]]></title><link>https://b.example.com/2</link>' +
        '<guid>b1</guid><pubDate>Tue, 10 Nov 2026 09:00:00 GMT</pubDate></item></channel></rss>',
    });
    await refreshFeed(await jobFor(b), fx.deps);
    expect(await count('entries')).toBe(2);
    expect(await count('user_entries')).toBe(1);
  });
});

describe('TID-061 AC6: a new subscription applies the same rule', () => {
  it('AC6: subscribing to B after A links only the stories the user does not already have, and by headline too', async () => {
    const a = await seedFeed({ url: FEED_A, subscribers: ['u1'] });
    await seedFeed({ url: FEED_B, subscribers: ['u2'] });
    await fetchFeed(a, FEED_A, [story({ guid: 'a1', link: 'https://a.example.com/1', ageH: 3 })]);
    fx.fake.route(FEED_B, {
      status: 200,
      body: rss([
        story({
          guid: 'b1',
          link: 'https://b.example.com/other-url',
          title: 'Prime minister: announces big new plan!',
          ageH: 2,
        }),
        story({
          guid: 'b2',
          link: 'https://b.example.com/only-b',
          title: 'Only feed B ran this particular piece',
          ageH: 1,
        }),
      ]),
    });
    const { rows } = await db.all<{ id: number }>(
      sql('SELECT id FROM feeds WHERE url = ?', FEED_B),
    );
    await refreshFeed(await jobFor(rows[0]!.id), fx.deps);
    expect(
      await createSubscription(db, {
        userId: 'u1',
        subscriptionId: 'u1-b',
        feedUrl: FEED_B,
        folderId: null,
        titleOverride: null,
        now: NOW(),
        jitterS: 0,
        limit: 1000,
      }),
    ).toBe(true);
    expect(((await shownTitles('u1')) as string[]).sort()).toEqual([
      'Only feed B ran this particular piece',
      'Prime minister announces big new plan',
    ]);
  });
});

describe('TID-061 with TID-067 and TID-077: a hidden duplicate costs no AI work', () => {
  it('AC7: a duplicate that is not linked is never queued for embedding and never picked for tagging', async () => {
    const a = await seedFeed({ url: FEED_A });
    const b = await seedFeed({ url: FEED_B });
    await fetchFeed(a, FEED_A, [story({ guid: 'a1' })]);
    await fetchFeed(b, FEED_B, [story({ guid: 'b1' })]);
    expect(await count('entries')).toBe(2);
    const { rows: linked } = await db.all<{ entry_id: number }>(
      sql('SELECT entry_id FROM user_entries'),
    );
    expect(linked).toHaveLength(1);
    const queued = await db.all<{ entry_id: number }>(sql('SELECT entry_id FROM embed_queue'));
    expect(queued.rows.map((r) => r.entry_id)).toEqual([linked[0]!.entry_id]);
    const untagged = await findUntagged(db, 10);
    expect(untagged.rows.map((r) => r.id)).toEqual([linked[0]!.entry_id]);
  });
});
