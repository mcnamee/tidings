import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { DIMS, dotEncoded, encodeEmbedding, normalise } from '../src/recommend/vector';
import { seedUser } from './support/seed';

// TID-080 measurement (ADR 0022). Throwaway: kept in docs/testing/search-2026-11-30/ for the
// record; copy into apps/worker/test/ to re-run (`npx vitest run test/search-measure.test.ts`).
// Measures, in local workerd D1: FTS5 availability and tokenizers, rows written per indexed
// entry (amortised, including automerge), per purge, index size per entry, and rows read per
// query at 4,000 and 15,000 entries for FTS5, LIKE and an embedding scan.

const U = 'search-user';
const BASE = 1_780_000_000;
const D = env.DB;
const out: string[] = [];
const log = (s: string) => {
  out.push(s);
  console.log(s);
};

// Deterministic pseudo-random text with a Zipf-like word distribution, close to news prose.
let seed = 42;
const rnd = () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seed / 2_147_483_648;
};
const SYL = ['ka', 'lo', 'mi', 'ter', 'san', 'dra', 'vel', 'or', 'pen', 'tu', 'res', 'li', ' con', 'ba', 'stro', 'ne', 'gar', 'fi', 'mon', 'del'];
const VOCAB = Array.from({ length: 8000 }, (_, i) => {
  let w = '';
  let x = i + 7;
  const n = 2 + (i % 3);
  for (let k = 0; k < n; k++) {
    w += SYL[x % SYL.length];
    x = Math.floor(x / SYL.length) + k * 3 + 1;
  }
  return w + (i % 5 === 0 ? 's' : '');
});
const CUM: number[] = [];
{
  let s = 0;
  for (let i = 0; i < VOCAB.length; i++) CUM.push((s += 1 / (i + 1)));
}
const word = () => {
  const r = rnd() * (CUM[CUM.length - 1] as number);
  let lo = 0;
  let hi = CUM.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((CUM[mid] as number) < r) lo = mid + 1;
    else hi = mid;
  }
  return VOCAB[lo] as string;
};
const words = (n: number) => Array.from({ length: n }, word).join(' ');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Feeds 1-2 are the F1 folder, 3 is world news, 4-20 the rest.
function article(i: number): { feed: number; title: string; summary: string } {
  const feed = i % 7 === 0 ? 1 : i % 7 === 1 ? 2 : i % 7 === 2 ? 3 : 4 + (i % 17);
  let title = cap(words(7 + (i % 5)));
  let summary = cap(words(38 + (i % 12))).slice(0, 300);
  if (feed <= 2 && i % 35 === 0) title = `Lewis Hamilton ${words(6)}`;
  if (feed <= 2 && i % 49 === 0) summary = `Sergio Pérez and Hamilton's teammate ${words(30)}`.slice(0, 300);
  if (feed === 3 && i % 70 === 2) title = `Hamilton the musical ${words(6)}`;
  return { feed, title, summary };
}

function vec(s: number): number[] {
  let x = s;
  return Array.from({ length: DIMS }, () => {
    x = (x * 1_103_515_245 + 12_345) % 2_147_483_648;
    return x / 2_147_483_648 - 0.5;
  });
}

async function batch(stmts: D1PreparedStatement[]) {
  let w = 0;
  let r = 0;
  for (let i = 0; i < stmts.length; i += 90) {
    const res = await D.batch(stmts.slice(i, i + 90));
    for (const x of res) {
      w += x.meta.rows_written;
      r += x.meta.rows_read;
    }
  }
  return { w, r };
}

async function addEntries(from: number, to: number) {
  const s: D1PreparedStatement[] = [];
  for (let i = from; i <= to; i++) {
    const a = article(i);
    const p = BASE - (20_000 - i) * 170; // about 30 days for 15,000 entries
    s.push(
      D.prepare(
        'INSERT INTO entries (id, feed_id, guid_hash, url, title, summary, published_at, fetched_at) VALUES (?,?,?,?,?,?,?,?)',
      ).bind(i, a.feed, `g${i}`, `https://f${a.feed}.example.com/${i}`, a.title, a.summary, p, p),
      D.prepare(
        'INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read) VALUES (?,?,?,?,?)',
      ).bind(U, i, a.feed, p, i % 2),
      D.prepare('INSERT INTO entry_embeddings (entry_id, vec) VALUES (?, ?)').bind(i, encodeEmbedding(vec(i))),
    );
  }
  await batch(s);
}

const VARIANTS: { name: string; ddl: string; del: 'rowid' | 'external' }[] = [
  {
    name: 'u_contentless',
    ddl: "CREATE VIRTUAL TABLE s_u_contentless USING fts5(title, summary, content='', contentless_delete=1, tokenize='unicode61 remove_diacritics 2')",
    del: 'rowid',
  },
  {
    name: 'u_contentless_prefix',
    ddl: "CREATE VIRTUAL TABLE s_u_contentless_prefix USING fts5(title, summary, content='', contentless_delete=1, prefix='2 3', tokenize='unicode61 remove_diacritics 2')",
    del: 'rowid',
  },
  {
    name: 'u_external',
    ddl: "CREATE VIRTUAL TABLE s_u_external USING fts5(title, summary, content='entries', content_rowid='id', tokenize='unicode61 remove_diacritics 2')",
    del: 'external',
  },
  {
    name: 'u_regular',
    ddl: "CREATE VIRTUAL TABLE s_u_regular USING fts5(title, summary, tokenize='unicode61 remove_diacritics 2')",
    del: 'rowid',
  },
  {
    name: 'trigram_contentless',
    ddl: "CREATE VIRTUAL TABLE s_trigram_contentless USING fts5(title, summary, content='', contentless_delete=1, tokenize='trigram remove_diacritics 1')",
    del: 'rowid',
  },
];

async function size() {
  const r = await D.prepare('SELECT 1').run();
  return r.meta.size_after;
}

// Index entries [from, to] the way a refresh would: a few new entries per statement.
async function indexRange(v: string, from: number, to: number, per: number) {
  let w = 0;
  const s: D1PreparedStatement[] = [];
  for (let i = from; i <= to; i += per) {
    s.push(
      D.prepare(
        `INSERT INTO s_${v} (rowid, title, summary) SELECT id, title, summary FROM entries WHERE id BETWEEN ? AND ?`,
      ).bind(i, Math.min(to, i + per - 1)),
    );
  }
  // One statement per D1 call, so each refresh-sized insert commits on its own (as in production).
  for (const st of s) w += (await st.run()).meta.rows_written;
  return w;
}

const QUERIES = (v: string) => {
  const tri = v.startsWith('trigram');
  return [
    { label: 'All "hamilton"', match: tri ? 'hamilton' : 'hamilton', folder: false },
    { label: 'F1 folder "hamilton"', match: 'hamilton', folder: true },
    { label: 'All prefix "hamil"', match: tri ? 'hamil' : 'hamil*', folder: false },
    { label: 'All "perez" (accent)', match: 'perez', folder: false },
    { label: 'All phrase "lewis hamilton"', match: '"lewis hamilton"', folder: false },
    { label: `All common word "${VOCAB[3]}"`, match: VOCAB[3] as string, folder: false },
    { label: `All two common words`, match: `${VOCAB[3]} ${VOCAB[5]}`, folder: false },
  ];
};

async function ftsQuery(v: string, match: string, folder: boolean) {
  const sqlText = `SELECT ue.entry_id, e.title FROM (
      SELECT ue.entry_id, ue.published_at FROM s_${v} f
        JOIN user_entries ue ON ue.user_id = ?1 AND ue.entry_id = f.rowid
       WHERE s_${v} MATCH ?2 ${folder ? "AND ue.feed_id IN (SELECT feed_id FROM subscriptions WHERE user_id = ?1 AND folder_id = 'f1')" : ''}
       ORDER BY ue.published_at DESC, ue.entry_id DESC LIMIT 51) k
    JOIN user_entries ue ON ue.user_id = ?1 AND ue.entry_id = k.entry_id
    JOIN entries e ON e.id = k.entry_id
   ORDER BY k.published_at DESC, k.entry_id DESC`;
  const t0 = Date.now();
  const r = await D.prepare(sqlText).bind(U, match).all<{ entry_id: number; title: string }>();
  return { n: r.results.length, read: r.meta.rows_read, ms: Date.now() - t0, titles: r.results.map((x) => x.title) };
}

async function likeQuery(term: string, folder: boolean) {
  const sqlText = `SELECT ue.entry_id, e.title FROM user_entries ue INDEXED BY ${folder ? 'ue_feed' : 'ue_all'}
      JOIN entries e ON e.id = ue.entry_id
     WHERE ue.user_id = ?1 ${folder ? "AND ue.feed_id IN (SELECT feed_id FROM subscriptions WHERE user_id = ?1 AND folder_id = 'f1')" : ''}
       AND (e.title LIKE ?2 OR e.summary LIKE ?2)
     ORDER BY ue.published_at DESC, ue.entry_id DESC LIMIT 51`;
  const r = await D.prepare(sqlText).bind(U, `%${term}%`).all<{ entry_id: number; title: string }>();
  return { n: r.results.length, read: r.meta.rows_read };
}

async function measureAt(n: number) {
  log(`\n## ${n} entries`);
  for (const v of VARIANTS) {
    for (const q of QUERIES(v.name)) {
      const r = await ftsQuery(v.name, q.match, q.folder);
      log(`FTS ${v.name} | ${q.label} | results ${r.n} | rows read ${r.read} | ${r.ms} ms wall`);
    }
  }
  for (const [label, term, folder] of [
    ['All LIKE hamilton (31+ matches)', 'hamilton', false],
    ['F1 folder LIKE hamilton', 'hamilton', true],
    ['All LIKE rare term (no match)', 'zzqx', false],
    ['F1 folder LIKE rare term (no match)', 'zzqx', true],
    [`All LIKE common "${VOCAB[3]}"`, VOCAB[3] as string, false],
  ] as const) {
    const r = await likeQuery(term, folder);
    log(`LIKE | ${label} | results ${r.n} | rows read ${r.read}`);
  }
  // Semantic: score every embedded entry in scope against a query vector, in the Worker.
  const all = await D.prepare(
    'SELECT ue.entry_id AS id, ee.vec AS v FROM user_entries ue INDEXED BY ue_all JOIN entry_embeddings ee ON ee.entry_id = ue.entry_id WHERE ue.user_id = ?',
  )
    .bind(U)
    .all<{ id: number; v: string }>();
  const qv = normalise(vec(999_999));
  const times: number[] = [];
  for (let k = 0; k < 9; k++) {
    const t0 = performance.now();
    const scored = all.results.map((r) => ({ id: r.id, s: dotEncoded(qv, r.v) ?? -1 }));
    scored.sort((a, b) => b.s - a.s);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  log(
    `SEMANTIC | All scan | rows ${all.results.length} | rows read ${all.meta.rows_read} | score+sort CPU median ${times[4]?.toFixed(1)} ms, max ${times[8]?.toFixed(1)} ms`,
  );
}

describe('TID-080 search measurements (ADR 0022)', () => {
  it('measures FTS5, LIKE and embedding scan at 4,000 and 15,000 entries', { timeout: 900_000 }, async () => {
    await seedUser(U);
    const feeds: D1PreparedStatement[] = [];
    for (let f = 1; f <= 20; f++) {
      feeds.push(
        D.prepare("INSERT INTO feeds (id, url, title, next_fetch_at, state, created_at) VALUES (?, ?, ?, 0, 'ok', 0)").bind(
          f,
          `https://f${f}.example.com/rss`,
          `Feed ${f}`,
        ),
      );
    }
    feeds.push(D.prepare("INSERT INTO folders (id, user_id, name, created_at) VALUES ('f1', ?, 'Formula 1', 0)").bind(U));
    for (let f = 1; f <= 20; f++) {
      feeds.push(
        D.prepare('INSERT INTO subscriptions (id, user_id, feed_id, folder_id, created_at) VALUES (?, ?, ?, ?, 0)').bind(
          `s${f}`,
          U,
          f,
          f <= 2 ? 'f1' : null,
        ),
      );
    }
    await batch(feeds);

    // Tokenizer availability.
    for (const v of VARIANTS) {
      await D.prepare(v.ddl).run();
    }
    log(`all ${VARIANTS.length} FTS5 variants created (unicode61, trigram, contentless_delete, external content)`);

    await addEntries(1, 4000);
    const base = await size();
    log(`DB size with 4,000 entries + user_entries + embeddings, before FTS: ${base} bytes`);
    for (const v of VARIANTS) {
      const before = await size();
      const w = await indexRange(v.name, 1, 4000, 4);
      const after = await size();
      log(
        `INDEX ${v.name} | 4,000 entries in inserts of 4 | rows written ${w} (${(w / 4000).toFixed(2)}/entry) | size +${after - before} bytes (${((after - before) / 4000).toFixed(0)} B/entry)`,
      );
    }
    await measureAt(4000);

    await addEntries(4001, 15000);
    for (const v of VARIANTS) {
      const before = await size();
      const w = await indexRange(v.name, 4001, 15000, 4);
      const after = await size();
      log(
        `INDEX ${v.name} | entries 4,001-15,000 in inserts of 4 | rows written ${w} (${(w / 11000).toFixed(2)}/entry) | size +${after - before} bytes (${((after - before) / 11000).toFixed(0)} B/entry)`,
      );
    }
    for (const v of VARIANTS) {
      const total = await D.prepare(`SELECT count(*) AS c, sum(length(block)) AS b FROM s_${v.name}_data`).first<{ c: number; b: number }>();
      log(`SHADOW ${v.name} | _data rows ${total?.c} | block bytes ${total?.b} (${((total?.b ?? 0) / 15000).toFixed(0)} B/entry)`);
    }
    await measureAt(15000);

    // Single insert and batch of 20 at the 15,000 ceiling (new rows 20,001+).
    await addEntries(20_001, 20_100);
    for (const v of VARIANTS) {
      const one = await indexRange(v.name, 20_001, 20_001, 1);
      const twenty = await indexRange(v.name, 20_002, 20_021, 20);
      const ones = await indexRange(v.name, 20_022, 20_061, 1);
      log(`INSERT ${v.name} | 1 entry: ${one} rows | 20 in one statement: ${twenty} (${(twenty / 20).toFixed(2)}/entry) | 40 single inserts: ${ones} (${(ones / 40).toFixed(2)}/entry)`);
    }

    // Purge: remove 500 entries from each index in one statement (maintenance chunk), and 1.
    for (const v of VARIANTS) {
      let w500: number;
      let w1: number;
      if (v.del === 'rowid') {
        w500 = (await D.prepare(`DELETE FROM s_${v.name} WHERE rowid BETWEEN 1 AND 500`).run()).meta.rows_written;
        w1 = (await D.prepare(`DELETE FROM s_${v.name} WHERE rowid = 501`).run()).meta.rows_written;
      } else {
        w500 = (
          await D.prepare(
            `INSERT INTO s_${v.name} (s_${v.name}, rowid, title, summary) SELECT 'delete', id, title, summary FROM entries WHERE id BETWEEN 1 AND 500`,
          ).run()
        ).meta.rows_written;
        w1 = (
          await D.prepare(
            `INSERT INTO s_${v.name} (s_${v.name}, rowid, title, summary) SELECT 'delete', id, title, summary FROM entries WHERE id = 501`,
          ).run()
        ).meta.rows_written;
      }
      log(`PURGE ${v.name} | 500 in one statement: ${w500} rows (${(w500 / 500).toFixed(2)}/entry) | 1 entry: ${w1}`);
    }

    // Is a rowid already indexed? (needed to avoid double inserts on a new subscription)
    for (const v of VARIANTS) {
      const r = await D.prepare(`SELECT rowid FROM s_${v.name} WHERE rowid = ?`).bind(12_000).all();
      log(`ROWID PROBE ${v.name} | found ${r.results.length} | rows read ${r.meta.rows_read}`);
    }
    // Double insert of the same rowid.
    for (const v of VARIANTS) {
      try {
        await D.prepare(`INSERT INTO s_${v.name} (rowid, title, summary) SELECT id, title, summary FROM entries WHERE id = 12000`).run();
        log(`DUP INSERT ${v.name} | accepted (no uniqueness check)`);
      } catch (e) {
        log(`DUP INSERT ${v.name} | rejected: ${(e as Error).message.slice(0, 80)}`);
      }
    }

    // fts5vocab availability (for typo tolerance).
    try {
      await D.prepare("CREATE VIRTUAL TABLE s_vocab USING fts5vocab('s_u_contentless', 'row')").run();
      const r = await D.prepare('SELECT count(*) AS c FROM s_vocab').first<{ c: number }>();
      log(`fts5vocab available | ${r?.c} distinct terms at 15,000 entries`);
    } catch (e) {
      log(`fts5vocab unavailable: ${(e as Error).message.slice(0, 80)}`);
    }
    // Hamilton check: F1 folder results are all F1 titles; All includes the musical.
    const f1 = await ftsQuery('u_contentless', 'hamilton', true);
    const all = await ftsQuery('u_contentless', 'hamilton', false);
    log(`HAMILTON | F1 folder: ${f1.titles.filter((t) => /musical/i.test(t)).length} musical of ${f1.n} | All: ${all.titles.filter((t) => /musical/i.test(t)).length} musical of ${all.n}`);
    expect(f1.titles.some((t) => /musical/i.test(t))).toBe(false);
    expect(all.titles.some((t) => /musical/i.test(t))).toBe(true);
    console.log('\n=== SUMMARY ===\n' + out.join('\n'));
  });

  it('relevance order with a candidate cap (the chosen query shape), at 15,000 entries', { timeout: 120_000 }, async () => {
    const shape = (folder: boolean, capN: number) => `SELECT k.entry_id, e.title, ue.is_read FROM (
        SELECT f.rowid AS entry_id, bm25(s_u_contentless, 3.0, 1.0) AS score FROM s_u_contentless f
         WHERE s_u_contentless MATCH ?2 ORDER BY score LIMIT ${capN}) k
      CROSS JOIN user_entries ue ON ue.user_id = ?1 AND ue.entry_id = k.entry_id
      CROSS JOIN entries e ON e.id = k.entry_id
     WHERE 1 ${folder ? "AND ue.feed_id IN (SELECT feed_id FROM subscriptions WHERE user_id = ?1 AND folder_id = 'f1')" : ''}
     ORDER BY k.score, ue.published_at DESC LIMIT 50`;
    for (const [label, m] of [
      ['"hamilton"*', '"hamilton"*'],
      ['"ham"* (short prefix)', '"ham"*'],
      ['"perez"*', '"perez"*'],
      [`common "${VOCAB[3]}"*`, `"${VOCAB[3]}"*`],
      [`2 common`, `"${VOCAB[3]}"* "${VOCAB[5]}"*`],
      ['no match "zzqx"*', '"zzqx"*'],
      [`most common "${VOCAB[0]}"* (in almost every article)`, `"${VOCAB[0]}"*`],
    ] as const) {
      for (const folder of [false, true]) {
        for (const capN of [500, 2000, 1000000]) {
          const t0 = Date.now();
          const r = await D.prepare(shape(folder, capN)).bind(U, m).all<{ title: string }>();
          const cnt = await D.prepare('SELECT count(*) AS c FROM s_u_contentless WHERE s_u_contentless MATCH ?').bind(m).first<{ c: number }>();
          log(`RANKED matches ${cnt?.c} | ${folder ? 'F1' : 'All'} ${label} cap ${capN} | results ${r.results.length} | rows read ${r.meta.rows_read} | ${Date.now() - t0} ms | first: ${r.results[0]?.title.slice(0, 40)}`);
        }
      }
    }
    // Topic in scope: entries.topics bits (set a topic on F1 articles), All + topic.
    await D.prepare('UPDATE entries SET topics = 21 | (1 << 24) WHERE feed_id IN (1, 2)').run();
    const r = await D.prepare(
      `SELECT k.entry_id FROM (SELECT f.rowid AS entry_id, bm25(s_u_contentless, 3.0, 1.0) AS score FROM s_u_contentless f WHERE s_u_contentless MATCH ?2 ORDER BY score LIMIT 2000) k
       CROSS JOIN user_entries ue ON ue.user_id = ?1 AND ue.entry_id = k.entry_id CROSS JOIN entries e ON e.id = k.entry_id
       WHERE ((e.topics & 255) = 21 OR ((e.topics >> 8) & 255) = 21 OR ((e.topics >> 16) & 255) = 21)
       ORDER BY k.score LIMIT 50`,
    ).bind(U, '"hamilton"*').all();
    log(`RANKED All+topic formula-1 "hamilton"* | results ${r.results.length} | rows read ${r.meta.rows_read}`);
    // Related: newest 1,000 embedded entries in scope.
    const rel = await D.prepare(
      'SELECT ue.entry_id AS id, ee.vec AS v FROM user_entries ue INDEXED BY ue_all JOIN entry_embeddings ee ON ee.entry_id = ue.entry_id WHERE ue.user_id = ? ORDER BY ue.published_at DESC, ue.entry_id DESC LIMIT 1000',
    ).bind(U).all<{ id: number; v: string }>();
    const qv = normalise(vec(31_337));
    const ts: number[] = [];
    for (let k = 0; k < 15; k++) {
      const t0 = performance.now();
      const sc = rel.results.map((x) => ({ id: x.id, s: dotEncoded(qv, x.v) ?? -1 })).filter((x) => x.s > -2);
      sc.sort((a, b) => b.s - a.s);
      ts.push(performance.now() - t0);
    }
    ts.sort((a, b) => a - b);
    log(`RELATED newest 1,000 in scope | rows read ${rel.meta.rows_read} | score+sort median ${ts[7]?.toFixed(1)} ms, max ${ts[14]?.toFixed(1)} ms`);
    console.log('\n=== SUMMARY2 ===\n' + out.filter((l) => l.startsWith('RANKED') || l.startsWith('RELATED')).join('\n'));
  });
});

