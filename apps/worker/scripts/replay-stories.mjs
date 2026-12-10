// Story grouping calibration replay (TID-086 AC5, ADR 0024 section 6). Offline: reads a JSON export, never
// touches D1 or production. It runs the SAME pure matching rule the group step runs (src/recommend/stories.ts)
// over the export in fetch order and prints the candidate pairs with their cosines and the stories that result,
// so the thresholds in packages/shared/src/stories.ts can be chosen from real data.
//
// Input: a JSON array of { id, feed_id, fetched_at, title, vec }, where vec is the stored embedding text
// (base64, 520 characters) exactly as `entry_embeddings.vec` holds it, and fetched_at is epoch seconds.
//
// Usage (Node 22.18 or later runs the TypeScript sources directly):
//   node apps/worker/scripts/replay-stories.mjs export.json [options]
//
// Options (defaults are the constants in packages/shared/src/stories.ts):
//   --min <cos>         best-match cosine needed to join               (default 0.85)
//   --mean <cos>        mean cosine with the story's members needed    (default 0.80)
//   --max-members <n>   members per story in the window                (default 10)
//   --window-h <hours>  window before an entry's fetched_at            (default 48)
//   --candidates <n>    newest embedded entries read as the pool       (default 500)
//   --floor <cos>       lowest pair cosine to list                     (default 0.70)
//   --sample <n>        pairs sampled per 0.02 band for hand review    (default 10)
//   --seed <n>          seed for the band sampling                     (default 1)
//   --out <file>        write the JSON there instead of stdout
//
// Output (JSON): { params, stats, bands, samples, pairs, stories }. `pairs` are the cross-feed pairs inside
// the window with a cosine at or above --floor (ids, feeds, titles and cosine; never vectors), `bands` is the
// histogram of those pairs by 0.02 band, `samples` is a seeded sample per band for a human to label
// "same story / different story", and `stories` are the multi-member stories the rule produces.
//
// Note: this replays one entry at a time, each against the 500 entries before it. Production groups chunks of
// 8 entries per call, each against the newest 500 at that time; the difference is at most 7 entries of pool
// at the edges and is immaterial for choosing thresholds.
import { readFileSync, writeFileSync } from 'node:fs';
import { DEFAULT_STORY_PARAMS, groupBatch, prepareEntries } from '../src/recommend/stories.ts';
import { cosineQuantised } from '../src/recommend/vector.ts';

const argv = process.argv.slice(2);
const file = argv.find((a, i) => !a.startsWith('--') && !(argv[i - 1] ?? '').startsWith('--'));
const opt = (name, fallback) => {
  const i = argv.indexOf('--' + name);
  if (i === -1) return fallback;
  const v = argv[i + 1];
  return v === undefined || v.startsWith('--') ? fallback : v;
};
if (!file || argv.includes('--help')) {
  console.error(
    'usage: node apps/worker/scripts/replay-stories.mjs export.json [--min 0.85] [--mean 0.80] [--out file]',
  );
  process.exit(file ? 0 : 2);
}
const num = (name, fallback) => {
  const v = Number(opt(name, fallback));
  if (!Number.isFinite(v)) throw new Error(`--${name} must be a number`);
  return v;
};

const params = {
  minCosine: num('min', DEFAULT_STORY_PARAMS.minCosine),
  meanMinCosine: num('mean', DEFAULT_STORY_PARAMS.meanMinCosine),
  maxMembers: num('max-members', DEFAULT_STORY_PARAMS.maxMembers),
  windowS: num('window-h', DEFAULT_STORY_PARAMS.windowS / 3600) * 3600,
  candidates: num('candidates', DEFAULT_STORY_PARAMS.candidates),
};
const floor = num('floor', 0.7);
const perBand = num('sample', 10);
let seed = num('seed', 1) >>> 0 || 1;
const random = () => {
  // mulberry32, so a seed reproduces the sample
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const raw = JSON.parse(readFileSync(file, 'utf8'));
if (!Array.isArray(raw)) throw new Error('the export must be a JSON array');
const meta = new Map();
const rows = raw
  .map((r) => ({
    id: Number(r.id),
    feedId: Number(r.feed_id),
    storyId: null,
    fetchedAt: Number(r.fetched_at),
    vec: String(r.vec),
  }))
  .sort((a, b) => a.fetchedAt - b.fetchedAt || a.id - b.id);
for (const r of raw)
  meta.set(Number(r.id), { title: String(r.title ?? ''), feed: Number(r.feed_id) });

// Decode once; the labels are applied to the decoded entries as the replay goes, as the D1 writes would be.
const entries = prepareEntries(rows);
const pairs = [];
const decisions = {
  joined: 0,
  already_labelled: 0,
  no_candidates: 0,
  below_min: 0,
  below_mean: 0,
  story_full: 0,
};
let newStories = 0;
for (let i = 0; i < entries.length; i++) {
  const n = entries[i];
  const pool = entries.slice(Math.max(0, i - params.candidates), i + 1);
  for (const c of pool) {
    if (c.id === n.id || c.feedId === n.feedId || c.fetchedAt < n.fetchedAt - params.windowS)
      continue;
    const cos = cosineQuantised(n.vec, c.vec);
    if (cos >= floor) pairs.push({ a: c.id, b: n.id, cosine: Math.round(cos * 10000) / 10000 });
  }
  const out = groupBatch(pool, [n.id], params);
  for (const d of out.decisions) decisions[d.outcome] += 1;
  newStories += out.newStories;
  for (const l of out.labels) {
    const e = entries.find((x) => x.id === l.id);
    if (e) e.storyId = l.storyId;
  }
}

const bandOf = (cos) => Math.floor((cos + 1e-9) / 0.02) * 0.02;
const bands = {};
const byBand = new Map();
for (const p of pairs) {
  const b = bandOf(p.cosine).toFixed(2);
  bands[b] = (bands[b] ?? 0) + 1;
  if (!byBand.has(b)) byBand.set(b, []);
  byBand.get(b).push(p);
}
const withTitles = (p) => ({
  ...p,
  feeds: [meta.get(p.a)?.feed, meta.get(p.b)?.feed],
  titles: [meta.get(p.a)?.title, meta.get(p.b)?.title],
});
const samples = {};
for (const [b, list] of [...byBand].sort()) {
  const copy = [...list];
  const picked = [];
  while (picked.length < perBand && copy.length > 0)
    picked.push(copy.splice(Math.floor(random() * copy.length), 1)[0]);
  samples[b] = picked.map(withTitles);
}

const groups = new Map();
for (const e of entries) {
  if (e.storyId === null) continue;
  if (!groups.has(e.storyId)) groups.set(e.storyId, []);
  groups.get(e.storyId).push(e);
}
const stories = [...groups]
  .filter(([, m]) => m.length > 1)
  .map(([id, m]) => {
    const root = m.find((x) => x.id === id) ?? m[0];
    return {
      storyId: id,
      size: m.length,
      feeds: new Set(m.map((x) => x.feedId)).size,
      minCosineToRoot:
        Math.round(
          Math.min(...m.map((x) => (x === root ? 1 : cosineQuantised(root.vec, x.vec)))) * 10000,
        ) / 10000,
      members: m.map((x) => ({
        id: x.id,
        feed: x.feedId,
        fetchedAt: x.fetchedAt,
        title: meta.get(x.id)?.title,
      })),
    };
  })
  .sort((a, b) => b.size - a.size || a.storyId - b.storyId);

const result = {
  params,
  stats: {
    entries: entries.length,
    skippedInvalidVectors: rows.length - entries.length,
    pairsAtOrAboveFloor: pairs.length,
    storiesWithMoreThanOneMember: stories.length,
    articlesInStories: stories.reduce((n, s) => n + s.size, 0),
    newStories,
    decisions,
  },
  bands,
  samples,
  pairs: pairs.map(withTitles),
  stories,
};
const text = JSON.stringify(result, null, 2);
const outFile = opt('out', null);
if (outFile) {
  writeFileSync(outFile, text + '\n');
  console.error(`wrote ${outFile}: ${pairs.length} pairs, ${stories.length} stories`);
} else {
  process.stdout.write(text + '\n');
}
