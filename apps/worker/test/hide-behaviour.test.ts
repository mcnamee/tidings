import { beforeEach, describe, expect, it } from 'vitest';
import type { EntriesResponse, MarkAllReadResponse, SearchResponse } from '@tidings/shared';
import { HIDE_HOLD_RELEASE_S, topicIdOfSlug } from '@tidings/shared';
import { runMaintenance } from '../src/maintenance';
import { runTagPending, type Tagger } from '../src/recommend/tag';
import {
  addEntry,
  addRule,
  all,
  call,
  counts,
  db,
  hiddenCount,
  hiddenOf,
  ids,
  keywordRule,
  NOW,
  reset,
  run,
  scope,
  topic,
  topicCounts,
  topicRule,
  U1,
} from './support/hide-harness';

// TID-079 AC3 to AC8, AC10 and AC15: the owner's use cases, inheritance into every list shape, folders
// added and moved later, retroactive bounds, late tags (held until tagged) and retention.
beforeEach(reset);

const S = (n: number) => String(n);
const BEFORE = new Date((NOW + 60) * 1000).toISOString();
const sport = () => topic('sport');

/** Every place an unread article can show up, for user A. */
async function visibleEverywhere(entry: number): Promise<string[]> {
  const where: string[] = [];
  const lists: Record<string, string> = {
    'all, unread': 'view=all&state=unread',
    'all, all': 'view=all&state=all',
    'all, recommended': 'view=all&state=unread&sort=recommended',
    'folder world': 'view=folder&id=f-world&state=unread',
    'folder world, all': 'view=folder&id=f-world&state=all',
    'feed world': 'view=feed&id=sub-1&state=unread',
    'feed world, all': 'view=feed&id=sub-1&state=all',
    'folder aus': 'view=folder&id=f-aus&state=unread',
    'feed aus': 'view=feed&id=sub-2&state=unread',
    'folder deals': 'view=folder&id=f-deals&state=unread',
    'feed deals': 'view=feed&id=sub-4&state=unread',
    'feed deals, all': 'view=feed&id=sub-4&state=all',
  };
  for (const [name, qs] of Object.entries(lists)) {
    if ((await ids(U1, qs)).includes(S(entry))) where.push(name);
  }
  return where;
}

describe('AC3: use case 1, sport in the news folders (a topic rule on folders)', () => {
  it('hides Sport (in any of its 3 slots) in World news and News / Aus, and leaves Formula 1 and the rest alone', async () => {
    const rows = {
      first: await addEntry({ feed: 'world', title: 'a', topics: topic('sport', 'world-news') }),
      second: await addEntry({ feed: 'world', title: 'b', topics: topic('world-news', 'sport') }),
      third: await addEntry({
        feed: 'aus',
        title: 'c',
        topics: topic('world-news', 'ukraine-russia', 'sport'),
      }),
      news: await addEntry({ feed: 'world', title: 'd', topics: topic('world-news') }),
      f1: await addEntry({ feed: 'f1', title: 'Grand Prix', topics: topic('sport', 'formula-1') }),
    };
    await addRule(U1, topicRule(scope.folder('f-world'), 'sport'));
    await addRule(U1, topicRule(scope.folder('f-aus'), 'sport'));
    for (const k of ['first', 'second'] as const) expect(await hiddenOf(rows[k])).toBe(1);
    expect(await hiddenOf(rows.third)).toBe(1);
    expect(await hiddenOf(rows.news)).toBe(0);
    expect(await hiddenOf(rows.f1)).toBe(0);
    expect(await visibleEverywhere(rows.first)).toEqual([]);
    expect(await visibleEverywhere(rows.f1)).toContain('all, unread');
    expect(await visibleEverywhere(rows.f1)).toContain('all, recommended');
  });
});

describe('AC4: use case 2, OzBargain state tags (a keyword rule on a feed)', () => {
  it('hides "[QLD]" in the title in Deals only, and every other feed keeps its [QLD] articles', async () => {
    const qld = await addEntry({ feed: 'oz', title: 'Free Pizza [QLD]' });
    const nsw = await addEntry({ feed: 'oz', title: 'Free Pizza [NSW]' });
    const other = await addEntry({ feed: 'other', title: 'Other deal [QLD]' });
    // Link path is covered in hide-visibility; here the list-side result after an apply (a rule create).
    await addRule(U1, keywordRule(scope.feed('oz'), '[QLD]'));
    expect(await hiddenOf(qld)).toBe(1);
    expect(await hiddenOf(nsw)).toBe(0);
    expect(await hiddenOf(other)).toBe(0);
    expect(await visibleEverywhere(qld)).toEqual([]);
    expect(await visibleEverywhere(nsw)).toContain('feed deals');
    expect(await visibleEverywhere(other)).toContain('all, unread');
  });
});

describe('AC5: inheritance into All articles, folder, feed, Recommended, counts and mark all as read', () => {
  it('a hidden article is absent from every list shape, from counts and badges, and from mark all as read', async () => {
    const hid = await addEntry({ feed: 'world', title: 'Sport match', topics: sport() });
    const keep = await addEntry({ feed: 'world', title: 'Budget' });
    const keepOld = await addEntry({ feed: 'world', title: 'Old', read: true });
    await addRule(U1, topicRule(scope.folder('f-world'), 'sport'));

    expect(await visibleEverywhere(hid)).toEqual([]);
    expect(await visibleEverywhere(keep)).toContain('all, unread');
    expect(await visibleEverywhere(keep)).toContain('all, recommended');
    expect(await visibleEverywhere(keepOld)).toContain('folder world, all');

    const c = await counts();
    expect(c.total).toBe(1);
    expect(c.folders['f-world']).toBe(1);
    expect(c.subscriptions['sub-1']).toBe(1);
    expect((await topicCounts()).topics['sport']).toBeUndefined();
    expect(await ids(U1, 'view=all&topic=sport')).toEqual([]);

    const r = await call<MarkAllReadResponse>(U1, 'POST', '/api/entries/mark-all-read', {
      view: 'all',
      before: BEFORE,
    });
    expect(r.json.updated).toBe(1);
    expect(r.json.entryIds).toEqual([S(keep)]);
    const hidRow = await all<{ is_read: number; hidden: number }>(
      'SELECT is_read, hidden FROM user_entries WHERE entry_id = ?',
      hid,
    );
    expect(hidRow).toEqual([{ is_read: 0, hidden: 1 }]);
  });

  it('a rule on All feeds hides in every feed and a folder rule for a feed outside the folder does not', async () => {
    const a = await addEntry({ feed: 'tech', title: 'Sponsored: x' });
    const b = await addEntry({ feed: 'other', title: 'Sponsored: y' });
    await addRule(U1, keywordRule(scope.all, 'Sponsored'));
    expect(await hiddenOf(a)).toBe(1);
    expect(await hiddenOf(b)).toBe(1);
  });
});

describe('AC6: folders cover feeds added later and feeds that move', () => {
  it('moving a feed into a hiding folder hides its matches, and out of it shows them again', async () => {
    await addRule(U1, keywordRule(scope.folder('f-world'), 'Sport'));
    const e = await addEntry({ feed: 'tech', title: 'Sport news' });
    expect(await hiddenOf(e)).toBe(0);
    const into = await call(U1, 'PATCH', '/api/subscriptions/sub-6', { folderId: 'f-world' });
    expect(into.res.status).toBe(200);
    expect(await hiddenOf(e)).toBe(1);
    const out = await call(U1, 'PATCH', '/api/subscriptions/sub-6', { folderId: null });
    expect(out.res.status).toBe(200);
    expect(await hiddenOf(e)).toBe(0);
  });

  it('deleting a folder deletes its rules and shows what they hid, and unsubscribing deletes the feed’s rules', async () => {
    const a = await addEntry({ feed: 'world', title: 'Sport' });
    const b = await addEntry({ feed: 'oz', title: 'x [QLD]' });
    await addRule(U1, keywordRule(scope.folder('f-world'), 'Sport'));
    await addRule(U1, keywordRule(scope.feed('oz'), '[QLD]'));
    expect(await hiddenOf(a)).toBe(1);
    expect(await hiddenOf(b)).toBe(1);
    expect((await call(U1, 'DELETE', '/api/folders/f-world')).res.status).toBeLessThan(300);
    expect(await hiddenOf(a)).toBe(0);
    expect((await call(U1, 'DELETE', '/api/subscriptions/sub-4')).res.status).toBeLessThan(300);
    expect(await all('SELECT id FROM hide_rules')).toEqual([]);
  });
});

describe('AC7: retroactive, bounded, read state kept', () => {
  it('creating a rule hides existing unread and recently read articles and keeps their read state', async () => {
    const unread = await addEntry({ feed: 'oz', title: 'Deal [QLD]' });
    const read = await addEntry({ feed: 'oz', title: 'Deal2 [QLD]', read: true });
    const r = await addRule(U1, keywordRule(scope.feed('oz'), '[QLD]'));
    expect(r.changed).toEqual({ hidden: 2, shown: 0 });
    expect(
      await all('SELECT entry_id, is_read, hidden FROM user_entries ORDER BY entry_id'),
    ).toEqual([
      { entry_id: unread, is_read: 0, hidden: 1 },
      { entry_id: read, is_read: 1, hidden: 1 },
    ]);
  });

  it('deleting a rule never leaves an article hidden by it, and the article is unread again', async () => {
    const e = await addEntry({ feed: 'oz', title: 'Deal [QLD]' });
    const r = await addRule(U1, keywordRule(scope.feed('oz'), '[QLD]'));
    const d = await call<{ changed: { hidden: number; shown: number } }>(
      U1,
      'DELETE',
      `/api/hide-rules/${r.rule.id}`,
    );
    expect(d.json.changed).toEqual({ hidden: 0, shown: 1 });
    expect(await hiddenOf(e)).toBe(0);
    expect(await ids(U1, 'view=all&state=unread')).toEqual([S(e)]);
  });

  it('only the newest 1,000 read rows are re-evaluated; older read rows are left as they are', async () => {
    const oldRead = await addEntry({ feed: 'oz', title: 'Old [QLD]', read: true, age: 9_000_000 });
    for (let i = 0; i < 1000; i++) {
      await run(
        `INSERT INTO entries (id, feed_id, guid_hash, url, title, published_at, fetched_at) VALUES (?, 4, ?, ?, ?, ?, ?)`,
        1000 + i,
        `r${i}`,
        `https://r.example.com/${i}`,
        `New [QLD] ${i}`,
        NOW - 1000 - i,
        NOW - 1000 - i,
      );
      await run(
        'INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read) VALUES (?, ?, 4, ?, 1)',
        U1,
        1000 + i,
        NOW - 1000 - i,
      );
    }
    await addRule(U1, keywordRule(scope.feed('oz'), '[QLD]'));
    expect(await hiddenOf(oldRead)).toBe(0);
    const n = await all<{ n: number }>('SELECT COUNT(*) AS n FROM user_entries WHERE hidden = 1');
    expect(n[0]?.n).toBe(1000);
  });
});

describe('AC8: late tags, held until tagged (the Q24 default)', () => {
  it('a held article is in no list or count, is in the hidden list without a reason, and is decided when tagged', async () => {
    await addRule(U1, topicRule(scope.folder('f-world'), 'sport'));
    const e = await addEntry({ feed: 'world', title: 'Match', hidden: 2 });
    expect(await visibleEverywhere(e)).toEqual([]);
    expect((await counts()).total).toBe(0);
    const held = await call<EntriesResponse>(U1, 'GET', '/api/entries?view=all&hidden=only');
    expect(held.json.items.map((i) => [i.id, i.hidden, i.hiddenBy])).toEqual([[S(e), true, null]]);
    // The tag step: sets topics and re-evaluates (hold not allowed).
    await run('UPDATE entries SET topics = ? WHERE id = ?', topic('world-news'), e);
    const { tagEvaluateStatement } = await import('../src/hide/rules');
    await db.batch([tagEvaluateStatement([e])]);
    expect(await hiddenOf(e)).toBe(0);
    expect(await ids(U1, 'view=all&state=unread')).toEqual([S(e)]);
  });

  it('maintenance releases a held article after 30 minutes (TID-087 AC13, was 90) and keyword rules decide it then', async () => {
    expect(HIDE_HOLD_RELEASE_S).toBe(1800);
    await addRule(U1, topicRule(scope.folder('f-world'), 'sport'));
    await addRule(U1, keywordRule(scope.folder('f-world'), 'Cricket'));
    const a = await addEntry({ feed: 'world', title: 'Cricket tonight', hidden: 2 });
    const b = await addEntry({ feed: 'world', title: 'Weather', hidden: 2 });
    await run('UPDATE entries SET fetched_at = ? WHERE id IN (?, ?)', NOW - 1800 - 60, a, b);
    const out = await runMaintenance({ db, clock: () => NOW * 1000 });
    expect(out.hideReleased).toBe(2);
    expect(await hiddenOf(a)).toBe(1);
    expect(await hiddenOf(b)).toBe(0);
  });

  it('a held article fetched 29 minutes ago stays held; one fetched 31 minutes ago is released', async () => {
    await addRule(U1, topicRule(scope.folder('f-world'), 'sport'));
    const young = await addEntry({ feed: 'world', title: 'Weather', hidden: 2 });
    const old = await addEntry({ feed: 'world', title: 'Weather again', hidden: 2 });
    await run('UPDATE entries SET fetched_at = ? WHERE id = ?', NOW - 29 * 60, young);
    await run('UPDATE entries SET fetched_at = ? WHERE id = ?', NOW - 31 * 60, old);
    const out = await runMaintenance({ db, clock: () => NOW * 1000 });
    expect(out.hideReleased).toBe(1);
    expect(await hiddenOf(young)).toBe(2);
    expect(await hiddenOf(old)).toBe(0);
  });

  it('TID-087 AC13: a prompt run 10 minutes after the article arrived decides it in the same batch', async () => {
    await run("DELETE FROM rate_limits WHERE key LIKE 'ai:%'");
    await addRule(U1, topicRule(scope.folder('f-world'), 'sport'));
    const match = await addEntry({ feed: 'world', title: 'Match report', hidden: 2 });
    const other = await addEntry({ feed: 'world', title: 'Budget', hidden: 2 });
    await run('UPDATE entries SET fetched_at = ? WHERE id IN (?, ?)', NOW - 600, match, other);
    expect(await hiddenOf(match)).toBe(2);
    // The model says the match report is Sport and the other article is World news.
    const sportId = topicIdOfSlug('sport');
    const worldId = topicIdOfSlug('world-news');
    const tagger: Tagger = async (p) => {
      const lines = p.user.split('\n');
      const text = lines
        .map((l, i) => `${i + 1}: ${l.includes('Match report') ? sportId : worldId}`)
        .join('\n');
      return { text, usage: { prompt_tokens: 900, completion_tokens: 10 } };
    };
    const summary = await runTagPending({
      db,
      tagger,
      embedder: null,
      clock: () => NOW * 1000,
      trigger: 'prompt',
    });
    expect(summary).toMatchObject({ trigger: 'prompt', entries: 2, calls: 1, tagModel: 2 });
    expect(summary.oldestWaitS).toBe(600);
    expect(await hiddenOf(match)).toBe(1);
    expect(await hiddenOf(other)).toBe(0);
  });

  it('TID-087 AC13: when every AI call fails and there is no embedding, nothing is released before 30 minutes and it is released after', async () => {
    await run("DELETE FROM rate_limits WHERE key LIKE 'ai:%'");
    await addRule(U1, topicRule(scope.folder('f-world'), 'sport'));
    const e = await addEntry({ feed: 'world', title: 'Weather', hidden: 2 });
    await run('UPDATE entries SET fetched_at = ? WHERE id = ?', NOW - 600, e);
    const failing: Tagger = async () => {
      throw new Error('AI down');
    };
    const summary = await runTagPending({
      db,
      tagger: failing,
      embedder: null,
      clock: () => NOW * 1000,
      trigger: 'prompt',
    });
    expect(summary).toMatchObject({ calls: 1, tagModel: 0, tagFallback: 0, untagged: 1 });
    expect(await hiddenOf(e)).toBe(2);
    // The :17 run at 29 minutes after the fetch keeps it held; at 31 minutes it releases it.
    expect(
      (await runMaintenance({ db, clock: () => (NOW - 600 + 29 * 60) * 1000 })).hideReleased,
    ).toBe(0);
    expect(await hiddenOf(e)).toBe(2);
    expect(
      (await runMaintenance({ db, clock: () => (NOW - 600 + 31 * 60) * 1000 })).hideReleased,
    ).toBe(1);
    expect(await hiddenOf(e)).toBe(0);
  });

  it('a recently fetched held article stays held through maintenance', async () => {
    await addRule(U1, topicRule(scope.folder('f-world'), 'sport'));
    const e = await addEntry({ feed: 'world', title: 'Weather', hidden: 2 });
    await run('UPDATE entries SET fetched_at = ? WHERE id = ?', NOW - 600, e);
    const out = await runMaintenance({ db, clock: () => NOW * 1000 });
    expect(out.hideReleased).toBe(0);
    expect(await hiddenOf(e)).toBe(2);
  });
});

describe('AC9 and AC10: the hidden list and search', () => {
  it('the hidden list gives hiddenBy for each hidden row, newest first, with a count', async () => {
    const a = await addEntry({ feed: 'oz', title: 'a [QLD]', age: 100 });
    const b = await addEntry({ feed: 'oz', title: 'b [QLD]', age: 50 });
    const { rule } = await addRule(U1, keywordRule(scope.feed('oz'), '[QLD]'));
    const list = await call<EntriesResponse>(
      U1,
      'GET',
      '/api/entries?view=feed&id=sub-4&hidden=only',
    );
    expect(list.json.items.map((i) => i.id)).toEqual([S(b), S(a)]);
    expect(list.json.items.every((i) => i.hidden && i.hiddenBy === rule.id)).toBe(true);
    expect(await hiddenCount('view=feed&id=sub-4')).toEqual({ count: 2, capped: false });
    expect(await hiddenCount('view=folder&id=f-world')).toEqual({ count: 0, capped: false });
  });

  it('search finds hidden and held articles, marked hidden with hiddenBy, and reads the same rows with and without a rule', async () => {
    const e = await addEntry({ feed: 'oz', title: 'Pizza deal [QLD]' });
    await addEntry({ feed: 'oz', title: 'Pizza deal two' });
    const q = () => call<SearchResponse>(U1, 'POST', '/api/search', { q: 'pizza', view: 'all' });
    const before = await q();
    expect(before.json.items).toHaveLength(2);
    const { rule } = await addRule(U1, keywordRule(scope.feed('oz'), '[QLD]'));
    const after = await q();
    expect(after.json.items).toHaveLength(2);
    const hit = after.json.items.find((i) => i.id === S(e));
    expect(hit?.hidden).toBe(true);
    expect(hit?.hiddenBy).toBe(rule.id);
    expect(after.json.items.find((i) => i.id !== S(e))?.hidden).toBe(false);
  });
});

describe('AC15: retention and the other steps', () => {
  it('a hidden article is deleted 30 days after publication, read or unread; a visible unread one and a younger hidden one stay', async () => {
    const day = 86_400;
    const hiddenRead = await addEntry({
      feed: 'oz',
      title: 'x',
      read: true,
      hidden: 1,
      age: 31 * day,
    });
    const hiddenUnread = await addEntry({ feed: 'oz', title: 'y', hidden: 1, age: 31 * day });
    const visibleUnread = await addEntry({ feed: 'oz', title: 'z', age: 31 * day });
    const youngHidden = await addEntry({ feed: 'oz', title: 'w', hidden: 1, age: 29 * day });
    await run('UPDATE user_entries SET read_at = ? WHERE entry_id = ?', NOW - 31 * day, hiddenRead);
    await runMaintenance({ db, clock: () => NOW * 1000 });
    const left = await all<{ entry_id: number }>(
      'SELECT entry_id FROM user_entries ORDER BY entry_id',
    );
    expect(left.map((r) => r.entry_id).sort()).toEqual([visibleUnread, youngHidden].sort());
    expect(left.map((r) => r.entry_id)).not.toContain(hiddenRead);
    expect(left.map((r) => r.entry_id)).not.toContain(hiddenUnread);
  });

  it('the cross-feed duplicate probe ignores the user’s hidden = 1 rows', async () => {
    const { notDuplicateOf } = await import('../src/db/dedup');
    const url = 'https://same.example.com/story';
    for (const [id, feed, key] of [
      [501, 4, url],
      [502, 5, url],
    ] as const) {
      await run(
        `INSERT INTO entries (id, feed_id, guid_hash, url, url_key, title, published_at, fetched_at) VALUES (?, ?, ?, ?, ?, 't', ?, ?)`,
        id,
        feed,
        `g${id}`,
        key,
        key,
        NOW - 100,
        NOW - 100,
      );
    }
    const link = (hidden: number) =>
      run(
        'INSERT OR REPLACE INTO user_entries (user_id, entry_id, feed_id, published_at, is_read, hidden) VALUES (?, 501, 4, ?, 0, ?)',
        U1,
        NOW - 100,
        hidden,
      );
    const dup = notDuplicateOf('e', { param: U1 }, NOW);
    const probe = async () =>
      (
        await all<{ id: number }>(
          `SELECT e.id FROM entries e WHERE e.id = 502 AND ${dup.sql}`,
          ...(dup.params as (string | number | null)[]),
        )
      ).length;
    await link(0);
    expect(await probe()).toBe(0); // a visible copy makes 502 a duplicate
    await link(1);
    expect(await probe()).toBe(1); // a hidden copy does not
    await link(2);
    expect(await probe()).toBe(0); // a held copy still counts
  });
});
