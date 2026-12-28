import { describe, expect, it } from 'vitest';
import { DEFAULT_EVENT_PARAMS, groupEvents, type EventEntry } from './events';
import { prepareEntries } from './stories';
import { DIMS, encodeEmbedding } from './vector';

// TID-089 AC2: the developing-story rule on hand-made vectors.
const NOW = 1_800_000_000;
const angle = (deg: number, axis = 1) => {
  const raw = new Array<number>(DIMS).fill(0);
  raw[0] = Math.cos((deg * Math.PI) / 180);
  raw[axis] = Math.sin((deg * Math.PI) / 180);
  return raw;
};
const orthogonal = (axis: number) => {
  const raw = new Array<number>(DIMS).fill(0);
  raw[axis] = 1;
  return raw;
};

interface Seed {
  id: number;
  feed: number;
  vec: number[];
  event?: number | null;
  story?: number | null;
  age?: number;
}
function pool(seeds: Seed[]): EventEntry[] {
  return prepareEntries(
    seeds.map((s) => ({
      id: s.id,
      feedId: s.feed,
      storyId: s.story ?? null,
      fetchedAt: NOW - (s.age ?? 60),
      vec: encodeEmbedding(s.vec),
    })),
  ).map((e) => ({ ...e, eventId: seeds.find((s) => s.id === e.id)?.event ?? null }));
}
const run = (seeds: Seed[], batch: number[], next = 100) =>
  groupEvents(pool(seeds), batch, next, NOW);
const labelOf = (o: ReturnType<typeof run>, id: number) =>
  o.labels.find((l) => l.id === id)?.eventId;

describe('the developing-story rule', () => {
  it('story first: takes a story mate’s developing story whatever its centroid cosine', () => {
    const out = run(
      [
        { id: 1, feed: 1, vec: angle(0), event: 7, story: 1 },
        { id: 2, feed: 2, vec: orthogonal(9), story: 1 },
      ],
      [2],
    );
    expect(labelOf(out, 2)).toBe(7);
  });

  it('joins by centroid at or above the threshold, same feed included, and not just under it', () => {
    const base = [
      { id: 1, feed: 1, vec: angle(0), event: 7 },
      { id: 2, feed: 1, vec: angle(0), event: 7 },
    ];
    expect(labelOf(run([...base, { id: 3, feed: 1, vec: angle(39) }], [3]), 3)).toBe(7);
    expect(run([...base, { id: 3, feed: 1, vec: angle(42) }], [3]).labels).toEqual([]);
    expect(DEFAULT_EVENT_PARAMS.centroidCosine).toBeGreaterThan(Math.cos((42 * Math.PI) / 180));
  });

  it('joins the higher of two centroids and changes neither otherwise', () => {
    const out = run(
      [
        { id: 1, feed: 1, vec: angle(0), event: 7 },
        { id: 2, feed: 2, vec: angle(60), event: 8 },
        { id: 3, feed: 3, vec: angle(25) },
      ],
      [3],
    );
    expect(out.labels).toEqual([{ id: 3, eventId: 7 }]);
    expect(out.touched.map((t) => t.id)).toEqual([7]);
  });

  it('seeds with the best cross-feed unassigned match; a same-feed match never seeds', () => {
    const out = run(
      [
        { id: 1, feed: 1, vec: angle(5) },
        { id: 2, feed: 1, vec: angle(0) },
        { id: 3, feed: 2, vec: angle(0) },
      ],
      [3],
      41,
    );
    expect(out.labels.map((l) => [l.id, l.eventId])).toEqual(
      expect.arrayContaining([
        [2, 41],
        [3, 41],
      ]),
    );
    expect(out.seeded).toBe(1);
    expect(out.touched[0]).toMatchObject({ id: 41, isNew: true });
    const same = run(
      [
        { id: 1, feed: 1, vec: angle(0) },
        { id: 2, feed: 1, vec: angle(0) },
      ],
      [2],
    );
    expect(same.labels).toEqual([]);
  });

  it('absorbs recent unassigned entries once, not ones fetched more than 24 hours ago', () => {
    const out = run(
      [
        { id: 1, feed: 3, vec: angle(30), age: 7200 },
        { id: 2, feed: 3, vec: angle(5), age: 25 * 3600 },
        { id: 10, feed: 1, vec: angle(0) },
        { id: 11, feed: 2, vec: angle(0) },
      ],
      [10, 11],
      50,
    );
    expect(labelOf(out, 1)).toBe(50);
    expect(labelOf(out, 2)).toBeUndefined();
    expect(out.absorbed).toBe(1);
  });

  it('does not chain: close to a member but not to the centroid stays out', () => {
    const out = run(
      [
        { id: 1, feed: 1, vec: angle(0), event: 7 },
        { id: 2, feed: 2, vec: angle(30), event: 7 },
        { id: 3, feed: 3, vec: angle(60) },
      ],
      [3],
    );
    expect(out.labels).toEqual([]);
  });

  it('never changes a label or merges two, and a second run of the same chunk changes nothing', () => {
    const seeds: Seed[] = [
      { id: 1, feed: 1, vec: angle(0), event: 7 },
      { id: 2, feed: 2, vec: angle(10), event: 8 },
      { id: 3, feed: 3, vec: angle(5) },
    ];
    const first = run(seeds, [1, 2, 3]);
    expect(first.labels).toHaveLength(1);
    const after = seeds.map((s) => ({
      ...s,
      event: first.labels.find((l) => l.id === s.id)?.eventId ?? s.event ?? null,
    }));
    expect(run(after, [1, 2, 3]).labels).toEqual([]);
  });

  it('pool entries older than 48 hours are not considered', () => {
    const out = run(
      [
        { id: 1, feed: 1, vec: angle(0), age: 49 * 3600 },
        { id: 2, feed: 2, vec: angle(0) },
      ],
      [2],
    );
    expect(out.labels).toEqual([]);
  });

  it('the rest of a story follows the entry that was labelled', () => {
    const out = run(
      [
        { id: 1, feed: 1, vec: angle(0), event: 7 },
        { id: 2, feed: 2, vec: orthogonal(9), story: 2 },
        { id: 3, feed: 3, vec: angle(1), story: 2 },
      ],
      [3],
    );
    expect(labelOf(out, 2)).toBe(7);
    expect(labelOf(out, 3)).toBe(7);
  });
});
