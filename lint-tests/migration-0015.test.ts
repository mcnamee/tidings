import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script without type declarations
import { buildSeedSql } from '../apps/worker/scripts/seed.mjs';

// TID-079 AC1: migration 0015 applied on a populated 0014 database (the Worker tests start from an empty
// one). Plain SQLite, the engine D1 runs.
const dir = path.join(__dirname, '../apps/worker/migrations');
const read = (f: string) => fs.readFileSync(path.join(dir, f), 'utf8');

describe('migration 0015_hide_rules.sql on a populated 0014 database', () => {
  const db = new DatabaseSync(':memory:');
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const f of files.filter((f) => f < '0015')) db.exec(read(f));
  db.exec((buildSeedSql as () => string)());
  const rows = () => db.prepare('SELECT * FROM user_entries ORDER BY user_id, entry_id').all();
  const before = rows();
  const unreadBefore = db
    .prepare('SELECT COUNT(*) AS c FROM user_entries WHERE is_read = 0')
    .get() as { c: number };
  db.exec(read('0015_hide_rules.sql'));
  const after = rows() as Record<string, unknown>[];

  it('adds hidden = 0 to every row and changes no other value', () => {
    expect(before.length).toBeGreaterThan(0);
    expect(after).toHaveLength(before.length);
    for (const [i, row] of after.entries()) {
      expect(row.hidden).toBe(0);
      expect({ ...row, hidden: undefined }).toEqual({ ...before[i], hidden: undefined });
    }
    const col = db
      .prepare(
        "SELECT type, \"notnull\" AS nn, dflt_value AS d FROM pragma_table_info('user_entries') WHERE name = 'hidden'",
      )
      .get() as { type: string; nn: number; d: string };
    expect(col).toEqual({ type: 'INTEGER', nn: 1, d: '0' });
  });

  it('rebuilds the unread partials and the retention index, and adds the hidden and held indexes', () => {
    const sql = (name: string) =>
      (
        db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?").get(name) as
          { sql: string } | undefined
      )?.sql.replace(/\s+/g, ' ');
    expect(sql('ue_unread_all')).toContain('WHERE is_read = 0 AND hidden = 0');
    expect(sql('ue_unread_feed')).toContain('WHERE is_read = 0 AND hidden = 0');
    expect(sql('ue_read_old')).toContain('WHERE (is_read = 1 OR hidden = 1) AND is_starred = 0');
    expect(sql('ue_hidden')).toContain('WHERE hidden != 0');
    expect(sql('ue_held')).toContain('WHERE hidden = 2');
    // Every row is visible, so the rebuilt unread index holds every unread row and the hidden ones none.
    const inIndex = db
      .prepare(
        'SELECT COUNT(*) AS c FROM user_entries INDEXED BY ue_unread_all WHERE is_read = 0 AND hidden = 0',
      )
      .get() as { c: number };
    expect(inIndex.c).toBe(unreadBefore.c);
    expect(
      (
        db
          .prepare('SELECT COUNT(*) AS c FROM user_entries INDEXED BY ue_hidden WHERE hidden != 0')
          .get() as { c: number }
      ).c,
    ).toBe(0);
    expect(
      (
        db
          .prepare('SELECT COUNT(*) AS c FROM user_entries INDEXED BY ue_held WHERE hidden = 2')
          .get() as { c: number }
      ).c,
    ).toBe(0);
  });

  it('creates an empty hide_rules table whose checks refuse malformed rules', () => {
    expect((db.prepare('SELECT COUNT(*) AS c FROM hide_rules').get() as { c: number }).c).toBe(0);
    const user = (db.prepare('SELECT id FROM users LIMIT 1').get() as { id: string }).id;
    const insert = (cols: string, vals: string) =>
      db.exec(
        `INSERT INTO hide_rules (id, user_id, kind, ${cols}, created_at) VALUES ('x', '${user}', ${vals}, 0)`,
      );
    // A topic rule needs a topic and no pattern; a keyword rule needs pattern, lower-cased pattern and field.
    expect(() => insert('topic_id', "'topic', 5")).not.toThrow();
    db.exec('DELETE FROM hide_rules');
    expect(() => insert('pattern', "'topic', 'x'")).toThrow();
    expect(() => insert('topic_id', "'keyword', 5")).toThrow();
    expect(() => insert('pattern, pattern_lc, field', "'keyword', 'A', 'a', 'body'")).toThrow();
    expect(() =>
      insert('pattern, pattern_lc, field', "'keyword', 'A', 'a', 'title'"),
    ).not.toThrow();
    expect(() => insert('topic_id', "'nope', 5")).toThrow();
  });
});
