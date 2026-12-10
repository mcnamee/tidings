# 0023. Hide rules: a stored per-user hidden flag, set at link, tag and rule-change time

- Status: **Accepted** (product-manager, 2026-12-09). Q24 answered by the owner on 2026-12-09 ("wait until tagged"); built in TID-079, see Amendment 1.
- Date: 2026-12-09
- Deciders: product-manager (model, storage, caps). Owner: the feature itself (un-deferred TID-079 on 2026-12-09) and Q24.
- Stories: TID-079 (hide rules; absorbs the M3 placeholder TID-044, "filter rules"). Builds on ADR 0008 (list read budgets), ADR 0012 (isolation), ADR 0017 (cross-feed duplicates), ADR 0021 (topic tags) and ADR 0022 (search).
- Limits re-checked 2026-12-09 against developers.cloudflare.com (Workers limits, D1 limits, D1 pricing): Workers Free 100,000 requests a day, 10 ms CPU per HTTP and Cron invocation, 50 external and 1,000 internal subrequests; D1 Free 5 million rows read and 100,000 rows written a day, 500 MB per database, 50 queries per invocation, 100 bound parameters per statement, 100 KB per statement, 30 s per query. D1 pricing: "Indexes will add an additional written row when writes include the indexed column", and creating indexes counts as reads and writes. Unchanged from spec §9.1.

## Context

On 2026-12-09 the owner un-deferred TID-079:

> "Can you build out a configurable automatic-filter similar to Inoreader? Use cases: in my world news feed and Australian news feeds, I don't care about any sport - so I'd like to automatically hide the tag. In my deals feed, OzBargain has a standard where they put keywords in the title to show that the deal is for a specific Australian state (eg. [QLD]) - so I'd like to be able to auto hide / filter out by keywords in the title or body. Any filter placed on feeds (be it a single feed or a folder of feeds) should automatically be inherited by the 'all articles' feed."

So a rule is a **topic** (from the 28 system topics, ADR 0021) or a **keyword** (a literal, case-insensitive substring such as `[QLD]`, in the title or in the title and summary), with a **scope**: one feed, a folder (every feed in it, including ones added later) or everywhere. An article a rule matches is hidden for that user **wherever it would appear**: its feed, its folder, All articles, topic chips, every unread count and badge.

Facts that shape the choice:

- `entries` are shared between users; `user_entries` is the per-user row. Rules and hidden state must be per user.
- Unread counts (`GET /api/counts`) are one covering scan of the partial index `ue_unread_feed`, grouped by feed: about 1 row read per unread article and no `entries` rows (NFR-7). They are called about 200 times a day per user (§9.5). The folder list's key step is also covering (`ue_unread_feed` or `ue_feed`, ADR 0008). Anything that needs `entries.title`, `entries.summary` or `entries.topics` to decide visibility breaks those covering reads.
- Topic tags arrive up to about 60 minutes after the article (the tag step runs at minute 41, §7.9).
- Measured production peaks (§9.9, 2026-11-21 to 28): **9.0% of daily rows read, 12.9% of rows written.** Writes are the scarce quota (100,000 against 5 million reads), but both have room.
- The 10 ms Worker CPU limit rules out evaluating rules in the Worker over thousands of rows per request; the evaluation has to run inside D1 (D1 time is not Worker CPU) or over at most a page of rows.

## Options

Scenario A is the owner (§9.2: 400 new linked articles a day, 1,000 unread). For hide volume we assume the owner's two use cases: about 40% of new articles (160 a day) come from feeds under a topic rule (world and Australian news), of which about 15% are sport (24 a day hidden); OzBargain brings about 60 a day, of which about 40% carry another state's tag (24 a day hidden). Scenario B is three users with the same feeds and rules, 800 articles a day.

### (a) List-time filtering: no stored state

Every list, count and search query evaluates the user's rules against each candidate row (rules passed as one JSON parameter, matched in SQL).

- **Writes:** none. Rule changes are instant and nothing is retroactive.
- **Reads:** every query that is covering today has to join `entries` (and the subscription, for the scope) per row:
  - unread counts: +1 row per unread article per call, so +1,000 × 200 = **+200,000 a day** (4%), B +600,000 (12%);
  - folder pages: the key step joins `entries` for every key in the folder, about +3,000 per page × 50 = **+150,000** (3%); ADR 0008's worst case per page goes from 12,100 to about 24,000;
  - Recommended phase 1: +500 per page × 150 = **+75,000** (1.5%);
  - search: from about 3 to about 4 rows per matching entry (the visibility check must happen before the cut to 51), about **+40,000** (0.8%);
  - per-topic counts, topic pages and mark all as read: small.
  - **About +465,000 rows read a day in A (9.3%), about +1.4 million in B (28%).** A's daily peak would go from 9% to about 18%.
- **Correctness risk:** the same rule logic must be repeated, identically, in about a dozen query sites (four list shapes, two count routes, topic pages, Recommended, mark all as read, search). A drift between two of them is a count that disagrees with its list, the exact bug the owner would notice.
- **CPU:** in D1, not the Worker. Fine.

### (b) A stored hidden flag, `user_entries.hidden`

Visibility is decided when it can change and stored on the user's row: when an article is linked (refresh, new subscription, change of feed address), when it is tagged, when a rule is created, edited or deleted, and when a feed changes folder or a folder is deleted. The two unread partial indexes leave hidden rows out, so every unread list, count and badge excludes them **with no extra reads at all**.

- **Writes:** see the cost table below: about **750 a day in A (0.75%)** for the held-then-released articles, nothing extra for articles hidden at link time, and a capped burst when rules change.
- **Reads:** a rule probe per linked row (about the number of the user's rules), a re-evaluation per tagged article, and the hidden list and count when the owner opens them. About **50,000 a day in A (1%)**. Unread counts, unread lists and Recommended read exactly what they read today.
- **Correctness:** one shared SQL expression decides visibility, used in four write paths (link, tag, apply, release). The read paths only filter on a column.

### (c) Mark matching articles read instead of hiding them (TID-044's idea)

Cheaper still (4 rows per unread article, nothing for the hidden list) but it is not what the owner asked for: the articles stay in "All articles" lists with Unread only off, in topic chips and in search unmarked, and deleting the rule cannot bring them back as unread. Rejected as the mechanism; also left out as an extra action (see Decision 8).

## Decision

### 1. Option (b), a stored flag

`user_entries.hidden INTEGER NOT NULL DEFAULT 0`:

| Value | Meaning | In unread lists and counts | In "All articles" lists (Unread only off) | In the hidden list |
|---|---|---|---|---|
| 0 | visible | yes, if unread | yes | no |
| 1 | hidden by a rule | no | no | yes ("Hidden by: …") |
| 2 | held: in the scope of a topic rule and not tagged yet (Decision 4) | no | no | yes ("Waiting for topics") |

Why (b): it costs under 1% of writes and about 1% of reads a day where (a) costs about 9% of reads, it keeps unread counts and lists at today's bound (NFR-7 unchanged for them), and the visibility logic lives in one place. Its risks are bursts when rules change and a one-time index rebuild; both are bounded below.

### 2. Schema (migration `0015_hide_rules.sql`)

```sql
ALTER TABLE user_entries ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;   -- writes nothing

DROP INDEX ue_unread_all;
CREATE INDEX ue_unread_all  ON user_entries(user_id, published_at DESC, entry_id DESC)          WHERE is_read = 0 AND hidden = 0;
DROP INDEX ue_unread_feed;
CREATE INDEX ue_unread_feed ON user_entries(user_id, feed_id, published_at DESC, entry_id DESC) WHERE is_read = 0 AND hidden = 0;
DROP INDEX ue_read_old;      -- retention: a hidden article is kept like a read one (30 days)
CREATE INDEX ue_read_old    ON user_entries(published_at) WHERE (is_read = 1 OR hidden = 1) AND is_starred = 0;
CREATE INDEX ue_hidden      ON user_entries(user_id, feed_id, published_at DESC, entry_id DESC) WHERE hidden != 0;
CREATE INDEX ue_held        ON user_entries(entry_id) WHERE hidden = 2;

CREATE TABLE hide_rules (
  id              TEXT PRIMARY KEY,                       -- crypto.randomUUID()
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subscription_id TEXT REFERENCES subscriptions(id) ON DELETE CASCADE,   -- feed scope
  folder_id       TEXT REFERENCES folders(id) ON DELETE CASCADE,         -- folder scope; both NULL = everywhere
  kind            TEXT NOT NULL CHECK (kind IN ('topic','keyword')),
  topic_id        INTEGER,                                -- kind = 'topic'
  pattern         TEXT,                                   -- kind = 'keyword', as typed (trimmed)
  pattern_lc      TEXT,                                   -- pattern with A-Z lower-cased, for matching
  field           TEXT CHECK (field IN ('title','title_summary')),
  created_at      INTEGER NOT NULL,
  CHECK (subscription_id IS NULL OR folder_id IS NULL),
  CHECK ((kind = 'topic' AND topic_id IS NOT NULL AND pattern IS NULL)
      OR (kind = 'keyword' AND topic_id IS NULL AND pattern IS NOT NULL AND pattern_lc IS NOT NULL AND field IS NOT NULL))
);
CREATE INDEX hide_rules_user ON hide_rules(user_id);
```

- `ue_all` and `ue_feed` are unchanged (not rebuilt). "All articles" lists (Unread only off) read the row anyway and filter `hidden = 0`; the folder list's covering key step excludes hidden keys with `entry_id NOT IN (SELECT entry_id FROM user_entries INDEXED BY ue_hidden WHERE user_id = ? AND feed_id IN (the folder's feeds))`, which reads the folder's hidden rows once per page.
- Every query that names `ue_unread_all`, `ue_unread_feed` or `ue_read_old` in `INDEXED BY` must repeat the new partial condition (`is_read = 0 AND hidden = 0`, or `(is_read = 1 OR hidden = 1) AND is_starred = 0`), or SQLite fails it with "no query solution". The sites today: `db/lists.ts` (counts, topic counts), `db/entries.ts` (lists, topic lists), `db/readstate.ts` (mark all as read), `recommend/rank.ts` (two), `maintenance/index.ts` (retention steps 1 and 2).
- Hiding leaves `is_read` alone. A hidden unread article that a rule change brings back is unread again. Mark all as read never touches hidden rows.
- Retention: a hidden article (value 1) is deleted 30 days after publication, like a read one (retention step 1, through `ue_read_old`). Held rows (value 2) are released within hours (Decision 4), so the 90-day unread step never needs to see them.
- `hide_rules` FKs cascade, but the API never relies on a cascade alone: deleting a folder or subscription deletes its rules **and** re-applies (Decision 5) in the same batch.

### 3. One visibility expression

`apps/worker/src/hide/visibility.ts` exports one SQL fragment, used unchanged by every write path. For a user `u`, a row's feed `f` (resolved to the user's subscription `s` through `UNIQUE(user_id, feed_id)`), and the entry `e`:

- **1** when some rule of `u` is in scope (`subscription_id = s.id`, or `folder_id = s.folder_id`, or both NULL) and matches:
  - keyword: `instr(lower(coalesce(e.title,'')), r.pattern_lc) > 0`, or with `field = 'title_summary'` also the same on `e.summary`;
  - topic: `e.topics` is not NULL and `r.topic_id` is in one of its three packed slots (the `TOPIC_MATCH` test of §8.6).
- else **2** when holding is allowed for this path (link time, or the row is already 2), `e.topics IS NULL`, and some topic rule of `u` is in scope;
- else **0**.

Notes:

- `instr`, never `LIKE` or `GLOB`, so `[`, `]`, `%`, `_` and `*` are literal: `[QLD]` matches exactly the bracketed tag. The pattern is a bound value, never SQL text.
- SQLite's `lower()` folds A to Z only, so the pattern is lower-cased the same way in the Worker (A to Z only) before it is stored. Matching is case-insensitive for English letters; other letters match as typed. Accepted for this owner's feeds and written in the UI's help text.
- "Body" is `entries.summary`: plain text, the first 300 characters of the article (§6.5). Matching the raw `content_html` was rejected: markup would give false matches (`class="qld-map"`) and it is purged after 30 days.
- `hiddenBy` (which rule hid an article, for the hidden list and search) is computed in the Worker for at most a page of rows: the user's rules (at most 100) against 50 titles, well under 1 ms.

### 4. Late topic tags: hold the article until it is tagged (default; owner may reverse, Q24)

An untagged article in the scope of a **topic** rule is linked as held (2). It appears nowhere except the hidden list ("Waiting for topics") until:

- the tag step tags it (normally within 60 minutes): the same batch re-evaluates every `user_entries` row of the tagged entries, so it becomes 1 or 0;
- or, if tagging is slow or down (no `AI` binding, model and fallback both failing), the hourly maintenance run releases held rows whose entry was fetched more than 90 minutes ago, evaluating keyword rules only. So nothing waits more than about **2.5 hours**.

Why hold rather than show and then hide: the owner reads the newest articles in short sessions. Showing first would put fresh sport stories at the top of World news for up to an hour, every hour, which reads as "the filter doesn't work"; it could also mark them read by scrolling. The cost of holding is that articles in topic-filtered feeds appear up to about an hour late, and a released article lands at its published time, so it can appear below newer articles already scrolled past. Keyword rules need no tags and apply at link time, so OzBargain is never delayed. A rule "Sport, everywhere" holds every new article, which the rule editor must say plainly (UX copy).

Reversing it (show, then hide when tagged) is a one-line change to the link-time expression (never return 2) and needs no migration. Running the tag step every 15 minutes while rows are held would shorten the wait at about +3,000 neurons a day, inside the 8,000 tag cap; not chosen now.

Held rows are found through `ue_held` (one partial index, about 2 rows written per held article), so neither release path scans.

### 5. Retroactive apply, with bounds

Rules apply to articles already held, not only new ones. When a rule is created, edited or deleted, a feed moves folder, or a folder is deleted, one statement re-evaluates the user's rows in the affected feeds (old and new scope) and writes only rows whose value changes. The rows looked at:

- every hidden or held row in those feeds (through `ue_hidden`; bounded by retention), so a deleted rule never leaves anything hidden;
- every unread visible row in those feeds (through `ue_unread_feed`, at most `HIDE_APPLY_UNREAD = 5,000`), so counts are right at once;
- the newest `HIDE_APPLY_READ = 1,000` read rows in those feeds, so "All articles" lists are right for the recent past. Older read rows in scope are left visible and age out with retention (30 days). This is the one place the rule is not applied to everything held; recorded in the story.

The evaluation runs in D1 (one `UPDATE … WHERE hidden != <expr>`), not in the Worker.

**Daily write cap.** Per user per UTC day, `HIDE_DAILY_WRITES = 10,000` rows written (10%), counted in the `rate_limits` row `hide:writes:<userId>` from `meta.rows_written`. A create or edit first counts what it would change (one read-only query; also the body of `POST /api/hide-rules/preview`) and estimates 5 rows per unread row and 2 per read row that changes. If the estimate would take the day past the cap, the save is refused with `429 rate_limited` (`Retry-After` to 00:00 UTC, `details.wouldChange`) and nothing is written. **Deleting a rule, moving a feed and deleting a folder are never refused** (a user must always be able to undo a filter); they are counted. So the worst day is about 20,000 rows (cap plus undoing it), 20%.

### 6. Where each path writes (rows written, from D1's index rule)

| Event | Rows | Compared with today |
|---|---|---|
| Link, visible unread (row, `ue_all`, `ue_feed`, two unread partials, `ue_entry`) | 6 | same |
| Link, hidden at once by a keyword or an already-tagged topic (row, `ue_all`, `ue_feed`, `ue_entry`, `ue_read_old`, `ue_hidden`) | 6 | same |
| Link held (row, `ue_all`, `ue_feed`, `ue_entry`, `ue_hidden`, `ue_held`) | 6 | same |
| Release held → visible (row, two unread partials in, `ue_hidden` and `ue_held` out) | 5 | +5 |
| Release held → hidden (row, `ue_held` out, `ue_read_old` in) | 3 | +3 |
| Apply: unread visible → hidden (row, two unread partials out, `ue_read_old` in, `ue_hidden` in) | 5 | new |
| Apply: read visible → hidden (row, `ue_hidden` in) | 2 | new |
| Apply: the reverse of each | 5 / 2 | new |
| Mark read or unread on a hidden row (row only: no unread partial, already in `ue_read_old`) | 1 | cheaper |

### 7. Reading hidden articles: nothing is lost silently

- `GET /api/entries?hidden=only` lists the hidden and held articles of the current view (All, folder, feed), newest first, read and unread, each with `hidden: true` and `hiddenBy`. The Filters panel's "Show hidden" switch shows it.
- `GET /api/counts/hidden?view=&id=` gives the count for the switch's label, scanning at most `HIDDEN_COUNT_LIMIT = 1,000` rows of `ue_hidden` (so "1,000+"). It is asked only when the Filters panel opens, never polled.
- Search still finds hidden articles and marks them (`hidden: true`): the search query already reads the `user_entries` row, so this costs nothing. The owner searched for it; hiding it would be the silent loss.
- An article opened from the hidden list or search behaves like any article (read state, Open original).

### 8. Scope of the rule model

- **Everywhere rules: yes.** They cost the same as a folder rule (the apply bound covers them), and "Sponsored, everywhere" is the TID-044 case.
- **Mark as read as an alternative action: no.** Hiding already removes an article from lists and counts; a second action doubles the rule editor, the apply logic and the tests for a case the owner didn't ask for. TID-044 is folded into TID-079 and closed by it.
- At most 100 rules per user (`limit_reached`); a keyword is 2 to 100 characters after trimming. Duplicate rules (same scope, kind, value and field) are `409 conflict`.
- A future topic retirement (ADR 0021 §9) deletes rules on the retired topic in its migration.

### 9. Duplicates (ADR 0017)

The cross-feed duplicate probe ignores the user's rows with `hidden = 1`, so a story hidden in World news by "Sport" is still linked from the Formula 1 feed (no rule there) and shown. A held copy (2) still blocks a duplicate; if it is then hidden, the story shows only in the hidden list. Rare (the same story in two feeds within the hour, one under a topic rule) and accepted.

### 10. Isolation

Rules are rows of one user; every path evaluates `r.user_id = ue.user_id` and every `UPDATE` is scoped to the user (or, for the tag and release paths, evaluates each row against that row's own user's rules). The shared `entries` row is never changed by a rule. Route IDs (rule, folder, subscription) are resolved with `user_id` (`404` otherwise) and join the isolation suite (ADR 0012).

## Free-tier cost

| Item | A, per day | B, per day | Basis |
|---|---|---|---|
| Held then released visible (136 a day, +5) | 680 | 4,100 | index rule, to measure |
| Held then hidden (24 a day, +3) | 72 | 430 | to measure |
| Keyword-hidden at link (24 a day) | 0 | 0 | same rows as a visible link |
| **Writes, steady state** | **about 750 (0.75%)** | **about 4,500 (4.5%)** | |
| Rule changes (first setup: about 2,000 per folder sport rule, about 2,000 for OzBargain's state tags) | typically 0, about 4,000 on a setup day | × 3 users | estimate |
| **Writes, worst day** | **capped at about 20,000 (20%)** | per user | Decision 5 |
| Link-time rule probe (about 1 row per rule of the user, per linked row; 10 rules) | 4,000 | 24,000 | to measure |
| Tag-time re-evaluation (subscriber rows + rules per tagged entry) | 5,000 | 30,000 | to measure |
| Held release in maintenance (`ue_held`) | under 1,000 | under 3,000 | |
| Folder lists with Unread only off (+ the folder's hidden rows, about 700, on about 25 pages) | 17,500 | 52,500 | estimate |
| Hidden list and count (about 10 a day, up to about 2,000 each) | 20,000 | 60,000 | estimate |
| Rule saves and previews (about 2 × (rows looked at × (3 + rules)), a few a day) | about 50,000 on a setup day | | to measure |
| **Reads** | **about 50,000 typical (1%)**, about 100,000 on a setup day | **about 170,000 (3.4%)** | |
| Unread counts, unread lists, Recommended, topic counts | **0 extra** | 0 | partial indexes |
| **One-time migration** (rebuild the two unread partials and `ue_read_old`: about one index row per `user_entries` row, about 5,000 today; plus a read of the table per index) | **about 5,000 to 10,000 writes once (5% to 10%)** | | to measure at build |
| Storage (`hidden` about 1 byte a row, two small indexes, rules under 1 KB each) | under 1 MB | under 2 MB | |
| Worker CPU | rule routes: a JSON body and 2 to 4 statements; lists: unchanged; `hiddenBy` for 50 rows under 1 ms | | p95 ≤ 5 ms target |
| Requests, neurons | rule routes only when the owner edits; no AI | | |

With the measured production peaks (§9.9), steady state goes from 12.9% to about 14% of writes and from 9% to about 10% of reads. The worst day (heavy rule editing plus undo) adds 20% to writes; with an import day on top (§9.8: about 92%) it would exceed the quota, so the runbook says not to rework filters on an import day, and the cap is one constant.

**First limit this feature would hit:** D1 rows written, through its own daily cap, on a day of heavy rule editing. Nothing in steady state moves any quota by more than about 1 point in A.

## Consequences

- Unread counts, unread lists and Recommended need no change beyond the partial index condition, and cost what they cost today.
- Five query sites must add the new partial-index condition; a test runs every list, count and retention path against the migrated schema so a missed one fails the build.
- Four write paths share one visibility expression; the story tests the same table of cases through each path.
- Articles in topic-filtered feeds appear up to about an hour later than today (Q24).
- Old read articles beyond the newest 1,000 in scope are not re-evaluated when a rule is created; they age out within 30 days.
- The migration rebuilds three indexes once (5% to 10% of a day's writes; deploy early in the UTC day, not on an import day).
- Hidden articles are deleted 30 days after publication, read or not, where unread ones are otherwise kept 90.

## Revisit when

- Hide writes exceed 3% a day on 3 days in a week: check that rule saves are not looping, then lower `HIDE_APPLY_READ`.
- The owner finds the topic hold too slow: run the tag step every 15 minutes while `ue_held` has rows (about +3,000 neurons a day), or reverse Q24.
- A second user is added (TID-042): the daily cap is already per user; check B's figures against real use.
- The owner asks for whole-word, regex, author or URL rules, or an "only show" rule: new ADR amendment; the expression is the one place to extend.

## Amendment 1: measured at build (TID-079, 2026-12-09)

Q24 was answered by the owner on 2026-12-09: "wait until tagged". The default in Decision 4 stands and is built behind one switch, `HOLD_UNTIL_TAGGED` in `packages/shared/src/hide.ts`.

Measured on local D1 by `apps/worker/test/hide-cost.test.ts` (it prints the table; bounds are asserted so a regression fails the build). Local D1 reports fewer index rows written than the ADR's per-row estimates, which are kept as the production budget.

| Item | ADR estimate | Measured (local D1) |
|---|---|---|
| Link a row, visible / hidden / held (writes) | 6 | 6 / 6 / 6 |
| Release a held row, to visible / to hidden (writes) | 5 / 3 | 3 / 3 |
| Apply hide, unread / read (writes per article) | 5 / 2 | 3 / 3 |
| Apply show, unread / read (writes per article) | 5 / 2 | 3 / 2 |
| Mark a hidden row read (writes) | 1 | 2 |
| Unread counts with 1 rule (reads) | no extra | 157, not above the no-rule figure |
| Folder page, Unread only off (reads) | base + hidden rows | base + 2 per hidden row |
| Rule save over 1,000 unread and 1,000 read, 10 rules (reads / writes) | 2 x rows x (3 + rules) = 52,000 / 10,000 | 43,009 / 6,000 |
| Migration 0015, 5,000 `user_entries` rows (writes / reads) | 5,000 to 10,000 | 7,503 / 22,748 |

At the measured rule save a user can save about 2 rules a day before the 100,000-write daily cap matters little, and reads stay under 1% of 5 million per save. The daily write cap (10,000 per user per UTC day) is the control; undo is exempt.

### Deviations from the decision text

- Undo after delete: the create call takes `restore: true` with a ticket held in KV (`hide:undo:<user>`, 600 s), so an undo does not count against the daily cap.
- `hiddenBy` uses the sentinel `'unknown'` for a hidden row whose rule has since been deleted; held rows carry null.
- The folder probe is a correlated `NOT EXISTS`, which costs 2 reads per hidden row on a folder page with Unread only off (the ADR assumed 1).
- `embed_queue` selects `hidden != 1`, so held rows are still embedded and can be tagged.
- `wouldChange` on PATCH is the articles matching the new rule plus those matching the old one; the preview counts articles, not rows written.
- The hidden count lives under the counts query key, so a filter-panel refresh refetches it.

### Amendment 1b: read-cost bounds (2026-12-09, requested before merge)

Closes the risk below. Both bounds are in `apps/worker/src/hide/routes.ts` and tested in `hide-rules-api.test.ts`.

1. A PATCH that leaves the rule's scope, kind, topic or keyword (ignoring letter case) and field unchanged runs no apply and no preview, returns `changed { hidden: 0, shown: 0 }`, and counts against neither cap. Only the stored values are updated (one row).
2. `HIDE_DAILY_SAVES` = 30 re-evaluating saves (create, a changing edit) per user per UTC day, plus deletes, which are counted but not limited. It is stored in `rate_limits` key `hide:saves:<user>`, incremented in the same batch that adds the rows written, and read with the writes counter in one query, so there are no extra KV writes and no extra round trip. The 31st create or changing edit is refused before any scan with the writes cap's `429 rate_limited` shape (`details { wouldChange: 0, limit: 'saves' }`). Undo is exempt. A delete is counted but never refused, by this cap or the writes cap, so a user can always remove a filter; deletes after the 30th add to the count, which only affects the next create or edit.
3. At the measured 43,009 reads a save, 30 saves bound filter reads to about 1.3 million a day (26% of 5 million) per user, and 2.6 million with a second user. This replaces the open risk below, which is now bounded.

### Open risk

(Closed by Amendment 1b.) There was no read cap on repeated no-op rule saves (each costs about 43,000 reads at the 10-rule, 2,000-row bound). The preview is limited to 6 per session with an 800 ms debounce, but a script could repeat saves. Revisit if hide reads exceed 3% of the daily budget.

## Amended by ADR 0025 (2026-12-10, TID-087)

Held articles now normally wait about 12 minutes, not up to an hour. `HIDE_HOLD_RELEASE_S` drops from 90 to 30 minutes, so nothing is held for more than about 1.5 hours. The UI copy now says "usually within 15 minutes". See ADR 0025 §3.
