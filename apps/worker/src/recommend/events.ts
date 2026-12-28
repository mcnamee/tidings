/**
 * The developing-story rule (TID-089, ADR 0026 section 2). PURE: no I/O, no clock (the caller passes
 * `now`), so the same function runs in the group step, in the unit tests and in the calibration replay. Its
 * only imports are the shared constants and the vector types.
 *
 * For each new entry of a batch, in ascending ID order:
 *  1. story first: if it is in a story and a member of that story has a developing story, it takes that one;
 *  2. centroid join: the developing story (with members in the pool) whose centroid, the normalised mean of
 *     its members' vectors, is closest, if at least `centroidCosine`;
 *  3. seed: else its best cross-feed match with no developing story, if at least `seedCosine`, and both
 *     start a new one.
 * After the chunk, each touched story absorbs (once) the unlabelled pool entries fetched within `absorbS`
 * whose cosine with its updated centroid is at least `centroidCosine`. A label once set is never changed and
 * two developing stories are never merged. The other reports of an entry's story follow it (a story is not
 * split between the Breaking News section and the list).
 */
import { EVENT_ABSORB_S, EVENT_CENTROID_COSINE, EVENT_SEED_COSINE } from '@tidings/shared/events';
import { STORY_WINDOW_S } from '@tidings/shared/stories';
import { DIMS, cosineQuantised } from './vector.ts';
import type { StoryEntry } from './stories.ts';

/** A local copy of the dimension, so the hot loops don't go through the module binding. */
const N: number = DIMS;

export interface EventParams {
  centroidCosine: number;
  seedCosine: number;
  absorbS: number;
  /** Seconds before the newest batch entry that a pool entry may have been fetched. */
  windowS: number;
}

export const DEFAULT_EVENT_PARAMS: EventParams = {
  centroidCosine: EVENT_CENTROID_COSINE,
  seedCosine: EVENT_SEED_COSINE,
  absorbS: EVENT_ABSORB_S,
  windowS: STORY_WINDOW_S,
};

/** A pool entry: the story entry (with its story label after this call) and its developing story. */
export interface EventEntry extends StoryEntry {
  eventId: number | null;
}

export interface EventLabel {
  id: number;
  eventId: number;
}

export interface TouchedEvent {
  id: number;
  isNew: boolean;
  /** Entries labelled by this call. */
  added: number;
  feedIds: number[];
  firstAt: number;
  lastAt: number;
}

export interface EventOutcome {
  labels: EventLabel[];
  touched: TouchedEvent[];
  joined: number;
  seeded: number;
  absorbed: number;
}

interface Centroid {
  id: number;
  sum: Float64Array;
  norm: number;
  members: number;
}

function addTo(c: Centroid, e: EventEntry): void {
  const q = e.vec.q;
  const k = 1 / e.vec.norm;
  let sq = 0;
  for (let i = 0; i < N; i++) {
    const v = (c.sum[i] as number) + (q[i] as number) * k;
    c.sum[i] = v;
    sq += v * v;
  }
  c.norm = Math.sqrt(sq);
  c.members += 1;
}

function toCentroid(c: Centroid, e: EventEntry): number {
  const q = e.vec.q;
  const s = c.sum;
  let dot = 0;
  for (let i = 0; i < N; i++) dot += (s[i] as number) * (q[i] as number);
  return c.norm === 0 ? 0 : dot / (c.norm * e.vec.norm);
}

/**
 * Labels the entries of `batchIds` against `pool`. `nextId` is the first free developing-story ID (new ones
 * are numbered from it). `now` is in epoch seconds (the absorb window). The pool is not changed.
 */
export function groupEvents(
  pool: readonly EventEntry[],
  batchIds: readonly number[],
  nextId: number,
  now: number,
  params: EventParams = DEFAULT_EVENT_PARAMS,
): EventOutcome {
  const out: EventOutcome = { labels: [], touched: [], joined: 0, seeded: 0, absorbed: 0 };
  const byId = new Map(pool.map((e) => [e.id, e]));
  const ids = [...new Set(batchIds)].filter((id) => byId.has(id)).sort((a, b) => a - b);
  if (ids.length === 0) return out;

  const floor =
    Math.max(...ids.map((id) => (byId.get(id) as EventEntry).fetchedAt)) - params.windowS;
  const live = pool.filter((e) => e.fetchedAt >= floor || ids.includes(e.id));

  const label = new Map<number, number | null>();
  const centroids = new Map<number, Centroid>();
  const stories = new Map<number, EventEntry[]>();
  const centroid = (id: number): Centroid => {
    let c = centroids.get(id);
    if (!c) {
      c = { id, sum: new Float64Array(DIMS), norm: 0, members: 0 };
      centroids.set(id, c);
    }
    return c;
  };
  for (const e of live) {
    label.set(e.id, e.eventId);
    if (e.eventId !== null) addTo(centroid(e.eventId), e);
    if (e.storyId !== null) {
      const list = stories.get(e.storyId);
      if (list) list.push(e);
      else stories.set(e.storyId, [e]);
    }
  }

  const touched = new Map<number, TouchedEvent>();
  let free = nextId;
  const assign = (e: EventEntry, eventId: number, isNew = false) => {
    label.set(e.id, eventId);
    addTo(centroid(eventId), e);
    out.labels.push({ id: e.id, eventId });
    let t = touched.get(eventId);
    if (!t) {
      t = { id: eventId, isNew, added: 0, feedIds: [], firstAt: e.fetchedAt, lastAt: e.fetchedAt };
      touched.set(eventId, t);
    }
    t.added += 1;
    if (!t.feedIds.includes(e.feedId)) t.feedIds.push(e.feedId);
    t.firstAt = Math.min(t.firstAt, e.fetchedAt);
    t.lastAt = Math.max(t.lastAt, e.fetchedAt);
  };
  /** The other reports of `e`'s story that have no developing story follow it. */
  const assignStory = (e: EventEntry, eventId: number) => {
    if (e.storyId === null) return;
    for (const mate of stories.get(e.storyId) ?? []) {
      if (mate.id !== e.id && label.get(mate.id) === null) assign(mate, eventId);
    }
  };

  for (const id of ids) {
    const n = byId.get(id) as EventEntry;
    if (label.get(id) !== null) continue;

    // 1. Story first.
    if (n.storyId !== null) {
      const mate = (stories.get(n.storyId) ?? []).find(
        (m) => m.id !== n.id && label.get(m.id) !== null,
      );
      if (mate) {
        const eventId = label.get(mate.id) as number;
        assign(n, eventId);
        assignStory(n, eventId);
        out.joined += 1;
        continue;
      }
    }

    // 2. Centroid join (the closest developing story, if close enough).
    let best: Centroid | null = null;
    let bestCos = -Infinity;
    for (const c of centroids.values()) {
      const cos = toCentroid(c, n);
      if (cos > bestCos) {
        best = c;
        bestCos = cos;
      }
    }
    if (best && bestCos >= params.centroidCosine) {
      assign(n, best.id);
      assignStory(n, best.id);
      out.joined += 1;
      continue;
    }

    // 3. Seed with the best cross-feed entry that has no developing story.
    let other: EventEntry | null = null;
    let otherCos = -Infinity;
    for (const c of live) {
      if (c.id === n.id || c.feedId === n.feedId || label.get(c.id) !== null) continue;
      const cos = cosineQuantised(n.vec, c.vec);
      if (cos > otherCos || (cos === otherCos && other !== null && c.id > other.id)) {
        other = c;
        otherCos = cos;
      }
    }
    if (other && otherCos >= params.seedCosine) {
      const eventId = free++;
      assign(other, eventId, true);
      assign(n, eventId);
      assignStory(other, eventId);
      assignStory(n, eventId);
      out.seeded += 1;
      out.joined += 1;
    }
  }

  // 4. Absorb, once per touched story, with its centroid as it is now (absorbed entries don't cascade).
  const open = live.filter((e) => label.get(e.id) === null && e.fetchedAt >= now - params.absorbS);
  const targets = [...touched.keys()].map((id) => centroids.get(id) as Centroid);
  if (targets.length > 0) {
    const snapshot = targets.map((c) => ({
      id: c.id,
      sum: c.sum.slice(),
      norm: c.norm,
      members: 0,
    }));
    for (const e of open) {
      let into: number | null = null;
      let top = -Infinity;
      for (const c of snapshot) {
        const cos = toCentroid(c, e);
        if (cos >= params.centroidCosine && cos > top) {
          into = c.id;
          top = cos;
        }
      }
      if (into !== null && label.get(e.id) === null) {
        assign(e, into);
        out.absorbed += 1;
      }
    }
  }

  out.touched = [...touched.values()];
  return out;
}
