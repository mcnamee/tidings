# Defects

Owner: tester. One entry per defect. IDs are `DEF-nnn`, never reused.

Severity: **S1** data loss, security hole or app unusable; **S2** acceptance criterion fails or a
core flow is broken with no workaround; **S3** wrong behaviour with a workaround, or an edge case;
**S4** cosmetic.

Entry template:

```
### DEF-nnn: short title
- Story: TID-###
- Severity: S1 | S2 | S3 | S4
- Status: Open | Fixed (commit) | Verified | Won't fix (reason)
- Found by: test name, or manual
- Steps to reproduce:
- Expected:
- Actual:
```

## Open

### DEF-112: With a topic chosen, "Mark all as read" says it will mark one page of articles and marks every unread article of the topic

- Story: TID-078 (AC5), `apps/web/src/lists/ArticleList.tsx` (`toMark`), `apps/web/src/lib/markAllRead.ts`
- Severity: S3. Owner: SE (PM to settle which behaviour AC5 means, see below).
- Status: Fixed (r3-fixes, option (a): the confirmation and the 20-article threshold take the topic's unread count from `/api/counts/topics`; shown as "N+" when the unread backlog is over `TOPIC_SCAN_LIMIT`, since the count is then a floor; `test.fail` removed)
- Found by: `e2e/specs/tid-078-qa.spec.ts` > "DEF-112, AC5: the number in the Mark all as read confirmation is the number of articles that get marked ..." (`test.fail`; remove the marker when fixed). Confirmed in mobile-light by running it without the marker: expected 50, received 74.
- Steps to reproduce: have 74 unread articles tagged AI (more than the 50 of one page), choose the AI chip, tap the tick (Mark all as read).
- Expected: the confirmation names the number that will be marked, and the request marks that number. AC5 says the tick "marks only that topic's unread articles that were loaded".
- Actual: the sheet reads "Mark 50 AI articles as read?" (the rows loaded so far: `toMark = topic ? loadedUnread : ...`), but the request carries only `topic` and `before`, so the server marks all 74 (every unread article of the topic published at or before the list's `asOf`). The "Marked 74 AI articles as read" toast with Undo is shown afterwards, so nothing is lost for up to 1,000 articles, but the confirmation understates the action by the size of the backlog (400 unread AI articles would read "Mark 50"). Above 1,000 articles there is no Undo. The same gap applies to the 20-article shortcut: a topic page that loaded 5 rows with a cursor still outstanding (scan limit) marks everything immediately.
- PM decision 2026-11-28: option (a). AC5 reworded.
- Two ways to settle it: (a) keep the server behaviour (it matches All, folder and feed, which mark everything up to the watermark) and take the number from `GET /api/counts/topics` (already loaded for the chip row; a floor above 1,000) in the sheet, and reword AC5; or (b) make the server mark only loaded articles (send IDs), which is what AC5's wording says. The code comment "There are no per-topic counts" is out of date since ADR 0021 amendment 4.

### DEF-111: The 400-character clip can cut an emoji in half, so a lone surrogate goes to the model (and to the embedder)

- Story: TID-077 (AC4: "each entry's title and summary clipped to 400 characters"), TID-067 (same function), `apps/worker/src/recommend/embed.ts` (`embeddingText`, `joined.slice(0, EMBED_TEXT_CHARS)`)
- Severity: S4. Owner: SE.
- Status: Fixed (r3-fixes: `embeddingText` drops a trailing lone high surrogate instead of splitting a pair; output is unchanged for every other text, so stored embeddings stay valid; `it.fails` removed)
- Found by: `apps/worker/src/recommend/topics.adversarial.test.ts` > "DEF-111: an emoji at the clip boundary does not leave half a character in the prompt" (`it.fails`; remove the marker when fixed). Confirmed: the prompt ends in U+D83D.
- Steps to reproduce: `buildTagPrompt([{ title: 'a'.repeat(399) + '\u{1F600}', summary: null }])`.
- Expected: valid text (clip by code point, as `clipCodePoints` does for DEF-061).
- Actual: `slice` by UTF-16 unit leaves a lone high surrogate in `user`. Whether Workers AI rejects such a prompt could not be tried (no production calls from QA). If it does, the whole batch of 20 takes the embedding fallback and the rest of the run too (`modelWorks = false`), which costs accuracy, not data. About 1 in 400 long emoji-bearing headlines hits the boundary, so the effect is rare.
- Suggested fix: clip with `Array.from(s).slice(0, n).join('')`, or drop a trailing lone high surrogate.

### DEF-113: Spec, backlog and code comments that no longer match the build (TID-067, TID-077, TID-078)

- Story: TID-067 AC5, TID-077 AC6, TID-078 AC5, spec 8.5
- Severity: S4 (documentation). Owner: PM for the backlog and spec; SE for the comments.
- Status: Fixed (r3-fixes: items 1 to 5 done; item 1 test renamed "shows nothing when Recommended cannot apply yet"; spec 8.5 and 6.2 say slug; AC6 already gave 8,000; migration 0013 comment only, no SQL changed; DEF-112 comment replaced)
- Found by: reading the ACs against the code and tests (QA round 3).
- Items:
  1. TID-067 AC5 says the cold-start fallback "says so on screen". The owner removed the note on 2026-11-19 (`docs/ux/FLOWS.md`, "When it cannot apply yet there is no note"), so the build shows nothing and `ArticleList.test.tsx` > "says when Recommended is unavailable" asserts that nothing is shown (the name says the opposite). The AC should be reworded to match the owner's decision, and the test renamed.
  2. Spec 8.5 describes the `topic` query parameter as "a topic ID"; the API takes the slug (`topic=formula-1`), and an ID (`topic=13`) is `400`.
  3. TID-077 AC6 still quotes the 2,500-neuron cap (8,000 since ADR 0021 amendment 5); the tests use `TAG_DAILY_NEURON_CAP`, so they are right.
  4. `apps/worker/migrations/0013_topic_tags.sql` ends with a comment about "the newest 2,000 entry IDs ... linked unread"; the step now looks at 5,000 IDs, read or unread.
  5. `ArticleList.tsx` says "There are no per-topic counts" (see DEF-112).

### DEF-110: Maintenance deleted the daily email-send counter after an hour, so the "10 emails a day" cap became 10 an hour

- Story: TID-021 (step 6, rate-limit housekeeping), with TID-053 / ADR 0016
- Severity: S2. Owner: SE.
- Status: Fixed by the tester (one constant, TID-021 branch), signed off by the orchestrator 2026-11-18.
- Found by: `maintenance-adversarial.test.ts` > "DEF-110: ... the daily email-send cap (86,400 s window) is not reset by an hourly run".
- Steps to reproduce: take 10 slots of `email:send:<day>` (window 86,400 s), run maintenance five hours later, take another slot.
- Expected: still refused; the window is 5 hours old.
- Actual: `RATE_LIMIT_MAX_WINDOW_S` was 3,600 on the assumption that auth windows are at most an hour. `email-signin.ts` uses 86,400, so the row was deleted and the counter restarted: up to 240 emails a day (and Resend quota use) instead of 10.
- Fix: `RATE_LIMIT_MAX_WINDOW_S = 86_400` (spec 7.6 text and the AC6 boundary test updated). Cost: other rate-limit rows live 24 hours instead of 1, a few hundred tiny rows at most.
- Note: the constant must be raised again if a longer window is ever added.

### DEF-090: Intermittent E2E failures under load (toast offset at 200% text, offline banner in the shell console test)

- Story: TID-038 (E2E harness stability). Severity: S4 (test flakiness, not a product defect). Owner: QA.
- Status: Fixed on `tid-038-e2e-stability` (test changes only; verification runs are in TEST_STRATEGY.md)
- Found by: orchestrator full E2E runs on 2026-11-17 in the cloud container.
- Symptoms: `tid-006-large-text.spec.ts` "m2: toast sits exactly 12px above a bottom bar..." sometimes reads `--bottom-offset` as `57px` instead of empty; `tid-006-app-shell-qa.spec.ts` "AC6: no CSP violations..." sometimes doesn't see "You're offline. Showing saved articles." after `setOffline(true)`. Each failed once per full run on a different project (mobile-light, mobile-dark, desktop-dark) and passed on the other three and on rerun. Runs where agents were running unit tests at the same time failed more often.
- Cause, offline banner (reproduced, 7 of 24 runs on desktop with 6 busy processes, 0 on an idle machine): the test called `page.goto('/all')` and then went offline straight away on desktop (on mobile the drawer open and close happened to give the app time). `goto` resolves on the load event, when the session check is still running and the screen is the loading skeleton, which has no offline banner. The failure screenshot shows the skeleton. Not a product defect: the banner is part of the shell, and the shell was not there yet.
- Cause, `--bottom-offset` 57px: the test already waits for the tall bar's offset to settle and compares against the value it read (the list's own 57 px bar republishes a frame later); it did not fail in 48 runs under the same load, so it is treated as already fixed by the earlier rewrite (commit 6049f42 and before) and left as is. If it comes back, the failing read is the `expect.poll(offset).not.toBe(tall)` after unmount.
- Fix: the AC6 test waits for the "All articles" h1 before `setOffline(true)`, the same wait the other offline tests (`tid-006-app-shell.spec.ts` "offline shows the banner...", the AC5 axe offline test) already have. After the fix: 0 offline failures in 96 runs under load. The only failures left in that stress loop were `429` console errors, which are the 600 requests a minute per-user limit tripping because `--repeat-each` loops the route walk faster than any real run (see TEST_STRATEGY).

### DEF-114: "AC4: every tap target is at least 44 x 44 px" reads 43.99998 px on the Close navigation button

- Story: TID-038 (flake first seen under TID-006 AC4). Severity: S4 (test flakiness, not a product defect). Owner: QA.
- Status: Fixed on `tid-038-e2e-stability` (test change only)
- Found by: orchestrator combined run (one failure on mobile-dark, passed alone). Reproduced here: 7 of 50 runs on mobile with 6 busy processes, 0 of 50 after the fix.
- Cause: `tid-006-app-shell.spec.ts` measured the drawer's controls with `boundingBox()` as soon as the dialog was visible, while the drawer was still sliding in (a parallax `translateX` on the panel, spec TID-075). A transformed box measured mid-transition has float error, so the 44 px button reads 43.99998. The size is right at rest. The slower the machine, the longer the slide is still in flight when the test measures.
- Fix: wait for `document.getAnimations()` to be empty before measuring. The 44 px threshold is unchanged.

### DEF-115: Worker test files fail to start under parallel load (`beforeAll` hook timed out in 10000ms)

- Story: TID-038. Severity: S4 (test flakiness, not a product defect). Owner: QA.
- Status: Fixed on `tid-038-e2e-stability` (test support and config only)
- Found by: full `npm test` runs on 2026-11-28 (`engagement.test.ts`, `mark-all-read.test.ts` failed to start). Reproduced: with 8 busy processes the full Worker suite failed 4 files and 5 tests (`recommended-qa.test.ts` hook timeout, plus 5 s test timeouts in `api-guard`, `email-signin`, `topic-tagging`) and took 233 s.
- Cause: 11 test files loaded the seeded dataset with about 1,030 sequential `await env.DB.exec(line)` calls inside `beforeAll`, which has vitest's default 10 s limit. Fine when idle (about 1 s), not when the machine is busy.
- Fix: `seedDataset()` in `apps/worker/test/support/seed-dataset.ts` loads it in 6 `D1.batch` calls; the 11 files use it. `vitest.config.ts` sets explicit `testTimeout` 15 s and `hookTimeout` 30 s. Same 8-process load afterwards: 66 of 66 files pass, 135 s.
- Left alone: CPU-budget tests read the real clock, so they are only meaningful on an idle machine (see TEST_STRATEGY). `topic-tagging.test.ts` AC15 read 6.85 ms against 2 ms in the loaded run and passed in the next one.
- Not reproduced: the TID-007 setup tests getting `409` when several vitest processes run at once (TID-038 AC4). `scripts/parallel-worker-tests.mjs` ran 3 processes at once, 5 times (15 runs of 83 tests): no failures. The Worker pool gives every test file its own in-memory storage, so processes share nothing. The 409 is more likely from E2E runs sharing a port or `e2e/.wrangler-state` (a second run on the default ports reuses the first one's server while resetting a different database). No code change; TEST_STRATEGY now says to run one E2E run per working tree and to move both ports for any extra run.

### DEF-116: E2E "Mark story read marks every panel at once" fails when the test runs within one second

- Story: TID-086. Severity: S4 (test flakiness, not a product defect). Owner: QA.
- Status: Fixed on `fix-tid-086-settings-axe` (test only)
- Found by: `e2e/specs/tid-086-story-cards.spec.ts` on the mobile projects: after Undo and a reload, no `Story, 2 sources` group (so no links); the card still said "3 sources · 1 read".
- Cause: test drift (timing). A new list counts an article as unread at its snapshot when `read_at >= asOf`, both in whole seconds (ADR 0024 section 4, on purpose, so pages neither repeat nor skip rows). When the article was read, and the page reloaded, inside the same second, the read panel was still a member of the card. Confirmed against the Worker: a list fetched in the same second as the read has `9931` (read) as a member, one fetched a second later does not. In use it needs a reload within a second of reading, and only shows that panel as read. `StoryCard` is not at fault.
- Fix: the test waits for a later second than the read before reloading.

### DEF-117: Settings, Topics row: the accessible name did not contain the visible text (axe `label-content-name-mismatch`)

- Story: TID-078. Severity: S3 (WCAG 2.5.3; voice control users). Owner: SE.
- Status: Fixed on `fix-tid-086-settings-axe`
- Found by: `e2e/specs/tid-006-app-shell.spec.ts` > "AC5: axe is clean and there is one h1 on /settings" (all projects).
- Cause: the two lines of the row are adjacent spans with no whitespace between them, so the visible text read as "TopicsNone chosen", which the label "Topics, None chosen" does not contain.
- Fix: a space between the spans in `apps/web/src/settings/Settings.tsx` (not rendered between block lines). The label, as specified in `docs/ux/screens/topics.md` 2.1, is unchanged.

### DEF-070: Next, Previous and leaving an article crash the screen in current Chromium (blank page)

- Story: TID-019 (AC7), `apps/web/src/reader/ArticleView.tsx` (`useEffect(() => window.scrollTo(0, 0), [])`)
- Severity: S1 (the article view cannot be left or stepped through in a current browser; Back from an article is affected the same way).
- Owner: SE. Status: Fixed 2026-11-17 by the orchestrator on `tid-019-article-view`; the known-defect markers are now normal tests and pass (unit and Chromium E2E).
- Found by: `e2e/specs/tid-019-article-view.spec.ts` > "AC7: Next and Previous replace..." and "AC7: Back returns ... same scroll position..." (`test.fail`); unit `ArticleView.test.tsx` > "DEF-070: Next works when window.scrollTo returns a Promise" (`it.fails`). Both flip red when fixed: remove the markers then.
- Steps to reproduce: open `/all`, tap an article, tap Next (Chromium used by Playwright 1.65).
- Expected: the next article opens.
- Actual: `TypeError: l is not a function`, thrown by React while unmounting the old article, and the page goes blank. `window.scrollTo()` returns a Promise in this Chromium, the arrow function returns it, and React treats a returned value as the effect's cleanup. jsdom's stub returns `undefined`, so the unit suite never saw it.
- Suggested fix: `useEffect(() => { window.scrollTo(0, 0); }, []);` (same care in any other effect with an expression body).

### DEF-071: Images in article content with no alt text fail axe `image-alt` (critical)

- Story: TID-019 (AC6 and the a11y bar of §NFR-5), `apps/web/src/lib/sanitize.ts`
- Severity: S3. Owner: SE. Status: Fixed 2026-11-17 by the orchestrator on `tid-019-article-view`; the known-defect markers are now normal tests and pass (unit and Chromium E2E).
- Found by: `tid-019-article-view.spec.ts` > "DEF-071: axe is clean on an article whose feed image has no alt" (`test.fail`) and `sanitize.test.ts` > "DEF-071: an image with no alt attribute gets alt=\"\"" (`it.fails`).
- Steps to reproduce: open an article whose `contentHtml` has `<img src="/img/big.png">`, run axe.
- Expected: no serious or critical violation.
- Actual: `image-alt` (critical). Most feed images have no alt.
- Suggested fix: in the `afterSanitizeAttributes` hook, set `alt=""` on an `img` that has none.

### DEF-072: A missing or foreign article shows a skeleton for about 7 s before "We couldn't find that article"

- Story: TID-019 (AC9 in the UI), `apps/web/src/lib/queries.ts` (`useEntry`) with the app's default query retry
- Severity: S3. Owner: SE. Status: Fixed 2026-11-17 by the orchestrator on `tid-019-article-view`; the known-defect markers are now normal tests and pass (unit and Chromium E2E).
- Found by: `tid-019-article-view.spec.ts` > "DEF-072: a missing article says so within 2 s" (`test.fail`). The unit test passes because it sets `retry: false`.
- Steps to reproduce: open `/all/a/999999` (or another user's entry ID, or a stale link to a purged article).
- Expected: the not-found message at once; a 404 will not change on retry.
- Actual: the API answers 404 four times (React Query default: 3 retries with back-off), and the skeleton shows for about 7 s.
- Suggested fix: `retry: (n, err) => !(err instanceof ApiRequestError && err.status >= 400 && err.status < 500) && n < 3` in `useEntry`.

### DEF-020: A capped feed that stops changing keeps its `new_item_cap` warning indefinitely

- Story: TID-046 (AC3, "on the first refresh in a new UTC day that stays under the cap, the warning clears")
- Severity: S4. Owner: SE.
- Status: Fixed (MVP fix batch). The first unchanged (304 or identical-body) refresh of a new UTC day clears `warning_code` inside the existing unchanged-path UPDATE (`capWarningExpired`); no extra statement. Tests: `churn-guard-adversarial.test.ts`.
- Found by: `apps/worker/test/churn-guard-adversarial.test.ts` > "DEF-020: a quiet feed (identical body) on a later UTC day clears the warning" (`it.fails`; remove the marker when fixed).
- Steps to reproduce: a feed hits the cap and gets `warning_code = 'new_item_cap'`; it then stops publishing (the origin answers 304 or an identical body). Refresh it on the next UTC day.
- Expected: the refresh is under the cap (it stored nothing), so the warning clears.
- Actual: an identical-body refresh (tested; a 304 takes the same unchanged path, not separately tested) does not run the code that clears the warning, so "This feed publishes too many new items" stays until the feed next changes, possibly weeks.
- Suggested fix: PM decision. Either accept it (reword AC3 to "first changed fetch") or clear the warning in the existing 304/unchanged `UPDATE` when `new_entries_day` is before today (no extra statement; that update already runs).


### DEF-031: A text/plain feed with more than 4 KB of prolog before the root element is "no_feed_found"
- Story: TID-013 (FR-SU-1, discovery sniff)
- Severity: S3 (low likelihood). Owner: SE.
- Status: Fixed (MVP fix batch). Unplaceable content types, and text/plain that starts like markup, subscribe and the refresher decides (`sniff` in `resolve.ts`). Tests: `subscribe-adversarial.test.ts`.
- Found by: `apps/worker/test/subscribe-adversarial.test.ts` > "a text/plain feed with a long comment before <rss> is still subscribed" (`it.fails`).
- Steps to reproduce: serve a valid RSS 2.0 document as `Content-Type: text/plain` with a 5 KB XML comment between `<?xml ...?>` and `<rss>`; add its URL.
- Expected: subscribed (the refresher parses it).
- Actual: `422 no_feed_found`: `sniff` looks only at the first 4,096 bytes and, with no xml/html content type, answers `other`. `application/octet-stream` and a normal `text/plain` feed work.
- Suggested fix: for an unplaceable type, fall back to the refresher (subscribe, let it record `parse_error`) as already done for `xml`, or sniff past comments and whitespace.


### DEF-018: HEAD /api/health is 401, so a HEAD uptime check fails

- Story: TID-008 (spec 8.1 deny by default, 8.8 health)
- Severity: S4. Owner: SE (or PM, if HEAD is out of scope).
- Status: Open
- Found by: `apps/worker/test/security-attack.test.ts` > "HEAD /api/health is answered like GET" (`it.fails`)
- Steps to reproduce: `HEAD /api/health` with no session.
- Expected: 200 with no body, like GET (monitoring services default to HEAD).
- Actual: 401 `unauthenticated`. The public list matches method and exact path, and `HEAD` is not in it. Safe by default, which is why this is S4: a HEAD probe sees an outage that is not there.
- Suggested fix: treat `HEAD` as `GET` in `isPublicRoute` for the two public GET routes, or document that monitors must use GET.

### DEF-019: E2E run is not robust to the host sleeping (the "Playwright stalls")

- Story: TID-008 verification, feeds TID-038 (E2E stability)
- Severity: S3 (the suite reports failures that are not product failures). Owner: QA (TID-038).
- Status: Fixed on `tid-038-e2e-stability` (harness: `npm run test:e2e:full`, gap note in the run summary, explicit timeouts; see TEST_STRATEGY.md)
- Found by: full `npm run test:e2e` on `tid-008-sign-in` (tip b964f3d), 3 failed, 669 passed, 80 skipped, 40.6 min.
- Steps to reproduce: start the full run and leave the machine alone. macOS enters dark-wake cycles and goes back to sleep after about 3 minutes unless something holds a system-sleep assertion. Playwright and `wrangler dev` hold none (Chromium's "Capturing" assertion only stops display sleep).
- Expected: either no failures, or failures that say what happened.
- Actual: three tests failed, each after a silence that equals a system sleep in `pmset -g log` to the second: test 147 (mobile-light, tid-007-setup `a cancelled prompt...`) 1002 s silent, "Test timeout of 30000ms exceeded while setting up context", sleep 16:09:43 to 16:26:23; test 359 (mobile-dark, tid-008-session `a session past expires_at...`) 190 s, "Test timeout exceeded" then "apiRequestContext.post: Target page, context or browser has been closed", sleep 16:29:27 to 16:32:33; test 544 (desktop-light, tid-008-session `AC5: sign out`) 648 s, "page.evaluate: Test timeout exceeded", sleep 16:34:47 to 16:45:34. A watcher that dumped state 60 s into the second stall showed every process at 0% CPU, `/api/health` answering in 5 ms, Chromium alive: nothing was hung. After wake the wall clock has jumped past the 30 s test timeout, so the test in flight is failed. desktop-dark had no sleep and no failure. The same three tests plus their siblings passed 16 of 16, in all four projects, in 65 s under `caffeinate -ims`.
- Stall pattern for TID-038: phase is whatever the test was doing when the machine slept (context setup, an API request, `page.evaluate`), so it looks random; the duration equals the sleep (190 s to 17 min); it hits one to three tests per run, on any project; it needs an unattended machine and a run longer than about 3 minutes; the app, wrangler and Chromium are healthy throughout. Nothing in the harness (`execFileSync` to wrangler, the shared D1) was involved.
- Suggested fix: run local full runs under `caffeinate -ims` (done in TEST_STRATEGY), add `npm run test:e2e:full` that wraps it on macOS, have the harness log a "host slept" note when two consecutive test timestamps differ by far more than the test timeout, and consider `retries: 1` locally for tests that fail after a wall-clock jump. The pattern does not need a Playwright or wrangler fix.

### DEF-013: A feed whose guids change every fetch floods entries with no cap

- Story: TID-012 (FR-RF-5, spec 9.4, risk to the D1 write budget)
- Severity: S3 (design gap, PM decision). Owner: PM, then SE.
- Status: Resolved by TID-046 (tester, commit 2be5f4b): secondary key against the previous fetch plus a 200/UTC day cap; verified by `apps/worker/test/churn-guard.test.ts` and `churn-guard-adversarial.test.ts`. Closed on PM acceptance of TID-046.
- Found by: `apps/worker/test/refresh-adversarial.test.ts` > "CHARACTERISATION: a feed whose guids change every fetch..." (passes by asserting today's behaviour)
- Steps to reproduce: serve 50 items with new guids on every fetch (timestamped or random guids, which exist in the wild).
- Expected: some guard: a per-feed cap on new entries per day, or a flag for feeds that are all-new every fetch.
- Actual: 50 entries and 50 unread rows per subscriber per fetch: 401 rows written per fetch (1 subscriber), about 19,248 rows/day for one feed (19% of the daily quota), 2,400 new unread articles/day, and `entries` grows by 2,400 rows/day until retention (TID-021). The 50-item cap bounds one fetch, not the day.
- Suggested fix: PM to decide. Options: throttle a feed to N new entries/day, back off the interval when more than 80% of a fetch is new three times in a row, or only link items newer than the newest known `published_at`.

### DEF-014: A 304 on a never-fetched feed marks it ok and sets last_success_at

- Story: TID-012 (AC2, spec 7.3 step 2)
- Severity: S3. Owner: SE.
- Status: Closed (tester, tip 522b2bb)
- Found by: `apps/worker/test/refresh-adversarial.test.ts` > "a 304 for a feed that has never been fetched does not claim success (DEF-014)" (marker removed)
- Steps to reproduce: a `pending` feed with `last_success_at NULL` and no etag; origin answers 304 (a buggy origin or proxy; no validators were sent).
- Expected: not a success: the feed stays `pending` (or fails) with no `last_success_at`.
- Actual: `unchanged()` sets `state='ok'`, `last_success_at=now`. The feed has no content, and its first real 200 then links every item (the FR-SU-3 10-item limit is lost because that rule keys on `last_success_at IS NULL`).
- Suggested fix: in `unchanged`, treat a 304 as success only when the job sent a validator (`etag` or `lastModified` not null) or `bodyHash` is not null; otherwise record a failure.
- Fix: a 304 when the job sent no `etag` and no `lastModified` is a failure `http_304` (existing `http_<status>` family; added the reason phrase 'Not Modified' so the fixed message reads "The server returned 304 Not Modified"), with normal backoff and no `last_success_at`. PM note: no new code type was added; confirm that message wording is acceptable.
- Closure (tester, 522b2bb): the two DEF-014 tests differ from the earlier `it.fails` only by `it.fails` to `it` (assertions unchanged); the new http_304 and 'after we sent an ETag is still success' tests are additions. The guard is `job.etag === null && job.lastModified === null` on the `not_modified` branch, which is correct: a 304 is only meaningful for a conditional request. A feed with a body hash but no validators (origin that sends neither ETag nor Last-Modified) also gets a 304 only if it is broken, so failing it is right. `npm test -w @tidings/worker`: 562 passed, 1 todo, 25 files, 5 consecutive solo runs.

### DEF-015: Spec 9.8 understates the cost of a first fetch and of an OPML import

- Story: TID-012 (FR-SU-3, spec 9.8 item 2)
- Severity: S3 (budget documentation, no AC fails). Owner: PM.
- Status: Open
- Found by: `refresh-adversarial.test.ts` > "first fetch of a 50-item feed stores 50 entries but links 10: 201 rows..."
- Expected (spec 9.8): 250 feeds x 10 items x 8 rows = about 20,000 rows.
- Actual: the refresher stores all parsed items (up to 50) and links 10: 50 x 3 + 10 x 5 + 1 = 201 rows per feed, so about 50,250 rows for 250 feeds (50% of a day, 75% on import day in scenario A). Storing all 50 is the right design (otherwise items 11 to 50 would arrive as new and unread on the next fetch); the spec number is wrong. The engineer's read-cost note (about 121 reads per changed fetch) is also not yet in 9.5.
- Suggested fix: PM updates 9.8 and 9.5, and decides whether import needs a longer stagger.

### DEF-016: AC13 gate ignores invocations that died for any reason other than exceededCpu

- Story: TID-012 (AC13), `apps/worker/bench/analysis.ts`
- Severity: S2 for the gate's validity (it could pass vacuously). Owner: SE.
- Status: Closed (tester, tip 522b2bb)
- Found by: `apps/worker/test/bench-gate.test.ts` > "a window with killed or crashed invocations is not a PASS" and "analytics seeing far fewer invocations..." (markers removed)
- Expected: any non-`success` status in a measured window (`exceededResources`, `exceededMemory`, `scriptThrewException`, `internalError`) fails the gate, and a window where Analytics saw less than 98% of the calls is not a PASS.
- Actual: only the literal status `exceededCpu` fails. Quantiles come from the `success` group only, so killed invocations drop out of the p95 (survivorship), and the 98% coverage check only adds a note. I could not check offline which status Cloudflare reports for a CPU kill, so the literal may never match.
- Suggested fix: FAIL on any non-success request count; NEEDS PM when coverage is under 98%. The runner's warnings (including `rejected` calls) are also not saved in the run file, so `analyze.ts` cannot enforce them; save them and fail the analysis when present.
- Fix: any non-`success` status in a gated window fails (per-status counts are in the table); coverage under 98% gives NEEDS PM; the runner saves its warnings in the run file and `analyze.ts` refuses to PASS with any (NEEDS PM). The tester's CPU-kill status question is moot: no status other than `success` can pass.
- Closure (tester, 522b2bb): the two DEF-016 tests differ only by marker removal. Any non-`success` count in a gated window now FAILs (including a missing status dimension, counted as `unknown`); coverage under 98% gives NEEDS PM and never hides a FAIL; the runner saves `runs` and `warnings` and `analyze.ts` passes them to `overall`. Residual S4 notes, not blocking: (1) ceilings are read from `run.scenarios` in the run file, not from the current plan, so a hand-edited or stale run file can carry a looser ceiling (a removed ceiling is caught as INCOMPLETE; a raised one is not); (2) run files written before this fix have no `warnings` or `runs` and are treated as none/200; (3) a window with more requests seen than calls made (overlapping windows or other traffic on the script) is not flagged and can contaminate the quantiles. Suggest the PM folds (1) into the first real AC13 run: have `analyze.ts` look ceilings up by id in the current plan.

### DEF-017: AC13 gate can PASS on too few calls or on a subset of the scenarios

- Story: TID-012 (AC13), `apps/worker/bench/analysis.ts`
- Severity: S3. Owner: SE.
- Status: Closed (tester, tip 522b2bb)
- Found by: `apps/worker/test/bench-gate.test.ts` > "fewer than 200 measured calls cannot PASS..." and "overall is not PASS with no gated rows..." (markers removed)
- Expected: AC13 requires at least 200 calls per fixture and all 8 gated scenarios.
- Actual: `evaluate` ignores `window.calls` (5 calls can PASS, for example `--runs 5`), and `overall` returns PASS for an empty list or for one row (`[].every(...)` is true; the existing test even asserts `overall([rowPass]) === 'PASS'`). The engineer's suggested `--only changed:rss-typical` run would print "Overall: PASS".
- Suggested fix: require `calls >= 200` in measure windows, and have `overall` check that all 8 gated scenario ids are present.
- Fix: each gated window needs at least max(`--runs`, 200) measured calls (else INCOMPLETE); `overall` requires every gated scenario of the full plan (10, not 8: 4 changed, 4 unchanged, 2 too_large). Empty, partial or `--only` runs print "PARTIAL: not a gate result". The old engineer assertion `overall([rowPass]) === 'PASS'` in `bench.test.ts` was wrong and now expects INCOMPLETE.
- Closure (tester, 522b2bb): the two DEF-017 tests differ only by marker removal. The engineer also changed `bench.test.ts` `overall([rowPass])` from PASS to INCOMPLETE; that is right: the old assertion encoded the vacuous-truth bug (one row of ten gated scenarios is not a gate result), and the test keeps its intent via `overall([rowPass], { expectedIds: ['changed:rss-typical'] })` returning PASS. Gate review: PASS needs every gated id in the plan present (10), every row PASS (so NO DATA, PROVISIONAL, INFO-for-gated and NEEDS PM rows cannot pass), at least max(runs, 200) calls, no runner warnings, and an empty list is INCOMPLETE. I found no remaining vacuous path other than the S4 notes under DEF-016. Note the first worker run after `npm install` once showed 4 failures in setup.test.ts and setup-attack.test.ts (409 instead of 201); it did not recur in 6 solo runs, and 3 runs in parallel reproduce it, so it is shared local storage between concurrent vitest processes, not a product defect. Recorded for TID-038.

### DEF-040: Folder names are case-insensitive for ASCII only, so "Étude" and "étude" can both exist
- Story: TID-014 (AC2, FR-FO-1)
- Severity: S4. Owner: SE.
- Status: Won't fix for MVP. PM accepts ASCII-only case folding; AC2 reads as ASCII case. The `it.fails` test stays as documentation.
- Found by: `apps/worker/test/folders-adversarial.test.ts` > "names differing only by non-ASCII case conflict" (`it.fails`).
- Steps to reproduce: `POST /api/folders {"name":"Étude"}`, then `{"name":"étude"}`.
- Expected: `409 conflict` (AC2 says duplicates are case-insensitive).
- Actual: `201`. The column is `COLLATE NOCASE`, which folds only A-Z. The drawer sort has the same limit.
- Suggested fix: PM decision. Either accept it (reword AC2 to "ASCII case") or compare a JS-lowercased `name_key` column (a migration).

### DEF-041: A folder name made only of zero-width characters is accepted
- Story: TID-014 (AC3)
- Severity: S4. Owner: SE.
- Status: Fixed (MVP fix batch). `tidyText` in `packages/shared/src/text.ts`, used by the folder and title schemas.
- Found by: `apps/worker/test/folders-adversarial.test.ts` > "a name made only of zero-width characters is rejected as blank" (`it.fails`).
- Steps to reproduce: `POST /api/folders {"name":"\u200b\u200b"}`.
- Expected: `400 validation_failed` (blank).
- Actual: `201`; the folder shows as an empty-looking row in the drawer. `trim()` does not remove U+200B/U+200C/U+200D/U+2060/U+FEFF. Same for feed titles.
- Suggested fix: strip those code points before the length check, in `folderRequestSchema` and the title schemas.


## Closed

### DEF-030: A feed link discovered on a page skips the address check, so a private-address feed is subscribed
- Story: TID-013 (AC6, spec 10.6)
- Severity: S3. Owner: SE.
- Status: Closed (tester, tip a3228bb). Verified by mutation: removing `checkUrl` from `safeCandidateUrl` fails 3 tests; turning `blocked` into `none` fails the `blocked_address` test. `resolve.ts` canonicalises and runs `checkUrl` on every discovered URL; a private one returns `blocked` and is dropped from a `feed_choice_required` list. `it.fails` flipped to a passing test.
- Found by: `apps/worker/test/subscribe-adversarial.test.ts` > "a page whose only feed link points at a private address must not create a subscription" (`it.fails`).
- Steps to reproduce: `POST /api/subscriptions` with a public page URL whose only `<link rel="alternate" type="application/rss+xml">` has `href="http://169.254.169.254/latest/meta-data"` (or `http://127.0.0.1/`).
- Expected: `422 blocked_address`, no feed row and no subscription (AC6: "a private-address URL ... nothing is created"). For `feed_choice_required`, candidates should not carry such URLs either.
- Actual: `201`; a `feeds` row and a subscription for the private URL are created. Only the typed URL goes through `checkUrl`; `resolveFeedUrl` returns the discovered URL and `routes.ts` uses it without `checkUrl` or `canonicalizeUrl`. No request leaves the Worker (companion test: the private address is never requested, because the refresher's `safeFetch` refuses it), so this is junk data and a failing subscription, not SSRF.
- Suggested fix: run `checkUrl` (and canonicalise) on the discovered URL in `resolve.ts` and return `blocked`; drop private candidates from a choice.

### DEF-011: Stripping HTML tags from plain-text fields in one pass re-forms a tag

- Story: TID-011 (ADR 0009 section 2, defence in depth)
- Severity: S3 (minor). Owner: SE.
- Status: Closed (tester, tip ec14a5c)
- Found by: `packages/feed-parser/src/adversarial.test.ts` > "stripping cannot re-form an element tag: <scr<b>ipt> (DEF-011)" (`it.fails`)
- Steps to reproduce: `<title><![CDATA[<scr<b>ipt>x</scr<b>ipt>]]></title>` (also `<<b>script>alert(1)<</b>/script>` and `<im<i>g src=x>`), and the same text in `<description>`.
- Expected: no HTML element tag survives in `title`, `author`, feed title or `summary` (ADR 0009 section 2). Stripping `<b>` should not leave `<script>` behind.
- Actual: title and summary are `<script>x</script>`, `<script>alert(1)</script>` and `<img src=x>`. `HTML_TAG_RE` runs once, so removing the inner tag joins the outer fragments into a new tag. Not exploitable today because every consumer renders these fields as text nodes; it becomes live markup if any future consumer (an email digest, an OPML export, `innerHTML` in a toast) trusts them as already stripped. The comment case (`<!<!-- -->-- -->`) is not affected: no `<!--` survives.
- Suggested fix: repeat the strip until the string stops changing (bounded, for example 3 passes, then drop remaining `<` that precede an element name), or replace removed tags with a space. Then switch the `it.fails` to `it`.
- Not blocking acceptance if the PM agrees the text-only rendering contract (spec 10.5) is the defence.
- Fix: `stripTags` in `packages/feed-parser/src/text.ts` repeats the whole strip (script/style, comments, block tags, element tags) until the text stops changing. Each changing pass shortens the text, so it terminates. A 16-pass cap bounds cost; if hit, every `<` that opens an element tag or `<!--` is deleted (the fix's claim: a deletion cannot create a new opener; this is wrong, see Retest). Tests: `adversarial.test.ts` DEF-011 test is now `it` (assertions unchanged), plus 3+ level nesting and a 2 KB timing test.

- Retest (tester, tip 5ef2072): the fixed-point loop is sound. At a fixed point every strip regex found nothing, and `HTML_TAG_RE` matches any `</?name` followed by whitespace, `/`, `>` or end, so no element tag or `<!--` can remain, and each changing pass shortens the text. The `adversarial.test.ts` DEF-011 test differs from the earlier version only by `it.fails` to `it` and its comment. All reported payloads and 3 to 1000 levels of split tags pass.
- Retest, residual hole: the cap fallback `current.replace(TAG_OPENER_RE, '')` is one regex pass, and deleting a `<` can create a new opener. In `<<b>`, the first `<` is followed by `<` so it is kept, the second is an opener and is deleted, and the result is `<b>`. To reach the fallback, the input needs more than 16 passes: `'<' + '<b'.repeat(17) + '>'.repeat(17)` returns `<b>`. With 18 levels it returns `<<bb>>` (no tag); with `'script>x'` appended at 17 it returns `<b>script>x`. Severity stays S3 (text-only rendering, needs a 40-byte crafted title), but the stated guarantee does not hold.
- Suggested fix: make the fallback final by deleting every `<` in the string (or every `<` followed by `/`, `!` or a letter), not only those that currently open an element tag. Alternatively loop the opener removal to a fixed point. Then switch the `it.fails` test "cap fallback cannot leave an element tag (DEF-011 residual)" in `adversarial.test.ts` to `it`.
- Fix 2: the cap fallback is now `dropOpeners` in `text.ts`: it deletes every run of `<` that is followed by `/`, `!` or an ASCII letter (a superset of all tag and comment openers; the run goes together so `<<b` cannot become `<b`) and repeats until nothing changes. The output has no `<` before those characters, so it is final. Chosen over deleting every `<` because literal `<` before a space, digit or end of text (`5 < 6`) is still kept. `adversarial.test.ts`: the `it.fails` is now `it` (assertions unchanged), plus 17, 18, 40 and 1000 level variants and the same with a `script>x` suffix.
- Closure (tester, ec14a5c): the residual test differs from the earlier `it.fails` only by `it.fails` to `it` and its comment; the new 17/18/40/1000-level and `script>x` tests are additions. `dropOpeners` is final: its loop exits only when `/<+(?=[/!A-Za-z])/` finds nothing, so the output has no `<` before `/`, `!` or a letter, and every element tag (`</?name`) and comment (`<!--`) opener needs one. Each round shortens the text, so it terminates. `npm test -w @tidings/feed-parser`: 181 tests pass (4 files), plus 6 in the second workspace run, no failures, no `it.fails` left for DEF-011.

### DEF-006: Atom `type="text"` (and untyped) content is stored unescaped

- Story: TID-011 (hostile input requirement, spec 6.5, ADR 0006)
- Severity: S2 (major). Owner: SE.
- Status: Verified, closed (fix d5b27dc)
- Found by: `packages/feed-parser/src/adversarial.test.ts` > "Atom summary/content type=\"text\" is escaped, not live markup (DEF-006)" and two siblings (marked `it.fails`)
- Steps to reproduce: `parseFeed('<feed xmlns="http://www.w3.org/2005/Atom"><title>T</title><entry><id>1</id><title>x</title><content type="text">&lt;script&gt;alert(1)&lt;/script&gt;</content></entry></feed>', ...)`. Same for an untyped `<summary>` and for `type="text"` in CDATA.
- Expected: plain text is escaped when stored as HTML: `contentHtml === '&lt;script&gt;alert(1)&lt;/script&gt;'`, so the reader shows the characters. The code's own comment and the engineer's note say `type="text"` is escaped.
- Actual: `contentHtml === '<script>alert(1)</script>'`. `modeForAtomType` returns `'escape'` but `ontext` in `parse.ts` only escapes when `mode === 'xhtml'`; `'escape'` is never acted on. The parser turns text into live markup before DOMPurify, and the article renders wrong (markup shown as formatting or stripped). DOMPurify should still neutralise scripts, so this is defence-in-depth plus a correctness bug, not a known exploit.
- Note for the fix: untyped Atom text is, in practice, often HTML in the wild. The PM should rule on whether untyped `summary`/`content` stays "text" per RFC 4287 (then escape) or is treated as HTML (then document it). The snapshot for `atom-basic` item 1 ("Plain text summary.") is unaffected.
- Verification: `parse.test.ts` "Atom text constructs (AC12, ADR 0009 section 1)" (6 tests) and `adversarial.test.ts` "Atom summary/content type=\"text\" is escaped" and "type=\"text\" in CDATA is escaped" now pass as plain `it` (`it.fails` removed, assertions unchanged). The untyped test was re-pointed per ADR 0009 section 1: untyped `&lt;script&gt;`, `&lt;iframe&gt;` and `&lt;style&gt;` stay escaped (new input, same intent); untyped text with an allowlisted tag such as `&lt;b&gt;` is HTML (AC12, `parse.test.ts` "untyped text with an allowlisted tag is stored as HTML").

### DEF-007: Deeply nested elements make parse time quadratic (CPU budget)

- Story: TID-011 (AC4/AC6 robustness, spec 7.3, ADR 0006 CPU gate)
- Severity: S2 (major). Owner: SE.
- Status: Verified, closed (fix f65515a)
- Found by: `adversarial.test.ts` > "bounds work for deeply nested elements (DEF-007)" (`it.fails`); the engineer's "nested elements" test only asserts `typeof result.ok` and does not measure work.
- Steps to reproduce: parse an item containing N unclosed `<x>` elements. Node 25, M-series: 10k tags (30 KB) 11 ms, 20k 53 ms, 40k (120 KB) 434 ms, 200k (600 KB) 10.4 s, 300k (900 KB, inside the 1 MiB body cap) 16.6 s. Bare htmlparser2 with no callbacks shows the same curve, so the cost is inside the library's open-element stack.
- Expected: bounded work for any body within `MAX_BODY_BYTES`. Real feeds nest under 30 levels deep.
- Actual: a 100 KB hostile feed uses far more than the 10 ms Free-plan CPU budget; a 1 MiB one runs for tens of seconds in Node. On Workers it would be killed (`cpu_limit`) and backed off, but it could be repeated every refresh.
- Suggested fix: track depth in `onopentag` and stop (as the early stop does, via `parser.pause()`) past a limit such as 64, returning what was parsed so far.
- Verification: `adversarial.test.ts` "bounds work for deeply nested elements (DEF-007)" is a plain `it`. `parse.test.ts` "nesting bound (AC13)": 300k nested tags (about 890 KB) parse in <= 50 ms (best of 5), 2 good items then nesting gives those items with `truncated: too_deep`, nesting in the first item gives `parse_error`, exactly 64 levels parse and 65 truncate, a 40-deep xhtml content parses. The depth spy asserts <= 65 rather than 64 because htmlparser2 pushes the 65th tag onto its own stack before our `onopentag` runs; the pinned 64-accepted / 65-truncated test proves the accepted depth is 64 and no later open is processed. Judged acceptable.

### DEF-008: `xml:base` is ignored when resolving relative links

- Story: TID-011 (real-world shapes)
- Severity: S3 (minor). Owner: PM ruling, then SE.
- Status: Verified, closed (fix 042fb8f)
- Found by: `adversarial.test.ts` > "xml:base on an Atom entry is honoured for relative links (DEF-008)" (`it.fails`)
- Steps to reproduce: Atom entry with `xml:base="https://b.example.test/dir/"` and `<link href="p1"/>`, parsed with `baseUrl: 'https://a.example.test/feed'`.
- Expected: `https://b.example.test/dir/p1` (RFC 4287 s2).
- Actual: `https://a.example.test/p1`, a wrong URL that opens a 404 on the wrong host. Without `baseUrl` the link is null. The spec does not mention `xml:base`; if the PM rules it out of MVP, close as Won't fix and keep the test as documentation.
- Verification: `adversarial.test.ts` "xml:base on an Atom entry is honoured" is a plain `it`; `parse.test.ts` "xml:base (AC14)" (7 tests: entry, feed+entry+link composition, feed alone, imageUrl and RSS items, absolute href, non-http(s) is null, no leak between entries). The engineer honours `xml:base` on the root of any format, a small superset of ADR 0009 section 4; harmless, and still resolved only against `baseUrl` or an absolute base.

### DEF-009: RFC 822 dates with non-US zone names fall back to the fetch time

- Story: TID-011 (AC5, spec 6.5)
- Severity: S3 (minor). Owner: SE.
- Status: Verified, closed (fix 55a9811)
- Found by: `adversarial.test.ts` > "non-US named zones (CEST, BST, IST) are not silently replaced by the fetch time (DEF-009)" (`it.fails`)
- Steps to reproduce: `<pubDate>Mon, 09 Nov 2026 08:15:00 CEST</pubDate>`. `BST` behaves the same.
- Expected: a date near 2026-11-09T06:15Z (or at least a documented table of zones).
- Actual: `Date.parse` returns NaN, so `published_at = fetched_at`. Articles from European and Australian feeds that use zone names sort as "just fetched". The dedup key is unaffected (it uses the parsed ISO date or empty). `EST`, `EDT`, `CST`, `PST`, `GMT+1` and numeric offsets are correct (tested). Also note: a date with no zone (`2026-11-09 08:15:00`) is read in the host's local zone; Workers run in UTC so production is fine, but Node test runs depend on `TZ`.
- Verification: `parse.test.ts` "dates and zones (AC15)": all 31 zones in the ADR table (`it.each`), IST/unknown/lower-case as UTC, zone-less RFC 822 and ISO as UTC, and a test that flips `process.env.TZ`. `adversarial.test.ts` "non-US named zones" is a plain `it`. The whole parser suite passes under `TZ=UTC` and `TZ=Pacific/Auckland`. Unparseable or impossible dates fall back to the fetch time, consistent with AC5 and ADR 0009 section 5 (which only turns alphabetic zones into UTC).

### DEF-010: Plain-text fields lose text around literal `<` and `>`

- Story: TID-011 (AC1: title match)
- Severity: S3 (minor). Owner: SE.
- Status: Verified, closed (fix 049e81a)
- Found by: `adversarial.test.ts` > "plain-text fields keep literal angle brackets (DEF-010)" (three `it.fails` tests)
- Steps to reproduce: `<title>5 &lt; 6 and 7 &gt; 3</title>`; `<title>I &lt;3 RSS feeds</title>`; `<title><![CDATA[Vec<T> in Rust]]></title>`.
- Expected: titles `5 < 6 and 7 > 3`, `I <3 RSS feeds`, `Vec<T> in Rust`.
- Actual: `5 3`, `I`, `Vec in Rust`. `plainField` runs the tag-stripping regex over decoded text, and an unterminated `<` swallows everything to the end. The fixture snapshot `rss2-cdata-entities.json` freezes this: "CDATA title with <angle> brackets & ampersand" is stored as "CDATA title with brackets & ampersand". Suggested fix: strip only recognisable tags (`<` followed by a letter, `/` or `!` and a closing `>` within a short window), and decode entities after stripping.
- Verification: `parse.test.ts` "literal angle brackets in plain text (AC16)" and the three `adversarial.test.ts` tests are plain `it`. The `rss2-cdata-entities` snapshot now keeps `<angle>`. `hostile-html.json` item summary `<scr ipt> <script>alert('double')</script>` was checked by hand: the real `<script>...</script>` span (which starts inside `<scr<script>ipt>` and ends at `</scr</script>`) is dropped and leaves a space, `<scr` and `ipt>` remain as literal text (not element names), and the entity-escaped `&lt;script&gt;` is decoded once, after stripping, to literal text. That matches ADR 0009 section 2 and is rendered as text (summary is a text node in the SPA, spec 10.5). The adversarial XSS assertions were rewritten to the ADR (see DEF-011 for the one remaining gap).

### DEF-001: All-unread page 2 reads 103 rows, one over the NFR-7 budget of 102

- Story: TID-004 (AC5, NFR-7)
- Severity: S3 (minor). Owner: PM (ruling needed), then SE if the query must change.
- Status: Won't fix (budget relaxed, ADR 0008)
- Found by: `apps/worker/test/entries-list.test.ts` > "AC5: All-unread page 2 reads <= 103 rows (cursor continuation; see DEF-001)"
- Steps to reproduce: seed the DB (`buildSeedSql()`), call `listEntries(db, 'seed-user', { view: 'all', unreadOnly: true, limit: 50 })`, then again with `cursor` set to the returned `nextCursor`. Read `meta.rows_read` of the second call.
- Expected: NFR-7 says each All/Feed list query reads <= (limit + 1) x 2 = 102 rows.
- Actual: page 1 reads 102, page 2 reads 103. The engineer attributes the extra row to the cursor row being re-read on seek (not independently confirmed). Page 1 and the feed view are within budget.
- Decision needed: either NFR-7 and AC5 allow +1 on continuation pages (then tighten the test comment and keep the <= 103 assertion), or the query must change to hit 102. The test currently asserts <= 103 and references this ID. Impact is one row per page, so free-tier risk is negligible.
- Related observation (not a defect): folder view reads 211 rows for limit 50 on a 150-entry folder, consistent with spec 8.6 ("reads every matching row in that folder"). It is guarded at <= 2 x folder size.
- Resolution: PM ruling 2026-11-16, ADR 0008. NFR-7 on continuation pages is (limit + 1) x 2 + T, T being the user's rows in the view that share the cursor's `published_at` (T = 1 on the seed data, so <= 103). The test `apps/worker/test/entries-list.test.ts` > "AC5: All-unread page 2 reads <= 103 rows (cursor continuation; ADR 0008)" keeps the <= 103 assertion and its comment now cites ADR 0008. The tied-timestamp case belongs to TID-018 AC5.

### DEF-012: `config_error` responses are not `Cache-Control: no-store`

- Story: TID-007 (spec 8.1: "Responses carry `Cache-Control: no-store`"; AC-adjacent, the story added the header)
- Severity: S3. Owner: SE.
- Status: Closed (tester, tip a8d00f5)
- Found by: `apps/worker/test/setup-attack.test.ts` > "every response, including the config_error short-circuit, is Cache-Control: no-store (DEF-012)" (`it.fails`)
- Steps to reproduce: call any `/api/*` route with `ALLOW_FETCH_HOSTS` set and `APP_ORIGIN` not `http://localhost:*`.
- Expected: `500 config_error` with `Cache-Control: no-store`, like every other API response.
- Actual: no `Cache-Control` header. The config guard in `apps/worker/src/api/app.ts` is registered before the no-store middleware and returns without calling `next()`, so the second middleware never runs. No secret is in the body (fixed message), so impact is a cacheable 500 at an intermediary, not a leak.
- Suggested fix: register the no-store middleware first (it sets the header after `await next()`, which also covers short-circuits), then switch the `it.fails` to `it`.
- Closure (tester, a8d00f5): the test differs from the `it.fails` version only by `it.fails` to `it` and its comment (assertions unchanged: status 500 and `Cache-Control: no-store`). The no-store middleware is now the first `app.use` in `createApp`, so it also wraps the config guard's short-circuit. `npm test -w @tidings/worker`: 452 tests pass (19 files).

### DEF-002: A stored theme opposite to the OS flashes the OS tone while the stylesheet loads

- Story: TID-006 (AC1 spirit; FR-ST-1, NFR-10 "no flash of the wrong theme on load")
- Severity: S3. Owner: SE.
- Status: Verified, closed (fix 95792b2)
- Found by: `e2e/specs/tid-006-app-shell-qa.spec.ts` > "AC1: before the stylesheet arrives the canvas colour scheme equals the stored choice (DEF-002)" (marked `test.fail`, so it turns red when fixed and the marker must then be removed). A pixel-level run of the same scenario, with CDP screencast frames, showed tones dark,light,light under a dark OS with a stored light choice; that version is timing-dependent (the pre-stylesheet frame is not always composited), so the deterministic cause check is what is committed.
- Steps to reproduce: set `localStorage['tidings.theme'] = 'light'` with the OS in dark mode (or the reverse), hold back `/assets/*.css` for 1.5 s, load `/all`, and read `meta[name=color-scheme]` once `data-theme` is set.
- Expected: every frame is the stored theme's colour.
- Actual: the meta stays `light dark`, and the first composited frame is the OS canvas colour (rgb 18,18,18 under a dark OS) before the light stylesheet arrives. `theme-init.js` sets `data-theme`, but with the stylesheet outstanding the only thing colouring the canvas is `<meta name="color-scheme" content="light dark">`, which follows the OS, not the stored choice. The OS-equals-stored case (AC1 as written) is fine: all frames are correct, and the control test proves the detector fails when `theme-init.js` is absent.
- Suggested fix: have `theme-init.js` also set `meta[name=color-scheme]` content to the resolved theme (`light` or `dark`), and update it in `apply()`.
- Verification: `test.fail` removed, assertion unchanged from a42605d; passes in all four projects, twice. Root cause fixed: `theme-init.js` `apply()` now sets `meta[name=color-scheme]` to the resolved theme, so the canvas follows the stored choice before the stylesheet loads.

### DEF-003: App crashes when `localStorage` access throws (storage blocked)

- Story: TID-006 (robustness of the "/" redirect and last-list memory, FLOWS 1.8)
- Severity: S2 for affected browsers (blank app), S3 overall. Owner: SE.
- Status: Verified, closed (fix 95792b2)
- Found by: `apps/web/src/qa-shell.test.tsx` > "returns /all and does not throw when the localStorage global itself throws on access" (`it.fails`), and `e2e/specs/tid-006-app-shell-qa.spec.ts` > "localStorage blocked: the app still renders, follows the OS and "/" lands on /all (DEF-003)" (`test.fail`).
- Steps to reproduce: in a browser that throws `SecurityError` on reading `window.localStorage` (Chrome with "Block all cookies", some embedded webviews), open `/`.
- Expected: `/` redirects to `/all`, the shell renders, the theme follows the OS.
- Actual: `apps/web/src/lib/lastList.ts` uses `storage = localStorage` as a default parameter of `readLastList()` and `saveLastList()`. Default parameters are evaluated outside the function's `try/catch`, so the SecurityError propagates out of render (`App`) and an effect (`AppShell`) and React unmounts the tree. `theme-init.js` is safe (its access is inside `try`).
- Suggested fix: read the global inside the `try` (`try { return (storage ?? localStorage).getItem(...) }`).
- Verification: `it.fails` and `test.fail` removed, assertions unchanged. Root cause fixed: the `localStorage` global is read inside the `try` in `readLastList` and `saveLastList`. Unit and E2E (blocked storage) tests pass.

### DEF-004: A throwing Undo action leaves the toast on screen

- Story: TID-006 (toast region, UX app-shell 2.4)
- Severity: S4. Owner: SE.
- Status: Verified, closed (fix e16e62b)
- Found by: `apps/web/src/qa-shell.test.tsx` > "keeps the toast usable when the Undo action throws..." (`it.fails`).
- Steps to reproduce: show an Undo toast whose `run` throws, click Undo.
- Expected: the toast is dismissed, so a second click cannot re-run a failing action.
- Actual: `ToastCard` calls `item.action.run()` before `store.dismiss(item.id)`; the throw skips the dismiss and the Undo button stays until the timer expires.
- Suggested fix: dismiss first, or call `run()` in a `try/finally`.
- Verification: `it.fails` removed, assertion unchanged. The toast is dismissed before `run()`; a throw is logged and an error toast is shown. Checked against the store rules: dismiss promotes any queued toast, the error toast then replaces it (errors win over non-undo kinds), and an Undo toast is never replaced because it is already gone. `toast.test.ts` "Undo runs once" and the queueing tests pass. Observation (copy, not a defect): the error text says "Try again" although the Undo is gone; UX may want to reword.

### DEF-005: Drawer close inputs are not idempotent, so a repeated input leaves the screen

- Story: TID-006 (AC4, drawer closes on Escape and backdrop tap; UX app-shell 2.2 rule 1 "pushes one history entry")
- Severity: S3. Owner: SE.
- Status: Verified, closed (fix e16e62b)
- Found by: `e2e/specs/tid-006-app-shell-qa.spec.ts` (all `test.fail`, so they turn red when fixed and the markers must then be removed): "a double tap on the scrim closes the drawer once and stays on the screen (DEF-005)", "two Escape events in the same task do not navigate away from the screen (DEF-005)", "double-clicking Menu leaves exactly one history entry to unwind (DEF-005)".
- Steps to reproduce (mobile, 375 px): open `/settings`, then `/all`; open the drawer; double-tap the scrim (or the Close button), or press Escape twice quickly.
- Expected: the drawer closes and the user stays on `/all`.
- Actual: each input calls `navigate(-1)` (`closeDrawer` in `AppShell.tsx`) because nothing guards against a second call before React re-renders, so the second input pops the previous screen and the user lands on `/settings`. Likewise a second Menu click before the drawer has rendered pushes a second `state.drawer` entry, and one Escape then leaves the drawer open.
- Suggested fix: ignore close while a close is pending (a ref cleared when `open` flips), and make `openDrawer` a no-op when `location.state.drawer` is already set.
- Related observation (test-only, not a defect): right after Menu is clicked the dialog can take more than 100 ms to appear on a loaded machine; a tap on the scrim position in that window is a tap on the page behind. The drawer-stress tests wait for the dialog before interacting.
- Verification: three `test.fail` markers removed, assertions unchanged; pass in all projects, twice. Root cause fixed with ref guards (`openPending`, `closePending`) cleared on `[location.key, open]`. New edge cases probed and added as QA tests (3 of 3 runs pass on both mobile projects): browser Back closes the drawer, then Menu reopens and one Escape closes it, and a further Escape with nothing open does not navigate; after a reload onto a stale drawer entry, double-click Menu then one Escape stays on the screen. Residual, not fixable in the page: Escape and browser Back in the same task pop two entries.

### DEF-050: Folder view reads far more than the NFR-7b / TID-018 AC5 bound

- Story: TID-018 (AC5), `apps/worker/src/db/entries.ts` (TID-004)
- Severity: S3. Owner: SE (needs a PM decision first: see below).
- Status: Fixed (TID-049, 2026-11-17): keys-then-join query, bound restated as M + 3 x (limit + 1) + S + 20 (spec NFR-7b, ADR 0008 amendment). The `it.fails` is now a normal test; awaiting tester verification.
- Found by: `apps/worker/test/entries-api.test.ts` > "folder view: rows_read <= M + 51 + S + 10 ... (DEF-050)" (`it.fails`, flips red when fixed; remove the marker then).
- Steps to reproduce: seeded data (`scripts/seed.mjs`), `listEntries` with `view: 'folder'`, `limit: 50`, page 1.
- Expected (ADR 0008, AC5): `rows_read <= M + 51 + S + 10`, M = the user's matching rows in the folder.
- Actual (measured, D1 local): seed-folder-1 unread M=125 reads 211 (bound 189); all-articles M=150 reads 225 (bound 214); seed-folder-2 unread M=100 reads 246 (bound 161); seed-folder-3 unread M=75 reads 303 (bound 138). ADR 0008's "observed 211 for M = 150" was the unread query, whose M is 125.
- Cause: the plan is `SEARCH ue USING INDEX ue_unread_all (user_id=?)` with the folder test as a filter. It walks the user's unread rows newest first, with a primary-key lookup per row to read `feed_id`, until it has 51 matches. Cost follows the whole view and the folder's density (a sparse folder in a large view reads about 2x the whole view), not M.
- Tried: a keys-only subquery over `ue_unread_feed` / `ue_feed` reads about M + 63 (188 for M=125), but joining back for `is_read`, `is_starred` and the `entries` columns adds about 102, so M + 165. That is cheaper than today for sparse folders and dearer for dense ones, and still over the bound. Meeting the bound as written needs `is_starred` (and `is_read` in all-mode) in a covering index, i.e. a migration and extra writes (ADR 0008 option 1 territory).
- Suggested: PM to choose between (a) restating NFR-7b as `M + 2 x (limit + 1) + S + 10 + 51` and switching to the keys-then-join query, (b) the denormalised folder index of ADR 0008 option 1, or (c) accepting today's cost with a revised ceiling. At the spec's scale (up to 1,000 unread, 50 pages/day) all three are inside the daily read quota; this is a bound-versus-implementation mismatch, not a quota risk.

### DEF-051: Feed tree rows with unread counts fail axe `label-content-name-mismatch` (WCAG 2.5.3 Label in Name)

- Story: TID-018 (AC6, AC10), `apps/web/src/shell/FeedTree.tsx` (`label()`) and `FeedNav.tsx` ("All articles" link)
- Severity: S3. Owner: SE.
- Status: Verified (2026-11-17, TID-019 build 455aca8: the four former `test.fail` axe tests in `tid-018-article-lists.spec.ts` pass on mobile-light and desktop-dark with the markers removed). Fix: TID-019: the `aria-label`s are gone; `Count` in `FeedTree.tsx` renders the visible count plus a visually hidden " unread", so the name is "Tech 2 unread". The `test.fail` markers in `tid-018-article-lists.spec.ts` are removed (not run by the SE).
- Found by: `e2e/specs/tid-018-article-lists.spec.ts` > "AC10: axe is clean on /all", "/folders/f1", "/feeds/s1" (desktop projects, where the sidebar is always visible) and "AC10: axe is clean on the drawer with folders, feeds and counts" (all projects). All are `test.fail`, so they turn red when fixed and the markers must come out then.
- Steps to reproduce: seed one folder "Tech" with 2 unread articles, open `/all` at 1280 x 800 (or open the drawer at 375 x 812), run axe.
- Expected: no serious or critical violations (AC10).
- Actual: `label-content-name-mismatch` on the current-row link and on the folder and feed rows. The link's visible text is "Tech 2" but its `aria-label` is "Tech, 2 unread", so the visible text is not a contiguous part of the accessible name. Voice-control users who say "click Tech 2" cannot activate it.
- Suggested: drop the `aria-label` and give the count a visually hidden suffix (`<span aria-hidden>2</span><span class="sr-only">2 unread</span>`), or make the name start with the exact visible text ("Tech 2 unread").

### DEF-060: OPML import accepts zero-width-only folder names and titles

- Story: TID-016 (spec 8.7, FR-OP-2), `apps/web/src/lib/opml.ts`, `packages/shared/src/schemas.ts` (`clip`)
- Severity: S4. Owner: SE.
- Status: Fixed (MVP fix batch). Same helper on the API and in the OPML parser.
- Found by: `apps/web/src/lib/opml.adversarial.test.ts` and `apps/worker/test/import-adversarial.test.ts`, the two "DEF-060" tests (`it.fails`; remove the marker when fixed).
- Steps to reproduce: import an OPML whose folder `text` (or a feed's `title`) is only `U+200B U+200C U+200D`, or POST the same to `/api/import/opml`.
- Expected: a name with no visible characters counts as blank: no folder is created and the feed is unfiled; no custom title is stored.
- Actual: `trim()` does not remove zero-width characters, so an invisible folder (and an invisible feed name that replaces the real title) is created.
- Suggested fix: strip `\p{Cf}` and whitespace before the blank test, on both the client and the API.

### DEF-061: Clipping an imported title or folder name can split a surrogate pair

- Story: TID-016, `apps/web/src/lib/opml.ts` and `clip()` in `packages/shared/src/schemas.ts`
- Severity: S4. Owner: SE.
- Status: Fixed (MVP fix batch). `clipCodePoints` / `cleanName`, used by the import schema and the OPML parser.
- Found by: `opml.adversarial.test.ts` and `import-adversarial.test.ts`, the two "DEF-061" tests (`it.fails`).
- Steps to reproduce: a folder name of 63 `a` followed by an emoji (or a 199-character title ending in one).
- Expected: the clipped value is valid text.
- Actual: `slice(0, 64)` / `slice(0, 200)` leaves a lone high surrogate, shown as a replacement character.
- Suggested fix: clip by code point (`Array.from(s).slice(0, n).join('')`) or drop a trailing lone high surrogate.

### DEF-080: `mark-all-read` accepted a non-ISO `before` ("1", "Jan 1 2000")

- Story: TID-020 (spec 8.5), `markAllReadRequestSchema` in `packages/shared/src/schemas.ts`
- Severity: S4. Owner: SE.
- Status: Fixed by the tester (one-line regex, TID-020 branch), awaiting SE/PM sign-off.
- Found by: `apps/worker/test/mark-all-read.test.ts` > "DEF-080: a non-ISO but Date.parse-able before ... is 400".
- Steps to reproduce: `POST /api/entries/mark-all-read` with `before: "1"`.
- Expected: `400 validation_failed` (spec: `before` is an ISO timestamp; anything else is 400).
- Actual: `Date.parse` accepts it (as a year), so the request ran with an unintended watermark.
- Fix: schema also requires the `YYYY-MM-DDTHH:MM` shape (signed 4 to 6 digit years allowed).

### DEF-081: Mark all as read in a folder view did not update rows or counts until the server replied

- Story: TID-020 (FR-RD-9, optimistic update), `apps/web/src/lists/ArticleList.tsx`
- Severity: S4. Owner: SE.
- Status: Fixed by the tester (one line, TID-020 branch), awaiting SE/PM sign-off.
- Found by: `MarkAllRead.test.tsx` > "optimistic counts in a folder view".
- Cause: `useSubscriptions` was enabled only for the feed and all views. The folder view's optimistic update maps entries and counts to folders through the cached subscriptions, which were absent when the sidebar was closed (mobile), so nothing changed until the refetch.
- Fix: `useSubscriptions()` in every view (shared cache key, no extra request when already loaded).
