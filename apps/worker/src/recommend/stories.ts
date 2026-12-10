/**
 * The story matching rule (TID-086, ADR 0024 section 2, spec 7.7). PURE: no I/O, no clock, no Worker
 * runtime, so the same function runs in the group step, in the unit tests, and over a JSON export in
 * `apps/worker/scripts/replay-stories.mjs` (the calibration replay, backlog AC5). Keep it that way: the only
 * imports are the shared constants and the vector helpers, both of which are plain TypeScript.
 *
 * Rule, for each new entry N of a batch in ascending ID order:
 *  1. candidates are the pool's entries other than N, from other feeds, fetched within the window before N;
 *  2. M is the candidate with the highest cosine; below `minCosine`, N stays alone;
 *  3. the story S is M's story, or a new one rooted at M;
 *  4. the mean cosine of N with S's members in the window must reach `meanMinCosine`;
 *  5. a story with `maxMembers` members in the window takes no more;
 *  6. stories are never merged and a label, once set, is never changed.
 */
import {
  STORY_CANDIDATES,
  STORY_MAX_MEMBERS,
  STORY_MEAN_MIN_COSINE,
  STORY_MIN_COSINE,
  STORY_WINDOW_S,
} from '@tidings/shared/stories';
import { cosineQuantised, decodeQuantised, type QuantisedVector } from './vector.ts';

export interface StoryParams {
  /** Best-match cosine needed to join. */
  minCosine: number;
  /** Mean cosine with the story's members needed to join. */
  meanMinCosine: number;
  /** A story with this many members in the window takes no more. */
  maxMembers: number;
  /** Seconds before an entry's `fetched_at` that a candidate may have been fetched. */
  windowS: number;
  /** How many of the newest embedded entries the caller reads as the pool (the replay applies it too). */
  candidates: number;
}

export const DEFAULT_STORY_PARAMS: StoryParams = {
  minCosine: STORY_MIN_COSINE,
  meanMinCosine: STORY_MEAN_MIN_COSINE,
  maxMembers: STORY_MAX_MEMBERS,
  windowS: STORY_WINDOW_S,
  candidates: STORY_CANDIDATES,
};

/** An embedded entry as the group step reads it from D1 (and as a replay export gives it). */
export interface StoryRow {
  id: number;
  feedId: number;
  /** The entry's label; null when it is in no story. */
  storyId: number | null;
  fetchedAt: number;
  /** The stored embedding text (520 base64 characters). */
  vec: string;
}

/** A {@link StoryRow} with its vector decoded once. */
export interface StoryEntry {
  id: number;
  feedId: number;
  storyId: number | null;
  fetchedAt: number;
  vec: QuantisedVector;
}

/** Decodes the rows' vectors. A row whose embedding is not valid is left out (it can match nothing). */
export function prepareEntries(rows: readonly StoryRow[]): StoryEntry[] {
  const out: StoryEntry[] = [];
  for (const r of rows) {
    const vec = decodeQuantised(r.vec);
    if (vec) {
      out.push({ id: r.id, feedId: r.feedId, storyId: r.storyId, fetchedAt: r.fetchedAt, vec });
    }
  }
  return out;
}

export type StoryOutcomeKind =
  'joined' | 'already_labelled' | 'no_candidates' | 'below_min' | 'below_mean' | 'story_full';

/** What happened to one entry of the batch (for the replay and the tests; never logged with text). */
export interface StoryDecision {
  id: number;
  outcome: StoryOutcomeKind;
  /** The best match, when there was one. */
  bestId: number | null;
  bestCosine: number | null;
  /** The mean cosine with the story's members, when it was computed. */
  meanCosine: number | null;
  /** The story joined, for `joined`. */
  storyId: number | null;
}

export interface StoryLabel {
  id: number;
  storyId: number;
}

export interface StoryOutcome {
  /** Every label to write: the joined entries, and the root of each new story. Each entry at most once. */
  labels: StoryLabel[];
  /** Batch entries that were put in a story. */
  joined: number;
  /** Stories that did not exist before this call. */
  newStories: number;
  /** Cosines computed against candidates (a cost measure). */
  compared: number;
  decisions: StoryDecision[];
}

/**
 * Labels the entries of `batchIds` against `pool` (the batch's own entries and the recent embedded
 * entries). The pool is not changed; later entries of the batch see the labels given to earlier ones.
 * Ids of the batch that are not in the pool are ignored.
 */
export function groupBatch(
  pool: readonly StoryEntry[],
  batchIds: readonly number[],
  params: StoryParams = DEFAULT_STORY_PARAMS,
): StoryOutcome {
  const byId = new Map<number, StoryEntry>();
  const label = new Map<number, number | null>();
  const members = new Map<number, number[]>();
  for (const e of pool) {
    byId.set(e.id, e);
    label.set(e.id, e.storyId);
    if (e.storyId !== null) {
      const list = members.get(e.storyId);
      if (list) list.push(e.id);
      else members.set(e.storyId, [e.id]);
    }
  }

  const out: StoryOutcome = { labels: [], joined: 0, newStories: 0, compared: 0, decisions: [] };
  const decide = (
    id: number,
    outcome: StoryOutcomeKind,
    extra: Partial<Omit<StoryDecision, 'id' | 'outcome'>> = {},
  ) =>
    out.decisions.push({
      id,
      outcome,
      bestId: null,
      bestCosine: null,
      meanCosine: null,
      storyId: null,
      ...extra,
    });

  const ids = [...new Set(batchIds)].sort((a, b) => a - b);
  for (const id of ids) {
    const n = byId.get(id);
    if (!n) continue;
    // A label, once set, is never changed (so a repeated or overlapping run changes nothing).
    if (label.get(id) !== null) {
      decide(id, 'already_labelled', { storyId: label.get(id) ?? null });
      continue;
    }
    const floor = n.fetchedAt - params.windowS;

    // 1 and 2: the best cross-feed candidate in the window.
    let best: StoryEntry | null = null;
    let bestCos = -Infinity;
    for (const c of pool) {
      if (c.id === n.id || c.feedId === n.feedId || c.fetchedAt < floor) continue;
      const cos = cosineQuantised(n.vec, c.vec);
      out.compared += 1;
      if (cos > bestCos || (cos === bestCos && best !== null && c.id > best.id)) {
        best = c;
        bestCos = cos;
      }
    }
    if (best === null) {
      decide(id, 'no_candidates');
      continue;
    }
    if (bestCos < params.minCosine) {
      decide(id, 'below_min', { bestId: best.id, bestCosine: bestCos });
      continue;
    }

    // 3: the story is the best match's, or a new one rooted at it.
    const existing = label.get(best.id) ?? null;
    const storyId = existing ?? best.id;
    const memberIds = (members.get(storyId) ?? []).filter((m) => {
      const e = byId.get(m);
      return e !== undefined && e.id !== n.id && e.fetchedAt >= floor;
    });
    if (!memberIds.includes(best.id)) memberIds.push(best.id);

    // 5 (checked before the guard: it needs no cosines).
    if (memberIds.length >= params.maxMembers) {
      decide(id, 'story_full', { bestId: best.id, bestCosine: bestCos, storyId });
      continue;
    }
    // 4: the mean-similarity guard, over the same pass of cosines.
    let sum = 0;
    for (const m of memberIds) {
      sum += m === best.id ? bestCos : cosineQuantised(n.vec, (byId.get(m) as StoryEntry).vec);
    }
    const mean = sum / memberIds.length;
    if (mean < params.meanMinCosine) {
      decide(id, 'below_mean', {
        bestId: best.id,
        bestCosine: bestCos,
        meanCosine: mean,
        storyId,
      });
      continue;
    }

    // Join. A new story also labels its root.
    if (existing === null) {
      label.set(best.id, storyId);
      members.set(storyId, [...(members.get(storyId) ?? []), best.id]);
      out.labels.push({ id: best.id, storyId });
      out.newStories += 1;
    }
    label.set(n.id, storyId);
    (members.get(storyId) as number[]).push(n.id);
    out.labels.push({ id: n.id, storyId });
    out.joined += 1;
    decide(id, 'joined', {
      bestId: best.id,
      bestCosine: bestCos,
      meanCosine: mean,
      storyId,
    });
  }
  return out;
}
