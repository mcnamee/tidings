import * as engine from './engine.mjs';
import { run, DEC } from './apply.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
const S = JSON.parse(readFileSync('states.json'));
for (const [k, f, min] of [['f073', 0.73, 3], ['f075', 0.75, 3], ['f070s10', 0.70, 10], ['f073s10', 0.73, 10]]) {
  const st = await run(f, { engine, min });
  S[k] = { ev: Object.fromEntries(st.entries.filter((e) => e.eventId !== null).map((e) => [e.id, e.eventId])), at: Object.fromEntries(st.at), how: Object.fromEntries(st.how) };
}
writeFileSync('states.json', JSON.stringify(S));
