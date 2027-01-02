// Replays with the cached decisions at a floor. Batches are the same as in the main pass; no calls.
import { createState, replay, assign, candidates, centroids, rows, byId } from './engine.mjs';
import { readFileSync } from 'node:fs';
import { BATCH } from './rule.mjs';
export const DEC = JSON.parse(readFileSync(new URL('./dec065.json', import.meta.url)));
const dec = new Map(DEC.map((d) => [d.id, d]));
export async function run(floor, extra) {
  if (floor === null) return replay(createState());
  let queue = [];
  const flush = (st) => {
    const cen = centroids(st);
    for (const id of queue.splice(0, BATCH)) {
      const ch = dec.get(id).choice; if (!ch || st.get(id).eventId !== null) continue;
      const a = st.get(ch.anchor); if (a.eventId === null) continue;
      const c = cen.get(a.eventId); if (!c) continue;
      const E = st.events.get(a.eventId);
      let s = 0; const { vec } = extra.engine; const v = vec.get(id); for (let i = 0; i < v.length; i++) s += v[i] * c[i];
      if (s >= floor && E.members.length >= (extra.min ?? 3)) assign(st, id, a.eventId, 'ai');
    }
  };
  const hook = async (st, ids) => { for (const id of ids) if (dec.has(id) && st.get(id).eventId === null) queue.push(id); if (queue.length >= BATCH) flush(st); };
  hook.flush = async (st) => { while (queue.length) flush(st); };
  return replay(createState(), { afterTick: hook });
}
