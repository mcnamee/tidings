# 0024. Story grouping: a global story label on entries, set from the stored embeddings, grouped per user at list time

- Status: **Accepted** (product-manager, 2026-12-10). The approach (reuse the TID-067 embeddings, group in or right after the embed step, a threshold constant calibrated on real data, opening one article marks only that one read) was agreed with the owner on 2026-12-10. Q25 and Q26 (spec §16.1) are open with defaults.
- Date: 2026-12-10
- Deciders: owner (feature, approach, read behaviour), product-manager (storage, matching rule, list semantics, caps)
- Stories: TID-086. Builds on ADR 0008 (list read budgets), ADR 0012 (isolation), ADR 0017 (cross-feed duplicates), ADR 0018 (embeddings, `Recommender`, ranking), ADR 0021 (topic tags and chips), ADR 0023 (hide rules).
- Limits re-checked 2026-12-10 against developers.cloudflare.com (Workers limits, D1 limits, D1 pricing): Workers Free 100,000 requests a day, 10 ms CPU per HTTP request and per Cron Trigger, 50 external and 1,000 internal subrequests, 128 MB, 5 Cron Triggers; D1 Free 5,000,000 rows read and 100,000 rows written a day, 500 MB per database, 50 queries per invocation, 100 bound parameters, 100 KB per statement; "Indexes will add an additional written row when writes include the indexed column". Unchanged from spec §9.1.

## Context

On 2026-12-10 the owner asked:

> They subscribe to several news feeds that publish articles on the same event. In unread lists only, articles about the same event should be grouped, and on mobile shown as one card with a horizontally scrolling row (one panel per source). Read articles are not grouped.

The owner agreed the approach: reuse the `@cf/baai/bge-small-en-v1.5` vectors that the embed step (spec §7.7) already stores for every linked unread entry, so there are no new Workers AI calls and no extra neurons. Each newly embedded entry is compared by cosine with the recent embedded entries (about the last 48 hours, about 500 candidates); above a threshold it joins the best match's story. Opening one article marks only that one read; the card offers "Mark story read".

Facts that shape the design:

- `entries` and `entry_embeddings` are shared between users; `user_entries` is the per-user row (visibility, read state). An entry is embedded once, whatever the number of subscribers.
- Unread lists, counts and Recommended read the partial indexes `ue_unread_all` and `ue_unread_feed`, which leave hidden and held rows out (ADR 0023). A cross-feed duplicate (ADR 0017) is not linked at all, so it has no `user_entries` row.
- Measured production peaks (spec §9.9): 9.0% of daily rows read, 12.9% of rows written. Writes are the scarce quota.
- Measured CPU (spec §9.7): scoring and sorting 1,000 stored vectors against one query takes about 2 ms median (4 ms worst) in workerd; the Worker limit is 10 ms per invocation.
- Small embedding models put articles on the same *topic* close together ("two Formula 1 stories", "two stories about the federal budget"). **Over-grouping is the main product risk**: a card that hides a different story behind a panel is worse than no card.

## Options

### Where story membership lives

| | (a) Global: `entries.story_id` | (b) Per user: `user_entries.story_id` | (c) Nothing stored: cluster at list time |
|---|---|---|---|
| Rows written per grouped entry | 2 (column + partial index), once, whatever the subscribers | 2 per subscriber, plus an index `(user_id, story_id)` to find members: about 3 per subscriber | 0 |
| Grouping work | once per entry | once per entry per subscriber | every list request |
| CPU | one bounded background step | the same step, × subscribers | pairwise cosines over a page and its window in the request: 100 × 500 × 384 multiply-adds is about 19 million, far over 10 ms |
| Isolation | the label is about article text only; the list query groups only the caller's own visible unread rows | per user by construction | per user |
| Hide rules and duplicates | applied at read time (the unread index already leaves hidden rows out; duplicates have no row) | must be re-evaluated on every hide change, or applied at read time anyway | at read time |

### How a new entry joins a story

- **Single link to the best match** (the owner's sketch). Cheapest, but it chains: A is close to B, B to C, C not to A, and a long-running topic snowballs into one story.
- **Best match plus a mean-similarity guard** (chosen). Join the best match's story only if the best cosine is at least `STORY_MIN_COSINE` **and** the mean cosine with that story's members in the window is at least `STORY_MEAN_MIN_COSINE`. Both cosines come from the same pass over the candidates, so the guard costs no extra reads or work.
- **Centroid per story.** Needs a stored, updated centroid per story (writes) or a recompute; no better than the mean guard at this size.
- **An LLM confirmation of each join.** The most accurate, but it spends neurons (the tag cap already allows up to 8,000 a day) and adds a second AI step. Out of scope; recorded as a possible follow-up if calibration can't reach the precision target.

### When the grouping runs

- **Inside the embed invocation.** No extra request, but the embed run takes up to 25 entries: 25 × 500 cosines is 4.8 million multiply-adds, which risks the 10 ms limit.
- **Right after the embed step, in its own invocation, in chunks** (chosen). The embed step returns the IDs it stored; the dispatcher then calls `Recommender.groupEntries(ids)` for each chunk of up to `GROUP_CHUNK` = 8, in order, in the same tick. Each call has its own CPU budget. 8 × 500 = 4,000 dot products, estimated at 3 to 5 ms from the measured figure above, to be measured.
- **A separate periodic step with a work list.** Fewer candidate reads when entries are batched, but it needs a work marker (a queue or a high-water mark: more writes and more states), and the owner asked for in or right after the embed step.

## Decision

### 1. Global membership: `entries.story_id`

Migration `0016_story_grouping.sql`:

```sql
ALTER TABLE entries ADD COLUMN story_id INTEGER;   -- NULL = in no multi-entry story (alone, or never grouped)
CREATE INDEX entries_story ON entries(story_id) WHERE story_id IS NOT NULL;   -- members of a story, for the list
```

- `story_id` is the ID of the story's first entry (its root). No foreign key: a label, not a reference; it outlives the root's deletion harmlessly.
- `ADD COLUMN` without a default and an index over no rows write nothing. **No backfill**: entries stored before the migration stay NULL and are never grouped; stories form from new entries, so the feature is fully effective about 48 hours after deploy.
- Why global (option a): whether two articles report the same event is a property of their text, not of the reader. One label per entry costs about 2 rows written per grouped entry however many users follow the feeds; per-user storage multiplies writes by subscribers and has to be kept in step with hide rules. Per-user isolation (CLAUDE.md constraint 5) holds because the **list query** decides what a user sees: it groups only the caller's own `user_entries` rows that the ungrouped list would show (Decision 4). The label carries no user data, is never returned by the API, and a story may span feeds a user doesn't follow without that user learning anything.

### 2. The matching rule (`apps/worker/src/recommend/stories.ts`, pure, with constants in `packages/shared/src/stories.ts`)

For each new entry `N` of a chunk, in ascending ID order:

1. **Candidates**: the newest `STORY_CANDIDATES` = 500 embedded entries (`entry_embeddings` joined to `entries`) with `fetched_at` within `STORY_WINDOW_S` = 48 hours, excluding `N`, read once per invocation with their vector, `feed_id` and `story_id`. Entries of the chunk processed before `N` are in the set with the story they were just given (in memory), so two copies of a story that arrive in the same tick find each other.
2. **Cross-feed only**: candidates from `N`'s own feed are ignored for matching (as in ADR 0017: a feed's daily "Morning briefing" must not group with itself). A same-feed entry can still end up in a story through another feed's article.
3. **Best match** `M`: the candidate with the highest cosine (quantised vectors as stored, ADR 0018). If `cos(N, M) < STORY_MIN_COSINE`, `N` stays alone (NULL).
4. **Story** `S` = `M.story_id`, or a new story rooted at `M` when `M.story_id` is NULL.
5. **Guard**: the mean of `cos(N, x)` over the members of `S` in the candidate set (including `M`) must be at least `STORY_MEAN_MIN_COSINE`, else `N` stays alone.
6. **Size cap**: if `S` already has `STORY_MAX_MEMBERS` = 10 members in the candidate set, `N` stays alone.
7. **Never merge, never move**: stories are not merged when an entry is close to two of them, and an entry's `story_id` is never changed once set. So a story is stable while the owner reads, and every write is a NULL-to-value change.

Write (one statement per invocation): `UPDATE entries SET story_id = … WHERE id = … AND story_id IS NULL` for every joined entry and every new root (the guard makes an overlapping or repeated run harmless). Singletons write nothing.

The two thresholds start at placeholders (`STORY_MIN_COSINE` 0.85, `STORY_MEAN_MIN_COSINE` 0.80) and **are set by the calibration run** (Decision 7) before merge.

### 3. When it runs

- After the embed step (spec §7.7), in the same dispatcher tick, and only when the embed step stored at least one embedding. The embed step returns the IDs it stored; the dispatcher calls `ctx.exports.Recommender.groupEntries(ids)` for each chunk of up to `GROUP_CHUNK` = 8, awaiting each in turn so a later chunk sees the earlier one's writes.
- No AI call, no neurons, no change to the embed step's budget or counters. Without the `AI` binding nothing is embedded, so nothing is grouped and lists are never grouped (cards need a `story_id`).
- A failed call (exception, CPU kill, D1 error) is logged as counts only and its entries stay NULL, so they show as plain rows. There is no retry and no queue: a missed join fails safe.
- One counts-only log line per invocation: `event: "story_group"`, `entries`, `joined`, `newStories`, `candidates`, `rowsRead`, `rowsWritten`. No titles.

### 4. Grouping in the list: per user, at read time

Grouping is applied by `GET /api/entries` when the client asks for it (`group=stories`) **and** the list is an unread list (`state=unread`) of view `all` (with or without a topic chip) or `folder`, with either sort. Feed views (one source), "All articles" lists (`state=all`), Show hidden (`hidden=only`) and search are never grouped. The response says whether it grouped (`grouped`).

**The rule.** A story's card sits at the position of its **first member in the list's order** (newest first, or highest score with Recommended). The card holds that article (the lead) and the story's other members **that the ungrouped list would show**: the caller's own `user_entries` rows in the same view and topic filter, visible (`hidden = 0`) and unread when the list was loaded. Those other members are not listed again. A story with only one such member is a plain row. Consequences:

- **Hide rules (ADR 0023)**: hidden and held rows are not in the unread indexes and the member lookup requires `hidden = 0`, so a hidden article is never a panel; a story reduced to one visible member is a plain row. Deleting a rule brings the panel back on the next load.
- **Duplicates (ADR 0017)**: a duplicate copy that was not linked has no row for the user, so it is never a panel. The label lets the user's other copies still group, even when the story's root is that unlinked copy.
- **Other users**: members come only through the caller's `user_entries`, so another user's feeds never contribute.

**Pagination without repeats or gaps.** The list is a snapshot from its first page (`asOf`, already returned for mark all as read). A member "precedes" a row when it comes earlier in the list's order, is in the view and topic, is visible, was fetched at or before `asOf`, and was unread at `asOf` (`is_read = 0`, or `read_at >= asOf`). Take a story's qualifying members in list order. A scanned row is **skipped** when it is one of the first `STORY_MAX_PANELS` = 10 of them but not the first (it was, or is, a panel in the first one's card). It is a **lead** when it is the first and at least one other of those 10 is still unread now. Otherwise it is a **plain row** (alone, the only one left unread, or an 11th member, which can only happen in a story that grew past the cap outside the candidate window). Because the test uses only stored state and `asOf`, it holds across pages, after articles are read mid-scroll (they still count as having been shown) and when new articles arrive (fetched after `asOf`, they count for nothing until the list is refreshed). The cursor carries `asOf` (newest first: `{p, i, a}`; Recommended already freezes its clock `t`).

A grouped page scans at most `2 × limit + 1` index rows so that skipped rows rarely leave it short; when it does stop short, the cursor is the last row scanned and the client keeps paging (as topic pages already do, spec §8.6).

**Recommended**: the card sits at its best-scored member among the ranked candidates; members outside the 500 candidates (older) come after the scored ones in the card, newest first. The phase-2 (newest-first) part uses the same rule, and every member in the ranked set precedes every phase-2 row.

### 5. Reading

- **Opening a panel marks only that article read** (the existing open path, one engagement `open` for that entry). The card stays, with the panel shown as read (FR-RD-4).
- **"Mark story read"** on the card marks every article in the card through the existing `POST /api/entries/read-state` (the client holds the IDs), optimistically, with Undo for 5 seconds (the same endpoint with `isRead: false`). No new route and no new ID input.
- **Mark-read-on-scroll** (setting `markReadOnScroll`) marks the whole card read when the card scrolls past (Q26 default).
- **The switch point**: `STORY_OPEN_MARKS` (`'one'` | `'story'`, default `'one'`) and `STORY_SCROLL_MARKS` (`'story'` | `'lead'`, default `'story'`) in `packages/shared/src/stories.ts`. Changing either is a one-line, client-only change. A third constant, `GROUP_STORIES` (default `true`), is the SPA's switch for sending `group=stories` at all.

### 6. Interactions, decided

| Feature | Decision |
|---|---|
| Unread counts (`GET /api/counts`, drawer badges) | **Count articles (N), not stories.** Counting stories needs `entries.story_id` per unread row: about +1,000 rows read per call, about +200,000 a day (4%), and it breaks NFR-7's covering count. Inoreader counts articles too. Q25, default N. |
| Per-topic counts (`GET /api/counts/topics`) | Articles, as today. |
| Topic chips | A topic list groups only members that have the chosen topic (the "would the ungrouped list show it" rule). |
| Recommended | Card at its best member (Decision 4). The ranking itself and the profile are unchanged. |
| Search (`POST /api/search`, Related) | Not grouped: results are ranked by relevance, read and unread. |
| Mark all as read | Unchanged: it marks every unread visible row in the view up to `before`, which covers every card member (members were fetched at or before `asOf`). Undo as today. |
| Show hidden, "All articles" (`state=all`), feed views | Not grouped. |
| Article view, Previous / Next | List order with each card's panels in panel order (lead, then the others), then the next card. |
| Engagement signals | Per article opened, as today. |
| Retention, image step, tagging | Unchanged. Deleting an entry removes its index row. |

### 7. Accuracy: calibrated on real data before merge

The threshold is a constant, set from a calibration run on the owner's production data, recorded in `docs/testing/story-grouping-<date>/`:

1. Export the last 7 days of embedded entries (ID, feed, title, summary, `fetched_at`, the stored vector) with a read-only query (about 6,000 rows read, once). Titles and summaries are public feed text; the vectors stay out of the repository.
2. **Pair sample**: every cross-feed pair within 48 hours with cosine ≥ 0.70, stratified into bands of 0.02, about 20 pairs a band (about 300 pairs). Each pair is labelled *same event*, *same topic, different event* or *unrelated* against a written rubric (in the README, with examples). The tester labels; the PM reviews the pairs in the bands either side of the chosen threshold.
3. **Replay**: run the shipped pure grouping function over the 7 days in fetch order, with the candidate thresholds, and label every multi-member story it makes.
4. **Targets**: at the chosen constants, **pair precision ≥ 95%** (same-event pairs among labelled pairs at or above `STORY_MIN_COSINE`, weighted by each band's population) and **story precision ≥ 90%** (multi-member stories whose members all report the same event). The lowest thresholds that meet both are chosen. Recall (same-event pairs that end up grouped) and the share of entries grouped are recorded, not gated.
5. **Stop rule**: if no thresholds meet both targets, or the ones that do group fewer than a quarter of the labelled same-event pairs, the build stops and the PM goes back to the owner (the LLM confirmation follow-up, or not shipping).

## Free-tier cost

Scenario A: one user, 400 new linked articles a day (spec §9.2). Assumed: about 20% of new embedded articles join a story (80 a day) in about 40 new stories a day. Embed runs that store something: about 100 to 130 a day (spec §9.3), almost all a single chunk.

| Item | A, per day | B, per day | Basis |
|---|---|---|---|
| Group step: rows written (2 per joined entry, 2 per new root) | (80 + 40) × 2 = 240 | about 480 (800 entries; global, so not × users) | index rule; **measured: 2 per entry labelled** (16 rows for 8 labelled entries) |
| Index rows removed when entries are deleted (about 180 days later) | about 120 | about 240 | index rule |
| **Writes** | **about 360 (0.4%)**; at most about 1,200 if every entry grouped | **about 720 (0.7%)** | |
| Group step: rows read (500 candidates × 2: embedding and entry, about 1,010 per invocation) | 100 to 130 invocations: **about 100,000 to 130,000 (2% to 2.6%)** | about 200 invocations: about 200,000 (4%) | **measured 1,064 rows per call** (500 candidates and the batch, 8 entries): 106,000 to 138,000 a day (2.1% to 2.8%) |
| Grouped newest-first pages (scan `2 × limit + 1` rows with `entries`, plus the member lookup of about 3 rows per member) | about +220 a page × 200 pages (150 All, 50 folder): **about +45,000 (0.9%)** | about +135,000 (2.7%) | **measured +176 an All page of 50** (278 against 102), **+358 a folder page** (735 against 377), with about 20% of rows in stories of 3: about +35,000 a day (0.7%) |
| Grouped Recommended pages (`story_id` for the 500 candidates, plus members) | up to about +720 a page: **+0 to +110,000 (0 to 2.2%)**, depending on how many pages are Recommended | up to +330,000 (6.6%) | **measured +478 a Recommended page of 50** (1,478 against 1,000, 27 stories of 3 in 400 entries), under the +720 estimate |
| **Reads** | **about 150,000 typical (3%), at most about 285,000 (5.7%)** | **about 335,000 to 665,000 (6.7% to 13.3%)** | |
| Unread counts, topic counts, search, mark all as read, refresh | **0 extra** | 0 | unchanged queries |
| Requests | one `groupEntries` call per embed run that stored something: about 100 to 130 (0.13%); bounded by the embed step's 3,000-entry daily cap at about 1,800 (1.8%) | same | |
| Neurons | **0** | 0 | no AI call |
| CPU | group invocation: decode up to 508 vectors and 8 × 500 dot products of 384 dimensions, estimated 3 to 5 ms; list grouping over at most 101 rows and their members, under 1 ms | | **measured in workerd: p95 2.9 ms (median 2.2 ms) for decoding 508 vectors and 2,963 cosines of a full chunk; placing a page under the clock's 1 ms resolution.** Target p95 ≤ 5 ms met, `GROUP_CHUNK` stays 8 |
| Storage | `story_id` on grouped entries (1 to 4 bytes; NULL is free) and their index rows (about 20 bytes) for about 210 days: about 25,000 rows, **about 0.5 MB (0.1%)** | about 1 MB | |
| OPML import day (about 2,500 entries embedded once) | about +300 invocations, +316,000 reads (6.3%) and up to about +1,500 writes, once | | |

With the measured production peaks (§9.9), reads go from about 9% to about 12% and writes from 12.9% to about 13.3%. **The first limit this feature would hit is D1 rows read**, through the group step's candidate read (about 1,000 rows per invocation). The levers, each one constant: run the group step every 15 minutes instead of after every embed run (about 96 invocations of a larger batch, so reads fall by about a third on busy days, at the cost of up to 15 minutes before a card forms); halve `STORY_CANDIDATES` (halves the biggest item, about 24 hours of window at A's rate); turn off grouping for Recommended pages. Scenario B's worst case (three users who always read in Recommended) is above the 10% line and is noted; the owner is one user.

The CPU risk is the group invocation. If the measured p95 for a full chunk is over 5 ms, `GROUP_CHUNK` drops (a smaller chunk means more invocations and more candidate reads, so the trade is recorded).

## Consequences

- Cards appear only for articles embedded after the migration; there is no backfill. The effect is complete about 48 hours after deploy.
- A story's membership is fixed when each article arrives. A later article that would have bridged two stories does not merge them; two cards about one event are possible and are the accepted failure mode (under-grouping), preferred to merging.
- A grouped page reads about twice the rows of an ungrouped one and may come back short; the client already keeps paging on short pages.
- Counts count articles, so a folder badge of 12 can show as 8 rows when stories are grouped.
- Unread lists change shape (cards); the SPA's persisted cache must not show an ungrouped cached page as grouped or vice versa, so the list query key gains `group`.
- The embed step's return value gains the stored IDs; the refresh, the embed step's writes and the tag step are unchanged.

## Revisit when

- Calibration fails its targets: LLM confirmation of joins as a follow-up (new ADR, neurons), or don't ship.
- The owner reports wrong groupings after a week of use: re-run the replay on the reported week, tighten the constants.
- Group-step reads pass 3% of the daily quota on 3 days in a week: run it every 15 minutes, or halve `STORY_CANDIDATES`.
- A second user is added (TID-042): story labels are global, so no change; check B's read figures against real use.

## Amendment 2026-12-10 (build): measured costs and two build changes

Measured locally on workerd with local D1 (`apps/worker/test/story-cost.test.ts`, like TID-079 AC14). Local D1 counts rows read the way production bills them for these queries (checked against the plain-table estimates); the figures are in the table above.

Two changes found by measuring, both inside this ADR's design and both cutting reads:

- **The candidate read is two statements in one `DB.batch()`, not one `UNION`.** The first version read the newest 500 embeddings with a `UNION` of the batch's own entries and read 1,508 rows a call: the `UNION` made D1 read the pool twice. The newest 500 joined to `entries`, plus a small `IN (json_each)` statement for the batch, reads 1,064 rows and is still one subrequest.
- **The member lookup starts from the stories, not from the user's rows.** Left alone, the planner walked every `user_entries` row of the user (about 840 rows read on 400 entries) for a list page. The query now starts from `json_each` of the story IDs, then `entries_story`, then the user's row by primary key (`CROSS JOIN` fixes the order), about 3 rows per member as the estimate said.

Open for the orchestrator: `STORY_MIN_COSINE` (0.85) and `STORY_MEAN_MIN_COSINE` (0.80) are still the placeholders. The calibration replay is `apps/worker/scripts/replay-stories.mjs` (usage in its header). The replay runs one entry at a time against the 500 before it; production runs chunks of 8, which changes at most 7 entries of pool at the edges.

## Amendment 2 (2026-12-10): calibrated thresholds

The calibration run (Decision 7, AC5) over 7 days of production data (3,014 entries) set `STORY_MIN_COSINE = 0.82` and `STORY_MEAN_MIN_COSINE = 0.80`. Pair precision at 0.82 and above was 98.8% and story precision 93% (28/30 sampled), against targets of 95% and 90%; 19% of articles were grouped. The 0.80 band fell to 83%, so 0.82 is the lowest minimum that meets the target. Full results: `docs/testing/story-grouping-2026-12-10/README.md`. This closes the open item above.
