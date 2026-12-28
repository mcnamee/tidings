# Developing stories and breaking news calibration (TID-089 AC4), 2026-12-28

Run by the tester. Labels are by title only. The PM has not signed off yet.
AC4 names the folder `developing-stories-<date>`; this run was asked for under `breaking-news-2026-12-28`.

## Result

| Constant | Recommended | ADR 0026 starting value |
|---|---|---|
| `EVENT_CENTROID_COSINE` | **0.771** | 0.76 |
| `EVENT_SEED_COSINE` | **0.82** | 0.82 |
| `BREAKING_MIN_ARTICLES` | **7** | 8 |
| `BREAKING_MIN_SOURCES` | **4** | 3 |
| `BREAKING_FRESH_S` | **12 h** | 12 h |

At these values: developing-story precision 90.9% (30 of 33), member precision 95.9% (354 of 369), Cuba check 70.3% (45 of 64), no hour with more than 3 breaking, 1.2% of hours with 3 (2 of 168), Cuba breaking 99 min after the first strike report was fetched (119 min after it was published).

**This is a narrow pass, fitted to one week.** Read these before accepting it:

- **On the AC4 grid (steps of 0.02) no value meets all three precision targets** under the strict reading below. 0.76 fails member precision (91.7%). 0.78 fails the Cuba check (61%). 0.771 is between grid points.
- The Cuba check passes by one article (45 of 64; 44 would fail). Member precision passes by 3 members.
- 0.77 misses member precision by one member (351 of 370, 94.86%). 0.772 to 0.774 miss the Cuba check (67% to 69%).
- The stop rule is not triggered: several values meet both precision targets with far more than 50% on Cuba.

### The two judgement calls that decide the grid value (PM)

1. **Is a week of Australian weather one story?** Heatwave and fires, then Christmas storms and snow, then a tropical low. *Strict* (used above): three events. *Lenient*: one rolling story (same for Peru plus Ecuador floods). Lenient puts **0.76 / 0.82** through: story 96.9%, member 97.7%, Cuba 75%.
2. **Does the Cuba "strike story" include the build-up?** *Broad* (used above): yes, 64 articles (warship sightings, threats, mediation). *Strike onwards*: 48 articles. With strike onwards, 0.78 passes the Cuba check (77%) with strict precision 97.0% / 97.7%, **but it fails the breaking target**: Cuba is not breaking until 243 min after the first report. So 0.78 is not recommended under either reading.

If the PM wants an on-grid value, take **0.76** with the lenient rubric. It gives the same breaking times as 0.771.

## Data

- Read-only SELECTs on production D1, 2026-12-28. 2,696 embedded entries fetched in the 9 days to 2026-12-28 20:14 UTC: the 7-day window (2,047 entries) plus about 2 days of warm-up. One user; `user_entries.hidden`, `is_read` and `read_at` for the breaking replay.
- Export cost: not metered by the query script. Estimated at under 50,000 rows read, under 1% of the daily quota. Vectors stayed in the session scratchpad.

## Method

- `replay-events.mjs` (this folder) runs the **shipped** TID-086 `groupBatch`, then a **port** of ADR 0026 section 2. `events.ts` does not exist yet, so AC4's "replays the shipped pure function" is not met: **re-run against it once built**.
- Order: entries fetched in the same minute form one embed run (at most 25), grouped ascending in chunks of 8. The pool is the newest 500 embedded entries (including the rest of the same embed run) within 48 h. Absorb runs once per touched story per chunk, over entries fetched within 24 h.
- Sanity check: the replayed TID-086 stories match production `story_id` for 395 of 400 labelled entries, with no extra ones.
- Rubric (AC4): a story is **one developing story** if it is one news event and its direct consequences. It is **mixed** if at least 2 members and more than 15% of members belong to something else. A member does not belong if it is outside the story's largest event.
- Titles were read for every story of 5 or more at 0.76 / 0.82 and for what other cells add to them (0.74, 0.76 seeds 0.80 and 0.84, 0.78). Cells 0.771 to 0.775 add nothing to the 0.76 stories. Some 0.74 seed cells and all 0.72 cells were only screened, so their scores are upper bounds.

## Grid

Stories are those of 5 or more. P = story precision, M = member precision. Cuba is the share of strike articles in the largest strike story.

| Centroid / seed | Stories | P / M strict | P / M lenient | Cuba broad / strike onwards | Verdict (strict, broad) |
|---|---|---|---|---|---|
| 0.72 / 0.80 | 35 | 85.7 / <=87.0 | 85.7 / <=90.1 | 84 / 98 | fail M |
| 0.72 / 0.82 | 33 | 84.8 / <=86.5 | 84.8 / <=89.7 | 84 / 98 | fail P, M |
| 0.72 / 0.84 | 28 | 89.3 / <=83.4 | 89.3 / <=88.9 | 84 / 98 | fail M |
| 0.74 / 0.80 | 32 | 84.4 / 86.0 | 93.8 / 93.2 | 75 / 92 | fail P, M |
| 0.74 / 0.82 | 31 | 80.6 / 85.6 | 90.3 / 92.7 | 75 / 92 | fail P, M |
| 0.74 / 0.84 | 27 | 77.8 / 81.2 | 81.5 / 88.0 | 75 / 92 | fail P, M |
| 0.76 / 0.80 | 32 | 87.5 / 91.9 | 96.9 / 97.7 | 75 / 92 | fail M |
| 0.76 / 0.82 | 32 | 87.5 / 91.7 | 96.9 / 97.7 | 75 / 92 | fail M (passes lenient) |
| 0.76 / 0.84 | 27 | 81.5 / 88.9 | 92.6 / 96.9 | 75 / 92 | fail P, M |
| 0.77 / 0.82 | 32 | 87.5 / 94.9 | 96.9 / 98.1 | 72 / 88 | fail M by one member |
| **0.771 / 0.82** | 33 | **90.9 / 95.9** | 97.0 / 98.1 | **70.3 / 85** | **pass** |
| 0.775 / 0.82 | 33 | 97.0 / 97.2 | 100 / 98.6 | 69 / 85 | fail Cuba by one article |
| 0.78 / 0.80 | 33 | 97.0 / 97.7 | 100 / 98.9 | 61 / 77 | fail Cuba |
| 0.78 / 0.82 | 33 | 97.0 / 97.7 | 100 / 98.8 | 61 / 77 | fail Cuba |
| 0.78 / 0.84 | 27 | 96.3 / 97.3 | 100 / 98.6 | 61 / 77 | fail Cuba |
| 0.80 / 0.80 to 0.84 | 25 to 31 | 100 / 98.9 or more | 100 / 99.6 or more | 42 / 54 | fail Cuba (and the stop rule's 50% on broad) |
| 0.76 / 0.82, no absorb | 23 | 87.0 / 92.9 | 91.3 / 95.7 | 59 / 79 | absorb is needed |

## Precision samples (0.771 / 0.82)

All 33 stories with titles, and the random 20 stories of 2 to 4 (19 clean), are in `labelled-stories.md`.

Largest: Cuba strike 46 (1 stray: Iran rejects US talks), Russia-Ukraine Christmas truce 38 (1), US chip export bill 35, Eisenkot meets Trump 20, Hasina's return 20.

The three mixed stories:

- **Australian weather, 17:** 5 members from the 12-22 heatwave or the UK among Christmas weather.
- **Anthropic, 19:** 3 unrelated Anthropic items (OSS scanner, SEC letter, constitution update) with the safety report.
- **US storms, 15:** 3 from a second storm on 12-27 and 28.

The weather and storm stories never broke. The Anthropic one did (12-23), with 1 of its 3 unrelated items (OSS scanner) among 10 members at the time.

Cuba articles left out (19 of the 64 broad): 12 from before the strike (warship sightings, China's warning, ambassador remarks, CARICOM mediation) and 7 after it (Bay of Pigs timeline, drone pictures analyst, Indian students detained, "fight on two fronts", markets dip, airlines halt flights, "fraught diplomacy"). They would show as ordinary rows under the breaking section.

## Breaking rule

Hourly snapshots, 168 hours, centroid 0.771, fresh 12 h, visible articles only, "one unread" from `read_at` history. An article counts from the time it was **labelled**, not fetched. Counts are before the cap of 3.

| Articles / feeds | Hours with 0 / 1 / 2 / 3 / 4+ | Mean | Hours with 3+ | Hours over 3 | Cuba first breaking (UTC) | Minutes after fetch / publish | Distinct stories |
|---|---|---|---|---|---|---|---|
| 6 / 3 | 55 / 51 / 44 / 9 / 9 | 1.23 | 10.7% | 9 | 12-28 08:09 | 35 / 55 | 17 |
| 6 / 4 | 68 / 60 / 35 / 3 / 2 | 0.89 | 3.0% | 2 | 12-28 09:13 | 99 / 119 | 12 |
| 7 / 3 | 65 / 63 / 30 / 4 / 6 | 0.95 | 6.0% | 6 | 12-28 09:13 | 99 / 119 | 11 |
| **7 / 4** | **74 / 66 / 26 / 2 / 0** | **0.74** | **1.2%** | **0** | **12-28 09:13** | **99 / 119** | **8** |
| 8 / 3 (ADR) | 76 / 65 / 21 / 6 / 0 | 0.74 | 3.6% | 0 | 12-28 10:49 | **195** / 215 | 9 |
| 8 / 4 | 87 / 67 / 14 / 0 / 0 | 0.57 | 0.0% | 0 | 12-28 10:49 | 195 / 215 | 7 |
| 10 / 3 | 102 / 60 / 6 / 0 / 0 | 0.43 | 0.0% | 0 | 12-28 11:27 | 233 / 253 | 6 |
| 10 / 4 | 111 / 52 / 5 / 0 / 0 | 0.37 | 0.0% | 0 | 12-28 11:27 | 233 / 253 | 5 |

- First strike report: Al Jazeera, published 07:14, fetched 07:34 UTC.
- **The ADR's 8 / 3 misses the 2-hour target** (195 min). 7 / 4 is the only row tried that meets both the timing and the "never more than 3" targets.
- The 4th feed (BBC, 09:13) is what makes Cuba qualify. An event covered by only 3 feeds would never break. That is the price of 7 / 4.
- Fresh 6 h or 24 h gives the same Cuba time and almost the same histogram as 12 h.
- Ignoring the unread condition (someone who reads nothing), 7 / 4 gives 45 / 73 / 39 / 10 / 1 hours: one hour over 3, which `BREAKING_MAX` cuts.

### Timeline at 7 / 4 (every 6 hours, UTC; [articles in 24 h / feeds])

| Time | Breaking |
|---|---|
| 12-22 00:00 | Chip export bill [11/6] |
| 12-22 06:00, 12:00 | none |
| 12-22 18:00 | Chip bill [10/6], Eisenkot visit [7/4] |
| 12-23 00:00, 06:00 | Eisenkot visit [12/4], [13/4] |
| 12-23 12:00 | none |
| 12-23 18:00 | Anthropic safety report [9/5] |
| 12-24 00:00 | Clint Eastwood [8/6] |
| 12-24 06:00, 12:00 | none |
| 12-24 18:00 to 12-25 06:00 | Ukraine truce [12/4], [13/4], [15/4] |
| 12-25 12:00 | none |
| 12-25 18:00 | Ukraine truce [10/4], chip bill [8/5] |
| 12-26 00:00 | Ukraine truce [8/4], chip bill [7/4] |
| 12-26 06:00 to 18:00 | Ukraine truce [10/4], [10/4], [7/4] |
| 12-27 00:00 to 12-28 06:00 | none |
| 12-28 12:00 | Cuba [15/4], Bangladesh [8/4] |
| 12-28 18:00 | Cuba [38/5], Bangladesh [10/4] |

Also breaking for one hour, between the marks: the Red Cross building sale (12-23 13:00).

## Surprises and follow-ups for the build

1. **Articles are often labelled hours after they arrive.** "Smoke rises and explosions heard", fetched 08:52, joined at 11:27. Absorb only revisits a story when something else touches it. This is why the ADR exploration ("Cuba qualifies from the hour the strike was reported") was optimistic: it counted final membership. A wrong tick order in the build would change the timing result.
2. **`BREAKING_CANDIDATES` = 6 can truncate.** With members >= 7 and 4 feeds, 7 rows passed the pre-filter in 3 of the 168 hours (with 3 feeds: up to 8, in 6 hours). The ADR does not say which 6 are kept. Order by `members` descending, or raise it. The pre-filter must use the new constants (7, 4), not the ADR's 8 and 3.
3. **AC6's examples assume 8 / 3.** Write the tests from the constants, or update the AC.
4. **The 500-entry pool is about 1.5 days, not 48 hours**, at about 290 to 390 embedded entries a day.
5. **Below 0.74 the rule collapses into topics:** at 0.72 one story holds 107 AI articles and another 66 F1 season reviews.
6. The fallback heading for Cuba would be a pre-strike question ("Why have US lawmakers warned Trump...") if it took the first member. AC5 takes the newest, which is right.

## Limits of this run

- One week, one user, one labeller, titles only.
- The event rule is a port, not the shipped code.
- `hidden` is today's value, not the value at each past hour.
- Tick order is inferred from `fetched_at`; a delayed or capped embed run would differ.
- Re-run against `events.ts` when it exists, and again after a second big news week, before treating 0.771 as settled.

## Addendum: the breaking rule at 5 articles / 2 feeds (owner's choice)

Centroid **0.77** / seed 0.82, newest within 12 h, at least one unread, the same 168 hourly snapshots. Counts are before the cap of 3. The 7 / 4 column is re-run at 0.77 and matches the 0.771 row above.

| Stories qualifying in the hour | 5 / 2 | 7 / 4 |
|---|---|---|
| 0 | 45 | 74 |
| 1 | 35 | 66 |
| 2 | 40 | 26 |
| 3 | 24 | 2 |
| More than 3 (cap cuts them) | **24** (most: 6) | 0 |
| Mean | 1.78 | 0.74 |
| Distinct stories qualifying / shown in the top 3 | 25 / 24 | 8 / 8 |
| Cuba first breaking (UTC, 12-28) | **08:09** | 09:13 |
| Minutes after first strike report fetched / published | **35 / 55** | 99 / 119 |

- **5 / 2 does not meet two AC4 targets:** 24 hours (14%) have more than 3, and another 24 (14%) have exactly 3, against a limit of 10%. The section would be full (3 stories) in 29% of hours. The AC4 targets or the choice need to change.
- It meets the 2-hour target with more room than 7 / 4.
- With the unread condition ignored (someone who has read nothing): 11 / 16 / 23 / 35 / 83 hours for 0 / 1 / 2 / 3 / more than 3. The counts above depend on how much was read that week.
- **`BREAKING_CANDIDATES` = 6 is too low at 5 / 2:** more than 6 rows passed the pre-filter (members >= 5, 2 feeds) in 104 of 168 hours, up to 11. The build needs a stated order and a higher number (at least 11 on this week), or a qualifying story can be silently dropped. This replay applied no candidate limit.

### Stories that qualify at 5 / 2 but never at 7 / 4

There are **17**, not 10. The first 10 are those shown longest. Judged by title only. "Hours" is hours in the top 3; "size" is the most qualifying articles / feeds in any hour.

| # | Story | Hours | Size | Judgement |
|---|---|---|---|---|
| 1 | Joanne Young case: husband and other men sentenced | 11 | 7 / 3 | Real |
| 2 | Drone strike in Iraq kills three Iranians | 8 | 9 / 3 | Real |
| 3 | Israel strikes Lebanon, targets Hezbollah chief of staff | 8 | 8 / 3 | Real |
| 4 | SpaceX restricts Starlink in Ukraine over drone use | 7 | 6 / 5 | Real |
| 5 | Australian Christmas weather | 7 | 6 / 3 | **Noise** (forecasts and Christmas colour, though it includes flash floods) |
| 6 | Pakistan shuts Al Jazeera's Islamabad bureau | 6 | 6 / 3 | Borderline (4 of 6 are Al Jazeera on itself) |
| 7 | Cameroon concert crush kills 21 | 6 | 6 / 4 | Real |
| 8 | US Christmas storms, mass power cuts | 6 | 5 / 3 | Real |
| 9 | Violent protests against the new government in Tel Aviv | 6 | 5 / 3 | Real |
| 10 | US and China extend trade truce | 5 | 6 / 5 | Real |
| 11 | Hezbollah commander killed, funeral | 4 | 5 / 2 | **Noise** as a card: a second card for story 3 |
| 12 | Singapore charges Megaspeed over Nvidia chips | 3 | 5 / 4 | Borderline (trade news) |
| 13 | SpaceX Starship double catch | 2 | 6 / 4 | Real |
| 14 | Dutch court bans Meta smart glasses | 2 | 5 / 5 | Borderline (tech news) |
| 15 | Serbia presidential election | 2 | 5 / 2 | Real |
| 16 | UN interim secretary-general | 1 | 5 / 3 | Borderline |
| 17 | Serbia factory blasts, Russia accused | 0 | 5 / 3 | Real, but never in the top 3 |

Totals: 11 real, 4 borderline, 2 noise. Of the first 10: 8 real, 1 borderline, 1 noise.
