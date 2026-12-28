# 0027. Refresh every 5 minutes

- Status: **Accepted** (owner approved 2026-12-28).
- Date: 2026-12-28
- Deciders: owner (approved 5-minute checks for all feeds)
- Stories: TID-090. Amends ADR 0025 §1 (the interval) and ADR 0004 (refresh capacity). ADR 0025 §2 to §4 (tagging, hold and release) stand.

## Context

The owner asked how long an article takes to show in Tidings after it is published, and approved checking all feeds every 5 minutes. At 15-minute checks an article waits about 7.5 minutes on average, and up to 15, for the next fetch. At 5 minutes it is about 2.5 minutes, and up to 5. This assumes the publisher's feed is up to date and ignores any caching on their side.

## Decision

- `FETCH_INTERVAL_S` = **300**. Migration `0018_fetch_interval_5m.sql` moves 900 to 300 and leaves `next_fetch_at`, so each feed moves at its next lease.
- **Backoff is unchanged** (`BACKOFF_BASE_S` = 1,800, also the `Retry-After` floor), so failing feeds are not retried faster.
- **The dispatcher is unchanged: 20 feeds a tick** (ADR 0004). Capacity is 20 × 5 = **100 active feeds** (was 300). Past it, nothing is dropped: feeds are fetched in `next_fetch_at` order and the effective interval is feeds ÷ 20 minutes. `lagS` in the `refresh_dispatch` log shows this.
- The fresh-feed window for a new subscription follows the interval (300 s).
- **Tagging is unchanged** (2-minute minimum age, 10-minute maximum wait, Q27). Its cost follows the number of articles and the wait, not the fetch interval. The held-article copy, "usually within 15 minutes", stays true.
- `IMPORT_FIRST_FETCH_DAILY_CAP` stays 200.

## Consequences (estimates, not measured)

| Per day | Production (19 active feeds, about 315 new articles) | A (250 feeds) | B (300 feeds) |
|---|---|---|---|
| Worker requests | about 5,100 to 8,700 (9%) | about 32,800 (33%) | about 37,800 (38%), unchanged |
| D1 rows written | about 17,000 to 18,000 (18%): leases +3,600, changed fetches +1,000 to 2,000 | about 47,000 (47%) | about 86,000 (86%), unchanged |
| D1 rows read | about 1,150,000 (23%): feed-row checks +4,000, dedup +60,000 to 100,000 | about 1,096,000 (22%) | about 2,113,000 (42%), unchanged |
| Effective interval | 5 min | about 12.5 min | 15 min |

- **First limit:** dispatcher capacity, now 100 active feeds (was 300). The product's stated user has 150 to 300 feeds, so an OPML of that size would not get 5-minute checks; it would get 7.5 to 15. Raising the batch or adding a dispatcher needs an ADR (ADR 0004), and would raise writes and requests with it. TID-029 (adaptive intervals) is the other lever.
- An import day in A is now about 93% of the write quota (89% before).
- The group step reads about 1,064 rows each time it runs, and may run more often as arrivals spread over more minutes. This is not in the read estimate; it is bounded by the number of new articles.
- **Publishers** get 288 requests a day per feed instead of 96. Most are `304 Not Modified`; a feed without validators is downloaded in full each time. `429` and `503` with `Retry-After` are still honoured.
- **Reversal:** the constant and the reverse `UPDATE`.
