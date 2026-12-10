-- TID-086, ADR 0024, spec 6.1 and 7.7. Story grouping: a global label on entries.
--
-- entries.story_id is the ID of the story's first entry (its root); NULL = in no multi-entry story (alone,
-- or never grouped). No foreign key: a label, not a reference. ADD COLUMN with no default writes nothing,
-- and the partial index covers no rows yet, so creating it writes nothing. No backfill: entries stored
-- before this migration stay NULL and are never grouped; stories form from new entries.
ALTER TABLE entries ADD COLUMN story_id INTEGER;

-- The members of a story, for the list's member lookup.
CREATE INDEX entries_story ON entries(story_id) WHERE story_id IS NOT NULL;
