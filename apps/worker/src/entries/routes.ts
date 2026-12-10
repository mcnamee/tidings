/**
 * `GET /api/entries`, `GET /api/counts` (TID-018) and the single-entry read and read-state writes
 * (TID-019) and mark all as read (TID-020), spec 8.5, 8.6. None of them fetches a feed (FR-RD-11).
 */
import { Hono, type Context } from 'hono';
import type {
  ApiError,
  Counts,
  HiddenCountResponse,
  TopicCounts,
  EngagementResponse,
  EntriesResponse,
  Entry,
  EntrySort,
  EntrySummary,
  MarkAllReadResponse,
  SortNote,
  ReadStateResponse,
} from '@tidings/shared';
import {
  engagementRequestSchema,
  entriesQuerySchema,
  hiddenCountQuerySchema,
  markAllReadRequestSchema,
  patchEntryRequestSchema,
  readStateRequestSchema,
} from '@tidings/shared/schemas';
import { MARK_ALL_UNDO_MAX } from '@tidings/shared';
import { parseBody } from '../auth/routes';
import { listRecommended, loadProfile } from '../recommend/rank';
import { listGroupedNewest, type GroupedPage } from '../stories/lists';
import { profileReady } from '../recommend/score';
import { decodeProfile } from '../recommend/vector';
import { fail } from '../api/respond';
import type { AppEnv } from '../api/security';
import {
  Db,
  feedIdForSubscription,
  folderBelongsToUser,
  fromIso,
  getEntry,
  labelsForFeeds,
  listEntries,
  markAllRead,
  nowSeconds,
  parseEntryId,
  recordEngagement,
  setRead,
  setReadMany,
  systemClock,
  toIso,
  unreadCounts,
  unreadTopicCounts,
  ValidationError,
  type Clock,
  type EntrySummaryRow,
  type FeedLabel,
} from '../db';
import { topicSlugs } from '../recommend/topics';
import { hiddenByFor, hiddenCount, HIDDEN_BY_UNKNOWN, listHiddenEntries } from '../hide/lists';

export interface EntryDeps {
  clock: Clock;
}

/**
 * `hiddenBy` is the matching rule's ID for a row hidden by a rule (from {@link hiddenByFor}), null for a
 * visible row and for a held one (waiting for topics).
 */
export function summaryOf(
  r: EntrySummaryRow,
  label: FeedLabel,
  hiddenBy?: ReadonlyMap<number, string | null>,
): EntrySummary {
  return {
    id: String(r.entry_id),
    subscriptionId: label.subscriptionId,
    feedTitle: label.title,
    title: r.title,
    author: r.author,
    url: r.url,
    summary: r.summary,
    imageUrl: r.image_url,
    publishedAt: toIso(r.published_at),
    isRead: r.is_read === 1,
    isStarred: r.is_starred === 1,
    topics: topicSlugs(r.topics),
    hidden: r.hidden !== 0,
    hiddenBy: r.hidden === 1 ? (hiddenBy?.get(r.entry_id) ?? HIDDEN_BY_UNKNOWN) : null,
    // TID-086: only a card's lead in a grouped list has a story (set by the list below).
    story: null,
  };
}

export function createEntryRoutes(deps?: Partial<EntryDeps>): Hono<AppEnv> {
  const clock = deps?.clock ?? systemClock;
  const app = new Hono<AppEnv>();

  app.get('/', async (c) => {
    const { user } = c.get('session');
    const db = new Db(c.env.DB);

    const parsed = entriesQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      const body: ApiError = {
        error: {
          code: 'validation_failed',
          message: 'Invalid request',
          details: parsed.error.issues,
        },
      };
      return c.json(body, 400);
    }
    const q = parsed.data;

    // The state defaults to the user's setting (spec 6.2: `unreadOnly`, default true).
    const unreadOnly = q.state ? q.state === 'unread' : user.settings.unreadOnly !== false;

    // An ID that is not the caller's is "not found", exactly like one that does not exist (8.1).
    let id: string | number | undefined;
    if (q.view === 'folder') {
      if (!(await folderBelongsToUser(db, user.id, q.id ?? ''))) {
        return fail(c, 404, 'not_found', 'Not found');
      }
      id = q.id;
    } else if (q.view === 'feed') {
      const feedId = await feedIdForSubscription(db, user.id, q.id ?? '');
      if (feedId === null) return fail(c, 404, 'not_found', 'Not found');
      id = feedId;
    }

    const asOfSeconds = nowSeconds(clock);
    const asOf = toIso(asOfSeconds);

    // TID-079: the view's hidden and held articles, newest first, read and unread (spec 8.10).
    if (q.hidden === 'only') {
      const page = await listHiddenEntries(db, user.id, {
        view: q.view,
        ...(id === undefined ? {} : { id }),
        limit: q.limit,
        cursor: q.cursor ?? null,
      });
      const labels = await labelsForFeeds(
        db,
        user.id,
        page.items.map((r) => r.feed_id),
      );
      const reasons = await hiddenByFor(db, user.id, page.items, labels);
      const items: EntrySummary[] = [];
      for (const r of page.items) {
        const label = labels.get(r.feed_id);
        if (label) items.push(summaryOf(r, label, reasons));
      }
      return c.json<EntriesResponse>({
        items,
        nextCursor: page.nextCursor,
        asOf,
        sort: 'newest',
        grouped: false,
      });
    }

    // TID-067: `recommended` applies to unread lists with a ready profile, else newest first.
    let sort: EntrySort = 'newest';
    let sortNote: SortNote | undefined;
    let profile: { vec: string; signals: number } | null = null;
    if (q.sort === 'recommended' && unreadOnly) {
      profile = await loadProfile(db, user.id);
      if (profile && profileReady(profile.signals) && decodeProfile(profile.vec))
        sort = 'recommended';
      else sortNote = c.env.AI ? 'cold_start' : 'unavailable';
    }
    // TID-086: cards apply to unread All and folder lists only (never a feed view, All articles, hidden or
    // search); `group` is a fixed value, so there is no new ID input (spec 8.5).
    const grouping =
      q.group === 'stories' && unreadOnly && (q.view === 'all' || q.view === 'folder');
    if (grouping) {
      let grouped: GroupedPage;
      try {
        const base = {
          view: q.view,
          ...(id === undefined ? {} : { id }),
          limit: q.limit,
          cursor: q.cursor ?? null,
          ...(q.topic === undefined ? {} : { topic: q.topic }),
          now: asOfSeconds,
        };
        grouped =
          sort === 'recommended' && profile
            ? await listRecommended(db, user.id, { ...base, profile: profile.vec, group: true })
            : await listGroupedNewest(db, user.id, base);
      } catch (err) {
        if (!(err instanceof ValidationError)) throw err;
        return fail(c, 400, 'validation_failed', err.message, err.details);
      }
      const labels = await labelsForFeeds(
        db,
        user.id,
        grouped.items.flatMap((g) => [g.row.feed_id, ...g.members.map((m) => m.feed_id)]),
      );
      const items: EntrySummary[] = [];
      for (const g of grouped.items) {
        const label = labels.get(g.row.feed_id);
        if (!label) continue;
        const lead = summaryOf(g.row, label);
        const members: EntrySummary[] = [];
        for (const m of g.members) {
          const l = labels.get(m.feed_id);
          if (l) members.push(summaryOf(m, l));
        }
        // A story with no other article to show is a plain row.
        items.push(members.length > 0 ? { ...lead, story: { members } } : lead);
      }
      return c.json<EntriesResponse>({
        items,
        nextCursor: grouped.nextCursor,
        asOf,
        sort,
        ...(sortNote ? { sortNote } : {}),
        grouped: true,
      });
    }
    let page;
    try {
      const base = {
        view: q.view,
        ...(id === undefined ? {} : { id }),
        limit: q.limit,
        cursor: q.cursor ?? null,
        ...(q.topic === undefined ? {} : { topic: q.topic }),
      };
      page =
        sort === 'recommended' && profile
          ? await listRecommended(db, user.id, {
              ...base,
              profile: profile.vec,
              now: nowSeconds(clock),
            })
          : await listEntries(db, user.id, { ...base, unreadOnly });
    } catch (err) {
      if (!(err instanceof ValidationError)) throw err;
      return fail(c, 400, 'validation_failed', err.message, err.details);
    }

    const labels = await labelsForFeeds(
      db,
      user.id,
      page.items.map((r) => r.feed_id),
    );
    const items: EntrySummary[] = [];
    for (const r of page.items) {
      const label = labels.get(r.feed_id);
      // A user_entries row whose subscription is gone is not shown (it is cleaned up on unsubscribe).
      if (!label) continue;
      items.push(summaryOf(r, label));
    }
    return c.json<EntriesResponse>({
      items,
      nextCursor: page.nextCursor,
      asOf,
      sort,
      ...(sortNote ? { sortNote } : {}),
      grouped: false,
    });
  });

  // An ID that is not the caller's, or not an ID at all, is "not found" (8.1, 10.8).
  async function loadEntry(c: Context<AppEnv>, raw: string) {
    const { user } = c.get('session');
    const db = new Db(c.env.DB);
    const id = parseEntryId(raw);
    const row = id === null ? null : await getEntry(db, user.id, id);
    const labels = row ? await labelsForFeeds(db, user.id, [row.feed_id]) : null;
    const label = row ? labels?.get(row.feed_id) : null;
    const reasons = row && labels ? await hiddenByFor(db, user.id, [row], labels) : undefined;
    return row && label ? { row, label, reasons } : null;
  }

  app.get('/:id', async (c) => {
    const found = await loadEntry(c, c.req.param('id'));
    if (!found) return fail(c, 404, 'not_found', 'Not found');
    return c.json<Entry>({
      ...summaryOf(found.row, found.label, found.reasons),
      contentHtml: found.row.content_html,
    });
  });

  // Costs at most one user_entries row (plus its index rows), and nothing when the state is
  // already what was asked for (spec 9.4).
  app.patch('/:id', async (c) => {
    const body = await parseBody(c, patchEntryRequestSchema);
    if (body instanceof Response) return body;
    const { user } = c.get('session');
    const id = parseEntryId(c.req.param('id'));
    if (id === null) return fail(c, 404, 'not_found', 'Not found');
    const db = new Db(c.env.DB);
    await setRead(db, user.id, id, body.isRead, nowSeconds(clock));
    const found = await loadEntry(c, c.req.param('id'));
    if (!found) return fail(c, 404, 'not_found', 'Not found');
    return c.json<EntrySummary>(summaryOf(found.row, found.label, found.reasons));
  });

  // ADR 0018: at most one row written per signal, and nothing for a repeat. An entry that is not the
  // caller's, or not an entry at all, is "not found" (8.1).
  app.post('/:id/engagement', async (c) => {
    const body = await parseBody(c, engagementRequestSchema);
    if (body instanceof Response) return body;
    const { user } = c.get('session');
    const id = parseEntryId(c.req.param('id'));
    if (id === null) return fail(c, 404, 'not_found', 'Not found');
    const result = await recordEngagement(
      new Db(c.env.DB),
      user.id,
      id,
      body.kind,
      nowSeconds(clock),
    );
    if (!result) return fail(c, 404, 'not_found', 'Not found');
    return c.json<EngagementResponse>({ recorded: result.recorded });
  });

  app.post('/read-state', async (c) => {
    const body = await parseBody(c, readStateRequestSchema);
    if (body instanceof Response) return body;
    const { user } = c.get('session');
    // IDs that are not integers can match nothing; IDs that are not the caller's change nothing.
    const ids = body.entryIds.flatMap((raw) => parseEntryId(raw) ?? []);
    const { updated } =
      ids.length === 0
        ? { updated: 0 }
        : await setReadMany(new Db(c.env.DB), user.id, ids, body.isRead, nowSeconds(clock));
    return c.json<ReadStateResponse>({ updated });
  });

  // FR-RD-9: one UPDATE scoped to the caller, the view and `published_at <= before`, touching only
  // unread rows (spec 9.4). A folder or subscription that is not the caller's is "not found".
  app.post('/mark-all-read', async (c) => {
    const body = await parseBody(c, markAllReadRequestSchema);
    if (body instanceof Response) return body;
    const { user } = c.get('session');
    const db = new Db(c.env.DB);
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
    const { entryIds } = await markAllRead(
      db,
      user.id,
      body.view,
      id,
      fromIso(body.before),
      nowSeconds(clock),
      body.topic,
    );
    return c.json<MarkAllReadResponse>({
      updated: entryIds.length,
      entryIds: entryIds.length <= MARK_ALL_UNDO_MAX ? entryIds.map(String) : null,
    });
  });

  return app;
}

export function createCountsRoutes(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.get('/', async (c) => {
    const { counts } = await unreadCounts(new Db(c.env.DB), c.get('session').user.id);
    return c.json<Counts>(counts);
  });
  // TID-078: per-topic unread, a sibling so the sidebar's counts stay one cheap read.
  app.get('/topics', async (c) => {
    const { counts } = await unreadTopicCounts(new Db(c.env.DB), c.get('session').user.id);
    return c.json<TopicCounts>(counts);
  });
  // TID-079 (spec 8.10): the view's hidden and held count for the Show hidden switch, scanning at most
  // HIDDEN_COUNT_LIMIT rows of `ue_hidden`. The folder or subscription is resolved with the caller's user_id.
  app.get('/hidden', async (c) => {
    const { user } = c.get('session');
    const db = new Db(c.env.DB);
    const parsed = hiddenCountQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return fail(c, 400, 'validation_failed', 'Invalid request', parsed.error.issues);
    }
    const q = parsed.data;
    let id: string | number | undefined;
    if (q.view === 'folder') {
      if (!(await folderBelongsToUser(db, user.id, q.id ?? ''))) {
        return fail(c, 404, 'not_found', 'Not found');
      }
      id = q.id;
    } else if (q.view === 'feed') {
      const feedId = await feedIdForSubscription(db, user.id, q.id ?? '');
      if (feedId === null) return fail(c, 404, 'not_found', 'Not found');
      id = feedId;
    }
    return c.json<HiddenCountResponse>(
      await hiddenCount(db, user.id, { view: q.view, ...(id === undefined ? {} : { id }) }),
    );
  });
  return app;
}
