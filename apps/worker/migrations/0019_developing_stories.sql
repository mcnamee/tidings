-- TID-089, ADR 0026, spec 6.1 and 7.7. Developing stories: a looser grouping above stories.
--
-- entries.event_id is a developing story's own ID (news_events.id), NULL = in none. A label, not a
-- reference. ADD COLUMN with no default writes nothing, and the partial index covers no rows yet, so the
-- migration writes nothing. Both are filled by the group step (and by the one-time backfill).
ALTER TABLE entries ADD COLUMN event_id INTEGER;

-- The members of a developing story (the list's breaking set, the story screen and the heading).
CREATE INDEX entries_event ON entries(event_id) WHERE event_id IS NOT NULL;

-- Global, no user data. `members` and `feed_ids` only pre-filter candidates and are never shown.
CREATE TABLE news_events (
  id          INTEGER PRIMARY KEY,
  heading     TEXT,
  heading_src INTEGER NOT NULL DEFAULT 0,
  heading_n   INTEGER NOT NULL DEFAULT 0,
  members     INTEGER NOT NULL DEFAULT 0,
  feed_ids    TEXT NOT NULL DEFAULT '[]',
  first_at    INTEGER NOT NULL,
  last_at     INTEGER NOT NULL
);
CREATE INDEX news_events_last ON news_events(last_at);
