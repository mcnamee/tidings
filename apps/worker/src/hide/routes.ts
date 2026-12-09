/**
 * `/api/hide-rules` (TID-079, spec 8.10, ADR 0023): the rules CRUD with preview. Creating, editing and
 * deleting a rule re-evaluates the caller's articles in the affected feeds in the same D1 batch (spec 7.10).
 * Keywords are bound values and are never logged.
 */
import { Hono, type Context } from 'hono';
import {
  HIDE_DAILY_WRITES,
  HIDE_RULE_LIMIT,
  type HideCapDetails,
  type HideDeleteResponse,
  type HideMatch,
  type HidePreviewResponse,
  type HideRuleResponse,
  type HideRulesResponse,
  type HideScope,
} from '@tidings/shared';
import {
  hideRuleCreateSchema,
  hideRulePatchSchema,
  hideRuleRequestSchema,
} from '@tidings/shared/schemas';
import { parseBody } from '../auth/routes';
import { fail } from '../api/respond';
import type { AppEnv } from '../api/security';
import {
  Db,
  feedIdForSubscription,
  folderBelongsToUser,
  newId,
  nowSeconds,
  systemClock,
  type Clock,
} from '../db';
import {
  addSaveStatement,
  addWritesStatement,
  applyStatement,
  changedOf,
  deleteRuleStatement,
  estimateWrites,
  insertRuleStatement,
  loadRule,
  loadRules,
  previewRule,
  rowsWrittenOf,
  savesLeft,
  ruleToApi,
  sameRule,
  secondsToMidnightUtc,
  spendUndoTicket,
  undoTicketStatement,
  updateRuleStatement,
  valuesOf,
  valuesOfRow,
  usageToday,
} from './rules';

export function createHideRuleRoutes(deps?: { clock?: Clock }): Hono<AppEnv> {
  const clock = deps?.clock ?? systemClock;
  const app = new Hono<AppEnv>();

  /** A folder or subscription that is not the caller's is "not found", like one that does not exist (8.1, 10.8). */
  async function scopeExists(db: Db, userId: string, scope: HideScope): Promise<boolean> {
    if (scope.kind === 'folder') return folderBelongsToUser(db, userId, scope.id);
    if (scope.kind === 'feed') return (await feedIdForSubscription(db, userId, scope.id)) !== null;
    return true;
  }

  function capRefusal(
    c: Context<AppEnv>,
    now: number,
    wouldChange: number,
    limit: 'writes' | 'saves' = 'writes',
  ): Response {
    c.header('Retry-After', String(secondsToMidnightUtc(now)));
    return fail(c, 429, 'rate_limited', 'Too many filter changes today', {
      wouldChange,
      limit,
    } satisfies HideCapDetails);
  }

  app.get('/', async (c) => {
    const rules = await loadRules(new Db(c.env.DB), c.get('session').user.id);
    const items = rules.flatMap((r) => ruleToApi(r) ?? []);
    return c.json<HideRulesResponse>({ items });
  });

  app.post('/preview', async (c) => {
    const body = await parseBody(c, hideRuleRequestSchema);
    if (body instanceof Response) return body;
    const { user } = c.get('session');
    const db = new Db(c.env.DB);
    if (!(await scopeExists(db, user.id, body.scope)))
      return fail(c, 404, 'not_found', 'Not found');
    const p = await previewRule(db, user.id, body.scope, body.match);
    return c.json<HidePreviewResponse>({ matches: p.matches, unread: p.unread });
  });

  app.post('/', async (c) => {
    const body = await parseBody(c, hideRuleCreateSchema);
    if (body instanceof Response) return body;
    const { user } = c.get('session');
    const db = new Db(c.env.DB);
    const now = nowSeconds(clock);
    if (!(await scopeExists(db, user.id, body.scope)))
      return fail(c, 404, 'not_found', 'Not found');

    const values = valuesOf(body.scope, body.match);
    const rules = await loadRules(db, user.id);
    if (rules.some((r) => sameRule(valuesOfRow(r), values))) {
      return fail(c, 409, 'conflict', 'You already have this filter');
    }
    if (rules.length >= HIDE_RULE_LIMIT) {
      return fail(
        c,
        422,
        'limit_reached',
        `You have ${HIDE_RULE_LIMIT} filters, which is the limit.`,
      );
    }

    // The daily cap (FR-HR-8): estimate first, refuse before writing anything. Undo is exempt.
    const exempt = body.restore === true && (await spendUndoTicket(db, user.id, now));
    if (!exempt) {
      // At most HIDE_DAILY_SAVES re-evaluating saves a day: checked before the preview's reads.
      const used = await usageToday(db, user.id, now);
      if (savesLeft(used.saves) === 0) return capRefusal(c, now, 0, 'saves');
      const preview = await previewRule(db, user.id, body.scope, body.match);
      if (used.writes + estimateWrites(preview) > HIDE_DAILY_WRITES) {
        return capRefusal(c, now, preview.matches);
      }
    }

    const id = newId();
    const results = await db.batch([
      insertRuleStatement(user.id, id, values, now),
      applyStatement(user.id, [body.scope]),
    ]);
    if (Number(results[0]?.meta.changes ?? 0) === 0) {
      return fail(
        c,
        422,
        'limit_reached',
        `You have ${HIDE_RULE_LIMIT} filters, which is the limit.`,
      );
    }
    await db.batch([
      addWritesStatement(user.id, now, rowsWrittenOf(results)),
      ...(exempt ? [] : [addSaveStatement(user.id, now)]),
    ]);
    const rule = await loadRule(db, user.id, id);
    const api = rule ? ruleToApi(rule) : null;
    if (!api) throw new Error('rule missing after create');
    return c.json<HideRuleResponse>(
      { rule: api, changed: changedOf((results[1]?.results ?? []) as { hidden: number }[]) },
      201,
    );
  });

  app.patch('/:id', async (c) => {
    const body = await parseBody(c, hideRulePatchSchema);
    if (body instanceof Response) return body;
    const { user } = c.get('session');
    const db = new Db(c.env.DB);
    const now = nowSeconds(clock);
    const id = c.req.param('id');
    const old = await loadRule(db, user.id, id);
    if (!old) return fail(c, 404, 'not_found', 'Not found');
    const oldApi = ruleToApi(old);
    if (!oldApi) return fail(c, 404, 'not_found', 'Not found');

    const scope = body.scope ?? oldApi.scope;
    const match: HideMatch = body.match ?? oldApi.match;
    if (!(await scopeExists(db, user.id, scope))) return fail(c, 404, 'not_found', 'Not found');
    const values = valuesOf(scope, match);

    // A save that leaves what the rule matches as it was (the same scope, kind, topic or keyword and field;
    // only the keyword's letter case can differ) re-evaluates nothing: it stores the values, counts nothing
    // against the caps and reports no change.
    if (sameRule(valuesOfRow(old), values)) {
      await db.run(updateRuleStatement(user.id, id, values));
      const same = await loadRule(db, user.id, id);
      const sameApi = same ? ruleToApi(same) : null;
      if (!sameApi) return fail(c, 404, 'not_found', 'Not found');
      return c.json<HideRuleResponse>({ rule: sameApi, changed: { hidden: 0, shown: 0 } });
    }

    const rules = await loadRules(db, user.id);
    if (rules.some((r) => r.id !== id && sameRule(valuesOfRow(r), values))) {
      return fail(c, 409, 'conflict', 'You already have this filter');
    }

    const used = await usageToday(db, user.id, now);
    if (savesLeft(used.saves) === 0) return capRefusal(c, now, 0, 'saves');

    // The estimate is the new rule's matches plus the old rule's (rows it hid come back): conservative.
    const [now_, was] = await Promise.all([
      previewRule(db, user.id, scope, match),
      previewRule(db, user.id, oldApi.scope, oldApi.match),
    ]);
    const wouldChange = now_.matches + was.matches;
    if (used.writes + estimateWrites(now_) + estimateWrites(was) > HIDE_DAILY_WRITES) {
      return capRefusal(c, now, wouldChange);
    }

    const results = await db.batch([
      updateRuleStatement(user.id, id, values),
      applyStatement(user.id, [oldApi.scope, scope]),
    ]);
    await db.batch([
      addWritesStatement(user.id, now, rowsWrittenOf(results)),
      addSaveStatement(user.id, now),
    ]);
    const rule = await loadRule(db, user.id, id);
    const api = rule ? ruleToApi(rule) : null;
    if (!api) return fail(c, 404, 'not_found', 'Not found');
    return c.json<HideRuleResponse>({
      rule: api,
      changed: changedOf((results[1]?.results ?? []) as { hidden: number }[]),
    });
  });

  // Never refused by the daily write cap (its rows are counted), but it is a re-evaluating save: refused
  // once the day's HIDE_DAILY_SAVES are used.
  app.delete('/:id', async (c) => {
    const { user } = c.get('session');
    const db = new Db(c.env.DB);
    const now = nowSeconds(clock);
    const old = await loadRule(db, user.id, c.req.param('id'));
    if (!old) return fail(c, 404, 'not_found', 'Not found');
    if (savesLeft((await usageToday(db, user.id, now)).saves) === 0) {
      return capRefusal(c, now, 0, 'saves');
    }
    const oldApi = ruleToApi(old);
    const results = await db.batch([
      deleteRuleStatement(user.id, old.id),
      applyStatement(user.id, [oldApi?.scope ?? { kind: 'all' }]),
      undoTicketStatement(user.id, now),
    ]);
    await db.batch([
      addWritesStatement(user.id, now, rowsWrittenOf(results)),
      addSaveStatement(user.id, now),
    ]);
    return c.json<HideDeleteResponse>({
      changed: changedOf((results[1]?.results ?? []) as { hidden: number }[]),
    });
  });

  return app;
}
