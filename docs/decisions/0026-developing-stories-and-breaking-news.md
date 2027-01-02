# 0026. Developing stories: a looser grouping above stories, an AI-written heading, and a Breaking News section

- Status: **Accepted with Amendments 1 and 2** (end of file: the owner's answers, calibration and build measurements; stable headings, and AI-assisted matching rejected). Originally **Proposed** (product-manager, 2026-12-28). The design is the PM's. Owner questions Q32 to Q36 (spec §16.1) each have a recommended default, so the build is not blocked; Q32 (a new Workers AI use) needs the owner's yes before the heading part merges, because it reverses "Won't do: AI features" for one more feature.
- Date: 2026-12-28
- Deciders: owner (feature; Q32 to Q36), product-manager (method, storage, thresholds to calibrate, caps, list semantics)
- Stories: TID-089. Builds on ADR 0024 (story grouping, `entries.story_id`, the group step, the list placement rule), ADR 0025 (15-minute refresh, tag gate), ADR 0021 (Workers AI chat model, neuron caps), ADR 0023 (hide rules), ADR 0012 (isolation).
- Limits re-checked **2026-12-28** against developers.cloudflare.com: Workers limits (page modified 2026-12-22): Free 100,000 requests a day, 10 ms CPU per HTTP request and per Cron Trigger, 50 external and 1,000 internal subrequests, 128 MB, 5 Cron Triggers. D1 limits (modified 2026-12-23): 500 MB per database, 100 bound parameters, 100 KB per statement, and **queries per Worker invocation now 1,000 on Free** (was 50; a `batch()` counts as one). D1 pricing (2026-10-30): 5,000,000 rows read and 100,000 rows written a day on Free, queries fail past them until 00:00 UTC, an index adds a written row. Workers AI pricing (2026-12-23): 10,000 neurons a day free, calls fail past it on Free; `llama-3.3-70b-instruct-fp8-fast` 26,668 / 204,805 neurons per million input / output tokens; `llama-3.1-8b-instruct-fp8-fast` 4,119 / 34,868; `bge-small-en-v1.5` 1,841.

## Context

On 2026-12-28 the owner wrote:

> For times like now where there's many articles in my feed on the same breaking news (at the moment: US Strikes on Cuba):
> - it would be highly beneficial to group all of them together under a common heading so I can read all those headlines at once. I'm not sure whether we need to change the horizontal scrolling widget to just include all the articles or not?
> - have a new section at the top of all articles screen - Breaking News - which lists the major common headlines

### What production shows (read-only D1, 2026-12-28)

- Last 3 days: **66 articles with Cuba or Havana in the title** from Al Jazeera, BBC, the Guardian, ABC Top Stories and Daring Fireball. Only **14 are in stories** (5 stories of 2 to 6: CARICOM mediation, strike launched, retaliation warning, Cuba responds, "direct threat"); **52 have `story_id` NULL**. The TID-086 rule (best cosine 0.82, mean 0.80, cap 10, cross-feed) is working as designed: it groups *the same report*. A developing story has many angles (reactions, explainers, timelines, markets, protests, history), which are not the same report.
- **The vectors are retrievable.** `entry_embeddings.vec` holds every embedded entry as base64 `[float32 scale][384 × int8]` (ADR 0018). 767 of 788 entries fetched in the last 3 days have one. Pairwise cosines can be computed exactly as the Worker does. The exploration below read about 2,500 rows once.

### The Cuba articles in embedding space (4-day export, 975 embedded entries, 69 Cuba/Havana/Cuban titles)

| Measure | Value |
|---|---|
| Pairwise cosine between Cuba articles | median **0.65** (10th percentile 0.57, 90th 0.74) |
| Cosine of each Cuba article with the Cuba **centroid** | minimum **0.70**, median 0.78 |
| Best non-Cuba article against that centroid | 0.78 (Iran rejects US talks), then 0.73, then everything at 0.68 or below |

So **pairwise thresholds cannot gather the story** (the median pair is 0.65, where "same topic, different event" pairs live), but **a centroid can**: the story's articles sit around its centre, and unrelated news sits further out.

### Replay of candidate rules (Python over the export, same window and pool as the group step)

The rule replayed: process entries in fetch order against the previous 500 within 48 hours. An entry joins the developing story whose centroid (the mean of its members in the pool) is closest, if that cosine is at least `Tc`. Otherwise it seeds a new one with its best cross-feed unassigned match at cosine at least `Ts`. An entry in a TID-086 story takes that story's developing story. With **absorb**, after each placement the unassigned pool entries within `Tc` of the touched centroid join too, so earlier articles join a story that forms later.

| Tc / Ts | Absorb | Cuba articles in the largest group | Non-Cuba articles in it | Entries grouped | Groups of 5 or more |
|---|---|---|---|---|---|
| 0.72 / 0.78 | no | 47 / 69 | 1 | 27% | 14, several merge themes (Christmas weather in two countries; Pope plus Ukraine truce) |
| 0.74 / 0.82 | yes | 54 / 69 | 1 | 29% | 17, four merge themes (weather, disasters, crowd crushes, Congo floods plus Ebola) |
| **0.76 / 0.82** | **yes** | **52 / 69 (75%)** | **1** (Iran rejects US talks) | **27%** | **20, each one developing story** by title review: Bangladesh/Hasina return (16), Russia–Ukraine Christmas truce (16), US chip export bill (15), Israel–Hezbollah strikes (14), US holiday storms (9), Ecuador/Peru landslides (8), Pakistan shuts Al Jazeera bureau (6), Serbia election (6), Cameroon concert crush (6), Megaspeed charges (6) and others |
| 0.78 / 0.82 | yes | 39 / 69 | 0 | 24% | 18, clean; Cuba split |

At 0.76 / 0.82 most of the 17 Cuba titles left out are not the strike story at all ("Cuba approves homegrown Alzheimer's drug", "Miami's Cuban exiles pin hopes on Marco Rubio") or are early warship-sighting pieces from before the story formed. The Israel–Lebanon news splits into two or three groups, which is the safe failure (under-grouping).

**"Breaking" in the same replay** (hourly snapshots over the last 2 days, rule "at least N articles from at least F feeds in the last 24 hours"): at 8 articles from 3 feeds, **0 to 2 stories qualify in any hour (mean 0.8)**. The Cuba story qualifies from the hour the strike was reported and every hour since. At 6 from 3 it is 0 to 4 (mean 1.4). At 19:51 UTC on 2026-12-28, 8 from 3 picks Cuba (46 articles, 5 feeds) and Bangladesh (9, 4); 6 from 3 adds the chip bill and Megaspeed.

These are exploration numbers from one news week, labelled by title only. The thresholds are **starting values for the calibration run** (Decision 8), not final.

## Options

### How to gather a developing story

| | (a) Lower the TID-086 thresholds | (b) **Second label: centroid clustering over the stored vectors** (chosen) | (c) Keyword or named-entity clusters | (d) LLM clustering of titles |
|---|---|---|---|---|
| Gathers Cuba | No: pairs are around 0.65, where unrelated same-topic pairs also sit; stories would chain into topics | **Yes**: 52 of 69 in one group, 1 stray | Partly ("Cuba" in the title), and misses "Havana", "Díaz-Canel" and explainers; breaks on other languages and synonyms | Probably best |
| Damage to existing cards | Breaks TID-086's 95% pair precision and the horizontal card (10 panels) | None: stories and cards unchanged | None | None |
| Cost | none | 1 column, 1 small table, a few ms of CPU in the existing group invocation, 0 extra reads per call worth counting | an NER or keyword index: new storage and writes | neurons for every article (thousands a day), against a 10,000 free allowance already 35% used |

### Where the heading comes from

| | (a) The lead article's title | (b) **One Workers AI call per developing story, refreshed when it doubles** (chosen, Q32) | (c) Most frequent words or entities |
|---|---|---|---|
| "US strikes on Cuba" | No: "Trump: Cuba was 'a direct threat to our homeland'" | Yes | Unreadable ("Cuba US Trump strike") |
| Cost | 0 | about 14 neurons a heading, about 10 to 20 headings a day: **150 to 300 neurons (2% to 3%)**, capped at 500 | 0 |

### How the list shows a developing story

- **Stretch the horizontal row to every article.** Rejected (and this answers the owner's question): a 50-panel sideways row is slow to scan, hides the count, and breaks the 10-panel cap and paging rule of ADR 0024. The row stays for TID-086 stories, which are 2 to 10 reports of one thing.
- **A developing-story card plus its own screen** (chosen): a heading, the unread and source counts, the newest headlines, and "See all N". Tapping it opens a vertical list of every headline. TID-086 stories stay together inside it.

### Where Breaking News appears, and duplicates

- **Section at the top of All articles, its articles removed from the list below** (chosen, Q33, Q36). The list stays one article in one place, and the section *is* the grouping.
- Section plus the articles below as well: rejected, every Cuba article would appear twice, and mark-read-on-scroll would clear them unseen.
- Section in every view: rejected; a folder or topic view is already narrowed, so it gets an inline developing-story card instead.

## Decision

### 1. Storage: a second global label, and a small table

Migration `0019_developing_stories.sql`:

```sql
ALTER TABLE entries ADD COLUMN event_id INTEGER;           -- NULL = in no developing story
CREATE INDEX entries_event ON entries(event_id) WHERE event_id IS NOT NULL;
CREATE TABLE news_events (
  id          INTEGER PRIMARY KEY,                         -- its own id, never an entry id
  heading     TEXT,                                        -- NULL until written; plain text, at most 80 characters
  heading_src INTEGER NOT NULL DEFAULT 0,                  -- 0 none or fallback, 1 Workers AI
  heading_n   INTEGER NOT NULL DEFAULT 0,                  -- members when the heading was written
  members     INTEGER NOT NULL DEFAULT 0,                  -- all labelled entries, every feed (pre-filter only)
  feed_ids    TEXT NOT NULL DEFAULT '[]',                  -- JSON array of distinct feed ids (pre-filter only)
  first_at    INTEGER NOT NULL,
  last_at     INTEGER NOT NULL                             -- newest member's fetched_at
);
CREATE INDEX news_events_last ON news_events(last_at);
```

- Global, like `story_id`, for the same reasons (ADR 0024 §1): one label per article, whatever the number of subscribers. What a user sees is decided per user from their own `user_entries` rows. `news_events` holds no user data; `members` and `feed_ids` are used only to pre-filter, never shown (the API shows the caller's own counts).
- The `news_events.id` is its own number, so the API can carry it (the developing-story screen needs a route) without exposing an entry ID from another user's feed.
- **Retention:** the hourly maintenance run deletes `news_events` rows with `last_at` older than 7 days (about 10 to 30 a day). `entries.event_id` stays as a harmless label until the entry goes.

### 2. The rule (pure, in `apps/worker/src/recommend/events.ts`; constants in `packages/shared/src/events.ts`)

Runs **in the same `Recommender.groupEntries` invocation, after the TID-086 story rule**, over the same pool (the newest 500 embedded entries within 48 hours, which the call already reads, now also selecting `event_id`). For each new entry `N` of the chunk, in ascending ID order:

1. **Story first.** If `N` is in a story (now or just given one) and a member of that story has an `event_id`, `N` takes it.
2. **Centroid join.** Otherwise, for each developing story with members in the pool, the centroid is the normalised mean of those members' vectors (computed once per call, updated in memory as entries join). `N` joins the one with the highest cosine if it is at least `EVENT_CENTROID_COSINE` (start **0.76**). Same-feed members count: a developing story is largely one outlet's coverage.
3. **Seed.** Otherwise, if `N`'s best **cross-feed** match among pool entries with no `event_id` has cosine at least `EVENT_SEED_COSINE` (start **0.82**, the same as `STORY_MIN_COSINE`), both get a new developing story.
4. **Absorb.** After the chunk is placed, for each developing story touched in this call, every pool entry with no `event_id`, fetched within `EVENT_ABSORB_S` (24 hours), whose cosine with the updated centroid is at least `EVENT_CENTROID_COSINE`, joins it. Absorb runs once per touched story per call, not once per entry, to bound CPU.
5. **Never move, never merge.** Every write is NULL to a value (`WHERE event_id IS NULL`). Two developing stories about one event are possible (the accepted failure). No size cap: the window bounds it.

**Writes, one `DB.batch()` per call:** `UPDATE entries SET event_id = … FROM json_each(?) … WHERE event_id IS NULL`, plus one upsert of `news_events` per story touched (`members`, `feed_ids`, `last_at`; new rows for seeds). No AI call in this step.

### 3. Headings (Workers AI, Q32)

- **When** (the "doubles" rule here is superseded by Amendment 2: one AI heading, then kept). In the same dispatcher tick, after grouping, **only when a group call labelled something** (about 140 ticks a day), one statement finds up to `HEADING_PER_TICK` = 3 `news_events` with `last_at` in the last 24 hours, `members >= EVENT_HEADING_MIN` (5), and `heading_n = 0` or `members >= 2 × heading_n`. Each due story gets one call through a new `Recommender.headEvents(ids)` entrypoint (own invocation; the AI call is I/O, not CPU).
- **Call.** `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (already used for tagging), with a fixed system prompt (write a neutral news heading of at most 8 words, no quotes, no trailing full stop) and the titles of the story's newest 12 members, clipped to 120 characters each. About 400 input and at most 16 output tokens: **about 14 neurons a call**.
- **Strict parse.** The first line, trimmed, markup and control characters stripped, 3 to 80 characters. Anything else is a failure. Titles are untrusted (a prompt-injection attempt can at worst produce an odd 80-character text heading, rendered as text, never HTML or a link).
- **Cap.** Its own daily counter `ai:heading`, `EVENT_HEADING_DAILY_NEURONS` = **500**, checked before each call. With the embed cap (1,500) and the tag cap (8,000) the three caps total exactly 10,000, so no call fails for lack of free allowance.
- **Fallback.** No AI binding, the cap reached, a failed call or a failed parse: the heading is the title of the story's largest TID-086 story's newest member, or of its newest member, with `heading_src = 0`, and `heading_n` is not moved, so the next due tick retries. The API always returns a heading.
- **Growth.** ~~Re-written at 5, 10, 20, 40 and 80 members~~ Superseded by Amendment 2: one AI heading per developing story.

### 4. Breaking (per user, at read time)

A developing story is **breaking for a user** when, among that user's own visible articles (`hidden = 0`, read or unread) in it:

- at least `BREAKING_MIN_ARTICLES` (start **8**) were fetched in the last `BREAKING_WINDOW_S` (24 hours),
- from at least `BREAKING_MIN_SOURCES` (start **3**) of their feeds,
- the newest was fetched within `BREAKING_FRESH_S` (start **12 hours**),
- and at least one is unread.

At most `BREAKING_MAX` = **3** are breaking at once, ordered by the number of the user's articles in the last 24 hours, then by the newest article. (Q35.)

**How it is read.** `news_events` rows with `last_at` within 12 hours, `members >= 8` and at least 3 `feed_ids` are the pre-filter (a handful of rows through `news_events_last`). For each (at most `BREAKING_CANDIDATES` = 6), the members come through `entries_event`, each joined to the caller's `user_entries` row by primary key (about 3 rows a member). The result is decided once per list, on its first page, at `asOf`.

### 5. The list

- **All articles, unread, no topic chip, grouped (`group=stories`), either sort:** the first page carries `breaking` (0 to 3 developing stories). The cursor carries their IDs (`x`), and **every page leaves out the caller's articles in those developing stories**, read or unread, so nothing appears twice (Q33). A TID-086 story whose members are in a breaking developing story is left out with them. Mark all as read is unchanged: it still marks every unread visible article in the view, including those in the section.
- **Folder lists and topic-chip lists (grouped, unread):** the breaking set is decided the same way (over All, so the same stories are breaking everywhere), and a breaking developing story shows **inline as one developing-story card** at its first qualifying member's position (the ADR 0024 §4 rule with `event_id` in place of `story_id`, no 10 cap, and at least 2 qualifying members in the view; with 1 it is a plain row or a story card as today). Its other members are skipped on every page.
- **Developing stories that are not breaking** show as today: story cards and plain rows. (A smaller developing story getting a card is a later story.)
- **Not in:** feed views, "All articles" lists (Unread only off), Show hidden, search. Counts and badges count articles (Q25 unchanged).
- **Reading.** Opening a headline marks only that article read. With mark-read-on-scroll on, scrolling past a Breaking News row or an inline developing-story card marks **all** of that story's unread articles read (Q34, the owner's answer, amendment 1). `EVENT_SCROLL_MARKS` (`'shown'` | `'none'` | `'all'`, now `'all'`) is the one-line switch.

### 6. The developing-story screen

`GET /api/events/:id` returns the heading and the caller's visible articles in the developing story, at most `EVENT_SCREEN_MAX` = 200, newest first, with the members of one TID-086 story kept together at the position of its newest member, and each article's read state. An ID that is not a plain integer, does not exist, or in which the caller has no visible article is `404 not_found` (no difference between them). The screen shows unread articles, then the read ones collapsed under "Already read (N)". "Mark all read" marks every unread article on it through the existing `POST /api/entries/read-state` (at most 200 IDs, under its 1,000 limit), with Undo.

### 7. Backfill

So the feature is useful on the day it ships, a one-time backfill runs the rule over the newest 500 embedded entries in fetch order, in chunks of `GROUP_CHUNK` through `groupEntries` (one chunk a tick, driven by a `rate_limits` marker, about 63 ticks), then stops. About **67,000 rows read and at most 1,500 written, once**. Stories (`story_id`) are not backfilled (ADR 0024 unchanged).

### 8. Calibration on production data before the thresholds are final

The same method as ADR 0024 §7, extended (`apps/worker/scripts/replay-stories.mjs` gains the event rule, or a sibling `replay-events.mjs` calls the shipped pure function):

1. Export 7 days of embedded entries read-only (about 7,000 rows read, once; vectors stay out of the repository).
2. Replay at `EVENT_CENTROID_COSINE` 0.72 to 0.80 in steps of 0.02, with `EVENT_SEED_COSINE` 0.80 and 0.82.
3. Label **every developing story of 5 or more** and a random sample of 20 of 2 to 4 against a written rubric: *one developing story* (one news event and its direct consequences: reactions, explainers, timelines, markets, protests about it) or *mixed*. For each developing story of 5 or more, count the members that don't belong.
4. **Targets:** developing-story precision **≥ 85%** (stories of 5 or more that are one developing story), member precision **≥ 95%** (members that belong, over all stories of 5 or more), and the **Cuba check**: of the Cuba/Havana-titled articles fetched 2026-12-26 to 2026-12-28 that the labeller marks as part of the US–Cuba strike story, **at least 70% are in one developing story**. The lowest `EVENT_CENTROID_COSINE` that meets all three is chosen.
5. **Breaking replay:** hourly snapshots over the 7 days with the chosen constants. `BREAKING_MIN_ARTICLES`, `BREAKING_MIN_SOURCES` and `BREAKING_FRESH_S` are set so that **no hour has more than 3** breaking, **at most 10% of hours have 3**, and the Cuba story is breaking within 2 hours of its first strike report. Record what was breaking at each 6-hour mark.
6. **Stop rule:** if no centroid threshold meets the precision targets with at least 50% on the Cuba check, the build stops and the PM goes back to the owner (an LLM check of joins, or not shipping).

## Free-tier cost

Production: one user, about 470 linked articles a day (spec §9.2 scenario A is 400). From the replay: about 27% of articles get a developing story (about 130 a day), about 10 new developing stories a day, about 5 a day reach 5 members. Scenario B (3 users, 800 articles) in brackets.

| Item | Per day | Basis |
|---|---|---|
| **Rows written**: `event_id` and its index row, 2 per labelled article | about 260 (520) | the index rule, as TID-086's measured 2 per labelled entry |
| `news_events` upserts: row plus `news_events_last`, about 2 per story touched per call; about 140 calls touch one | about 280 (560) | one upsert per touched story per call |
| New `news_events` rows, headings, retention deletes | about 80 | 10 new × 2, 15 heading updates × 1, 20 deletes × 2 |
| Index rows removed when entries go (about 30 to 90 days later) | about 130 | |
| **Writes total** | **about 750 (0.75%)** [about 1,400 (1.4%)] | production peak 15% (spec §9.8) goes to about 16% |
| **Rows read**: group call reads `event_id` on the same pool rows, plus `news_events` by ID for stories in the pool (about 40) | about +12,000 (0.25%) | 310 calls a day × 40 |
| Heading gate (only on ticks that labelled something) and heading calls (12 member titles each) | about 2,000 | 140 × about 10, plus 15 × about 40 |
| Breaking set on the first page of All and folder lists: pre-filter about 10 rows plus about 3 rows per member of up to 6 candidates (a Cuba-sized day: 66 + 30 + 20 members) | about 360 a first page × 200 first pages = **about 72,000 (1.4%)** | ADR 0024's member lookup is about 3 rows a member |
| Later pages: `event_id` comes on the `entries` row the grouped scan already joins | 0 extra per row; left-out rows make pages shorter, about 1 extra page per full scroll: about +10,000 | |
| Inline developing-story cards in folder lists (members of breaking stories in the folder, about 3 rows each) | about +15,000 | 50 folder pages × about 300 |
| Developing-story screen (at most 200 members × about 4 rows) | about 3,000 | 10 opens × about 270 (Cuba-sized) |
| **Reads total** | **about 115,000 (2.3%)** [about 300,000 (6%)] | production peak about 12% goes to about 14% |
| One-time backfill | 67,000 read, at most 1,500 written, once | Decision 7 |
| **Requests** | about +15 (`headEvents` calls), plus about 63 once for the backfill | the event rule runs in the existing group invocation |
| **Neurons** | **150 to 300 (2% to 3%)**, capped at 500 | 14 per heading × 10 to 20 |
| **CPU**, group invocation | measured p95 2.9 ms today; adds centroids (one pass over up to 500 vectors), up to about 60 centroid cosines per entry, and absorb (up to 500 cosines per touched story, usually 1 or 2): about 0.5 to 1 million more multiply-adds, **estimated +1.5 to 2.5 ms, so p95 about 5 ms**. Target **p95 ≤ 7 ms**, measured | the measured rate: 1.14 million multiply-adds plus decode at 2.9 ms |
| CPU, list | breaking set and placement over at most about 150 members: under 1 ms | |
| Storage | `event_id` and index rows for about 130 articles a day, `news_events` for 7 days: **under 1 MB** | |

**First limit this feature would hit: CPU in the group invocation**, because it now does both rules in one 10 ms budget. The lever is one constant: `GROUP_CHUNK` from 8 to 4. Most ticks embed 1 to 3 articles, so this rarely adds a call (at most about +60 calls and +64,000 rows read on a burst day). If even 4 is over target, the event rule moves to its own invocation over the same pool, which re-reads about 1,064 rows per call (+330,000 a day, 6.6%) and needs an amendment. The first *daily* quota it moves is rows read (+2.3 points), through the breaking set on first pages; the lever is caching that set per user for 5 minutes in the client's first-page response (already persisted by TanStack Query) rather than recomputing on every pull to refresh, or `BREAKING_CANDIDATES` 6 to 3.

**Headline unchanged:** D1 rows written is still the first daily quota overall (spec §9.8); this adds under 1 point.

## Consequences

- Two levels of grouping: **stories** (TID-086, one report from several outlets, sideways card) inside **developing stories** (this ADR, all angles on one news event, a heading and a vertical screen). Only breaking developing stories are shown as such for now.
- The All articles list changes shape while something is breaking: the section at the top, and fewer articles below. The unread count in the drawer does not change (it counts articles).
- A developing story's membership is fixed as articles arrive; a story that splits into two angles stays split. Accepted, as in ADR 0024.
- A heading may be a fallback title on a day the AI is out or capped; it is rewritten later.
- With a second user (TID-042), a heading can be written from titles in feeds that user doesn't follow. It is a neutral summary of public news, and every count and headline shown is the user's own. Recorded, accepted.
- The SPA's list query key already includes `group`; the persisted first page carries `breaking`, so offline shows the last section.

## Revisit when

- The owner reports wrong groupings or wrong breaking stories: re-run the replay on that week, tighten `EVENT_CENTROID_COSINE`.
- Group-invocation CPU p95 measured over 7 ms in production analytics: `GROUP_CHUNK` 4.
- Reads from first pages pass 3% of the daily quota: cache the breaking set, or fewer candidates.
- The owner wants smaller developing stories as cards too, or a "Developing" section beyond Breaking: a follow-up story (the data is already there).

## Amendment 1 (2026-12-28): owner answers, calibration and build

### Owner answers
- Q32 yes (Workers AI heading, title fallback, 500 neurons a day). Q33 yes. Q36 yes.
- **Q34, changed:** "There will be times that I'm just not interested in the breaking story - so scrolling past should mark all as read." A section row or inline card scrolled past marks all its unread articles read. Payloads carry `members` (ID, subscription, read flag) so the client needs no extra reads.
- **Q35, changed by the owner:** breaking is at least **5** articles from at least **2** feeds in 24 hours, the newest within 12 hours, at least one unread; at most **3 shown**, biggest first, then newest. This replaces 8 / 3 above and the calibration's 7 / 4.

### Calibration (docs/testing/breaking-news-2026-12-28/, signed off by the orchestrator on the owner's behalf)
- `EVENT_CENTROID_COSINE` **0.77**, `EVENT_SEED_COSINE` **0.82** (a round value; the replay's 0.771 was fitted). At 0.77: story precision 90.9%, member precision 94.9% (one member short of 95%), Cuba about 70%.
- The shipped `groupEvents` was re-run over the replay's 2,696 entries with the replay's tick order: identical to the port (641 labelled, 111 groups, the same 4,579 grouped pairs).
- Breaking at 5 / 2: Cuba breaks 35 minutes after the first strike report was fetched. 24 of 168 hours (14%) had more than 3 qualifying; the owner accepts that the display caps at 3. AC4's breaking targets are now: Cuba within 2 hours, and never more than 3 shown.
- `BREAKING_CANDIDATES` **12** (was 6): up to 11 stories passed the pre-filter in an hour, and more than 6 in 104 of 168 hours. Candidates are ordered by `members`, then `last_at`, then ID, all descending.

### Measured in the build (local D1 and workerd; the simulator's row counts, not production)
| Item | Measured |
|---|---|
| Breaking set, 10 candidates / 93 members (the median hour) | 318 rows read |
| Breaking set, 12 candidates / 154 members (the heaviest hour) | 509 rows read (ADR estimate about 360) |
| Group call, 8 entries over 500 (4 join both ways) | 1,121 rows read, 32 written |
| `GET /api/events/:id`, 66 members | 199 rows read |
| Three headings | 7 rows written; fake-model charge only |
| Pure work of a full group call (decode 508, both rules) | p95 4.9 to 5.8 ms run alone; up to 10 ms when other test files run beside it |

A first page reads about 3.3 rows per candidate member. At 200 first pages a day that is about 64,000 rows (median) to 102,000 (heaviest), 1.3% to 2% of the daily quota. Fetching every 5 minutes (TID-090) changes how the same articles are spread over ticks, not how many there are.

### Differences from the text above
- The migration is `0019_developing_stories.sql` (0018 is TID-090's).
- Only AI headings are stored. The fallback is worked out per reader from their own articles, so a stored title can never carry another user's feed.
- When an article is labelled, the other reports of its story follow it.
- Retention keeps the highest `news_events.id` so an ID is never reused.
- The backfill is not automatic: it starts when `apps/worker/scripts/backfill-events.sql` is run by hand, after approval.
- The newest-sort cursor uses `x`; the Recommended cursor uses `ev` (it already had an `x`); folder and topic cursors carry `k`.
- The story screen has no pull to refresh (it refetches on every visit). There is no persisted query cache in the app yet (TID-023), so AC14's offline copy lasts only while the page is open.

## Amendment 2 (2027-01-02): headings are kept; AI-assisted matching tried and rejected

### Stable headings (owner-approved)
- The first AI heading of a developing story is kept for good. A heading is due only when a story has 5 or more members and no AI heading (`heading_n = 0`). The title fallback is never stored, so a story showing it still gets its first AI heading on a later tick. This replaces "rewritten each time it doubles" (Decision 3).
- Why: rewriting moved stories off their original news ("US Attack on Cuba Sparks Global Reaction", "Formula One 2026 Season Review").
- Headings already stored stay as they are, including ones that had already drifted. No migration and no change to matching.
- Neurons: one call of about 14 neurons per story, about 5 stories a day reaching 5 members, so **about 70 a day (under 1% of the free 10,000)**, against 150 to 300 before (estimate, not measured in production). The 500 cap is unchanged. A few fewer rows are written.

### AI-assisted matching: not built
Asking the tag model whether a near-miss article belongs to a developing story was replayed twice (docs/testing/ai-event-matching-2027-01-02/README.md). The confirming run failed both checks: 58% of the extra joins were wrong (target at most 10%), member precision of the 20 largest fell to 80.5% (target at least 95%), and the combined prompt cut topic-tag recall from 84.6% to 72.3%. No floor between 0.70 and 0.80 passed. The embedding rule (0.77 / 0.82) and the tagging prompt are unchanged. A retry would need a new design (joins limited to stories that are one event) and its own replay.

