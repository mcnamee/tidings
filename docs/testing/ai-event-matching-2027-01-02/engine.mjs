// Replays the SHIPPED groupBatch + groupEvents over an export, with an optional hook run after each fetch tick.
import { readFileSync } from 'node:fs';
export const LIB = await import(process.env.LIB ?? './lib.mjs');
const { groupBatch, prepareEntries, DEFAULT_STORY_PARAMS, groupEvents, decodeQuantised, DIMS } = LIB;
export const rows = readFileSync(process.env.POOL ?? new URL('./pool.jsonl', import.meta.url), 'utf8').trim().split('\n').map(JSON.parse).sort((a, b) => a.id - b.id);
export const byId = new Map(rows.map((r) => [r.id, r]));
export const vec = new Map(rows.map((r) => { const q = decodeQuantised(r.vec); const v = new Float64Array(DIMS); for (let i = 0; i < DIMS; i++) v[i] = q.q[i] / q.norm; return [r.id, v]; }));
export const dot = (a, b) => { let s = 0; for (let i = 0; i < DIMS; i++) s += a[i] * b[i]; return s; };
export const POOL = 500, WIN = 48 * 3600;

export function createState() {
  const entries = prepareEntries(rows.map((r) => ({ id: r.id, feedId: r.feed_id, storyId: null, fetchedAt: r.fetched_at, vec: r.vec }))).map((e) => ({ ...e, eventId: null }));
  const idx = new Map(entries.map((e, i) => [e.id, i]));
  return { entries, idx, get: (id) => entries[idx.get(id)], events: new Map(), at: new Map(), how: new Map(), next: 1, high: 0, now: 0 };
}
export function assign(st, id, ev, how) {
  const e = st.get(id);
  if (e.eventId !== null) return;
  e.eventId = ev;
  st.at.set(id, st.now); st.how.set(id, how);
  let E = st.events.get(ev);
  if (!E) st.events.set(ev, (E = { id: ev, members: [], lastAt: 0 }));
  E.members.push(id); E.lastAt = Math.max(E.lastAt, e.fetchedAt);
  st.next = Math.max(st.next, ev + 1);
}
export const pool = (st) => st.entries.slice(Math.max(0, st.high - POOL), st.high);
/** Centroid as the shipped rule computes it: members in the pool, fetched within 48 h of `now`. */
export function centroids(st) {
  const m = new Map();
  for (const e of pool(st)) {
    if (e.eventId === null || e.fetchedAt < st.now - WIN) continue;
    let c = m.get(e.eventId); if (!c) m.set(e.eventId, (c = new Float64Array(DIMS)));
    const v = vec.get(e.id); for (let i = 0; i < DIMS; i++) c[i] += v[i];
  }
  for (const c of m.values()) { let n = Math.sqrt(dot(c, c)); for (let i = 0; i < DIMS; i++) c[i] /= n; }
  return m;
}
export function candidates(st, id, { max = 8, min = 0.6, minMembers = 3 } = {}, cen = centroids(st)) {
  const v = vec.get(id);
  const out = [];
  for (const [ev, c] of cen) {
    const E = st.events.get(ev);
    if (E.members.length < minMembers || E.lastAt < st.get(id).fetchedAt - WIN) continue;
    const cos = dot(c, v); if (cos >= min) out.push({ ev, cos });
  }
  return out.sort((a, b) => b.cos - a.cos).slice(0, max);
}
export function ticks() {
  const t = new Map();
  rows.forEach((r) => { const k = Math.floor(r.fetched_at / 60); if (!t.has(k)) t.set(k, []); t.get(k).push(r.id); });
  const out = [];
  for (const [, ids] of [...t].sort((a, b) => a[0] - b[0])) { let rest = ids; while (rest.length) { out.push(rest.slice(-25)); rest = rest.slice(0, -25); } }
  return out;
}
export async function replay(st, { afterTick, reject } = {}) {
  for (const run of ticks()) {
    st.high = Math.max(st.high, ...run.map((id) => st.idx.get(id) + 1));
    const asc = [...run].sort((a, b) => a - b);
    for (let c = 0; c < asc.length; c += 8) {
      const chunk = asc.slice(c, c + 8);
      st.now = Math.max(...chunk.map((id) => byId.get(id).fetched_at));
      const p = pool(st);
      const so = groupBatch(p, chunk, DEFAULT_STORY_PARAMS);
      for (const l of so.labels) st.get(l.id).storyId = l.storyId;
      const out = groupEvents(p, chunk, st.next, st.now);
      for (const l of out.labels) assign(st, l.id, l.eventId, out.touched.find((t) => t.id === l.eventId)?.isNew ? 'seed' : 'embed');
    }
    if (afterTick) await afterTick(st, asc);
  }
  if (afterTick?.flush) await afterTick.flush(st);
  return st;
}
