import { encodeGroupedCursor } from '../../src/db';
import { addEntry, run, NOW, type EntrySeed, type FeedKey } from './story-harness';

export * from './story-harness';

/** A developing-story ID that is not the ID of any entry. */
export const EVENT = 800_001;

/** Labels the entries with developing story `id` and writes its `news_events` row as the group step would. */
export async function putInEvent(
  id: number,
  ids: readonly number[],
  opts: { heading?: string } = {},
): Promise<void> {
  for (const e of ids) await run('UPDATE entries SET event_id = ? WHERE id = ?', id, e);
  await run(
    `INSERT OR REPLACE INTO news_events (id, heading, heading_src, members, feed_ids, first_at, last_at)
     SELECT ?, ?, ?, COUNT(*), (SELECT json_group_array(f) FROM (SELECT DISTINCT feed_id AS f FROM entries WHERE event_id = ?)),
            MIN(fetched_at), MAX(fetched_at) FROM entries WHERE event_id = ?`,
    id,
    opts.heading ?? null,
    opts.heading ? 1 : 0,
    id,
    id,
  );
}

export const FEED_CYCLE: FeedKey[] = ['world', 'aus', 'f1', 'oz', 'other', 'tech'];

/**
 * A developing story of `n` articles across `feeds` feeds, one a minute apart starting `age` seconds old
 * (newest first in the returned list).
 */
export async function story(
  id: number,
  n: number,
  opts: { feeds?: number; age?: number; heading?: string; seed?: Partial<EntrySeed> } = {},
): Promise<number[]> {
  const feeds = opts.feeds ?? 4;
  const ids: number[] = [];
  for (let i = 0; i < n; i++) {
    ids.push(
      await addEntry({
        feed: FEED_CYCLE[i % feeds] as FeedKey,
        title: `Story ${id} report ${i + 1}`,
        age: (opts.age ?? 3600) + i * 60,
        ...opts.seed,
      }),
    );
  }
  await putInEvent(id, ids, opts.heading === undefined ? {} : { heading: opts.heading });
  return ids;
}

export const groupedCursor = (extra: { x?: number[]; k?: number[] }) =>
  encodeGroupedCursor({ p: NOW, i: 1_000_000, a: NOW, ...extra });
