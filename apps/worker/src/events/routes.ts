/**
 * `GET /api/events/:id` (TID-089 AC9, spec 8.5): every one of the caller's visible articles in one
 * developing story. An ID that is not a plain integer, does not exist, or in which the caller has no
 * visible article is the same `404 not_found` (no difference, so another person's stories cannot be
 * probed). Never returns a story or developing-story label of any entry.
 */
import { Hono } from 'hono';
import type { EntrySummary, EventResponse } from '@tidings/shared';
import type { AppEnv } from '../api/security';
import { fail } from '../api/respond';
import {
  Db,
  labelsForFeeds,
  nowSeconds,
  parseEntryId,
  systemClock,
  toIso,
  type Clock,
} from '../db';
import { summaryOf } from '../entries/summary';
import { headingOf, loadEventMembers, loadHeadings, orderForScreen } from '../stories/events';

export function createEventRoutes(deps?: { clock?: Clock }): Hono<AppEnv> {
  const clock = deps?.clock ?? systemClock;
  const app = new Hono<AppEnv>();

  app.get('/:id', async (c) => {
    const { user } = c.get('session');
    const id = parseEntryId(c.req.param('id'));
    if (id === null) return fail(c, 404, 'not_found', 'Not found');
    const db = new Db(c.env.DB);
    const members = (await loadEventMembers(db, user.id, [id], nowSeconds(clock))).value.get(id);
    if (!members) return fail(c, 404, 'not_found', 'Not found');
    const labels = await labelsForFeeds(
      db,
      user.id,
      members.map((m) => m.feed_id),
    );
    const own = members.filter((m) => labels.has(m.feed_id));
    if (own.length === 0) return fail(c, 404, 'not_found', 'Not found');
    const headings = await loadHeadings(db, [id]);
    const { rows, storyKeys } = orderForScreen(own);
    const items: EntrySummary[] = rows.map((r) =>
      summaryOf(r, labels.get(r.feed_id) as NonNullable<ReturnType<typeof labels.get>>),
    );
    return c.json<EventResponse>({
      id: String(id),
      heading: headingOf(headings.value.get(id) ?? null, own),
      unread: own.filter((m) => m.is_read === 0).length,
      total: own.length,
      sources: new Set(own.map((m) => m.feed_id)).size,
      newestAt: toIso(Math.max(...own.map((m) => m.published_at))),
      items,
      storyKeys,
    });
  });

  return app;
}
