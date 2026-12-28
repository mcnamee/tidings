/**
 * `POST /api/search` (TID-080, spec 8.9, ADR 0022): keyword Matches within the caller's All, folder or
 * feed list. A POST so the query is never in a URL. The query text is never logged: the one log line is
 * counts only, and an exception from D1 is replaced by a fixed message before it reaches the log (an FTS5
 * error message can quote the expression).
 */
import { Hono } from 'hono';
import { buildMatchExpression } from '@tidings/shared/search';
import { searchRequestSchema } from '@tidings/shared/schemas';
import type { EntrySummary, SearchResponse } from '@tidings/shared';
import { parseBody } from '../auth/routes';
import { fail } from '../api/respond';
import type { AppEnv } from '../api/security';
import {
  Db,
  feedIdForSubscription,
  folderBelongsToUser,
  labelsForFeeds,
  nowSeconds,
  systemClock,
  topicIdFor,
  ValidationError,
  type Clock,
} from '../db';
import { summaryOf } from '../entries/summary';
import { hiddenByFor } from '../hide/lists';
import { addSearchReads, overCap, searchReadsToday, secondsToMidnightUtc } from './cap';
import { searchEntries } from './query';

export interface SearchDeps {
  clock: Clock;
}

export function createSearchRoutes(deps?: Partial<SearchDeps>): Hono<AppEnv> {
  const clock = deps?.clock ?? systemClock;
  const app = new Hono<AppEnv>();

  app.post('/', async (c) => {
    const started = Date.now();
    const body = await parseBody(c, searchRequestSchema);
    if (body instanceof Response) return body;
    const { user } = c.get('session');
    const db = new Db(c.env.DB);
    const now = nowSeconds(clock);

    // The cap is checked first and reads only its counter (spec 8.9).
    if (overCap(await searchReadsToday(db, now))) {
      c.header('Retry-After', String(secondsToMidnightUtc(now)));
      return fail(c, 429, 'rate_limited', 'Too many searches today');
    }

    // An ID that is not the caller's is "not found", exactly like one that does not exist (8.1).
    let id: string | number | undefined;
    if (body.view === 'folder') {
      if (!(await folderBelongsToUser(db, user.id, body.id ?? ''))) {
        return fail(c, 404, 'not_found', 'Not found');
      }
      id = body.id;
    } else if (body.view === 'feed') {
      const feedId = await feedIdForSubscription(db, user.id, body.id ?? '');
      if (feedId === null) return fail(c, 404, 'not_found', 'Not found');
      id = feedId;
    }
    let topicId: number | undefined;
    if (body.topic !== undefined) {
      try {
        topicId = topicIdFor(body.view, body.topic);
      } catch (err) {
        if (!(err instanceof ValidationError)) throw err;
        return fail(c, 400, 'validation_failed', err.message, err.details);
      }
    }

    const match = buildMatchExpression(body.q);
    if (match === null) return c.json<SearchResponse>({ items: [], more: false });

    let page;
    try {
      page = await searchEntries(db, user.id, {
        match,
        view: body.view,
        ...(id === undefined ? {} : { id }),
        ...(topicId === undefined ? {} : { topicId }),
      });
    } catch {
      throw new Error('search failed');
    }
    const rowsRead = Number(page.meta.rows_read ?? 0);
    await addSearchReads(db, now, rowsRead);

    const labels = await labelsForFeeds(
      db,
      user.id,
      page.items.map((r) => r.feed_id),
    );
    // TID-079: hidden and held matches are returned and marked (the search itself reads the same rows).
    const reasons = await hiddenByFor(db, user.id, page.items, labels);
    const items: EntrySummary[] = [];
    for (const r of page.items) {
      const label = labels.get(r.feed_id);
      if (!label) continue;
      items.push(summaryOf(r, label, reasons));
    }
    console.log(
      JSON.stringify({
        event: 'search',
        results: items.length,
        rowsRead,
        ms: Date.now() - started,
      }),
    );
    return c.json<SearchResponse>({ items, more: page.more });
  });

  return app;
}
