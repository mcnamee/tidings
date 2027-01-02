// Check 2: topic tags with and without the story question, on the first 40 articles of the TID-077
// gold sample (two production-sized batches of 20). The same-prompt control is the TID-077 run of
// 2026-11-26 on the same articles (names-b20-articles-*.raw.txt).
import { readFileSync, writeFileSync } from 'node:fs';
import { LIB } from './engine.mjs';
import { call, spent } from './ai.mjs';
const W = '/home/user/tidings/.claude/worktrees/agent-a9c026d38a31c2719/docs/testing/topic-tagging-2026-11-26/';
const STRICT = readFileSync('confirm.mjs', 'utf8').match(/export const STRICT =([\s\S]*?);\n\nconst heads/)[1];
const strict = eval(STRICT);
const sample = JSON.parse(readFileSync(W + 'sample.json')).slice(0, 40);
const ID = new Map(LIB.TOPICS.map((t) => [t.name, t.id]));
const gold = readFileSync(W + 'gold.txt', 'utf8').trim().split('\n').slice(0, 40).map((l) => { const s = l.split(' ').slice(1).join(' ').trim(); return s ? s.split(';').map((n) => ID.get(n)) : []; });
// Five articles a batch carry a story, mostly one near their subject (the hard case for the tags).
const REFS = {
  0: 'Ferrari Team Experiences Leadership Changes', 6: 'Nvidia Chip Scandal Unfolds', 7: 'UK House of Lords Reform Plans', 13: 'Formula One 2026 Season Review', 17: 'Anthropic AI Developments',
  22: 'Nvidia Chip Scandal Unfolds', 23: 'Anthropic AI Developments', 30: 'Israel Political Unrest Continues', 33: 'UK House of Lords Reform Plans', 37: 'US passes chip export control laws',
};
const parse = (text, n) => LIB.parseTagAnswer(String(text).split(/\r?\n/).map((l) => l.split('|')[0].trimEnd()).join('\n'), n);
const runs = { old: new Map(), now: new Map(), combined: new Map() };
const suffix = [];
for (let b = 0; b < 2; b++) {
  const items = sample.slice(b * 20, b * 20 + 20);
  const raw = readFileSync(W + `names-b20-articles-0${b * 2}0-0${b * 2 + 1}9.raw.txt`, 'utf8');
  for (const [k, v] of parse(raw, 20)) runs.old.set(b * 20 + k - 1, v);
  const p = LIB.buildTagPrompt(items);
  const cur = await call(p.system, p.user, p.maxTokens, 'c2-current-' + b);
  for (const [k, v] of parse(cur.response, 20)) runs.now.set(b * 20 + k - 1, v);
  const names = [];
  const lines = p.user.split('\n').map((l, i) => { const n = REFS[b * 20 + i]; if (!n) return l; let k = names.indexOf(n); if (k < 0) k = names.push(n) - 1; return `${l} [stories: S${k + 1}]`; });
  const com = await call(p.system + strict, 'News events:\n' + names.map((n, i) => `S${i + 1}: ${n}`).join('\n') + '\n\nArticles:\n' + lines.join('\n'), 25 * 20 + 20, 'c2-combined-' + b);
  for (const [k, v] of parse(com.response, 20)) runs.combined.set(b * 20 + k - 1, v);
  suffix.push(com.response);
  writeFileSync(`c2-${b}.txt`, `CURRENT\n${cur.response}\nCOMBINED\n${com.response}\n`);
}
const name = (id) => LIB.TOPICS.find((t) => t.id === id)?.name;
const UK = ID.get('UK politics');
for (const [k, m] of Object.entries(runs)) {
  let n = 0, first = 0, adj = 0, tp = 0, pred = 0, gt = 0, all = 0, none = 0;
  gold.forEach((g, i) => { if (!g.length) return; n++; const p = m.get(i) ?? []; if (!p.length) none++; if (g.includes(p[0])) first++; if (g.includes(p[0]) || p[0] === UK) adj++; const hit = p.filter((t) => g.includes(t)).length; tp += hit; pred += p.length; gt += g.length; if (p.length && hit === p.length) all++; });
  console.log(k, { n, first, firstUkAdjusted: adj, precision: +(tp / pred).toFixed(3), recall: +(tp / gt).toFixed(3), allRight: all, noAnswer: none, tags: pred });
}
const cmp = (a, b) => { let f = 0, s = 0, diff = []; for (let i = 0; i < 40; i++) { const x = runs[a].get(i) ?? [], y = runs[b].get(i) ?? []; if (x[0] === y[0]) f++; if (x.join() === y.join()) s++; else diff.push([i, x.map(name).join('; '), y.map(name).join('; '), gold[i].map(name).join('; ')]); } console.log(a, 'vs', b, 'same first', f, 'identical', s, 'of 40'); return diff; };
cmp('old', 'now'); const d = cmp('now', 'combined'); cmp('old', 'combined');
for (const x of d) console.log(x.join(' | '), Object.hasOwn(REFS, x[0]) ? '[had story]' : '');
console.log('spent', spent().toFixed(1));
