import { beforeEach, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:workers';
import {
  BREAKING_CANDIDATES,
  BREAKING_MIN_ARTICLES,
  BREAKING_MIN_SOURCES,
  type EntriesResponse,
} from '@tidings/shared';
import { Db } from '../src/db';
import { loadBreaking } from '../src/stories/events';
import {
  addEntry,
  addRule,
  all,
  call,
  entries,
  EVENT,
  FEED_CYCLE,
  groupedCursor,
  keywordRule,
  NOW,
  pageAll,
  profileOn,
  putInEvent,
  putInStory,
  reset,
  run,
  scope,
  story,
  sub,
  topic,
  U1,
  U2,
} from './support/events-harness';

// TID-089 AC6 to AC8 and AC10: the breaking set, and the All, folder and topic lists with developing stories.
beforeEach(reset);

const ALL = 'view=all&state=unread&group=stories';
const list = async (query = ALL, user = U1) => (await entries(user, query)).body;
const breakingIds = async (user = U1) => (await list(ALL, user)).breaking?.map((b) => b.id) ?? [];
const read = (...ids: number[]) =>
  run(
    `UPDATE user_entries SET is_read = 1, read_at = ? WHERE user_id = 'u1' AND entry_id IN (${ids.join(',')})`,
    NOW - 100,
  );
const itemIds = (pages: EntriesResponse[]) =>
  pages.flatMap((p) =>
    p.items.flatMap((i) => [i.id, ...(i.story?.members.map((m) => m.id) ?? [])]),
  );

describe('AC6: the breaking set', () => {
  it(`is ${BREAKING_MIN_ARTICLES} articles from ${BREAKING_MIN_SOURCES} feeds, fresh within 12 hours, with one unread`, async () => {
    await story(EVENT, BREAKING_MIN_ARTICLES, { feeds: BREAKING_MIN_SOURCES });
    expect(await breakingIds()).toEqual([String(EVENT)]);
  });

  it.each([
    ['too few articles', { n: BREAKING_MIN_ARTICLES - 1 }],
    ['too few feeds', { feeds: BREAKING_MIN_SOURCES - 1 }],
    ['the newest is 13 hours old', { age: 13 * 3600 }],
  ])('is not breaking with %s', async (_name, o: { n?: number; feeds?: number; age?: number }) => {
    await story(EVENT, o.n ?? BREAKING_MIN_ARTICLES, {
      feeds: o.feeds ?? BREAKING_MIN_SOURCES,
      ...(o.age ? { age: o.age } : {}),
    });
    expect(await breakingIds()).toEqual([]);
  });

  it('needs an unread article; read ones count, hidden and held ones do not', async () => {
    const ids = await story(EVENT, BREAKING_MIN_ARTICLES + 1);
    await read(...ids.slice(1));
    expect(await breakingIds()).toEqual([String(EVENT)]);
    await read(ids[0]!);
    expect(await breakingIds()).toEqual([]);
    await run("UPDATE user_entries SET is_read = 0 WHERE user_id = 'u1'");
    await run(`UPDATE user_entries SET hidden = 1 WHERE entry_id = ${ids[0]}`);
    await run(`UPDATE user_entries SET hidden = 2 WHERE entry_id = ${ids[1]}`);
    expect(await breakingIds()).toEqual([]);
  });

  it('counts an article labelled hours after it was fetched', async () => {
    const ids = await story(EVENT, BREAKING_MIN_ARTICLES - 1);
    const late = await addEntry({ feed: 'aus', title: 'labelled late', age: 3 * 3600 });
    expect(await breakingIds()).toEqual([]);
    await putInEvent(EVENT, [...ids, late]);
    expect(await breakingIds()).toEqual([String(EVENT)]);
  });

  it('counts only the caller’s own feeds, even when news_events would pass the pre-filter', async () => {
    const ids = await story(EVENT, BREAKING_MIN_ARTICLES, { seed: { users: [U1, U2] } });
    // u1 no longer has one of them beyond the minimum, so not breaking for them.
    await run(`DELETE FROM user_entries WHERE user_id = 'u1' AND entry_id = ${ids[0]}`);
    expect(await breakingIds()).toEqual([]);
    expect(await breakingIds(U2)).toEqual([String(EVENT)]);
  });

  it('gives the 3 with most articles in the last 24 hours, ties by the newest', async () => {
    await story(EVENT, 7, { age: 100 });
    await story(EVENT + 1, 9, { age: 3000 });
    await story(EVENT + 2, 8, { age: 2000 });
    await story(EVENT + 3, 7, { age: 50 });
    await story(EVENT + 4, 7, { age: 5000 });
    expect(await breakingIds()).toEqual([String(EVENT + 1), String(EVENT + 2), String(EVENT + 3)]);
  });

  it(`reads for ${BREAKING_CANDIDATES} candidates sized like the replay’s heaviest hours`, async () => {
    // Replay at 5 / 2 (ADR 0026 amendment 1): the candidates hold a median 93 members, at most 154.
    for (const [label, sizes] of [
      ['median', [30, 14, 10, 8, 6, 5, 5, 5, 5, 5]],
      ['heaviest', [46, 30, 16, 12, 10, 8, 7, 5, 5, 5, 5, 5]],
    ] as const) {
      await reset();
      let id = EVENT;
      for (const n of sizes) await story(id++, n);
      const out = await loadBreaking(new Db(env.DB), U1, NOW);
      const members = sizes.reduce((a, b) => a + b, 0);
      console.log(
        `TID-089 AC6: ${sizes.length} candidates, ${members} members (${label}) read ${out.rowsRead} rows`,
      );
      expect(out.value).toHaveLength(3);
      expect(out.rowsRead).toBeLessThanOrEqual(15 + 4 * members);
    }
  });

  it(`examines at most ${BREAKING_CANDIDATES} candidates (biggest, then newest), reading at most 15 + 4 per member`, async () => {
    for (let i = 0; i < BREAKING_CANDIDATES + 2; i++)
      await story(EVENT + i, BREAKING_MIN_ARTICLES + (i % 2), { age: 100 + i });
    const out = await loadBreaking(new Db(env.DB), U1, NOW);
    const members = (
      await all<{ n: number }>('SELECT COUNT(*) AS n FROM entries WHERE event_id IS NOT NULL')
    )[0]!.n;
    console.log(`TID-089 AC6: breaking set over ${members} members read ${out.rowsRead} rows`);
    expect(out.value).toHaveLength(3);
    expect(out.rowsRead).toBeLessThanOrEqual(15 + 4 * members);
  });
});

describe('AC7: All articles', () => {
  async function threeStories() {
    const a = await story(EVENT, 20, { age: 100, heading: 'US strikes on Cuba' });
    const b = await story(EVENT + 1, 20, { age: 200 });
    const c = await story(EVENT + 2, 20, { age: 300 });
    const others: number[] = [];
    for (let i = 0; i < 100; i++) {
      others.push(
        await addEntry({ feed: FEED_CYCLE[i % 6]!, title: `other ${i}`, age: 100 + i * 37 }),
      );
    }
    return { members: [...a, ...b, ...c], others, a };
  }

  it('the first page has the section, with the caller’s counts and up to 3 newest unread headlines', async () => {
    const { a } = await threeStories();
    await read(a[0]!);
    const body = await list();
    expect(body.breaking).toHaveLength(3);
    const first = body.breaking!.find((s) => s.id === String(EVENT))!;
    expect(first).toMatchObject({
      heading: 'US strikes on Cuba',
      unread: 19,
      total: 20,
      sources: 4,
    });
    expect(first.headlines.map((h) => h.id)).toEqual([String(a[1]), String(a[2]), String(a[3])]);
    expect(first.members).toHaveLength(20);
    // No stored heading: the caller's own newest title.
    expect(body.breaking!.find((s) => s.id === String(EVENT + 1))!.heading).toBe(
      `Story ${EVENT + 1} report 1`,
    );
  });

  it.each(['newest', 'recommended'])(
    'leaves every breaking article out of every page and returns every other exactly once (%s)',
    async (sort) => {
      const { members, others } = await threeStories();
      await profileOn(U1);
      const pages = await pageAll(U1, `${ALL}&sort=${sort}`, 25);
      expect(pages[0]!.sort).toBe(sort);
      const got = itemIds(pages);
      expect(new Set(got).size).toBe(got.length);
      expect([...got].sort()).toEqual(others.map(String).sort());
      expect(got.some((id) => members.map(String).includes(id))).toBe(false);
      expect(pages.slice(1).every((p) => p.breaking === null)).toBe(true);
    },
  );

  it('keeps the same set on later pages even when it would change mid-scroll', async () => {
    const { members } = await threeStories();
    const pages = await pageAll(U1, ALL, 25, async (i) => {
      if (i === 0)
        await run(
          'UPDATE user_entries SET is_read = 1, read_at = ? WHERE entry_id IN (' +
            members.join(',') +
            ')',
          NOW,
        );
    });
    expect(itemIds(pages).some((id) => members.map(String).includes(id))).toBe(false);
  });

  it('crosses the Recommended phase boundary', async () => {
    const { members, others } = await threeStories();
    const { listRecommended, loadProfile } = await import('../src/recommend/rank');
    await profileOn(U1);
    const profile = (await loadProfile(new Db(env.DB), U1))!.vec;
    const got: number[] = [];
    let cursor: string | null = null;
    for (let n = 0; n < 40; n++) {
      const page = (await listRecommended(new Db(env.DB), U1, {
        view: 'all',
        limit: 25,
        cursor,
        now: NOW,
        profile,
        group: true,
        candidateLimit: 50,
        events: { excluded: new Set([EVENT, EVENT + 1, EVENT + 2]), cards: new Map() },
      })) as unknown as { items: { row: { entry_id: number } }[]; nextCursor: string | null };
      got.push(...page.items.map((i) => i.row.entry_id));
      cursor = page.nextCursor;
      if (cursor === null) break;
    }
    expect(got.sort((a, b) => a - b)).toEqual([...others].sort((a, b) => a - b));
    expect(got.some((id) => members.includes(id))).toBe(false);
  });

  it('a story with one unlabelled report keeps that report in the list', async () => {
    const ids = await story(EVENT, 8);
    const mate = await addEntry({ feed: 'tech', title: 'mate', age: 30 });
    await putInStory(900_001, ids[0]!, mate);
    const body = await list();
    expect(body.items.map((i) => i.id)).toEqual([String(mate)]);
  });

  it('is absent everywhere else: ungrouped, all, a topic, a feed, a folder, hidden', async () => {
    await story(EVENT, 8, { seed: { topics: topic('ai') } });
    for (const q of [
      'view=all&state=unread',
      'view=all&state=all&group=stories',
      `${ALL}&topic=ai`,
      `view=feed&id=${sub('world')}&state=unread&group=stories`,
      'view=folder&id=f-world&state=unread&group=stories',
      'view=all&hidden=only',
    ]) {
      expect((await list(q)).breaking, q).toBeNull();
    }
    expect((await list()).breaking).toHaveLength(1);
    await run('DELETE FROM news_events');
    expect((await list()).breaking).toEqual([]);
  });

  it('a cursor with developing-story IDs for another request, or bad ones, is 400', async () => {
    await story(EVENT, 8);
    const x = groupedCursor({ x: [EVENT] });
    const k = groupedCursor({ k: [EVENT] });
    expect((await entries(U1, `${ALL}&cursor=${x}`)).status).toBe(200);
    for (const q of [
      `view=folder&id=f-world&state=unread&group=stories&cursor=${x}`,
      `${ALL}&topic=ai&cursor=${x}`,
      `${ALL}&cursor=${k}`,
      `view=all&state=unread&cursor=${x}`,
      `${ALL}&cursor=${groupedCursor({ x: [1, 2, 3, 4] })}`,
      `${ALL}&cursor=${groupedCursor({ x: ['a' as never] })}`,
      `${ALL}&cursor=${groupedCursor({ x: [1.5] })}`,
    ]) {
      expect((await entries(U1, q)).status, q).toBe(400);
    }
  });
});

describe('AC8: folders and topic chips', () => {
  it('a breaking story with 2 or more articles in the view is one card at its first article’s position', async () => {
    const plain = await addEntry({ feed: 'world', title: 'newer', age: 10 });
    const ids = await story(EVENT, 24, { heading: 'Cuba' });
    const older = await addEntry({ feed: 'world', title: 'older', age: 90_000 });
    const body = await list('view=folder&id=f-world&state=unread&group=stories');
    const inFolder = ids.filter((_, i) => i % 4 === 0);
    expect(body.items.map((i) => i.id)).toEqual([
      String(plain),
      String(inFolder[0]),
      String(older),
    ]);
    const card = body.items[1]!.event!;
    expect(card).toMatchObject({ heading: 'Cuba', unread: inFolder.length, total: 24, sources: 1 });
    expect(card.headlines.map((h) => h.id)).toEqual(inFolder.slice(0, 3).map(String));
    expect(card.members.map((m) => m.id)).toEqual(inFolder.map(String));
    expect(body.items[1]!.story).toBeNull();
  });

  it('with one article in the view it is a plain row; a story that is not breaking changes nothing', async () => {
    await story(EVENT, 8, { feeds: 4 });
    // f-f1 holds feed 3 only: 2 of the 8. f-deals holds oz (feed 4): 2. A folder with one has a plain row.
    await run(
      'UPDATE user_entries SET feed_id = 3 WHERE entry_id = (SELECT MIN(entry_id) FROM user_entries)',
    );
    const body = await list('view=folder&id=f-aus&state=unread&group=stories');
    expect(body.items.filter((i) => i.event)).toHaveLength(1);
    await story(EVENT + 1, 3, { feeds: 3 });
    const all3 = await list('view=folder&id=f-aus&state=unread&group=stories');
    expect(all3.items.filter((i) => i.event)).toHaveLength(1);
  });

  it('pages: the card counts once, and its other articles are skipped on every page', async () => {
    const ids = await story(EVENT, 40, { feeds: 4 });
    const others: number[] = [];
    for (let i = 0; i < 30; i++) {
      others.push(await addEntry({ feed: 'world', title: `o${i}`, age: 1000 + i * 100 }));
    }
    for (const sort of ['newest', 'recommended']) {
      await profileOn(U1);
      const pages = await pageAll(
        U1,
        `view=folder&id=f-world&state=unread&group=stories&sort=${sort}`,
        5,
      );
      const items = pages.flatMap((p) => p.items);
      expect(items.filter((i) => i.event)).toHaveLength(1);
      const plain = items.filter((i) => !i.event).map((i) => i.id);
      expect([...plain].sort()).toEqual(others.map(String).sort());
      expect(plain.some((id) => ids.map(String).includes(id))).toBe(false);
    }
  });

  it('a topic list shows the card with the matching articles only', async () => {
    const ids = await story(EVENT, 8);
    await run(
      `UPDATE entries SET topics = ${topic('ai')} WHERE id IN (${ids[0]},${ids[1]},${ids[2]})`,
    );
    const body = await list(`${ALL}&topic=ai`);
    const card = body.items.find((i) => i.event)!.event!;
    expect(card.members.map((m) => m.id)).toEqual(ids.slice(0, 3).map(String));
    expect(card.total).toBe(8);
    expect(body.breaking).toBeNull();
  });
});

describe('AC10: isolation and security', () => {
  it('another user’s feeds, read state and rules never show or change anything', async () => {
    const ids = await story(EVENT, 10, { seed: { users: [U1, U2] } });
    const private_ = await addEntry({
      feed: 'tech',
      title: 'only B’s secret',
      age: 20,
      users: [U2],
    });
    await putInEvent(EVENT, [...ids, private_]);
    await addRule(U2, keywordRule(scope.all, 'report 1'));
    await run("UPDATE user_entries SET is_read = 1 WHERE user_id = 'u2'");
    const res = await entries(U1, ALL);
    expect(res.text).not.toContain('secret');
    expect(res.text).not.toContain(`"${private_}"`);
    expect(res.text).not.toMatch(/story_id|storyId|event_id|eventId|feed_ids|news_events/);
    expect(res.body.breaking![0]).toMatchObject({ unread: 10, total: 10 });
    const detail = await call(U1, 'GET', `/api/events/${EVENT}`);
    expect(JSON.stringify(detail.json)).not.toContain('secret');
  });

  it('returns a heading with markup as plain text', async () => {
    await story(EVENT, 8, { heading: '<img src=x onerror=alert(1)>' });
    expect((await list()).breaking![0]!.heading).toBe('<img src=x onerror=alert(1)>');
  });
});
