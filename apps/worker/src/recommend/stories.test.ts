import { describe, expect, it } from 'vitest';
import {
  STORY_CANDIDATES,
  STORY_MAX_MEMBERS,
  STORY_MEAN_MIN_COSINE,
  STORY_MIN_COSINE,
  STORY_WINDOW_S,
} from '@tidings/shared';
import {
  DEFAULT_STORY_PARAMS,
  groupBatch,
  prepareEntries,
  type StoryEntry,
  type StoryRow,
} from './stories';
import { DIMS, encodeEmbedding } from './vector';

// TID-086 AC3: the pure matching rule, on hand-made vectors. `at(deg)` is a unit vector at that angle in
// the plane of the first two axes, so the cosine of two entries is the cosine of the angle between them.
const at = (deg: number, axis = 1): string => {
  const raw = new Array<number>(DIMS).fill(0);
  const r = (deg * Math.PI) / 180;
  raw[0] = Math.cos(r);
  raw[axis] = Math.sin(r);
  return encodeEmbedding(raw);
};
const T0 = 1_800_000_000;

let nextId = 1;
const row = (over: Partial<StoryRow> & { vec: string }): StoryRow => ({
  id: nextId++,
  feedId: 1,
  storyId: null,
  fetchedAt: T0,
  ...over,
});
const pool = (rows: StoryRow[]): StoryEntry[] => prepareEntries(rows);
const labelsOf = (o: ReturnType<typeof groupBatch>) =>
  Object.fromEntries(o.labels.map((l) => [l.id, l.storyId]));

describe('the constants (placeholders until calibration)', () => {
  it('start at the ADR 0024 values', () => {
    expect(STORY_MIN_COSINE).toBe(0.85);
    expect(STORY_MEAN_MIN_COSINE).toBe(0.8);
    expect(STORY_WINDOW_S).toBe(48 * 3600);
    expect(STORY_CANDIDATES).toBe(500);
    expect(STORY_MAX_MEMBERS).toBe(10);
    expect(DEFAULT_STORY_PARAMS).toMatchObject({
      minCosine: 0.85,
      meanMinCosine: 0.8,
      maxMembers: 10,
      windowS: 172_800,
      candidates: 500,
    });
  });
});

describe('AC3: the matching rule', () => {
  it('two entries from different feeds above both thresholds join one story rooted at the earlier one', () => {
    const a = row({ feedId: 1, vec: at(0) });
    const b = row({ feedId: 2, vec: at(10) });
    const out = groupBatch(pool([a, b]), [b.id]);
    expect(out).toMatchObject({ joined: 1, newStories: 1, compared: 1 });
    expect(labelsOf(out)).toEqual({ [a.id]: a.id, [b.id]: a.id });
    expect(out.decisions[0]).toMatchObject({ outcome: 'joined', bestId: a.id, storyId: a.id });
  });

  it('below the best-match threshold the entry stays alone and writes nothing', () => {
    const a = row({ feedId: 1, vec: at(0) });
    const b = row({ feedId: 2, vec: at(40) }); // cos 0.77
    const out = groupBatch(pool([a, b]), [b.id]);
    expect(out.labels).toEqual([]);
    expect(out.decisions[0]).toMatchObject({ outcome: 'below_min' });
  });

  it('a third entry joins the existing story when it passes both thresholds against it', () => {
    const a = row({ feedId: 1, vec: at(0) });
    const b = row({ feedId: 2, vec: at(10), storyId: a.id });
    const root = { ...a, storyId: a.id };
    const c = row({ feedId: 3, vec: at(15) });
    const out = groupBatch(pool([root, b, c]), [c.id]);
    expect(labelsOf(out)).toEqual({ [c.id]: a.id });
    expect(out).toMatchObject({ joined: 1, newStories: 0 });
  });

  it('chaining: the best match passes the threshold but the mean over the story does not, so it stays alone', () => {
    // A at 0, B at 25 (cos A,B 0.906), C at 50: C is 0.906 from B but 0.643 from A, mean 0.775 < 0.80.
    const a = row({ feedId: 1, vec: at(0) });
    const b = row({ feedId: 2, vec: at(25) });
    const c = row({ feedId: 3, vec: at(50) });
    const first = groupBatch(pool([a, b]), [b.id]);
    expect(labelsOf(first)).toEqual({ [a.id]: a.id, [b.id]: a.id });
    const stored = [{ ...a, storyId: a.id }, { ...b, storyId: a.id }, c];
    const out = groupBatch(pool(stored), [c.id]);
    expect(out.labels).toEqual([]);
    expect(out.decisions[0]).toMatchObject({ outcome: 'below_mean', bestId: b.id });
    expect(out.decisions[0]?.bestCosine).toBeGreaterThanOrEqual(STORY_MIN_COSINE);
    expect(out.decisions[0]?.meanCosine).toBeLessThan(STORY_MEAN_MIN_COSINE);
  });

  it('an entry whose only close match is from its own feed stays alone', () => {
    const a = row({ feedId: 1, vec: at(0) });
    const b = row({ feedId: 1, vec: at(5) });
    const out = groupBatch(pool([a, b]), [b.id]);
    expect(out.labels).toEqual([]);
    expect(out.decisions[0]).toMatchObject({ outcome: 'no_candidates' });
  });

  it('candidates fetched more than 48 hours before the entry are not compared', () => {
    const old = row({ feedId: 1, vec: at(0), fetchedAt: T0 - STORY_WINDOW_S - 1 });
    const edge = row({ feedId: 2, vec: at(0), fetchedAt: T0 - STORY_WINDOW_S });
    const n = row({ feedId: 3, vec: at(5) });
    expect(groupBatch(pool([old, n]), [n.id]).labels).toEqual([]);
    // Exactly 48 hours old is still inside the window.
    expect(groupBatch(pool([edge, n]), [n.id]).joined).toBe(1);
  });

  it('a story with 10 members in the window takes no 11th, and an older member outside the window does not count', () => {
    const root = row({ feedId: 1, vec: at(0) });
    const members = Array.from({ length: 9 }, (_, i) =>
      row({ feedId: 2 + i, vec: at(i), storyId: root.id }),
    );
    const full = [{ ...root, storyId: root.id }, ...members];
    expect(full).toHaveLength(STORY_MAX_MEMBERS);
    const n = row({ feedId: 20, vec: at(3) });
    const out = groupBatch(pool([...full, n]), [n.id]);
    expect(out.labels).toEqual([]);
    expect(out.decisions[0]).toMatchObject({ outcome: 'story_full' });

    // With one member 3 days old (outside the window) the story has 9 in it, so there is room.
    const aged = full.map((r, i) => (i === 4 ? { ...r, fetchedAt: T0 - 3 * 86_400 } : r));
    expect(groupBatch(pool([...aged, n]), [n.id]).joined).toBe(1);
  });

  it('an entry close to two stories joins only the best match, and neither story changes', () => {
    const a = row({ feedId: 1, vec: at(0) });
    const a2 = row({ feedId: 2, vec: at(4), storyId: a.id });
    const x = row({ feedId: 3, vec: at(-30, 2) });
    const x2 = row({ feedId: 4, vec: at(-28, 2), storyId: x.id });
    const n = row({ feedId: 5, vec: at(2) }); // right next to story A
    const stored = [{ ...a, storyId: a.id }, a2, { ...x, storyId: x.id }, x2];
    const out = groupBatch(pool([...stored, n]), [n.id]);
    expect(labelsOf(out)).toEqual({ [n.id]: a.id });
    expect(out.labels.some((l) => l.id === x.id || l.id === x2.id)).toBe(false);
  });

  it('two entries of one chunk that match each other end up in one story', () => {
    const a = row({ feedId: 1, vec: at(0) });
    const b = row({ feedId: 2, vec: at(6) });
    const c = row({ feedId: 3, vec: at(12) });
    const out = groupBatch(pool([a, b, c]), [c.id, a.id, b.id]);
    // In ascending ID order: a has no cross-feed candidate it matches first only if b exists: all three are
    // in the pool, so a joins b's... the rule is symmetric, so what matters is that all share one label.
    const labelled = labelsOf(out);
    const stories = new Set(Object.values(labelled));
    expect(Object.keys(labelled).map(Number).sort()).toEqual([a.id, b.id, c.id]);
    expect(stories.size).toBe(1);
  });

  it('a label, once set, is never changed, and running the same chunk twice changes nothing', () => {
    const a = row({ feedId: 1, vec: at(0) });
    const b = row({ feedId: 2, vec: at(6) });
    const first = groupBatch(pool([a, b]), [b.id]);
    const applied = [a, b].map((r) => ({ ...r, storyId: labelsOf(first)[r.id] ?? null }));
    const again = groupBatch(pool(applied), [a.id, b.id]);
    expect(again.labels).toEqual([]);
    expect(again.decisions.map((d) => d.outcome)).toEqual(['already_labelled', 'already_labelled']);
    // An entry already in another story is not moved even when a closer match appears.
    const other = row({ feedId: 3, vec: at(1) });
    const moved = groupBatch(pool([...applied, other]), [b.id]);
    expect(moved.labels).toEqual([]);
  });

  it('ids of the batch that are not in the pool, and rows with a bad vector, are ignored', () => {
    const a = row({ feedId: 1, vec: at(0) });
    const bad = row({ feedId: 2, vec: 'not-a-vector' });
    expect(prepareEntries([a, bad])).toHaveLength(1);
    expect(groupBatch(pool([a, bad]), [999, bad.id])).toMatchObject({ joined: 0, labels: [] });
  });

  it('the thresholds are parameters, so a replay can try others', () => {
    const a = row({ feedId: 1, vec: at(0) });
    const b = row({ feedId: 2, vec: at(40) }); // cos 0.77
    expect(groupBatch(pool([a, b]), [b.id]).joined).toBe(0);
    const loose = { ...DEFAULT_STORY_PARAMS, minCosine: 0.7, meanMinCosine: 0.7 };
    expect(groupBatch(pool([a, b]), [b.id], loose).joined).toBe(1);
  });
});
