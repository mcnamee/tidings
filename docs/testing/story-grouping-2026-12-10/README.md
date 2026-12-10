# Story grouping calibration (TID-086 AC5), 2026-12-10

**Result:** `STORY_MIN_COSINE = 0.82`, `STORY_MEAN_MIN_COSINE = 0.80` (`packages/shared/src/stories.ts`).

## Data
- Read-only export from production D1 (owner approved 2026-12-10): every embedded entry fetched in the last 7 days, 3,014 entries (`id, feed_id, fetched_at, title, vec`). About 17,000 rows read. The export stayed in the session scratchpad and is not committed.
- Replayed with `apps/worker/scripts/replay-stories.mjs` (the production `groupBatch`), floor 0.70: 3,912 cross-feed pairs at or above 0.70.

## Pair labelling (orchestrator, by title)
12 seeded pairs per 0.02 band from 0.76 to 0.94 (108 pairs), plus the full story review below. "Same event" means the same news event or its direct follow-up (the Huang Senate hearing, the F1 Abu Dhabi qualifying session).

| Band | Same event | Notes on misses |
|---|---|---|
| 0.76 | 9/12 | race weekend sessions mixed, Nvidia live blog vs a different Nvidia angle |
| 0.78 | 11/12 | two F1 stories about Verstappen that are different topics |
| 0.80 | 10/12 | Stroll injury vs Aston test line-up; Gemini app update vs a new Google image model |
| 0.82 | 12/12 | |
| 0.84 | 12/12 | |
| 0.86 | 11/12 | FP1 vs FP2 of the same weekend (borderline) |
| 0.88 to 0.94 | 48/48 | |

Pair precision at 0.82 and above: 83/84 = **98.8%** (target 95%). The 0.80 band falls to 83%, so 0.82 is the lowest minimum that meets the target.

## Story review at 0.82 / 0.80
- 194 multi-article stories, 563 of 3,014 articles grouped (19%). Sizes: 2 (121), 3 (34), 4 (16), 5 (11), 6 to 13 (12).
- 30 stories sampled at random (seed 3) and all stories of 10 or more reviewed: 28/30 sampled stories are one event (**93%**, target 90%). The two weak ones: "F1 2027 launch in Milan" with "2027 race start times", and two Australian Labor opinion pieces on the same theme.
- The large stories are all single events (Huang hearing 13, F-16 friendly fire 11, Fort Hood execution 10, Hadjar pole 10). A story can exceed `STORY_MAX_MEMBERS` over its life because the cap counts members in the 48-hour window.
- Mean threshold 0.78 against 0.80 changed 2 stories; 0.80 kept for safety.

## Follow-ups
- Re-run after a month of data or if the owner reports wrong groupings. A "not the same story" action stays out of scope (ADR 0024).
