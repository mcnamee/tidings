# QA round 3: verification of TID-061, TID-067, TID-077 and TID-078

Date 2026-11-28. Tester. Branch `qa-r3-verification`, on `main` at 8ee4481. Nothing was pushed or deployed, and no test or script called production (no Workers AI, no deployed API).

## Verdicts at a glance

| Story | Verdict | Why |
| --- | --- | --- |
| TID-061 duplicate hiding | **Ready to accept** | All 7 ACs pass, with new adversarial coverage. No defects. |
| TID-067 Recommended sort | **Ready to accept, with 2 PM decisions** | 8 ACs pass, AC5 passes as amended by the owner (backlog text is stale), AC7 and the real AI call cannot be proven here. AC9 needs the UX review the story already lists. |
| TID-077 tagging pipeline | **Ready to accept, with 1 PM decision (AC3) and 1 small defect** | 14 ACs pass. AC3's 90% bar is met only with the engineer's relabelling (strict 87.2%). DEF-111 (S4). |
| TID-078 chips and Topics setting | **Not ready: one S3 defect (DEF-112)** | 9 of 10 ACs pass. AC5's confirmation understates what the tick marks. |

## Commands and results

| Command | Result |
| --- | --- |
| `npm run typecheck` | pass |
| `npm run lint` (ESLint and `prettier --check`) | pass (new files formatted with `npx prettier --write`) |
| `npm test` | pass. web 742 (44 files), worker 1,652 + 2 expected failures (66 files), feed-parser 182 + 6, shared 50, test-utils 7, e2e support 52, root 10. The 2 expected failures are `it.fails` markers: one existing, one new (DEF-111). Before my files: worker 1,574 + 1, web 740. |
| `CHROME_PATH=/usr/bin/google-chrome npx playwright test -c e2e/playwright.config.ts --trace off --project=mobile-light --project=mobile-dark --project=desktop-dark` on `tid-078-topic-chips`, `tid-067-recommended-sort`, `tid-074-filter-panel` (with `TID_078_SHOTS=<scratch dir>` so the 078 spec also runs on mobile-dark; ports moved off 8788/8790 to avoid other agents) | 42 passed, 12 skipped (the spec's own by-design skips), 0 failed |
| Same command, new `tid-078-qa.spec.ts`, all four projects (375 and 1280, light and dark) | 30 passed, 2 skipped (the touch drag on desktop), 0 failed |
| Same, the `DEF-112` test on mobile-light, mobile-dark, desktop-dark | 3 expected failures (marker `test.fail`). Run once without the marker on mobile-light: fails with expected 50, received 74, which is the defect |

## What I added

| File | Covers |
| --- | --- |
| `packages/shared/src/dedup-keys.adversarial.test.ts` (29 tests) | TID-061 AC1, AC2: every tracking parameter in the ADR, in any case; default ports, fragments, repeated slashes; hostile links; headline folding of quotes, dashes, ellipses, NBSP, full-width forms; facts that must never fold (scores, numbers, word order); the 4-word rule on folded text; emoji, RTL, 100 KB |
| `apps/worker/test/dedup-qa.test.ts` (10 tests) | TID-061 AC1 to AC4, AC6, AC7: concurrent refresh of two feeds (6 stories, 12 entries, 6 links, counts agree); two users under concurrency; different folders; first copy is the first fetched; no resurrection; unsubscribe consequence (accepted in the ADR); three feeds; scores differ; CDATA and entities; a new subscription applies the headline rule; a hidden duplicate is never queued for embedding or picked for tagging |
| `apps/worker/test/recommended-qa.test.ts` (7 tests) | TID-067 AC1, AC4, AC10: no user request ever calls the AI binding (a spy across lists, entry, read state, engagement, counts, mark-all-read); the whole recommended list walked in pages of 7 returns every unread article once, ranked topic first; one-per-page order equals one big page; limit bounds; empty view; B using A's cursor; forged cursors; no session |
| `apps/worker/src/recommend/topics.adversarial.test.ts` (21 tests) | TID-077 AC2 (descriptions equal `topics.json`, only UK politics is extra, no name contains `;` or `,`), AC3 offline re-score, AC4, AC5 (4,000 seeded random hostile answers), AC6 (charge edge cases, the bound of a full batch), AC14 (summary that tries to start a numbered line), DEF-111 |
| `apps/worker/test/topic-qa.test.ts` (about 50 tests) | TID-077 AC1 (migration 0013 on a populated 0012 database), AC5, AC6 (cap boundary exact), AC13, AC15 (model text in no log); TID-078 AC2, AC7 (hostile `topicChips` and `topic` values, CSRF, isolation) |
| `apps/web/src/lib/topics.adversarial.test.tsx` (2 tests) | TID-078 AC8: names fresh for 24 h (23 h 59 min reads the cache, 24 h 1 min refetches), kept in memory longer than that |
| `e2e/specs/tid-078-qa.spec.ts` (9 tests, 4 projects) | TID-078 AC1, AC2, AC6, AC8, AC9: 200% text on the chip row and on the Topics screen; no CSP violation while choosing, reordering by keyboard and mouse, filtering and opening the Filters panel; a real touch drag of the grip (CDP touch events, page does not scroll); no names and no network gives no row; hostile `?topic=` values; Filters panel over a chosen topic; keyboard roving. DEF-112 as a `test.fail` |

## TID-061: hide duplicate articles across feeds (ADR 0017)

Existing tests are in `apps/worker/test/dedup-cross-feed.test.ts` (`describe` per AC) and `packages/shared/src/dedup-keys.test.ts`.

| AC | Verdict | Test |
| --- | --- | --- |
| 1 same canonical URL once in All, folder and first feed | pass | `AC1: ... appears once in All, once in a folder holding both, and in the feed it arrived from first`; home-page and shared-URL guards; mine: concurrent refresh, different folders, arrival order, all 20 tracking parameters |
| 2 same headline within 48 h, under 4 words never | pass | `AC2:` hides when case, punctuation and quotes differ; folds curly quotes; keeps both past 48 h and hides at 47 h; under 4 words never; same headline twice in one feed is not a duplicate; mine: facts that must differ, three feeds |
| 3 read state follows, counts count the story once | pass | `AC3:` a duplicate after the first copy was read is not new unread; `unread counts count the story once`; mine: not resurrected by a later refresh or by marking unread |
| 4 per user | pass | `AC4:` four tests (B-only follower, two users, someone else's copy, subscribing later); mine: concurrent refresh keeps users apart |
| 5 updated article not shown twice | pass | `AC5:` same URL new content in another feed; same guid changed content in the same feed |
| 6 bounded, indexed, cost recorded | pass | `AC6:` 7-day window; +2 rows per keyed entry and 0 extra statements; reads per candidate and subscriber; `EXPLAIN` shows the key indexes and a primary-key probe; maintenance deletes index rows; unlinked first-fetch entries get no keys; migration test on a populated 0005 database. Cost in spec 9.4: +5.7% rows written in A, +4.3% in B (target under 10%) |
| 7 nothing lost | pass | `AC7:` the hidden copy stays in `entries` with content; a third feed is hidden too. Choice ("not linked") is recorded in ADR 0017 section 2. Mine: a hidden copy costs no embed queue row and no tag work |

Observations for the PM, not defects. (a) Unsubscribing from the feed that held the visible copy does not bring the other feed's copy back; the ADR accepts it and `dedup-qa.test.ts` pins it. (b) The headline rule hides a generic recurring title that two different publishers happen to share within 48 hours (for example "Morning briefing: what to know today"); that is what AC2 asks for. (c) Entries stored before migration 0006 have NULL keys, so for a week after the migration a story already linked can arrive again; ADR 0017 section 5 accepts it (production was empty then).

## TID-067: Recommended sort (ADR 0018 amendment, spec 7.7)

Existing tests: `apps/worker/test/recommended.test.ts`, `apps/worker/src/recommend/recommend.test.ts`, `apps/worker/test/recommend-cpu.test.ts`, `apps/web/src/lists/ArticleList.test.tsx` ("TID-067: the Recommended sort control"), `FilterPanel.test.tsx`, `Settings.test.tsx`, `e2e/specs/tid-067-recommended-sort.spec.ts`. These tests are not named `AC<n>`; the mapping below is by content.

| AC | Verdict | Test |
| --- | --- | --- |
| 1 embed once, bounded, never in a request, failure harmless | pass | `embeds at most one batch per run, newest first, in one AI call and 3 rows written per entry`; `drains a backlog ...`; `stops at the daily token or entry cap ...`; `a failing AI call leaves the entries queued, counts the try, and parks them after three`; `a wrong-shaped answer is a failure`. Mine: `AC1: nothing a user does calls Workers AI` |
| 2 stored compactly, removed with the entry, size recorded | pass | `round-trips a vector ... stores 388 bytes (520 characters)`; `deleting an entry removes its embedding and queue row`; `maintenance drops embeddings of recently purged entries`; size in spec 9.6 |
| 3 profile weights, purged signals | pass | `points: open 1, click 2, both 3`; `weight halves every 14 days`; `weights by points`; `a signal without a copy takes the entry's embedding ... or is embedded from its stored title`; `survives the entry purge` |
| 4 Recommended sort, setting, cursor, no repeats or skips | pass | `serves every unread entry exactly once across pages: All, Feed and Folder, with and without the phase-2 tail`; `pagination is stable while the user reads`; web `turning it on saves the setting ... and loads the list with sort=recommended`; e2e `Recommended falls back ... and can be turned off` (also remembered across a reload). Mine: walk in pages of 7, one-per-page equals one big page. It is a switch in the Filters panel and Settings (TID-074), not a button next to the sort |
| 5 under 20 signals falls back and says so | **pass, with a deviation the owner approved** | Backend: `cold start: with no profile, or under 20 signals, it is newest first with a note` (19 signals fall back, 20 rank). On screen: no note is shown, by the owner's decision of 2026-11-19 (`docs/ux/FLOWS.md`). The backlog AC text is stale (DEF-113 item 1) |
| 6 formula fixed by a unit test | pass | `an engaged topic ranks above an unrelated one of the same age`; `an equally similar newer entry ranks above an older one`; `a strong match from a week ago does not permanently beat a decent one from today` |
| 7 per-request CPU under 10 ms | **untestable here** | The mechanism is tested (candidate cap of 500, scored in the request, `recommend-cpu.test.ts`) but workerd does not enforce or report CPU (TEST_STRATEGY). Deployed check: TID-047 |
| 8 costs measured and recorded | pass | Spec 9.4 to 9.7 record neurons, rows, storage and CPU; the measured rows (3 written per embedded entry, 1,202 read for a 50-item page) are asserted. The one figure above 10% (+11.8% reads in the three-user worst case) is in the ADR amendment: **PM must record the owner's decision** |
| 9 mobile, dark, keyboard, screen reader | **partly: UX review still to do** | The control is an ARIA switch ("Recommended order", `role=switch`, in tests and e2e); axe is clean on the open Filters panel (with that switch) in all four projects, 375 and 1280, light and dark (`tid-078-qa.spec.ts`, "the Filters panel opens and closes over it"; the existing `tid-074-filter-panel` spec skips mobile-dark). The 375 px and dark visual review is UX's step in the workflow |
| 10 spec 8.5 and isolation | pass | `sort` is in spec 8.5 and 8.6; `another user's signals never affect mine`; `a folder or feed that is not mine is 404, and the other user never sees my entries`; `malformed or foreign-shaped cursors are a 400`. Mine: B presenting A's cursor, forged cursors, 401 |

**Only provable in production:** the real `@cf/baai/bge-small-en-v1.5` call and its response shape (never exercised; the code treats any other shape as a failed call), the model's default pooling, D1's billing of the moved `engagement_user_last` entry, deployed CPU of a recommended page.

## TID-077: topic tagging pipeline (ADR 0021 and amendments 1 to 5)

Existing tests: `apps/worker/test/topic-tagging.test.ts` (named `AC<n>`), `apps/worker/src/recommend/topics.test.ts`, `packages/shared/src/topics.test.ts`.

| AC | Verdict | Test |
| --- | --- | --- |
| 1 migration | pass | `AC1 migration 0013` (column, no index, `topic_vectors`, nothing queued). Mine: `AC1: every existing row is kept as it was, topics is NULL ...` on a populated 0012 database, including purged and text-less entries, embeddings and a queued row |
| 2 topic list | pass | shared `has the 28 topics`, `has unique IDs (1 to 255) and slugs`, `never reuses a retired ID`. Mine: descriptions equal `topics.json`, UK politics is the only addition |
| 3 batch size and answer format (orchestrator, production) | **untestable here; evidence reproduced offline; PM decides** | I did not call the model. I re-ran the engineer's recorded answers (`*.raw.txt`, gold, sample) through the shipped parser: 40 of 40 lines parse and align; first tag right **34 of 39 = 87.2% strict**, **37 of 39 = 94.9%** counting UK politics on the three Andy Burnham stories, exactly as the README says. The AC's literal bar is "at least 90% of first tags right": strict does not meet it, and the adjusted figure rests on the engineer relabelling their own misses, on 39 of 118 articles, by one labeller. See PM decisions |
| 4 tagging, one call per 20, prompt content | pass | `AC4 tagging:` three tests (stores `[ai, technology]` and `[formula-1]` with source model; one call per 20; 400-character clip). Mine: prompt lists every name and description |
| 5 strict parsing | pass | `topics.test.ts` `parseTagAnswer (strict)` (nine cases); `AC5 and AC14`. Mine: 4,000 seeded random hostile answers (never throws, only articles 1..count, at most 3 distinct active IDs, packs and unpacks), SQL text in an answer is never executed or stored, model text in no log line or table |
| 6 daily cap | pass (AC text says 2,500; the cap is 8,000 since amendment 5) | `AC6 daily cap:` four tests (pricing, no call when spent + bound passes the cap, usage versus bound, never over the cap across a day with and without usage, resets at 00:00 UTC). Mine: exact boundary (call at the cap, refused one neuron later), seven malformed `usage` shapes charge the upper bound, a run with nothing to tag writes nothing |
| 7 fallback | pass | `AC7 fallback to the embedding` `it.each` (cap spent, throws, 30 s timeout with a fake clock, malformed body); no embedding stays NULL; no binding does nothing |
| 8 topic vectors | pass | `embeds the 28 plain descriptions once ...`; `does not read or embed topic vectors in a run where the model answers every article` |
| 9 embedding stays the embed step's | pass | `never embeds entries itself and leaves embed_queue alone`; `the embed step is gated as before` |
| 10 when it runs | pass | `AC10 when the step runs` (minute 41 only, every minute with `ai:tagmore`, never without `AI`, backlog drains and clears, untaggable entries do not keep it alive) |
| 11 work list | pass | `work list:` three tests (purged, text-less, unlinked, outside `TAG_LOOKBACK_IDS`; newest first; nothing to tag writes nothing) |
| 12 measured writes | pass | `AC12 writes:` (20 + 2 rows then 1; fallback run 1 per entry; an overlapping run cannot overwrite). Spec 9.4 has the numbers |
| 13 API field | pass | `AC13 API:` (slugs, order, `[]`, retired left out, same `rows_read`, `GET /api/topics` 401 and shape, B sees only B). Mine: the single-entry endpoint, no packed value leaks, another user's entry is 404, no descriptions in `/api/topics`, write methods refused |
| 14 isolation and security | pass | isolation suite row plus `an injection-style title only ever stores valid IDs`; mine: a summary that tries to start a numbered line stays on its line |
| 15 CPU and logging | **logging pass; CPU untestable here** | `Recommender.tagPending ... logs one counts-only embed_tag line` and mine (marker text in no log, warning or error, even when the call throws). The 0.75 ms figure is the engineer's measurement in workerd, whose clock is coarse (TEST_STRATEGY); I could not check it independently. Deployed check: TID-047 |
| 16 docs | pass with notes | Spec 6, 7.7, 7.9, 8, 9 match the build. Stale: AC6 text (2,500), the comment at the end of migration 0013 (DEF-113) |

Defect: **DEF-111** (S4), a clip at 400 UTF-16 units can leave half an emoji in the prompt.

**Only provable in production:** the real model call, its answers, its `usage` shape (the code falls back to the upper bound when it is missing), the 30 s timeout against real latency, and the deployed CPU of a full run.

## TID-078: topic chips and the Topics setting (ADR 0021 amendments 2 and 4, `docs/ux/screens/topics.md`)

Existing tests: `apps/web/src/lists/TopicChips.test.tsx`, `apps/web/src/settings/Topics.test.tsx`, `apps/web/src/lib/topics.test.ts`, `apps/worker/test/topic-filter.test.ts`, `topic-counts.test.ts`, `e2e/specs/tid-078-topic-chips.spec.ts`.

| AC | Verdict | Test |
| --- | --- | --- |
| 1 chip row | pass | `AC1: the chip row` (order, none chosen, folder and feed, no names, skeleton, retired, one Tab stop); e2e `chips filter All articles ...` (single row, 44 px, no sideways page scroll); `the chip row scrolls sideways without opening the menu or scrolling the list; the left edge still opens the menu` (mobile-light and mobile-dark). Mine: keyboard roving at every width |
| 2 filtering and URL | pass | `AC2 and AC3` unit tests; e2e `chips filter All articles, the URL and header follow, and opening an article then Back returns to the same filtered list at the same place` (header Back, scroll within 3 px). Mine: hostile `?topic=` values (other case, encoded markup, not chosen, empty, NUL) fall back to All with no error and no script. A repeated `?topic=ai&topic=formula-1` selects the first, which is a valid chip. Browser Back and the swipe are covered by the TID-070 specs, not re-run here |
| 3 works with the other filters | pass | `the request carries topic, state and sort, and each topic has its own cache entry`; e2e `Unread only applies within a topic ...`; server `works with sort=recommended: the same entries, nothing twice, none missing` |
| 4 short pages and empty state | pass | `AC4:` four unit tests; e2e `a topic page that comes back empty with a cursor keeps loading until it finds rows (scan limit)`; server `returns a short or empty page with a cursor when the scan limit comes first, and null only at the end` |
| 5 mark all as read with a topic | **fail (DEF-112, S3)** | `AC5:` three unit tests pass (topic and `before` sent, toast and Undo name the topic, confirm above 20, other topics stay unread) and the server tests pass, but with more unread in the topic than one page the confirmation says one page's count while the server marks all. `tid-078-qa.spec.ts` DEF-112 |
| 6 Topics setting | pass | `AC6:` unit tests (keyboard path with announcements, save, rollback with toast, offline, drag); e2e `Settings, Topics: choose topics, put them in order by keyboard and by drag, and the chips follow` (server holds the order, 44 px controls). Mine: a real touch drag with CDP touch events on mobile-light and mobile-dark (page does not scroll, order saved). Another device: `GET /api/me` returns the list (`keeps one user's chips out of another's`) |
| 7 validation | pass | `PATCH /api/me topicChips` (unknown, repeated, too many, badly typed; retired dropped on read). Mine: 15 hostile bodies each 400 with nothing changed, a stray setting refuses the whole patch, 401 without a session, a foreign Origin refused, another user's chips untouched |
| 8 chip names | pass | `shows no row when the names are unavailable ...`; mine: unit test fixing 24 h (`staleTime` 24 h, kept longer); e2e with `/api/topics` aborted shows no row and a working list |
| 9 layout, themes, 200% text, 44 px, coexistence, no style attributes | pass | Mine: 200% text on the chip row (one row, whole chips, 44 px, no page scroll) and the Topics screen (names wrap, controls 44 px) at 375 and 1280, light and dark; no CSP violation while using the screens; the HTML has no `style=`; the Filters panel opens over a chosen topic and leaves the chip pressed with the page behind inert; axe clean on all (existing and mine). Pull to refresh and mark-read-on-scroll with the row are covered by the TID-069/075 specs, which I did not re-run. UX decides the row scrolling away (recorded in `topics.md`) |
| 10 tests | pass | Unit tests for chip row, selection, URL state and reorder including keyboard; e2e on mobile-light and desktop-dark (and mobile-dark here). Spec 8 and FR-RD-13 and FR-ST-5 match, except the `topic` wording in DEF-113 |

The owner fixes (a chip only while it has unread, switching chips refetches, native scroll on iOS) are tested by `Owner request:` unit tests, the e2e owner sequences, `touchAction.test.ts` and `topic-counts.test.ts`. **Needs a real iPhone:** the native iOS scroll of the chip row (the fix came from a device finding); Chromium here cannot prove it.

## Defects filed

| ID | Severity | Story | One line |
| --- | --- | --- | --- |
| DEF-112 | S3 | TID-078 | With a topic chosen, the Mark all as read confirmation counts one page ("Mark 50") but the server marks every unread article of the topic (74) |
| DEF-111 | S4 | TID-077, TID-067 | The 400-character clip can leave half an emoji (lone surrogate) in the tagging and embedding text |
| DEF-113 | S4 | docs | Backlog, spec and comments out of step with the build: TID-067 AC5, spec 8.5 `topic`, TID-077 AC6, migration 0013 comment |

## For the PM to decide

1. **TID-078 AC5 / DEF-112.** Should the confirmation use the topic's real unread count (`/api/counts/topics`, already loaded, a floor above 1,000) and keep "mark everything up to the watermark", or should the tick mark only the loaded articles, as AC5's words say? Either way, reword AC5. I recommend not accepting TID-078 until this is settled.
2. **TID-077 AC3.** The literal bar (90% first tag right) is met only after the engineer counted UK politics on UK stories as right (strict 87.2%, adjusted 94.9%, 39 of 118 articles, one labeller). Accept as is, or ask for the other 79 articles (about 320 neurons) with the gold labels updated for UK politics by someone other than the engineer.
3. **TID-067 AC5.** Confirm the owner's 2026-11-19 removal of the cold-start note and reword the AC; rename the web test that says "says when Recommended is unavailable".
4. **TID-067 AC8.** Record the owner's decision on the one figure above 10% (+11.8% rows read a day with three users who always read in Recommended).
5. **Production checks that remain** (TID-047 or a first-day look at the logs): the first real `embed_tag` and `embed_pending` log lines, the real `usage` shape from the 70B model, deployed CPU of a recommended page and of a tag run, and a real iPhone check of the chip row.

## Recommendation

- TID-061: **accept**.
- TID-067: **accept** once the PM has taken decisions 3 and 4 and UX has done its 375 px and dark review (AC9).
- TID-077: **accept** once the PM has taken decision 2. DEF-111 is S4 and can follow.
- TID-078: **send back** for DEF-112, then accept (everything else passes).
