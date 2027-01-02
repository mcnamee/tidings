import * as engine from './engine.mjs';
import { run, DEC } from './apply.mjs';
import { writeFileSync } from 'node:fs';
const { byId } = engine;
const out = {};
for (const [k, f] of [['base', null], ['f065', 0.65], ['f070', 0.70]]) {
  const st = await run(f, { engine });
  out[k] = { ev: Object.fromEntries(st.entries.filter((e) => e.eventId !== null).map((e) => [e.id, e.eventId])), at: Object.fromEntries(st.at), how: Object.fromEntries(st.how) };
  const E = [...st.events.values()].sort((a, b) => b.members.length - a.members.length);
  console.log(k, 'events', E.length, 'labelled', Object.keys(out[k].ev).length, 'ai', [...st.how.values()].filter((h) => h === 'ai').length, 'top', E.slice(0, 12).map((e) => e.id + ':' + e.members.length).join(' '));
}
writeFileSync('states.json', JSON.stringify(out));
