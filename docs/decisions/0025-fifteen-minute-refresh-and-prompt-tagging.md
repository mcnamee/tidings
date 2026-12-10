# 0025. Refresh every 15 minutes, and tag new articles within about 10 minutes of arriving

- Status: **Accepted** (product-manager, 2026-12-10). The 15-minute interval is the owner's request. The tag wait (10 minutes) is the PM's choice against the neuron cap, and the owner can change it (Q27, spec §16.1).
- Date: 2026-12-10
- Deciders: owner (asked for 15-minute checks and tagging soon after), product-manager (interval mechanics, backoff, tag trigger, caps)
- Stories: TID-087. Amends ADR 0004 (refresh capacity), ADR 0013 (import first-fetch cap), ADR 0021 (when the tag step runs) and ADR 0023 §4 (how long an article is held).
- Limits re-checked 2026-12-10 against developers.cloudflare.com. Workers limits (page modified 2026-11-25): Free plan 100,000 requests a day, 10 ms CPU per HTTP request and per Cron Trigger, 50 subrequests per invocation and 1,000 to internal services, 6 open connections, 128 MB, 5 Cron Triggers, 15 min Cron wall time. D1 limits (2026-11-30) and D1 pricing (2026-10-30): 5,000,000 rows read and 100,000 rows written a day, 500 MB per database, 50 queries per invocation, 100 bound parameters, an index adds a written row. Workers AI pricing (2026-12-09): 10,000 neurons a day free, and past that calls fail until 00:00 UTC. `llama-3.3-70b-instruct-fp8-fast` costs 26,668 neurons per million input tokens and 204,805 per million output tokens, with no cached-input rate. `bge-small-en-v1.5` costs 1,841 per million. **All unchanged** from spec §9.1.

## Context

On 2026-12-10 the owner asked: "Can we check feeds every 15 mins too, then 2 mins after feed check, run AI tagging."

Today every feed is leased every 1,800 s (FR-RF-1), one at a time by `next_fetch_at` (spec §7.1). Feeds are spread across the half hour because of jitter, so they are not all checked at once. Tagging runs once an hour at minute 41 (spec §7.9, `TAG_FLUSH_MINUTE`). That means an article in the scope of a topic hide rule is held for up to about an hour (FR-HR-4), and the UI says "usually within an hour".

Because fetches are staggered, there is no single moment that counts as "2 minutes after the feed check". Some feed is checked in most minutes. The owner's real need is for an article to be tagged soon after it arrives, and in practice that means soon after it is embedded, because the embed step runs in the same minute as the refresh.

### Production, measured 2026-12-10 (read-only D1 queries, about 09:05 UTC)

| Measure | Value |
|---|---|
| Feeds | 21: 20 `ok`, 1 `dead`. All have `fetch_interval_s = 1800`, all have subscribers, and none are parked. One user. |
| Conditional GET support (`ok` feeds) | 15 send an ETag and 9 send Last-Modified. 4 send neither, so they always return the full body and only the body hash stops a re-parse. |
| New linked articles a day (2026-12-02 to 12-09) | 301, 509, 434, 328, 335, 457, 483, 465. Mean about 415, peak 509. All were embedded and all were tagged, with 0 fallback tags. |
| Arrival pattern on 2026-12-09 | 477 new entries came from **250 fetches that found new items** (out of about 960). Busy feeds found new items in 31 to 40 of their 48 daily checks. Arrivals are spread across every hour, from 8 to 30 an hour. |
| `ai:tag` counter for 2026-12-10 at 09:05 UTC | **760 neurons for 158 articles in 9 hourly runs** (about 4.8 an article, because hourly batches are often partly empty). **Note:** this is today's counter. The `rate_limits` row only keeps the current UTC day, so yesterday's figure is not stored. Using the cost model below, 2026-12-09's 465 articles cost about 2,100. |
| `ai:tokens` (embed) for 2026-12-10 | 15,119 tokens, about 28 neurons |
| Tag work-list query (`findUntagged`, newest 5,000 IDs) | **5,004 rows read** per run, and the upgrade query (`findFallbackTagged`) reads another **5,002**. Spec §9.5 estimated 1,000 to 3,000. So the hourly run reads about 10,000 rows, which is about 240,000 a day (4.8%). This cost exists today; this ADR does not add to it. |
| Proposed tag gate probe (entries above the last-run marker, 7 IDs in range) | **10 rows read** |

### What a tag call costs

The system prompt (28 topics with their descriptions, plus instructions) is 3,361 characters, about 830 tokens with the chat template. Each article adds about 48 input tokens (title and summary, clipped to 400 characters) and about 7.5 output tokens. At the model's price:

> **neurons per call ≈ 22 + 2.8 × articles**

This agrees with the measurements: a batch of 20 is 78 by the model and was measured at 74 to 84 (TID-077). Today's counter gives 9 runs and about 13 calls for 158 articles: 13 × 22 + 158 × 2.8 = 728, against 760 on the counter, where the difference is the per-call rounding up. **The fixed part of every call is about 22 neurons**, so the number of calls drives the cost, not the number of articles. A trigger that sends one article per call costs about 25 neurons per article. A full batch of 20 costs about 3.9 per article.

## Options

### 1. Refresh interval

| | (a) Keep 30 min | (b) **15 min for every feed** | (c) 15 min only for busy feeds |
|---|---|---|---|
| Owner's ask | No | Yes | Partly |
| Work | none | one constant, one migration, a backoff floor | needs per-feed heuristics, which belong to TID-029 |
| Cost | – | the numbers below | less |

### 2. When the tag step runs

Figures are for production volume: about 470 articles a day, and about 310 minutes a day in which a refresh brings new items at 15-minute checks (the 250 measured at 30 minutes, modelled per feed with Poisson arrivals). "Wait" is the time from an article being fetched to being tagged.

| Option | Calls a day | Neurons a day | Mean wait | Longest wait | Busy day (800 articles, steady arrivals) |
|---|---|---|---|---|---|
| Today: hourly at :41 | about 34 | about 2,100 | about 30 min | about 60 min | about 3,300 |
| (A) The owner's literal ask: every minute, once an article is 2 minutes old | about 300 | **about 7,900 (99% of the 8,000 cap)** | about 2.5 min | about 3 min | **over the cap**, so the rest of the day falls back to the less accurate embedding tags |
| (B) Every 15 minutes | 96 | about 3,450 | about 8 min | about 16 min | about 4,350 |
| (C) **Due when the oldest untagged article is at least 2 minutes old and either 20 are waiting or the oldest has waited 10 minutes** | about 92 | **about 3,350 (42% of the cap)** | about 6 min | about 12 min | **at most about 5,100 (64%)**: at most 131 wait-triggered calls a day (one every 11 minutes) |
| (C5) As C with a 5-minute wait | about 135 | about 4,300 (54%) | about 4 min | about 7 min | **up to about 7,500 (94%)** |
| (D) As C, but articles held by a topic rule go after 2 minutes | about 200 | about 5,700 (71%) | 3 min for held articles | 4 min for held articles | close to the cap |

## Decision

### 1. Every feed is checked every 15 minutes

- `FETCH_INTERVAL_S` = **900** (renamed from `DEFAULT_FETCH_INTERVAL_S`, in `apps/worker/src/refresh/backoff.ts`). Migration `0017_fetch_interval_15m.sql` runs `UPDATE feeds SET fetch_interval_s = 900 WHERE fetch_interval_s = 1800`. That is 21 rows written in production, because the column has no index. SQLite cannot change a column's `DEFAULT` without rebuilding the table, so the three `INSERT INTO feeds` statements (subscribe, change of feed URL, OPML import) set `fetch_interval_s` explicitly. **Existing feeds move to 900 s**, as the owner asked for all feeds. Each feed moves at its next lease, so no feed is fetched twice in a row.
- **Failing feeds are not checked more often.** Backoff uses `max(fetch_interval_s, BACKOFF_BASE_S = 1800) × 2^error_count`, so the §7.4 schedule (1, 2, 4, 8 and 16 h, then daily, and `dead` after 20 failures in about 15 days) stays the same. The `Retry-After` floor stays at 1,800 s: if a publisher asks us to slow down, we wait at least 30 minutes. Dead feeds are still checked daily and `410` still stops fetching.
- A new subscription to a feed that already exists skips the first fetch when the feed was fetched within **one interval** (900 s, FR-SU-2), not within 30 minutes.
- **Capacity.** One dispatcher with `REFRESH_BATCH_SIZE` 20 leases at most 28,800 feeds a day. At 900 s that is **300 active feeds**, down from 600. Production has 20 active feeds (7% of capacity) and scenario A has 250 (83%). Above 300, feeds are not dropped: every feed is fetched a little late, in `next_fetch_at` order, so the effective interval becomes feeds ÷ 20 minutes. Raising this limit (a larger batch or a second dispatcher cron) needs an ADR, as ADR 0004 already says. The dispatcher log gets `lagS` (seconds since the oldest leased `next_fetch_at`) so this shows up before the owner notices it.
- **Import first fetches per UTC day drop from 250 to 200** (`IMPORT_FIRST_FETCH_DAILY_CAP`, ADR 0013 decision 5). In scenario A the steady state now writes about 42,000 rows a day. With 250 first fetches (about 229 rows each) a modelled import day would reach about 100% of the write quota. With 200 it peaks at about 89%, close to the 92% accepted before. A 250-feed file finishes on day 2.
- Honouring a feed's own `<ttl>` or `sy:updatePeriod`, and backing off quiet feeds, stay with **TID-029** (M2). TID-029's range becomes [15 min, 4 h], and a new item resets a feed to 15 minutes.

### 2. Tag new articles shortly after they arrive (option C)

The step keeps its current form: the `Recommender.tagPending` entrypoint, batches of 20, the neuron cap, the embedding fallback and the strict parser. What changes is when it runs, and which entries a run reads.

- **Gate, every minute** (the same dispatcher tick, after embed, group and image, and only with the `AI` binding). One statement reads the two `rate_limits` rows `ai:tagmore` and `ai:tagseen`. `ai:tagseen` holds, in `count`, the highest entry ID that the last tag run covered. A second statement probes:

  ```sql
  SELECT COUNT(*) AS n, MIN(e.fetched_at) AS oldest FROM entries e
   WHERE e.id > MAX(?seen, (SELECT MAX(id) FROM entries) - 200)   -- TAG_GATE_IDS
     AND e.topics IS NULL AND e.purged_at IS NULL
     AND (COALESCE(e.title,'') <> '' OR COALESCE(e.summary,'') <> '')
     AND EXISTS (SELECT 1 FROM user_entries ue WHERE ue.entry_id = e.id)
  ```

  This is a primary-key range above the marker. **It measured 10 rows read** in production. An idle minute reads about 4 rows.
- **A prompt run is due** when `n ≥ 1` **and** `now − oldest ≥ TAG_MIN_AGE_S` (**120**) **and** (`n ≥ TAG_BATCH` (20) **or** `now − oldest ≥ TAG_MAX_WAIT_S` (**600**)). The 2-minute minimum age is what the owner asked for, and it gives the embed step time to store the vectors that the fallback needs. The 10-minute wait collects several fetches into one call. A burst of 20 or more articles goes after 2 minutes, as one full batch.
- **A prompt run** first writes `ai:tagseen` = the current `MAX(id)`, **before** any model call. An overlapping tick therefore sees nothing pending, and an article never triggers two calls. The run then tags only entries with `id` above the previous marker (still at most 200, newest first), and it **does not** run the fallback-upgrade pass or read the 5,000-ID range. If it stops at 200 with more waiting, `ai:tagmore` = 1 and the following minutes run full backlog runs, as today.
- **The hourly sweep stays** at minute 41. It reads the full 5,000-ID range, runs the upgrade pass and sets the marker. It picks up anything a prompt run left behind, such as an article with no valid answer and no embedding. Because the marker has moved past such an article, it never makes the gate fire every minute.
- **Cost.** At production volume this is about 92 prompt calls a day plus a few from the sweep, so about **3,350 to 3,500 neurons a day** (about 42% to 44% of the 8,000 cap, and about 35% of the free 10,000 including about 30 for embeddings). The rule allows at most 131 wait-triggered calls a day, so a steady 800-article day costs at most about **5,100 (64%)**. The **absolute ceiling is unchanged: the 8,000 cap**, enforced before every call. Past the cap the run uses the embedding fallback, so tags are never missing, only less accurate.
- **Wait.** An article is tagged on average about 6 minutes after it is fetched and **within about 12 minutes** at most (10-minute wait, plus the tick, plus a model call of a few seconds), unless the model is failing or a backlog is being caught up.

Option A, the literal "2 minutes after the feed check", is rejected. It spends almost the whole cap every day, and any busy day would tag the rest of its articles with the weaker fallback. Option B costs the same as C but makes articles wait longer, and it would send bursts in partly full batches. C5 and D are rejected because a busy day comes within about 6% of the cap. D is offered to the owner as Q27(d).

### 3. Hold and release (amends ADR 0023 §4)

- FR-HR-4 now says "normally within 15 minutes". The safety release threshold `HIDE_HOLD_RELEASE_S` drops from **90 to 30 minutes**, which is still 2.5 times the longest normal wait. Maintenance still runs at :17, so **nothing is held for more than about 1.5 hours**, down from about 2.5. This only matters when Workers AI is failing completely.
- **UI copy** (UX updates `docs/ux/screens/hide-rules.md` and `docs/ux/FLOWS.md`, and SE updates the strings):
  - "usually within an hour" becomes **"usually within 15 minutes"**;
  - "show up to an hour late" becomes **"show up to 15 minutes late"**;
  - "Delays all new articles by up to an hour." becomes **"Delays all new articles by up to 15 minutes."**;
  - the All feeds warning "Everything you follow will arrive up to an hour late." becomes **"Everything you follow will arrive up to 15 minutes late."**
  
  The copy says 15 minutes rather than 12, to leave room for a slow minute without being wrong.

### 4. Embed step and story grouping

Neither changes. Embedding runs in every minute that has queued entries, and grouping runs straight after it in the same tick (ADR 0024), before the tag gate. Both are driven by arrivals, which happen at the same daily rate. They are spread over more minutes, though, about 310 runs a day instead of 250. Each group call reads its 500 candidates (about 1,064 rows), so **grouping reads about 64,000 more rows a day (+1.3%)**. That is recorded here, and nothing else changes. The per-entry costs (rows, neurons) are unchanged.

## Consequences: the numbers

Production is 20 active feeds and about 470 articles a day. Scenario A is 250 feeds and B is 300 feeds (spec §9.2).

| Per day | Production: 30 min, hourly tags | Production: 15 min, option C | Change | A at 15 min | B at 15 min (was 20) |
|---|---|---|---|---|---|
| Refresh fetches (= Worker invocations and requests to publishers) | 960 | **1,920** | +960 | 24,000 | 28,800 |
| Worker requests (all sources) | 3,000 to 3,600 measured (§9.9) | about 4,600 to 5,000 (**5%**) | about +1,300: refresh +960, tag +92, embed and group +120, image about +60 | about 28,000 (**28%**, was 16%) | about 38,000 (38%, was 31%) |
| Fetches that parse (changed body) | about 250 with new items, plus up to 192 from the 4 feeds without validators | about 310 plus up to 384 | up to about +250 | about 2,250 (was 1,800) | about 3,700 |
| D1 rows written | 5,700 to 12,900 measured | about +1,700 (**about 15% peak**) | leases +960, state writes up to +250, tag marker and counter about +400, plus 21 once for the migration | about 42,000 (**42%**, was 30%) | about 86,000 (**86%**, was 78%) |
| D1 rows read | 139,000 to 451,000 measured | about +110,000 (**about 11% peak**) | feed-row check +960, dedup about +30,000 (121 per changed fetch), group +64,000, tag gate about +12,000, prompt runs about +3,000. The dispatcher's scan is unchanged (it runs every minute anyway) | about +80,000 (+1.6%): feed-row check +12,000, dedup +54,000, gate +12,000; arrivals already fall in most minutes, so group calls barely change | about +75,000 (+1.5%) |
| Workers AI neurons | about 2,100 tag + 30 embed | **about 3,450 tag** + 30 embed (35% of 10,000) | +1,350 | about 3,400 to 4,000 | at most about 5,100 tag (cap 8,000) |
| CPU per invocation | – | **unchanged**: a 304 or identical body is 2 ms or less at p95, and a changed feed is 8 ms or less. The gate is two D1 statements in the dispatcher (I/O). A prompt run does the same work as a sweep batch (about 0.75 ms for 20) on fewer articles | – | – | – |
| Subrequests per invocation | – | **unchanged**: the dispatcher's `ctx.exports` calls do not count. A refresh makes at most 4 fetches (with 3 redirects) and at most 17 D1 statements. A prompt run makes 1 to 10 model calls and about 8 to 30 D1 calls, under 50 even if internal calls counted against the same 50 | – | – | – |
| Cron Triggers | 2 of 5 | 2 of 5 | none | – | – |

**Load on publishers.** Each feed gets 96 requests a day instead of 48, one every 15 minutes. 16 of the 20 feeds send validators, so most of these are `304 Not Modified` responses with no body. The 4 feeds without validators send their full feed each time, which is 48 more full downloads a day for each of those publishers. The User-Agent stays honest, `429` and `503` with `Retry-After` are honoured (at least 30 minutes), and backoff is unchanged. Fifteen minutes is a common polling interval for feed readers. Honouring a feed's own `ttl` or `sy:updatePeriod` (TID-029) would ease this, and stays out of scope.

**First limit we'll hit.**

- **For the owner (20 feeds):** nothing comes close. Every quota stays at or under about 15% (writes), and tagging stays at about 44% of its own cap.
- **As feeds grow:** dispatcher capacity is now the first limit, at **300 active feeds**. Past it, feeds are fetched late rather than failing. The levers are TID-029 (adaptive intervals, which cut leases for quiet feeds), or a larger `REFRESH_BATCH_SIZE` with an ADR.
- **For daily quotas:** D1 rows written is still first. Scenario A goes from 30% to 42%, and B, which is hypothetical with three users, goes from 78% to 86%. That is over the 70% monitoring line, and TID-029 is the lever. The worst modelled import day in A is about 89% with the new 200 cap.

**Known costs not changed here.** The hourly sweep reads about 10,000 rows a run (5,004 for the work list and 5,002 for the upgrade list, measured), not the 1,000 to 3,000 that spec §9.5 estimated. That is about 240,000 a day (4.8%), and the spec is corrected. If reads ever matter, the lever is to run the sweep every 3 hours, which saves about 160,000 a day, now that prompt runs do the timely work.

**Reversibility.** Everything is a constant: `FETCH_INTERVAL_S`, `TAG_MIN_AGE_S`, `TAG_MAX_WAIT_S`, `TAG_GATE_IDS`, `HIDE_HOLD_RELEASE_S` and `IMPORT_FIRST_FETCH_DAILY_CAP`. Going back to 30 minutes is the constant plus the reverse `UPDATE`.
