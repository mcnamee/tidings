-- TID-079, ADR 0023, spec 6.1 and 7.10. Hide rules: a stored per-user visibility flag on user_entries and
-- the rules that decide it.
--
-- user_entries.hidden: 0 visible, 1 hidden by a rule, 2 held (in the scope of a topic rule and not tagged
-- yet). ADD COLUMN with a constant default writes nothing. No existing value changes.
ALTER TABLE user_entries ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;

-- The unread partial indexes leave hidden and held rows out, so every unread list, count and badge
-- excludes them with no extra reads. Every INDEXED BY query repeats the new condition.
DROP INDEX ue_unread_all;
CREATE INDEX ue_unread_all  ON user_entries(user_id, published_at DESC, entry_id DESC)          WHERE is_read = 0 AND hidden = 0;
DROP INDEX ue_unread_feed;
CREATE INDEX ue_unread_feed ON user_entries(user_id, feed_id, published_at DESC, entry_id DESC) WHERE is_read = 0 AND hidden = 0;
-- Retention: a hidden article is kept like a read one (30 days).
DROP INDEX ue_read_old;
CREATE INDEX ue_read_old    ON user_entries(published_at) WHERE (is_read = 1 OR hidden = 1) AND is_starred = 0;
-- The hidden list, the hidden count and the apply step.
CREATE INDEX ue_hidden      ON user_entries(user_id, feed_id, published_at DESC, entry_id DESC) WHERE hidden != 0;
-- Held rows, found by the hourly maintenance release.
CREATE INDEX ue_held        ON user_entries(entry_id) WHERE hidden = 2;

CREATE TABLE hide_rules (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subscription_id TEXT REFERENCES subscriptions(id) ON DELETE CASCADE,
  folder_id       TEXT REFERENCES folders(id) ON DELETE CASCADE,
  kind            TEXT NOT NULL CHECK (kind IN ('topic','keyword')),
  topic_id        INTEGER,
  pattern         TEXT,
  pattern_lc      TEXT,
  field           TEXT CHECK (field IN ('title','title_summary')),
  created_at      INTEGER NOT NULL,
  CHECK (subscription_id IS NULL OR folder_id IS NULL),
  CHECK ((kind = 'topic' AND topic_id IS NOT NULL AND pattern IS NULL)
      OR (kind = 'keyword' AND topic_id IS NULL AND pattern IS NOT NULL AND pattern_lc IS NOT NULL AND field IS NOT NULL))
);
CREATE INDEX hide_rules_user ON hide_rules(user_id);
