import { env } from 'cloudflare:workers';
import { it } from 'vitest';

// TID-080: FTS5 shadow-table writes are not visible in D1's meta.rows_written locally. This counts
// them by diffing the shadow tables around each commit (block signature = length + first/last 8 bytes).
const D = env.DB;
type Snap = { data: Map<number, string>; idx: Set<string>; docsize: number };
async function snap(n: string): Promise<Snap> {
  const d = await D.prepare(`SELECT id, length(block) || ':' || hex(substr(block,1,8)) || hex(substr(block,-8)) AS s FROM ${n}_data`).all<{ id: number; s: string }>();
  const i = await D.prepare(`SELECT segid || ':' || hex(term) || ':' || pgno AS k FROM ${n}_idx`).all<{ k: string }>();
  const c = await D.prepare(`SELECT count(*) AS c FROM ${n}_docsize`).first<{ c: number }>();
  return { data: new Map(d.results.map((r) => [r.id, r.s])), idx: new Set(i.results.map((r) => r.k)), docsize: c?.c ?? 0 };
}
function diff(a: Snap, b: Snap) {
  let data = 0;
  for (const [id, s] of b.data) if (a.data.get(id) !== s) data++;
  for (const id of a.data.keys()) if (!b.data.has(id)) data++;
  let idx = 0;
  for (const k of b.idx) if (!a.idx.has(k)) idx++;
  for (const k of a.idx) if (!b.idx.has(k)) idx++;
  return { data, idx, docsize: Math.abs(b.docsize - a.docsize) };
}
it('physical FTS5 shadow writes', { timeout: 900_000 }, async () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648);
  const w = () => `w${Math.floor(Math.pow(rnd(), 2.2) * 8000)}`;
  const words = (n: number) => Array.from({ length: n }, w).join(' ');
  await D.prepare('CREATE TABLE src (id INTEGER PRIMARY KEY, title TEXT, summary TEXT)').run();
  const st: D1PreparedStatement[] = [];
  for (let i = 1; i <= 4000; i++) st.push(D.prepare('INSERT INTO src VALUES (?,?,?)').bind(i, words(9), words(45)));
  for (let i = 0; i < st.length; i += 90) await D.batch(st.slice(i, i + 90));
  for (const [name, tok] of [['uc', 'unicode61 remove_diacritics 2'], ['tc', 'trigram remove_diacritics 1']]) {
    await D.prepare(`CREATE VIRTUAL TABLE ${name} USING fts5(title, summary, content='', contentless_delete=1, tokenize='${tok}')`).run();
    for (let i = 1; i <= 3000; i += 4) await D.prepare(`INSERT INTO ${name}(rowid,title,summary) SELECT id,title,summary FROM src WHERE id BETWEEN ? AND ?`).bind(i, i + 3).run();
    const tot = { data: 0, idx: 0, docsize: 0 };
    let prev = await snap(name);
    for (let i = 3001; i <= 4000; i += 4) {
      await D.prepare(`INSERT INTO ${name}(rowid,title,summary) SELECT id,title,summary FROM src WHERE id BETWEEN ? AND ?`).bind(i, i + 3).run();
      const cur = await snap(name);
      const d = diff(prev, cur);
      tot.data += d.data; tot.idx += d.idx; tot.docsize += d.docsize;
      prev = cur;
    }
    const all = tot.data + tot.idx + tot.docsize;
    console.log(`PHYSICAL ${name} insert: 1,000 entries in commits of 4: _data ${tot.data}, _idx ${tot.idx}, _docsize ${tot.docsize} = ${all} (${(all / 1000).toFixed(2)}/entry)`);
    const t2 = { data: 0, idx: 0, docsize: 0 };
    for (let i = 1; i <= 1000; i += 500) {
      await D.prepare(`DELETE FROM ${name} WHERE rowid BETWEEN ? AND ?`).bind(i, i + 499).run();
      const cur = await snap(name);
      const d = diff(prev, cur);
      t2.data += d.data; t2.idx += d.idx; t2.docsize += d.docsize;
      prev = cur;
    }
    const all2 = t2.data + t2.idx + t2.docsize;
    console.log(`PHYSICAL ${name} delete: 1,000 entries in chunks of 500: _data ${t2.data}, _idx ${t2.idx}, _docsize ${t2.docsize} = ${all2} (${(all2 / 1000).toFixed(2)}/entry)`);
    const sz = await D.prepare(`SELECT count(*) AS c FROM ${name}_data`).first<{ c: number }>();
    console.log(`PHYSICAL ${name}: _data rows now ${sz?.c}`);
  }
});
