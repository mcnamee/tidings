-- TID-089 AC15: ONE-TIME backfill of developing stories over the newest 500 embedded entries.
--
-- NOT run by a deploy. Run it once, by hand, after the deploy and the owner's approval:
--   npx wrangler d1 execute tidings --remote --file scripts/backfill-events.sql
-- The dispatcher then labels one chunk of 8 a tick (about 63 ticks), event labels only (stories are not
-- backfilled), and removes these two rows when done. Running this file again after that starts it again.
INSERT OR REPLACE INTO rate_limits (key, window_start, count)
SELECT 'events:backfill', CAST(strftime('%s', 'now') AS INTEGER),
       COALESCE(MIN(entry_id), 1) - 1
  FROM (SELECT entry_id FROM entry_embeddings ORDER BY entry_id DESC LIMIT 500);
INSERT OR REPLACE INTO rate_limits (key, window_start, count)
SELECT 'events:backfill_end', CAST(strftime('%s', 'now') AS INTEGER), COALESCE(MAX(entry_id), 0)
  FROM entry_embeddings;
