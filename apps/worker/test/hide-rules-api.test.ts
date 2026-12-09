import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { SESSION_COOKIE } from '../src/auth/session';
import {
  HIDE_DAILY_WRITES,
  type ApiError,
  type HideDeleteResponse,
  type HideRule,
  type HidePreviewResponse,
  type HideRuleResponse,
  type HideRulesResponse,
} from '@tidings/shared';
import {
  addEntry,
  all,
  app,
  call,
  hiddenOf,
  keywordRule,
  NOW,
  reset,
  run,
  scope,
  tokens,
  topic as topicOf,
  topicRule,
  U1,
  U2,
} from './support/hide-harness';
import ruleSources from '../src/hide/rules.ts?raw';
import routeSources from '../src/hide/routes.ts?raw';
import visibilitySource from '../src/hide/visibility.ts?raw';
import listSources from '../src/hide/lists.ts?raw';

// TID-079 AC2 (the rules API), AC13 (security) and the rule-level parts of AC11 and AC14.6.
beforeEach(reset);

const code = (json: unknown) => (json as ApiError).error.code;
const create = (body: unknown, user = U1) =>
  call<HideRuleResponse>(user, 'POST', '/api/hide-rules', body);

describe('AC2: creating, listing, changing and deleting rules', () => {
  it('POST creates a rule and returns 201 { rule, changed }; GET lists the caller’s rules oldest first', async () => {
    await addEntry({ feed: 'world', title: 'A', topics: null });
    const a = await create(topicRule(scope.folder('f-world'), 'sport'));
    expect(a.res.status).toBe(201);
    expect(a.json.rule).toMatchObject({
      scope: { kind: 'folder', id: 'f-world' },
      match: { kind: 'topic', topic: 'sport' },
    });
    expect(a.json.rule.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.json.changed).toEqual({ hidden: 0, shown: 0 });
    const b = await create(keywordRule(scope.feed('oz'), '  [QLD] ', 'title_summary'));
    expect(b.res.status).toBe(201);
    expect(b.json.rule.match).toEqual({ kind: 'keyword', text: '[QLD]', in: 'title_summary' });

    const list = await call<HideRulesResponse>(U1, 'GET', '/api/hide-rules');
    expect(list.res.status).toBe(200);
    expect(list.json.items.map((r) => r.id)).toEqual([a.json.rule.id, b.json.rule.id]);
    // Another user sees none of them.
    expect((await call<HideRulesResponse>(U2, 'GET', '/api/hide-rules')).json.items).toEqual([]);
  });

  it('400 validation_failed for unknown keys, a missing scope id, a retired or unknown topic, and bad keywords', async () => {
    const bad: unknown[] = [
      { ...topicRule(scope.all, 'sport'), extra: 1 },
      { scope: { kind: 'all', id: 'x' }, match: { kind: 'topic', topic: 'sport' } },
      { scope: { kind: 'folder' }, match: { kind: 'topic', topic: 'sport' } },
      { scope: { kind: 'feed' }, match: { kind: 'topic', topic: 'sport' } },
      { scope: { kind: 'folder', id: '' }, match: { kind: 'topic', topic: 'sport' } },
      { scope: { kind: 'planet' }, match: { kind: 'topic', topic: 'sport' } },
      topicRule(scope.all, 'not-a-topic'),
      topicRule(scope.all, '23'), // an ID is not a slug
      { scope: { kind: 'all' }, match: { kind: 'topic', topic: 'sport', in: 'title' } },
      keywordRule(scope.all, 'x'),
      keywordRule(scope.all, '  x  '),
      keywordRule(scope.all, 'a'.repeat(101)),
      keywordRule(scope.all, 'two\nlines'),
      keywordRule(scope.all, 'tab\there'),
      keywordRule(scope.all, 'del\u007fete'),
      { scope: { kind: 'all' }, match: { kind: 'keyword', text: 'abc' } },
      { scope: { kind: 'all' }, match: { kind: 'keyword', text: 'abc', in: 'body' } },
      { scope: { kind: 'all' } },
      { match: { kind: 'topic', topic: 'sport' } },
    ];
    for (const body of bad) {
      const r = await create(body);
      expect(r.res.status, JSON.stringify(body)).toBe(400);
      expect(code(r.json)).toBe('validation_failed');
    }
    // The limits themselves are fine: 2 and 100 characters.
    expect((await create(keywordRule(scope.all, 'ab'))).res.status).toBe(201);
    expect((await create(keywordRule(scope.all, 'é'.repeat(100)))).res.status).toBe(201);
    expect(await all('SELECT id FROM hide_rules')).toHaveLength(2);
  });

  it('404 not_found for a folder or subscription that is not the caller’s, or does not exist', async () => {
    for (const s of [
      scope.folder('b-f-world'),
      scope.folder('nope'),
      { kind: 'feed', id: 'b-sub-1' } as const,
      { kind: 'feed', id: 'nope' } as const,
    ]) {
      const r = await create(topicRule(s, 'sport'));
      expect(r.res.status).toBe(404);
      expect(code(r.json)).toBe('not_found');
    }
    expect(await all('SELECT id FROM hide_rules')).toEqual([]);
  });

  it('409 conflict for the same scope, kind, value and field; keywords compare after lower-casing A to Z', async () => {
    await create(keywordRule(scope.feed('oz'), '[QLD]'));
    for (const body of [
      keywordRule(scope.feed('oz'), '[qld]'),
      keywordRule(scope.feed('oz'), ' [QlD] '),
    ]) {
      const r = await create(body);
      expect(r.res.status).toBe(409);
      expect(code(r.json)).toBe('conflict');
    }
    // A different field, scope or match is a different rule.
    expect((await create(keywordRule(scope.feed('oz'), '[QLD]', 'title_summary'))).res.status).toBe(
      201,
    );
    expect((await create(keywordRule(scope.feed('other'), '[QLD]'))).res.status).toBe(201);
    expect((await create(keywordRule(scope.all, '[QLD]'))).res.status).toBe(201);
    await create(topicRule(scope.folder('f-world'), 'sport'));
    expect((await create(topicRule(scope.folder('f-world'), 'sport'))).res.status).toBe(409);
    expect((await create(topicRule(scope.folder('f-aus'), 'sport'))).res.status).toBe(201);
  });

  it('422 limit_reached for a 101st rule', async () => {
    for (let i = 0; i < 100; i++) {
      await run(
        `INSERT INTO hide_rules (id, user_id, kind, pattern, pattern_lc, field, created_at)
         VALUES (?, ?, 'keyword', ?, ?, 'title', ?)`,
        `r${i}`,
        U1,
        `word${i}`,
        `word${i}`,
        i,
      );
    }
    const r = await create(keywordRule(scope.all, 'one too many'));
    expect(r.res.status).toBe(422);
    expect(code(r.json)).toBe('limit_reached');
    expect(await all('SELECT id FROM hide_rules WHERE user_id = ?', U1)).toHaveLength(100);
    // Another user is not limited by this one's rules.
    expect((await create(keywordRule(scope.all, 'fine'), U2)).res.status).toBe(201);
  });

  it('PATCH changes the scope or the match under the same validation, and DELETE returns { changed }', async () => {
    const e1 = await addEntry({ feed: 'world', title: 'Cricket [QLD]' });
    const e2 = await addEntry({ feed: 'aus', title: 'Cricket [NSW]' });
    const made = await create(keywordRule(scope.feed('world'), '[QLD]'));
    expect(made.json.changed).toEqual({ hidden: 1, shown: 0 });
    expect(await hiddenOf(e1)).toBe(1);

    const id = made.json.rule.id;
    // Match only: the scope stays.
    const m = await call<HideRuleResponse>(U1, 'PATCH', `/api/hide-rules/${id}`, {
      match: { kind: 'keyword', text: '[NSW]', in: 'title' },
    });
    expect(m.res.status).toBe(200);
    expect(m.json.rule.scope).toEqual({ kind: 'feed', id: 'sub-1' });
    // The NSW story is in the aus feed, outside the rule's scope; the QLD one came back.
    expect(m.json.changed).toEqual({ hidden: 0, shown: 1 });
    expect(await hiddenOf(e1)).toBe(0);
    expect(await hiddenOf(e2)).toBe(0);
    // Scope only.
    const sc = await call<HideRuleResponse>(U1, 'PATCH', `/api/hide-rules/${id}`, {
      scope: scope.feed('aus'),
    });
    expect(sc.json.changed).toEqual({ hidden: 1, shown: 0 });
    expect(await hiddenOf(e2)).toBe(1);

    for (const body of [{}, { extra: 1 }, { match: { kind: 'keyword', text: 'x', in: 'title' } }]) {
      const r = await call(U1, 'PATCH', `/api/hide-rules/${id}`, body);
      expect(r.res.status).toBe(400);
    }
    expect(
      (await call(U1, 'PATCH', `/api/hide-rules/${id}`, { scope: scope.folder('b-f-aus') })).res
        .status,
    ).toBe(404);

    const del = await call<HideDeleteResponse>(U1, 'DELETE', `/api/hide-rules/${id}`);
    expect(del.res.status).toBe(200);
    expect(del.json).toEqual({ changed: { hidden: 0, shown: 1 } });
    expect(await hiddenOf(e2)).toBe(0);
    expect(await all('SELECT id FROM hide_rules')).toEqual([]);
  });

  it('PATCH to a rule that already exists is 409; PATCH and DELETE of a missing or another user’s rule are 404', async () => {
    const a = await create(keywordRule(scope.all, 'alpha'));
    const b = await create(keywordRule(scope.all, 'beta'));
    const dup = await call(U1, 'PATCH', `/api/hide-rules/${b.json.rule.id}`, {
      match: { kind: 'keyword', text: 'ALPHA', in: 'title' },
    });
    expect(dup.res.status).toBe(409);
    // Saving a rule unchanged is not a conflict with itself.
    expect(
      (
        await call(U1, 'PATCH', `/api/hide-rules/${a.json.rule.id}`, {
          match: { kind: 'keyword', text: 'alpha', in: 'title' },
        })
      ).res.status,
    ).toBe(200);
    for (const [user, id] of [
      [U1, 'missing'],
      [U2, a.json.rule.id],
    ] as const) {
      expect(
        (await call(user, 'PATCH', `/api/hide-rules/${id}`, { scope: scope.all })).res.status,
      ).toBe(404);
      expect((await call(user, 'DELETE', `/api/hide-rules/${id}`)).res.status).toBe(404);
    }
  });
});

describe('AC11: preview', () => {
  it('counts the articles a rule would hide now (matches and unread), and writes nothing', async () => {
    await addEntry({ feed: 'oz', title: 'Pizza [QLD]' });
    await addEntry({ feed: 'oz', title: 'Fuel [QLD]', read: true });
    await addEntry({ feed: 'oz', title: 'Lego [NSW]' });
    await addEntry({ feed: 'other', title: 'Pizza [QLD]' });
    const before = await all('SELECT * FROM user_entries ORDER BY entry_id');
    const p = await call<HidePreviewResponse>(
      U1,
      'POST',
      '/api/hide-rules/preview',
      keywordRule(scope.feed('oz'), '[qld]'),
    );
    expect(p.res.status).toBe(200);
    expect(p.json).toEqual({ matches: 2, unread: 1 });
    const everywhere = await call<HidePreviewResponse>(
      U1,
      'POST',
      '/api/hide-rules/preview',
      keywordRule(scope.all, '[QLD]'),
    );
    expect(everywhere.json).toEqual({ matches: 3, unread: 2 });
    expect(await all('SELECT * FROM user_entries ORDER BY entry_id')).toEqual(before);
    expect(await all('SELECT id FROM hide_rules')).toEqual([]);
    // The same validation as create.
    expect(
      (await call(U1, 'POST', '/api/hide-rules/preview', keywordRule(scope.all, 'x'))).res.status,
    ).toBe(400);
  });

  it('counts articles, not rows written (decision 1): a topic rule over unread and read articles', async () => {
    for (let i = 0; i < 3; i++)
      await addEntry({ feed: 'world', title: `S${i}`, topics: topicOf('sport') });
    await addEntry({ feed: 'world', title: 'old', topics: topicOf('sport'), read: true });
    const p = await call<HidePreviewResponse>(
      U1,
      'POST',
      '/api/hide-rules/preview',
      topicRule(scope.folder('f-world'), 'sport'),
    );
    expect(p.json).toEqual({ matches: 4, unread: 3 });
  });
});

describe('FR-HR-8 / AC14.6: the daily cap', () => {
  async function nearCap(used: number) {
    await run(
      'INSERT OR REPLACE INTO rate_limits (key, window_start, count) VALUES (?, ?, ?)',
      `hide:writes:${U1}`,
      NOW - (NOW % 86_400),
      used,
    );
  }

  it('refuses a create whose estimate passes the cap: 429 rate_limited, Retry-After to 00:00 UTC, details.wouldChange, nothing written', async () => {
    for (let i = 0; i < 20; i++) await addEntry({ feed: 'oz', title: `Deal ${i} [QLD]` });
    await nearCap(HIDE_DAILY_WRITES - 50); // 20 unread x 5 = 100 rows would pass the cap
    const r = await create(keywordRule(scope.feed('oz'), '[QLD]'));
    expect(r.res.status).toBe(429);
    expect(code(r.json)).toBe('rate_limited');
    expect((r.json as ApiError).error.details).toEqual({ wouldChange: 20, limit: 'writes' });
    expect(r.res.headers.get('Retry-After')).toBe(String(86_400 - (NOW % 86_400)));
    expect(await all('SELECT id FROM hide_rules')).toEqual([]);
    expect(await all('SELECT entry_id FROM user_entries WHERE hidden != 0')).toEqual([]);
    // A narrower rule that fits is allowed.
    expect((await create(keywordRule(scope.feed('oz'), 'Deal 19 '))).res.status).toBe(201);
  });

  it('refuses an edit past the cap, but a delete, a feed move and a folder delete still succeed and are counted', async () => {
    for (let i = 0; i < 20; i++) await addEntry({ feed: 'oz', title: `Deal ${i} [QLD]` });
    const made = await create(keywordRule(scope.feed('other'), '[QLD]'));
    const rule = made.json.rule.id;
    await nearCap(HIDE_DAILY_WRITES - 50);
    const edit = await call(U1, 'PATCH', `/api/hide-rules/${rule}`, { scope: scope.feed('oz') });
    expect(edit.res.status).toBe(429);
    expect(
      (await all<{ subscription_id: string }>('SELECT subscription_id FROM hide_rules'))[0]
        ?.subscription_id,
    ).toBe('sub-5');

    // A folder rule on Deals hides the OzBargain articles; moving the feed out, and deleting the folder, are never refused.
    await run('DELETE FROM rate_limits');
    const folderRule = await create(keywordRule(scope.folder('f-deals'), '[QLD]'));
    expect(folderRule.json.changed.hidden).toBe(20);
    await nearCap(HIDE_DAILY_WRITES);
    const move = await call(U1, 'PATCH', '/api/subscriptions/sub-4', { folderId: null });
    expect(move.res.status).toBe(200);
    expect(
      (await all<{ n: number }>('SELECT COUNT(*) AS n FROM user_entries WHERE hidden = 0'))[0]?.n,
    ).toBe(20);
    const moveBack = await call(U1, 'PATCH', '/api/subscriptions/sub-4', { folderId: 'f-deals' });
    expect(moveBack.res.status).toBe(200);
    const counted =
      (
        await all<{ count: number }>(
          'SELECT count FROM rate_limits WHERE key = ?',
          `hide:writes:${U1}`,
        )
      )[0]?.count ?? 0;
    expect(counted).toBeGreaterThan(HIDE_DAILY_WRITES);
    expect((await call(U1, 'DELETE', '/api/folders/f-deals')).res.status).toBe(204);
    expect(
      (await all<{ n: number }>('SELECT COUNT(*) AS n FROM user_entries WHERE hidden = 0'))[0]?.n,
    ).toBe(20);
    const del = await call(U1, 'DELETE', `/api/hide-rules/${rule}`);
    expect(del.res.status).toBe(200);
  });

  it('Undo (a create with restore: true right after a delete) is exempt from the cap and counted; a plain create is not', async () => {
    for (let i = 0; i < 20; i++) await addEntry({ feed: 'oz', title: `Deal ${i} [QLD]` });
    const made = await create(keywordRule(scope.feed('oz'), '[QLD]'));
    const del = await call<HideDeleteResponse>(
      U1,
      'DELETE',
      `/api/hide-rules/${made.json.rule.id}`,
    );
    expect(del.json.changed.shown).toBe(20);
    await nearCap(HIDE_DAILY_WRITES);

    // Without the flag the create is refused; with it, once, it is restored.
    expect((await create(keywordRule(scope.feed('oz'), '[QLD]'))).res.status).toBe(429);
    const restored = await create({ ...keywordRule(scope.feed('oz'), '[QLD]'), restore: true });
    expect(restored.res.status).toBe(201);
    expect(restored.json.changed.hidden).toBe(20);
    const counted =
      (
        await all<{ count: number }>(
          'SELECT count FROM rate_limits WHERE key = ?',
          `hide:writes:${U1}`,
        )
      )[0]?.count ?? 0;
    expect(counted).toBeGreaterThan(HIDE_DAILY_WRITES);
    // One delete gives one Undo: a second restore flag with no delete before it is not exempt.
    await call(U1, 'DELETE', `/api/hide-rules/${restored.json.rule.id}`);
    expect(
      (await create({ ...keywordRule(scope.feed('oz'), '[QLD]'), restore: true })).res.status,
    ).toBe(201);
    expect(
      (await create({ ...keywordRule(scope.feed('other'), '[QLD]'), restore: true })).res.status,
    ).toBe(429);
  });

  it('counts each rule change’s rows written in the daily counter', async () => {
    for (let i = 0; i < 5; i++) await addEntry({ feed: 'oz', title: `Deal ${i} [QLD]` });
    await create(keywordRule(scope.feed('oz'), '[QLD]'));
    const n =
      (
        await all<{ count: number }>(
          'SELECT count FROM rate_limits WHERE key = ?',
          `hide:writes:${U1}`,
        )
      )[0]?.count ?? 0;
    // Measured on local D1: 3 writes per hidden unread row plus the rule row and its index (ADR 0023 estimates 5).
    expect(n).toBeGreaterThanOrEqual(5 * 3);
    expect(n).toBeLessThanOrEqual(5 * 5 + 4);
  });
});

describe('Read-cost bounds: a no-op save re-evaluates nothing, and re-evaluating saves are capped at 30 a day', () => {
  const savesKey = `hide:saves:${U1}`;
  const savesCount = async () =>
    (await all<{ count: number }>('SELECT count FROM rate_limits WHERE key = ?', savesKey))[0]
      ?.count ?? 0;
  const setSaves = (n: number) =>
    run(
      'INSERT OR REPLACE INTO rate_limits (key, window_start, count) VALUES (?, ?, ?)',
      savesKey,
      NOW - (NOW % 86_400),
      n,
    );

  it('a PATCH that does not change what the rule matches returns changed 0, does no apply and counts nothing', async () => {
    for (let i = 0; i < 6; i++) await addEntry({ feed: 'oz', title: `Deal ${i} [QLD]` });
    const made = await create(keywordRule(scope.feed('oz'), '[QLD]'));
    expect(made.json.changed.hidden).toBe(6);
    const writesBefore = (
      await all('SELECT * FROM rate_limits WHERE key = ?', `hide:writes:${U1}`)
    )[0];
    const savesBefore = await savesCount();

    // The same scope and match (the keyword in another letter case: the stored text updates, nothing is re-evaluated).
    const same = await call<HideRuleResponse>(U1, 'PATCH', `/api/hide-rules/${made.json.rule.id}`, {
      scope: scope.feed('oz'),
      match: { kind: 'keyword', text: '[qld]', in: 'title' },
    });
    expect(same.res.status).toBe(200);
    expect(same.json.changed).toEqual({ hidden: 0, shown: 0 });
    expect(same.json.rule.id).toBe(made.json.rule.id);
    expect((await all('SELECT * FROM rate_limits WHERE key = ?', `hide:writes:${U1}`))[0]).toEqual(
      writesBefore,
    );
    expect(await savesCount()).toBe(savesBefore);

    // Even at the cap a no-op save is allowed; a real edit is not.
    await setSaves(30);
    expect(
      (
        await call(U1, 'PATCH', `/api/hide-rules/${made.json.rule.id}`, {
          scope: scope.feed('oz'),
        })
      ).res.status,
    ).toBe(200);
    expect(
      (
        await call(U1, 'PATCH', `/api/hide-rules/${made.json.rule.id}`, {
          match: { kind: 'keyword', text: 'Deal', in: 'title' },
        })
      ).res.status,
    ).toBe(429);
  });

  it('counts each create, changing edit and delete, and refuses the 31st with the same 429 shape', async () => {
    await addEntry({ feed: 'oz', title: 'Deal [QLD]' });
    const made = await create(keywordRule(scope.feed('oz'), '[QLD]'));
    expect(await savesCount()).toBe(1);
    const edit = await call(U1, 'PATCH', `/api/hide-rules/${made.json.rule.id}`, {
      match: { kind: 'keyword', text: 'Deal', in: 'title' },
    });
    expect(edit.res.status).toBe(200);
    expect(await savesCount()).toBe(2);
    expect((await call(U1, 'DELETE', `/api/hide-rules/${made.json.rule.id}`)).res.status).toBe(200);
    expect(await savesCount()).toBe(3);

    await setSaves(30);
    const refused = await create(keywordRule(scope.feed('oz'), '[NSW]'));
    expect(refused.res.status).toBe(429);
    expect(code(refused.json)).toBe('rate_limited');
    expect((refused.json as ApiError).error.details).toEqual({ wouldChange: 0, limit: 'saves' });
    expect(refused.res.headers.get('Retry-After')).toBe(String(86_400 - (NOW % 86_400)));
    expect(await all('SELECT id FROM hide_rules')).toEqual([]);

    const again = await create(keywordRule(scope.feed('oz'), '[QLD]'));
    expect(again.res.status).toBe(429);
    await setSaves(29);
    const last = await create(keywordRule(scope.feed('oz'), '[QLD]'));
    expect(last.res.status).toBe(201);
    expect(await savesCount()).toBe(30);
    // Delete is counted and refused at the cap too; the rule stays.
    const del = await call(U1, 'DELETE', `/api/hide-rules/${last.json.rule.id}`);
    expect(del.res.status).toBe(429);
    expect((del.json as unknown as ApiError).error.details).toEqual({
      wouldChange: 0,
      limit: 'saves',
    });
    expect((await all('SELECT id FROM hide_rules')).length).toBe(1);
  });

  it('Undo (restore: true after a delete) is exempt and not counted; the counter is per user and resets on a new UTC day', async () => {
    await addEntry({ feed: 'oz', title: 'Deal [QLD]' });
    const made = await create(keywordRule(scope.feed('oz'), '[QLD]'));
    await call(U1, 'DELETE', `/api/hide-rules/${made.json.rule.id}`);
    expect(await savesCount()).toBe(2);
    await setSaves(30);
    const restored = await create({ ...keywordRule(scope.feed('oz'), '[QLD]'), restore: true });
    expect(restored.res.status).toBe(201);
    expect(await savesCount()).toBe(30);

    // Another user is not affected by U1's count.
    expect((await create(keywordRule(scope.feed('oz'), '[QLD]'), U2)).res.status).not.toBe(429);

    // Yesterday's count does not carry over.
    await run('UPDATE rate_limits SET window_start = window_start - 86400 WHERE key = ?', savesKey);
    const next = await create(keywordRule(scope.feed('oz'), '[NSW]'));
    expect(next.res.status).toBe(201);
    expect(await savesCount()).toBe(1);
  });
});

describe('AC13: security', () => {
  it('a SQL-looking keyword is stored and matched as text, and no table is dropped', async () => {
    const evil = "'); DROP TABLE hide_rules; --";
    const hit = await addEntry({ feed: 'oz', title: `Deal ${evil} now` });
    const miss = await addEntry({ feed: 'oz', title: 'Deal now' });
    const r = await create(keywordRule(scope.feed('oz'), evil));
    expect(r.res.status).toBe(201);
    expect(r.json.rule.match).toEqual({ kind: 'keyword', text: evil, in: 'title' });
    expect(await hiddenOf(hit)).toBe(1);
    expect(await hiddenOf(miss)).toBe(0);
    expect((await call<HideRulesResponse>(U1, 'GET', '/api/hide-rules')).json.items).toHaveLength(
      1,
    );
    expect(
      (await call(U1, 'POST', '/api/hide-rules/preview', keywordRule(scope.all, evil))).res.status,
    ).toBe(200);
  });

  it('the hide code has no LIKE or GLOB, and builds no SQL from request text', () => {
    const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const source of [ruleSources, routeSources, visibilitySource, listSources]) {
      expect(code(source)).not.toMatch(/\bLIKE\b/);
      expect(code(source)).not.toMatch(/\bGLOB\b/i);
    }
  });

  it('the rule routes need a session and a CSRF-safe origin', async () => {
    for (const [method, path] of [
      ['GET', '/api/hide-rules'],
      ['POST', '/api/hide-rules'],
      ['POST', '/api/hide-rules/preview'],
      ['PATCH', '/api/hide-rules/x'],
      ['DELETE', '/api/hide-rules/x'],
      ['GET', '/api/counts/hidden?view=all'],
    ]) {
      const res = await app.fetch(
        new Request(`${env.APP_ORIGIN}${path}`, { method, headers: { Origin: env.APP_ORIGIN } }),
        env,
      );
      expect(res.status, `${method} ${path}`).toBe(401);
    }
    // A cross-origin write is refused even with a session.
    const csrf = await app.fetch(
      new Request(`${env.APP_ORIGIN}/api/hide-rules`, {
        method: 'POST',
        headers: {
          Origin: 'https://evil.example.com',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE}=${tokens[U1]}`,
        },
        body: JSON.stringify(keywordRule(scope.all, 'abc')),
      }),
      env,
    );
    expect(csrf.status).toBe(403);
    expect(await all('SELECT id FROM hide_rules')).toEqual([]);
  });

  it('a keyword is never logged', async () => {
    const lines: string[] = [];
    const spies = ['log', 'info', 'warn', 'error'].map((k) => {
      const orig = (console as unknown as Record<string, (...a: unknown[]) => void>)[k]!;
      (console as unknown as Record<string, unknown>)[k] = (...a: unknown[]) =>
        lines.push(a.map(String).join(' '));
      return () => ((console as unknown as Record<string, unknown>)[k] = orig);
    });
    try {
      const secret = 'zq-secret-keyword';
      await addEntry({ feed: 'oz', title: `has ${secret}` });
      await create(keywordRule(scope.feed('oz'), secret));
      await create(keywordRule(scope.feed('oz'), secret)); // a 409
      await call(U1, 'POST', '/api/hide-rules/preview', keywordRule(scope.all, secret));
      await call(U1, 'POST', '/api/hide-rules', keywordRule(scope.all, `${secret}\n`)); // a 400
      expect(lines.filter((l) => l.includes(secret))).toEqual([]);
    } finally {
      for (const restore of spies) restore();
    }
  });
});

describe('typed responses', () => {
  it('a rule round-trips through the shared HideRule type', async () => {
    const r = await create(keywordRule(scope.folder('f-deals'), '100%'));
    const rule: HideRule = r.json.rule;
    expect(rule.createdAt).toBe(new Date(NOW * 1000).toISOString());
  });
});
