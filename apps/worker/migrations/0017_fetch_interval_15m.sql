-- TID-087, ADR 0025, spec 6.1 and 7.1. Every feed is checked every 15 minutes (FR-RF-1).
--
-- Feeds at the old 1,800 s default move to 900 s. A feed at any other value is left alone, and so is
-- `next_fetch_at`: each feed moves to the shorter interval at its next lease, so none is fetched twice in a
-- row. `fetch_interval_s` has no index, so this writes one row per changed feed (21 in production).
-- SQLite can't change a column's DEFAULT without rebuilding the table, so the column keeps DEFAULT 1800 and
-- every INSERT INTO feeds sets fetch_interval_s explicitly (FETCH_INTERVAL_S in refresh/backoff.ts).
UPDATE feeds SET fetch_interval_s = 900 WHERE fetch_interval_s = 1800;
