import { beforeEach, describe, expect, it } from 'vitest';
import type { HideRulesResponse, SearchResponse } from '@tidings/shared';
import {
  addEntry,
  addRule,
  all,
  call,
  counts,
  hiddenCount,
  hiddenOf,
  ids,
  keywordRule,
  reset,
  scope,
  topic,
  topicCounts,
  topicRule,
  U1,
  U2,
} from './support/hide-harness';

// TID-079 AC12: hide rules are per user. A's rules never touch B's articles, lists, counts or search, and B
// holding A's IDs gets 404 not_found. Titles match test/support/isolation-cases.ts exactly.
beforeEach(reset);

const notFound = (r: { res: Response; json: { error?: { code?: string } } }) => {
  expect(r.res.status).toBe(404);
  expect(r.json.error?.code).toBe('not_found');
};

describe('AC12: another user’s IDs', () => {
  it('B creating a rule with A’s folder or subscription ID gets 404 not_found, and nothing is created', async () => {
    for (const s of [scope.folder('f-world'), { kind: 'feed', id: 'sub-1' } as const]) {
      notFound(await call(U2, 'POST', '/api/hide-rules', keywordRule(s, 'Sport')));
    }
    expect(await all('SELECT id FROM hide_rules')).toEqual([]);
  });

  it('B previewing a rule with A’s folder or subscription ID gets 404 not_found', async () => {
    for (const s of [scope.folder('f-world'), { kind: 'feed', id: 'sub-1' } as const]) {
      notFound(await call(U2, 'POST', '/api/hide-rules/preview', keywordRule(s, 'Sport')));
    }
  });

  it('B changing A’s rule gets 404 not_found, and A’s rule and articles are unchanged', async () => {
    const e = await addEntry({ feed: 'world', title: 'Sport today' });
    const { rule } = await addRule(U1, keywordRule(scope.folder('f-world'), 'Sport'));
    expect(await hiddenOf(e)).toBe(1);
    notFound(
      await call(U2, 'PATCH', `/api/hide-rules/${rule.id}`, {
        match: { kind: 'keyword', text: 'Nothing', in: 'title' },
      }),
    );
    const mine = await call<HideRulesResponse>(U1, 'GET', '/api/hide-rules');
    expect(mine.json.items).toHaveLength(1);
    expect(mine.json.items[0]?.match).toEqual({ kind: 'keyword', text: 'Sport', in: 'title' });
    expect(await hiddenOf(e)).toBe(1);
  });

  it('B moving their own rule to A’s folder or subscription gets 404 not_found, and nothing changes', async () => {
    const { rule } = await addRule(U2, keywordRule(scope.folder('b-f-deals'), 'Sport'));
    for (const s of [scope.folder('f-world'), { kind: 'feed', id: 'sub-1' } as const]) {
      notFound(await call(U2, 'PATCH', `/api/hide-rules/${rule.id}`, { scope: s }));
    }
    const rows = await all<{ folder_id: string | null; subscription_id: string | null }>(
      'SELECT folder_id, subscription_id FROM hide_rules WHERE id = ?',
      rule.id,
    );
    expect(rows).toEqual([{ folder_id: 'b-f-deals', subscription_id: null }]);
  });

  it('B deleting A’s rule gets 404 not_found, and A’s rule and hidden articles are unchanged', async () => {
    const e = await addEntry({ feed: 'world', title: 'Sport today' });
    const { rule } = await addRule(U1, keywordRule(scope.folder('f-world'), 'Sport'));
    notFound(await call(U2, 'DELETE', `/api/hide-rules/${rule.id}`));
    expect(await all('SELECT id FROM hide_rules')).toHaveLength(1);
    expect(await hiddenOf(e)).toBe(1);
  });

  it('B asking for the hidden count of A’s folder or subscription gets 404 not_found', async () => {
    notFound(await call(U2, 'GET', '/api/counts/hidden?view=folder&id=f-world'));
    notFound(await call(U2, 'GET', '/api/counts/hidden?view=feed&id=sub-1'));
  });

  it('B listing hidden articles of A’s folder or subscription gets 404 not_found', async () => {
    notFound(await call(U2, 'GET', '/api/entries?view=folder&id=f-world&hidden=only'));
    notFound(await call(U2, 'GET', '/api/entries?view=feed&id=sub-1&hidden=only'));
  });
});

describe('AC12: A’s rule leaves B’s library alone', () => {
  it('Sport hidden for A is still unread in B’s lists, counts, hidden list and search, and the shared entry is unchanged', async () => {
    const sport = await addEntry({
      feed: 'world',
      title: 'Sport roundup',
      topics: topic('sport'),
      users: [U1, U2],
    });
    const other = await addEntry({ feed: 'world', title: 'Budget', users: [U1, U2] });
    await addRule(U1, keywordRule(scope.folder('f-world'), 'Sport'));
    await addRule(U1, topicRule(scope.all, 'sport'));
    const before = await all('SELECT * FROM entries ORDER BY id');

    expect(await hiddenOf(sport, U1)).toBe(1);
    expect(await hiddenOf(sport, U2)).toBe(0);

    expect(await ids(U1, 'view=all&state=unread')).toEqual([String(other)]);
    expect(await ids(U2, 'view=all&state=unread')).toEqual([String(other), String(sport)]);
    expect(await ids(U2, 'view=feed&id=b-sub-1&state=all')).toEqual([String(other), String(sport)]);
    expect(await ids(U2, 'view=all&hidden=only')).toEqual([]);
    expect(await ids(U1, 'view=all&hidden=only')).toEqual([String(sport)]);

    expect((await counts(U1)).total).toBe(1);
    expect((await counts(U2)).total).toBe(2);
    expect((await topicCounts(U2)).topics['sport']).toBe(1);
    expect(await hiddenCount('view=all', U2)).toEqual({ count: 0, capped: false });
    expect(await hiddenCount('view=all', U1)).toEqual({ count: 1, capped: false });

    const search = await call<SearchResponse>(U2, 'POST', '/api/search', {
      q: 'Sport',
      view: 'all',
    });
    const hit = search.json.items.find((i) => i.id === String(sport));
    expect(hit).toBeDefined();
    expect(hit?.hidden).toBe(false);
    expect(hit?.hiddenBy).toBeNull();

    expect(await all('SELECT * FROM entries ORDER BY id')).toEqual(before);
  });

  it('B’s own rule hides only B’s rows, and deleting A’s feed rule leaves B’s rule', async () => {
    const e = await addEntry({ feed: 'oz', title: 'Pizza [QLD]', users: [U1, U2] });
    await addRule(U2, keywordRule({ kind: 'feed', id: 'b-sub-4' }, '[QLD]'));
    expect(await hiddenOf(e, U2)).toBe(1);
    expect(await hiddenOf(e, U1)).toBe(0);
    const a = await addRule(U1, keywordRule({ kind: 'feed', id: 'sub-4' }, '[QLD]'));
    expect(await hiddenOf(e, U1)).toBe(1);
    expect((await call(U1, 'DELETE', `/api/hide-rules/${a.rule.id}`)).res.status).toBe(200);
    expect(await hiddenOf(e, U1)).toBe(0);
    expect(await hiddenOf(e, U2)).toBe(1);
  });
});
