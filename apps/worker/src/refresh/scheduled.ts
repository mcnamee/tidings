/**
 * `scheduled()` handler for the refresh dispatcher cron. Kept out of `src/index.ts` so that file
 * only wires it in.
 */
import type { Env } from '../../env';
import { Db, sql } from '../db';
import { FetchConfigError, resolveFetchPolicy } from '../fetch';
import { runMaintenance } from '../maintenance';
import type { Recommender } from '../recommend/entrypoint';
import { EMBED_MAX_TRIES } from '../recommend/embed';
import { chunkIds } from '../recommend/group';
import { GROUP_CHUNK } from '@tidings/shared';
import { tagTrigger } from '../recommend/tag';
import { runDispatcher, type DispatcherDeps } from './dispatcher';
import type { FeedRefresher } from './entrypoint';
import type { ImageEnricher } from '../images/entrypoint';

/** Cron `17 * * * *` is the maintenance job (TID-021); everything else dispatches refreshes. */
export const MAINTENANCE_CRON = '17 * * * *';

/** The Workers AI steps (TID-067, TID-077). Tests pass fakes; production calls `ctx.exports.Recommender`. */
export type RecommenderSteps = Pick<Recommender, 'embedPending' | 'buildProfiles' | 'tagPending'> &
  Partial<Pick<Recommender, 'groupEntries' | 'headEvents'>>;

/** The image step (TID-071). Tests pass a fake; production calls `ctx.exports.ImageEnricher`. */
export type ImageSteps = Pick<ImageEnricher, 'enrichPending'>;

export async function handleScheduled(
  controller: ScheduledController,
  env: Env,
  ctx: ExecutionContext,
  overrides: Partial<DispatcherDeps> = {},
  recommender?: RecommenderSteps,
  imageSteps?: ImageSteps,
): Promise<void> {
  // TID-010 AC6: refuse to run when ALLOW_FETCH_HOSTS is set outside local development.
  try {
    resolveFetchPolicy(env);
  } catch (err) {
    if (!(err instanceof FetchConfigError)) throw err;
    console.error(`configuration error: ${err.message}`);
    return;
  }
  const steps =
    recommender ??
    (ctx.exports as unknown as { Recommender?: RecommenderSteps } | undefined)?.Recommender;
  if (controller.cron === MAINTENANCE_CRON) {
    await runMaintenance({ db: new Db(env.DB), clock: () => Date.now() });
    // TID-067: rebuild the interest profiles in their own invocation (own CPU budget). A failure
    // there is logged inside and never fails the maintenance run.
    await steps?.buildProfiles().catch(() => null);
    return;
  }

  const exportsWithRefresher = ctx.exports as unknown as { FeedRefresher: FeedRefresher };
  const db = new Db(env.DB);
  const summary = await runDispatcher({
    db,
    clock: () => Date.now(),
    random: () => Math.random(),
    refresh: (job) => exportsWithRefresher.FeedRefresher.refresh(job),
    ...overrides,
  });
  console.log(JSON.stringify({ event: 'refresh_dispatch', cron: controller.cron, ...summary }));

  // TID-067: embed queued entries in their own invocation, and only when there is something to do
  // and Workers AI is bound (one indexed read otherwise). Never affects the refresh above.
  if (env.AI) {
    try {
      const pending = await db.first<{ one: number }>(
        sql('SELECT 1 AS one FROM embed_queue WHERE tries < ? LIMIT 1', EMBED_MAX_TRIES),
      );
      const embedded = pending ? await steps?.embedPending() : null;
      // TID-086: group what was just embedded, in the same tick, one call (own invocation) per chunk of
      // GROUP_CHUNK, awaited in turn so a later chunk sees the earlier one's labels. Nothing stored means
      // no call. A failed chunk is logged inside and its entries stay plain rows; the loop carries on.
      if (embedded && embedded.embedded > 0) {
        let labelled = false;
        for (const chunk of chunkIds(embedded.ids ?? [])) {
          try {
            const g = await steps?.groupEntries?.(chunk);
            if (g && g.joined + g.eventJoined + g.eventAbsorbed > 0) labelled = true;
          } catch {
            console.warn(JSON.stringify({ level: 'warn', event: 'story_group_dispatch_failed' }));
          }
        }
        // TID-089: headings only when this tick labelled something (no query otherwise).
        if (labelled) {
          try {
            await steps?.headEvents?.();
          } catch {
            console.warn(JSON.stringify({ level: 'warn', event: 'story_heading_dispatch_failed' }));
          }
        }
      }
    } catch {
      console.warn(JSON.stringify({ level: 'warn', event: 'embed_dispatch_failed' }));
    }
  }
  // TID-089: the one-time developing-story backfill, only when an operator has enabled it (see
  // scripts/backfill-events.sql). One chunk a tick; one primary-key read when it is not enabled.
  if (env.AI) {
    try {
      await backfillEvents(db, steps, controller.scheduledTime);
    } catch {
      console.warn(JSON.stringify({ level: 'warn', event: 'events_backfill_failed' }));
    }
  }
  // TID-071: fetch preview images for queued entries in their own invocation, only when the queue
  // has a row (one primary-key read otherwise). Never affects the refresh above.
  try {
    const pending = await db.first<{ one: number }>(
      sql('SELECT 1 AS one FROM image_queue LIMIT 1'),
    );
    if (pending) {
      const images =
        imageSteps ??
        (ctx.exports as unknown as { ImageEnricher?: ImageSteps } | undefined)?.ImageEnricher;
      await images?.enrichPending();
    }
  } catch {
    console.warn(JSON.stringify({ level: 'warn', event: 'image_dispatch_failed' }));
  }
  // TID-077, TID-087: tag recent untagged entries in their own invocation. It runs at minute 41 of each
  // UTC hour (the sweep), every minute while the last run left a backlog, and as a prompt run once the
  // oldest untagged article is 2 minutes old and 20 are waiting or it has waited 10 minutes (the gate:
  // two small reads). Never affects the refresh above. Last, because a run with a backlog can take a while.
  if (env.AI) {
    try {
      const trigger = await tagTrigger(db, controller.scheduledTime);
      if (trigger) await steps?.tagPending(trigger);
    } catch {
      console.warn(JSON.stringify({ level: 'warn', event: 'tag_dispatch_failed' }));
    }
  }
}

export const BACKFILL_KEY = 'events:backfill';
export const BACKFILL_END_KEY = 'events:backfill_end';

/**
 * Labels the next `GROUP_CHUNK` embedded entries (by ID, which is fetch order) with developing stories
 * only, and moves the cursor. The end was fixed when the backfill was enabled; newer entries are grouped by
 * the normal step. Removes both rows when done, so it never runs again on its own.
 */
export async function backfillEvents(
  db: Db,
  steps: RecommenderSteps | undefined,
  now: number,
): Promise<number> {
  const marker = await db.first<{ count: number }>(
    sql('SELECT count FROM rate_limits WHERE key = ?', BACKFILL_KEY),
  );
  if (!marker || !steps?.groupEntries) return 0;
  const end = await db.first<{ count: number }>(
    sql('SELECT count FROM rate_limits WHERE key = ?', BACKFILL_END_KEY),
  );
  const next = end
    ? await db.all<{ entry_id: number }>(
        sql(
          'SELECT entry_id FROM entry_embeddings WHERE entry_id > ? AND entry_id <= ? ORDER BY entry_id LIMIT ?',
          marker.count,
          end.count,
          GROUP_CHUNK,
        ),
      )
    : null;
  const ids = next?.rows.map((r) => r.entry_id) ?? [];
  if (ids.length > 0) await steps.groupEntries(ids, { eventsOnly: true });
  const last = ids[ids.length - 1];
  const done = last === undefined || ids.length < GROUP_CHUNK || last >= (end?.count ?? 0);
  await db.batch(
    done
      ? [sql('DELETE FROM rate_limits WHERE key IN (?, ?)', BACKFILL_KEY, BACKFILL_END_KEY)]
      : [
          // `window_start` is refreshed so the hourly maintenance purge of old counters leaves them.
          sql(
            'UPDATE rate_limits SET count = ?, window_start = ? WHERE key = ?',
            last,
            Math.floor(now / 1000),
            BACKFILL_KEY,
          ),
          sql(
            'UPDATE rate_limits SET window_start = ? WHERE key = ?',
            Math.floor(now / 1000),
            BACKFILL_END_KEY,
          ),
        ],
  );
  if (done) console.log(JSON.stringify({ event: 'events_backfill_done' }));
  return ids.length;
}
