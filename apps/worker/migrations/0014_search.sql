-- TID-080, ADR 0022, spec 6.1 and 8.9. Search within the current list: an FTS5 index over the title and
-- summary of every entry that has content and is held by at least one user.
--
-- Contentless (the text is not stored twice: results are joined to `entries`, and the client highlights
-- the words itself) with `contentless_delete = 1`, so a row can be removed by rowid. The rowid is
-- `entries.id`. `unicode61` with `remove_diacritics 2` folds case and accents and splits on punctuation.
-- No prefix index and no stemming (ADR 0022 section 1). If production D1 rejects `contentless_delete`,
-- ADR 0022 gives the fallback (external content), recorded as an amendment.
CREATE VIRTUAL TABLE entry_search USING fts5(
  title, summary,
  content = '', contentless_delete = 1,
  tokenize = 'unicode61 remove_diacritics 2'
);

-- One-time backfill (owner answered Q21, 2026-11-30): every entry with content that some user still holds.
-- One statement, so one FTS transaction: about 1 row written per entry (4,000 today, at most about 16,500
-- at the 30-day ceiling). Purged entries, tombstones and entries nobody holds are left out. No other table changes.
INSERT INTO entry_search (rowid, title, summary)
  SELECT e.id, COALESCE(e.title, ''), COALESCE(e.summary, '')
    FROM entries e
   WHERE e.purged_at IS NULL
     AND EXISTS (SELECT 1 FROM user_entries ue WHERE ue.entry_id = e.id);
