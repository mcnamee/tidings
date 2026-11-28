# Tidings test strategy

Owner: tester. Source of truth for what is tested where, with which tool, and how to run it. The product
spec's section 13 is the outline; this file is the working detail. Last updated for TID-006.

## Principles

- No test touches the real network. Feeds come from the fixture server (E2E) or an injected fake `fetch`
  (Worker and unit tests). An unmocked URL in a fake `fetch` throws.
- Clocks are injected (`now: () => number`), never read from `Date.now()` in code under test.
- Stable selectors only: ARIA roles and `data-testid`. No CSS-class or text-fragment selectors for logic.
- Mobile first: E2E runs at 375 x 812 before 1280 x 800, in light and dark schemes.
- A test is never weakened to make it pass. If a test is wrong, the defect report says why.
- Every acceptance criterion maps to at least one named test (traceability below). A criterion with no
  test is reported as a gap.

## Layers

| Layer                            | Tool                                                                    | Lives in                                                                     | Covers                                                                                                                                                                                                        |
| -------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit (Node)                      | Vitest                                                                  | `packages/*/src/*.test.ts`, `lint-tests/`                                    | feed parser against fixtures, URL canonicalisation, dedup keys, SSRF guard, backoff maths, cursors, OPML mapping, lint rules                                                                                  |
| Unit (components)                | Vitest + jsdom + Testing Library                                        | `apps/web/src/**/*.test.tsx`                                                 | hooks and components with a mock API                                                                                                                                                                          |
| Integration (Worker)             | Vitest + `@cloudflare/vitest-plugin` (workerd, local D1)                | `apps/worker/src/**/*.test.ts`, `apps/worker/test/**/*.test.ts`              | every API route (happy, validation, unauthenticated, CSRF, cross-user isolation), dispatcher and fan-out with injected `fetch`, conditional GET, backoff, retention, `rows_read`/`rows_written` budgets        |
| Test-support unit tests          | Vitest (Node)                                                           | `packages/test-utils/src`, `e2e/test`                                        | fake `fetch`, fixed clock, fixture server, virtual authenticator helper, fixture corpus integrity                                                                                                             |
| End to end                       | Playwright (Chromium), `@axe-core/playwright`                           | `e2e/specs/*.spec.ts`                                                        | golden paths, axe per screen, themes, WebAuthn via CDP virtual authenticator                                                                                                                                  |
| Deployed budget checks (manual)  | Cloudflare dashboard / logs                                             | runbook (TID-024)                                                            | real CPU per invocation on the Free plan. Local workerd does not enforce CPU limits and `performance.now()` does not advance during execution, so CPU cannot be asserted in automated tests.                  |

Worker tests all run inside workerd. There is no separate Node-mode Worker suite: if a test needs Node
(file system, a local HTTP server), it belongs in `packages/*` or `e2e/test`.

## Commands

| Command                                    | What it runs                                                                                                                          |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`                        | `tsc` in every workspace (including test code)                                                                                        |
| `npm run lint`                             | ESLint and Prettier check                                                                                                             |
| `npm test`                                 | Vitest in every workspace (Worker tests in workerd) and the lint-rule tests                                                           |
| `npm test -w @tidings/worker`              | Worker integration tests only                                                                                                         |
| `npm test -w @tidings/e2e`                 | Fixture server, helper and fixture-corpus tests (Node)                                                                                |
| `npm run test:e2e`                         | Playwright, four projects. Builds the SPA, migrates a throwaway local D1 in `e2e/.wrangler-state`, starts `wrangler dev` on :8788     |
| `npm run test:e2e -- --project=mobile-dark`| One project                                                                                                                           |
| `npm run test:e2e:full`                    | The whole E2E suite, under `caffeinate -ims` on macOS and directly elsewhere. Use it for every full local run. Extra arguments go to Playwright |
| `npm run test:worker:parallel`             | 3 vitest processes for the Worker started at once, 5 rounds (setup tests), to show they share no state (TID-038 AC4)                  |
| `npm run test:e2e -- --ui`                 | Playwright UI mode (local debugging)                                                                                                  |
| `npm run install:browsers -w @tidings/e2e` | One-off Chromium install (CI does this itself)                                                                                        |
| `node e2e/fixtures/opml/generate-opml.ts`  | Regenerate the Inoreader OPML fixture (a test fails if the committed file drifts from the generator)                                  |

Ports: app 8788 (`E2E_APP_PORT`), fixture feed server 8790 (`E2E_FIXTURE_PORT`). E2E runs serially
(`workers: 1`) because every project shares one app instance, one local D1 and one fixture server port.
Locally an already-running app on 8788 is reused; in CI a fresh one is always started.

Full local runs: use `npm run test:e2e:full` (TID-038). It wraps the suite in `caffeinate -ims` on macOS
(on other platforms it runs the suite directly). A full run takes about 40 minutes, and a Mac that goes to
sleep mid-run (maintenance and "Sleep Service" dark-wake cycles when nobody is at the keyboard) makes
whichever test is in flight fail on wake with a 30 s timeout, after a "stall" as long as the sleep. That is
the host, not Playwright or the app (DEF-019). The run summary now prints `host slept or stalled: N s gap
before <test>` when the time between two consecutive test events exceeds the test timeout by more than 30 s
(`e2e/support/summary-reporter.ts`, detector `e2e/support/run-gaps.ts`, unit test `e2e/test/run-gaps.test.ts`),
so a timeout next to that line is the host. Check `pmset -g log | grep -E " (Sleep|Wake) "` if in doubt.

Timeouts (`e2e/playwright.config.ts`, all explicit): test 30 s, `expect` 5 s, action 10 s, navigation 20 s,
browser launch 60 s, whole run 90 min. `maxFailures` is 0, so a failure in a fixture or teardown fails that
test only and the run continues (shown once with a deliberate fixture error and teardown error, then removed).
Retries: none locally, 1 in CI. A test that passes only on a retry is listed as `flaky` at the end of the run.

Waiting rules for stable tests (learned in TID-038, do not weaken):

- After `page.goto` returns, the page has only loaded; the session check may still be running and the screen
  is a skeleton. Wait for the screen (its h1) before changing the network, the viewport or the theme.
- A control that slides or animates (the navigation drawer) reads a 44 px box as 43.99998 px while it moves.
  Wait for `document.getAnimations()` to be empty before measuring, instead of loosening the 44 px check.
- Prove stability under load, not on an idle machine: `for i in 1 2 3 4 5 6; do (timeout 300 sh -c 'while :; do :; done' &); done`
  and then `--repeat-each 12` on the suspect test. Both TID-038 flakes failed within 25 runs under that load and
  never on an idle machine. Keep route-walking specs (the AC6 console test visits 14 routes) to a few repeats per
  minute: the per-user API limit is 600 requests a minute (spec 10.7), and a tight `--repeat-each` loop trips it,
  which shows up as console errors `status of 429`. That is the limit working, not a flake.
- Shared state: one app, one `e2e/.wrangler-state` and one fixture port serve all four projects, so run only one
  E2E run per working tree at a time. A second run on the default ports reuses the first one's server (locally)
  while resetting a different database, which is the likeliest source of the old `409` in the setup specs.

## Worker integration tests (workerd + D1)

- Config: `apps/worker/vitest.config.ts`. It reads `apps/worker/migrations/*.sql` and passes them to the
  test as `env.TEST_MIGRATIONS`; `apps/worker/test/setup.ts` applies them in a `beforeAll` for every test
  file. Storage is isolated per test file, so each file starts from a freshly migrated empty database and
  files can run in any order.
- Timeouts are explicit: 15 s per test, 30 s per hook (vitest's 5 s and 10 s were too tight beside other
  processes). Files that need the seeded dataset call `seedDataset()` (`test/support/seed-dataset.ts`), which loads
  it in 6 `batch` calls; it used to be about 1,000 sequential `exec` calls, which took most of the 10 s hook budget
  under load and stopped `engagement.test.ts`, `mark-all-read.test.ts` and others from starting (TID-038).
  Tests that measure CPU time against a budget (seen: `topic-tagging.test.ts` AC15 read 6.85 ms against a 2 ms
  limit with 8 busy processes running; the CPU and bench files work the same way) read the real clock, so they
  are only meaningful on an unloaded machine. If one fails while other work is running, re-run it alone before
  filing anything. Under that same load the rest of the suite now passes (66 of 66 files; before: 4 files failed).
- It uses the real `wrangler.jsonc` (bindings, vars). Tests that need other vars or secrets override them
  per test, not in the shared config.
- Typed `env`: `import { env } from 'cloudflare:workers'` (typed through `apps/worker/test/env.d.ts`).
- Call the Worker in-process with `worker.fetch(request, env, ctx)` using `createExecutionContext()` and
  `waitOnExecutionContext()` from `cloudflare:test`. Call `worker.scheduled(...)` the same way for cron.
- Inject `fetch` and the clock from `@tidings/test-utils`:

  ```ts
  const clock = createFixedClock(); // 2026-11-10T12:00:00Z
  const f = createFakeFetch();
  f.serveFeed('https://example.test/feed.xml', xml, { etag: '"v1"' }); // honours If-None-Match / If-Modified-Since
  f.route('https://example.test/gone.xml', { status: 410 });
  f.route('https://example.test/slow.xml', { hang: true }); // aborts when the fetcher's timeout fires
  ```

- Load fixture files into workerd tests with Vite's raw import, for example
  `import xml from '../../../e2e/fixtures/feeds/atom-basic.xml?raw'`. Large generated feeds come from
  `generatedFeed('rss-huge')` in `e2e/fixtures/generate-feeds.ts` (pure functions, safe in workerd).
- Known noise: workerd prints "enable_ctx_exports became the default as of 2025-11-17" because
  `wrangler.jsonc` still lists the flag. Harmless; TID-003 decides whether to drop it.

## End-to-end tests

- Projects (in `e2e/playwright.config.ts`): `mobile-light`, `mobile-dark` (375 x 812, touch, DPR 2),
  `desktop-light`, `desktop-dark` (1280 x 800), all Chromium, using `colorScheme`.
- Import `test` and `expect` from `e2e/support/test.ts`, not from `@playwright/test`. It adds the
  `fixtureServer` fixture (reset before every test).
- App under test: the built SPA served by `wrangler dev` together with the Worker, with
  `APP_ORIGIN=http://localhost:8788`, `RP_ID=localhost`, and `ALLOW_FETCH_HOSTS=127.0.0.1:8790` so the
  Worker may fetch from the fixture server. Passkeys need a secure context: always use `localhost`.
- **Fixture server** (`e2e/support/fixture-server.ts`): serves `e2e/fixtures/feeds/<file>` at
  `/feeds/<file>` and generated feeds at `/feeds/generated/<name>.xml` with ETag and Last-Modified and
  correct 304 handling. Script behaviours per path with `fixtureServer.script(path, {...})`: status
  (404/410/500/429), `retryAfter` (seconds or HTTP date), `redirectTo` + `redirectStatus` (chains and
  loops), `delayMs`, `hang`, `body`/`contentType`, `oversizeBytes` (with `chunked` to omit
  Content-Length), and `times` to limit a behaviour to N requests. `setBody` simulates a feed update,
  `requests(path)` records what the Worker sent (conditional headers, User-Agent) and what it answered.
  The same server is used by Node tests in `e2e/test` via `startFixtureServer()` on a random port.
- **Virtual authenticator** (`e2e/support/virtual-authenticator.ts`): `addVirtualAuthenticator(page)`
  before the page triggers WebAuthn; `credentials()`, `setUserVerified(false)` to fail a biometric,
  `clearCredentials()`, `remove()`.
- **Auth resting state (from TID-007).** One `wrangler dev` and one throwaway D1 serve all four projects, and
  first-run setup can succeed only once per database, so the suite's resting state is "an owner exists"
  (`e2e/support/seed-owner.sql`, applied when the server starts, with `SETUP_TOKEN` passed as a `--var`, never read
  from `.dev.vars`). Specs that need a fresh instance (the setup specs) call `resetToSetupRequired()` from
  `e2e/support/auth-state.ts` before each test and `seedOwner()` afterwards. A new spec that needs a signed-in user must
  not assume an empty database, and a spec that clears auth tables must restore the owner. The suite runs with one worker (`workers: 1`),
  which this convention relies on: do not enable parallel workers without per-worker databases.
- **axe** (`e2e/support/axe.ts`): `expectNoSeriousA11yViolations(page)` runs WCAG 2.0/2.1/2.2 A and AA
  rules and fails on serious or critical impacts. Pass `exclude` only with a written reason in the test.

## Fixture corpus (`e2e/fixtures/`)

| Path                                       | Purpose                                                                                                                             |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `feeds/rss2-basic.xml`                     | RSS 2.0: guid permalink and non-permalink, `dc:creator`, enclosure, tracking params in link                                         |
| `feeds/rss2-cdata-entities.xml`            | CDATA, numeric and named entities, `content:encoded`, `media:thumbnail`, `media:content`, `dc:date`, emoji/CJK/RTL, offset timezones |
| `feeds/rdf-basic.xml`                      | RSS 1.0 / RDF with `dc:date` (date-only form too)                                                                                   |
| `feeds/atom-basic.xml`                     | Atom 1.0: html, xhtml and text content, relative link, `+10:00` offset, entry without `published`                                   |
| `feeds/no-dates.xml`                       | No dates, unparseable date, far-future date                                                                                         |
| `feeds/duplicate-guids.xml`                | Same GUID twice, same link under two GUIDs, no GUID, no GUID and no link, empty GUID                                                |
| `feeds/hostile-html.xml`                   | Script, handlers, `javascript:` links, iframes, forms, style, meta refresh, entity-encoded script in a feed                          |
| `feeds/billion-laughs.xml`                 | Nested entity expansion and an external `SYSTEM` entity (R10 in the spec)                                                           |
| `feeds/malformed-truncated.xml`            | Cut off mid-item                                                                                                                    |
| `feeds/malformed-bad-markup.xml`           | Unescaped `&`, mismatched tags, undefined entities                                                                                  |
| `feeds/not-a-feed.html`                    | HTML page advertising feeds via `<link rel=alternate>` (discovery)                                                                  |
| `feeds/generated/*` (generated on request) | `rss-small` ~20 KB, `rss-typical` ~150 KB, `atom-typical` ~100 KB, `rdf-typical` ~30 KB, `rss-large` ~1 MB, `rss-huge` ~3 MB / 500 items (sizes match the TID-002 spike) |
| `opml/inoreader-export.opml`               | 248 unique feeds in 18 folders, one nested folder, one feed in two folders, 5 unfiled feeds, 3 invalid entries                       |
| `xss/payloads.json`                        | 43 HTML payloads (with what must survive and `rel` expectations) and 8 hostile URL payloads for the sanitiser and link handling     |

Fixture hostnames use `.example.test` (never resolvable). The fixture feeds are "as the world sends them";
expected parser output (JSON snapshots) is added with TID-011.

## Traceability convention

1. Every test whose purpose is an acceptance criterion carries the criterion in its name:
   `AC<n>: <behaviour>` inside a file or `describe` named for the story, for example
   `describe('TID-013 subscribe', () => it('AC3: a feed that 404s is rejected with feed_unreachable'))`.
   A test that proves several criteria lists each (`AC2, AC5: ...`).
2. Playwright specs name the story in the file (`tid-013-subscribe.spec.ts`) or the `test.describe`.
3. Tests that are not criteria (regressions, extra edge cases) omit the `AC` prefix and say why they exist.
4. The tester's report for a story lists every criterion as pass, fail or untested with the test name.
   `untested` is a gap and goes to the PM. Search for coverage with `grep -rn "AC3:" apps e2e packages`
   filtered by the story's describe name.
5. Defects are filed in `docs/testing/DEFECTS.md` with the story, the failing test name if any, and a
   severity, and are referenced from the test as `// DEF-nnn` while open.

## TID-005 traceability

| Criterion                                                                                           | Status | Tests                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC1: `npm test` runs Worker tests in workerd against a migrated local D1                            | pass   | `apps/worker/test/smoke.test.ts` (AC1 tests), `apps/worker/test/isolation.test.ts` (AC1 tests)                                                                                                                |
| AC2: four Playwright projects run a smoke test; axe has zero serious/critical on the placeholder    | pass   | `e2e/specs/smoke.spec.ts` (AC2 tests, in `mobile-light`, `mobile-dark`, `desktop-light`, `desktop-dark`)                                                                                                      |
| AC3: passkey registration and assertion complete in Chromium through the helper                     | pass   | `e2e/specs/webauthn-helper.spec.ts` (real Chromium, all four projects), `e2e/test/virtual-authenticator.test.ts` (unit). Re-verified against the real setup and sign-in screens when TID-007 and TID-008 land |
| AC4: fixture server: 304 on matching `If-None-Match`; scriptable 404/410/500/429, redirects, slow, oversized | pass   | `e2e/test/fixture-server.test.ts` (AC4 tests)                                                                                                                                                                 |
| AC5: this document                                                                                  | pass   | (document review)                                                                                                                                                                                             |

Migrations are applied per test file from `apps/worker/migrations/`. Until TID-004 adds `0001_init.sql`
that directory is empty, so AC1 is proven with an in-test probe migration through the same
`applyD1Migrations` call (`smoke.test.ts`).

## TID-006 traceability

Specs: `e2e/specs/tid-006-app-shell.spec.ts` (engineer), `e2e/specs/tid-006-app-shell-qa.spec.ts` (tester),
`apps/web/src/App.test.tsx`, `theme-init.test.ts`, `headers.test.ts`, `lib/toast.test.ts` (engineer),
`apps/web/src/qa-shell.test.tsx` (tester), `e2e/specs/tid-006-large-text.spec.ts` (UX fixes M1-M3, m1, m2;
phone width except m1; the toast tests run against a throwaway Vite dev server because the production
bundle exposes no toast trigger yet, with `e2e/support/bottom-bar-harness.ts` mounting a real `<BottomBar>`).

| Criterion                         | Status   | Tests                                                                                                                                                                            |
| --------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC1: dark OS, no flash            | pass     | engineer: DOMContentLoaded attribute and held-CSS tests. QA: "AC1 pixels" (CDP screencast frames sampled), "AC1 control" (detector fails without theme-init.js), "AC1 paint timing" |
| AC1 with a stored opposite choice | pass | "AC1: before the stylesheet arrives the canvas colour scheme equals the stored choice (DEF-002, closed)" |
| AC2: stored choice beats the OS   | pass     | engineer "AC2"; QA "AC2" (computed colours, other-tab storage event, corrupted values)                                                                                             |
| AC3: live OS changes              | pass     | engineer "AC3" (two); QA "AC3: theme-color meta follows live OS changes"                                                                                                           |
| AC4: drawer                       | pass     | engineer "AC4" (two) and App.test.tsx; QA "drawer stress", "tap targets" per route. Repeated-input robustness: QA "drawer stress" (double scrim tap, double Menu, double Escape, Back then reopen, stale entry after reload) (DEF-005, closed)                                                        |
| AC5: axe on every route           | pass     | engineer "AC5" per route; QA adds drawer-open, offline banner, 320 px reflow, 200 status per route                                                                                 |
| AC6: headers and no CSP violation | pass     | engineer "AC6"; QA headers on static files plus HSTS, violation listener with control, bundle has no inline code                                                                   |
| Large text and layout (UX M1-M3, m1, m2) | pass | `tid-006-large-text.spec.ts`: M1 title wraps to two lines, M2 drawer footer inside the viewport, M3 undo toast not clipped, m2 toast 12 px above a measured bottom bar, m1 desktop header aligned to the content column. Each was mutation-checked: reverting its fix turns it red |
| AC7: contrast ratios              | untested | UX verifies with `docs/ux/check-contrast.mjs`; since TID-037 `lint-tests/design-tokens.test.ts` runs it on the shipped CSS in `npm test`                                                              |

Technique notes. The no-flash check records the frames the compositor produced
(`Page.startScreencast`), decodes them in a scratch page and classifies the bottom-centre pixel, with the
stylesheet held back by `page.route`. `test.fail` marks a known defect by ID; remove it when the defect is
fixed so the test guards the fix (done for DEF-002 to DEF-005; no markers remain in the TID-006 specs). `localStorage` blocking is simulated by a throwing property getter.

## TID-007 traceability (first-run setup)

Commands: `npm test -w @tidings/worker` (workerd + D1, real `@simplewebauthn/server`), `npm test -w @tidings/web`,
`npm run test:e2e -- specs/tid-007-setup.spec.ts` (all four projects). Files: worker `test/setup.test.ts`,
`test/webauthn-import.test.ts` (engineer), `test/setup-attack.test.ts` (tester); web `src/auth/Setup.test.tsx`;
E2E `e2e/specs/tid-007-setup.spec.ts`. Each test was checked by mutation (see below).

| Criterion | Status | Tests |
| --- | --- | --- |
| AC1 setupRequired and routing | pass | worker "AC1: ... returns {user:null, setupRequired:true}"; web "AC1: lands on /setup from any route"; E2E "AC1: a fresh instance routes to /setup" |
| AC2 owner, passkey, cookie flags, 10 codes | pass | worker "AC2: ... returns 201 with the owner and 10 distinct codes", "sets the session cookie with the spec 10.2 attributes"; E2E "creates the owner and a passkey, signs in, and shows 10 distinct codes"; attack "session token is 32 random bytes" |
| AC3 tick to continue, Copy, Download | pass | web "AC3" tests; E2E "Continue is inert until ...", "Copy puts all 10 codes on the clipboard" |
| AC4 wrong token 403, nothing created | pass | worker "AC4" (4 tests); E2E "AC4: a wrong setup token is refused" |
| AC5 409 once a user exists, /setup to /login | pass | worker "AC5" (incl. racing setups); attack "races" (2 and 6 parallel full setups, replay of a successful verify); E2E "AC5" |
| AC6 11th failed attempt 429 + Retry-After | pass | worker "AC6" (6 tests); attack "rate limit identity: CF-Connecting-IP only" (header spoofing); E2E "AC6" |
| AC7 only SHA-256 stored | pass | worker "AC7: stores SHA-256 of each normalised code and of the session token" |
| AC8 challenge expired or used | pass | worker "AC8" (7 tests); attack "challenge handling"; E2E "AC8: challenges are single use" |
| AC9 dynamic import only | pass | `webauthn-import.test.ts` (4 tests) |
| AC10 Download .txt in every project, CSP unchanged | pass | E2E "AC10: Download .txt works with the CSP unchanged" (4 projects); web "AC3/AC10: Download builds a text blob" |
| AC11 passkeyName and auth_method | pass | worker "AC11" (9 cases + emoji + auth_method); attack "injection through names"; E2E "AC11" |
| AC12 Crockford alphabet, nothing stored | pass | worker "AC12"; web "never puts codes or the setup token in the query cache..."; E2E "AC12: the codes are never stored" |

Mutation checks (worker suites, each reverted): removing the `NOT EXISTS` owner guard, the `anyUserExists` check, the
token comparison, the `CF-Connecting-IP` source, challenge deletion, the challenge purpose filter, challenge expiry, the
refund, or changing session `SameSite` each fail at least one test.

E2E runs (tip d3cb57b plus the attack suite): run 1, 534 passed, 80 skipped, 2 failed; run 2, 535 passed, 80 skipped, 1 failed;
a focused run of `tid-007-setup.spec.ts` on all four projects, 160 passed. The three failures were all Playwright
fixture or teardown stalls ("Tearing down context exceeded 30000ms", "setting up request" timeout, one 15.7 minute hang)
in different tests each time (TID-006 DEF-002 pixel test, TID-007 AC8 on desktop-light, TID-006 M2), with load average
about 8 from a parallel UX review. They did not repeat, and no assertion failed. Treat as environmental flakiness; if it
recurs on an idle machine, file it.

Known gaps and notes: CSRF (Origin and Content-Type checks, spec 10.3) is TID-008 scope, so the setup endpoints
currently accept `text/plain` bodies and no `Origin` check (protected only by the setup token). Expired or orphaned
`webauthn_challenges` rows have no cleanup yet (maintenance job). A valid-token holder can call `setup/options`
repeatedly without using rate-limit slots (successes are refunded), creating one challenge row each.

## TID-011 traceability (feed parser)

Package: `packages/feed-parser`. Commands: `npm test -w @tidings/feed-parser` (Node suite, then the
workerd suite for HTMLRewriter discovery), `npm run bench -w @tidings/feed-parser` (AC10, informational).
Run the Node suite under both `TZ=UTC` and `TZ=Pacific/Auckland` (AC15). Files: `src/fixtures.test.ts`,
`src/parse.test.ts`, `src/ac17.test.ts` (engineer), `src/adversarial.test.ts` (tester), `src/discover.workers.test.ts`.
Expected output lives in `packages/feed-parser/test/expected/*.json`; regenerate only on a reviewed behaviour change.
`it.fails` marks an open defect by ID and must become `it` when it is fixed (DEF-011 residual, the pass-cap fallback, is the only one left).

| Criterion | Status | Tests |
| --- | --- | --- |
| AC1: fixture corpus matches snapshots | pass | `fixtures.test.ts` "fixture corpus matches the expected JSON (AC1)" (one per fixture); `adversarial.test.ts` "every snapshot item has a non-empty guidKey and summary of at most 300 characters" |
| AC2: key fallback and stable `guid_hash` | pass | `fixtures.test.ts` "guid_hash (AC2)": stable across parses, fallback order, enclosure in last-resort key, no identity skipped |
| AC3: first 50 items, true early stop | pass | `parse.test.ts` "item cap as a true early stop (AC3)": exactly 50 of 200, (a) garbage after item 50, (b) no callbacks after the 50th item |
| AC4: malformed XML never throws | pass | `parse.test.ts` "malformed and truncated input (AC4)" (every truncation point, byte soup); `adversarial.test.ts` "robustness: never throw, bounded work" |
| AC5: future/missing dates and `javascript:`/`data:` URLs | pass | `parse.test.ts` "dates and URLs (AC5)"; `adversarial.test.ts` "URL payloads in link, enclosure and image fields never yield a non-http(s) URL" |
| AC6: billion laughs, 5 MB attribute | pass | `parse.test.ts` "hostile and oversized input (AC6, AC7, AC9)" |
| AC7: content over 100 KB truncated | pass | same describe: "truncates content_html at 100 KB while accumulating" (cap is 102,400 code units, ADR 0009 section 6) |
| AC8: discovery via HTMLRewriter | pass | `discover.workers.test.ts` "discoverFeeds (HTMLRewriter, AC8)" (6 tests, workerd) |
| AC9: cap applied during accumulation | pass | `parse.test.ts` "capped accumulator", "applies the cap across many small text chunks" |
| AC10: bench prints p50/p95 per fixture | pass | `bench/bench.test.ts`; output pasted in the test report (all fixtures p95 under 2 ms in Node) |
| AC11: only XML dependency is htmlparser2 12.x | pass | `adversarial.test.ts` "AC11 dependency pin" (htmlparser2 exactly 12.0.0, no other XML library) |
| AC12: Atom text constructs | pass | `parse.test.ts` "Atom text constructs (AC12, ADR 0009 section 1)"; `adversarial.test.ts` DEF-006 tests, including untyped `&lt;script&gt;`/`&lt;iframe&gt;`/`&lt;style&gt;` staying escaped |
| AC13: nesting bound 64 | pass | `parse.test.ts` "nesting bound (AC13, ADR 0009 section 3)"; `adversarial.test.ts` "bounds work for deeply nested elements (DEF-007)". The spy allows 65 (htmlparser2 pushes before our callback); a second test pins 64 accepted and 65 truncated |
| AC14: `xml:base` | pass | `parse.test.ts` "xml:base (AC14, ADR 0009 section 4)" (7 tests); `adversarial.test.ts` "xml:base on an Atom entry is honoured" |
| AC15: zone table, UTC for unknown/zone-less, TZ independent | pass | `parse.test.ts` "dates and zones (AC15, ADR 0009 section 5)" (31 zones, IST, unknown, zone-less, TZ flip); whole suite under both TZ values |
| AC16: literal angle brackets in plain text | pass | `parse.test.ts` "literal angle brackets in plain text (AC16)"; `adversarial.test.ts` "plain-text fields keep literal angle brackets (DEF-010)"; `rss2-cdata-entities` snapshot |
| AC17: itunes:image, NUL and surrogates, shared canonicaliser | pass | `ac17.test.ts` "itunes:image", "NUL and lone surrogates", "one shared canonicaliser and guidHash" |

Hostile-text rule (ADR 0009 section 2). The XSS payload tests in `adversarial.test.ts` assert that no HTML element
tag (the WHATWG list plus obsolete names, `svg`, `math`, kept in the test file independently of the parser's list), no
comment and no script or style body survives in `title`, `author` or `summary`. Non-HTML angle text (`<circle r=1 />`,
`Vec<T>`) is deliberately kept and rendered as text. DEF-011 (a single strip pass re-formed a tag) is fixed by a fixed-point strip, except the 16-pass cap fallback, which can still leave `<b>` (reopened; `it.fails` test "cap fallback cannot leave an element tag"). Also covered: "deep nesting of split tags" and the 2 KB timing test.

## TID-008 traceability (sign-in, sessions, API security middleware)

Worker tests: `apps/worker/test/login.test.ts`, `api-guard.test.ts`, `auth-csrf.test.ts`,
`security-attack.test.ts` (tester, adversarial), `src/api/security.test.ts`, `app.test.ts`. E2E:
`e2e/specs/tid-008-sign-in.spec.ts`, `tid-008-session.spec.ts`. SPA: `apps/web/src/auth/Login.test.tsx`,
`returnPath.test.ts`. The route table (`test/support/route-table.ts`) is diffed against the spec's section 8
route list when this story is verified; a new route must be added to it or `api-guard.test.ts` fails.

| AC | Result | Tests |
|---|---|---|
| 1 | pass | `login.test.ts` AC1 (6 tests); E2E `AC1: sign in with a passkey` (4); `Login.test.tsx` AC1 |
| 2 | pass | `login.test.ts` AC2 (wrong signature, unknown credential, origin, RP ID, UV, counter, replay, expiry, cross-purpose) |
| 3 | pass | `api-guard.test.ts` AC3 (7 tests, fixed clock, statement spy); E2E AC3 |
| 4 | pass | `api-guard.test.ts` AC4 (7); E2E `AC4 and AC13` (2); `Login.test.tsx` AC4 |
| 5 | pass | `api-guard.test.ts` AC5 (3); E2E `AC5: sign out` (2); `Login.test.tsx` AC5 |
| 6 | pass | `api-guard.test.ts` AC6, one test per row of the 34-route table, bare and well-formed; E2E AC6 |
| 7 | pass | `api-guard.test.ts` AC7 (10); `security-attack.test.ts` origin, Sec-Fetch-Site and Content-Type variants; E2E AC7 |
| 8 | pass | `api-guard.test.ts` AC8 (2); E2E AC8 |
| 9 | pass | `api-guard.test.ts` AC9: the route-table guard (every `idInputs` entry needs an `isolation-cases.ts` row whose named test exists; replaces the "no route takes an ID yet" tripwire, TID-013 AC11) plus the isolation suite in `subscribe.test.ts` > `AC11` (B posting A's `folderId` is `404 not_found`, indistinguishable from a missing folder, A's rows unchanged). Grows with every story that adds an ID input (ADR 0012); only `POST /api/subscriptions body:folderId` is wired so far, other rows in the route table are placeholders until their routes exist |
| 10 | pass | `login.test.ts` AC10 and AC15 (11th verify 429, window rollover); E2E AC10 |
| 11 | pass | `api-guard.test.ts` AC11 (7, stubbed binding, key, 429 and Retry-After, auth routes never consult it, fail open) |
| 12 | pass | `api-guard.test.ts` AC12; `shared-contract.test.ts` |
| 13 | pass | `login.test.ts` (auth_method); `Login.test.tsx` AC4 and AC13 and AC5 and AC13; E2E `AC4 and AC13`, `AC5` (IndexedDB, against a planted database: the persister itself arrives with TID-023) |
| 14 | pass | `auth-csrf.test.ts` AC14, five public routes x six cases; E2E AC14 |
| 15 | pass | `auth-csrf.test.ts` AC15 (7); `login.test.ts` AC10 and AC15 (11th options, 10 full sign-ins) |

Mutation checks run for this story (each guard broken in turn, the suite must fail, then reverted): deny by
default, CSRF origin, Sec-Fetch-Site fallback, Content-Type, sliding write and threshold, parallel slide guard,
absolute cap (slide and lookup), expiry, logout delete and cookie clear, challenge purpose, `API_RL` key and
use, login counter keys and refunds, public-route CSRF, cookie Secure, HttpOnly and SameSite, session token
fixation, security headers: 28 mutants, 28 killed.

## Security and free-tier checks (applied per story)

- Unauthenticated access to every route; user A against user B's data; CSRF; session expiry and logout.
- XSS payloads from `xss/payloads.json` through the sanitiser (unit, jsdom) and rendered in E2E with
  `window.__pwned` asserted undefined.
- SSRF: `http://127.0.0.1`, `169.254.169.254`, `localhost`, internal hostnames, redirects to them, and
  `ALLOW_FETCH_HOSTS` set while `APP_ORIGIN` is not localhost (config guard).
- Free tier: assert subrequest counts per refresh, conditional GET sent on second fetch, no writes on
  `304`, `meta.rows_read`/`rows_written` within the spec's budgets, retention keeps D1 under its size
  budget. CPU time is checked on a deployed Free-plan Worker, not locally.

## CI

`.github/workflows/ci.yml`: `npm ci`, typecheck, lint, `npm test`, `npm run build`, Playwright browser
install, `npm run test:e2e`, `npm audit --audit-level=high`. The Playwright report and traces upload as an
artifact when a step fails.

## TID-012 traceability (background refresh)

Files: `apps/worker/test/dispatcher.test.ts`, `refresh-feed.test.ts` (engineer), `refresh-adversarial.test.ts`,
`bench-gate.test.ts` (tester), `bench.test.ts`, `apps/worker/src/refresh/backoff.test.ts`.

| AC | Test (file > name) | Status |
| --- | --- | --- |
| 1 | dispatcher > lease: "AC1: 50 due feeds...", "AC1: two concurrent dispatcher runs lease 40 distinct feeds"; adversarial > "a lease that expires mid-flight..." | pass |
| 2, 3 | refresh-feed > unchanged content (AC2, AC3) | pass |
| 4 | refresh-feed > success path (AC4) | pass |
| 5 to 8 | refresh-feed > failures and backoff; backoff.test.ts; adversarial > Retry-After table | pass |
| 9 | refresh-feed > redirects (AC9); adversarial > redirect loop, two feeds to one target | pass |
| 10 | dispatcher > a callee that rejects (AC10) | pass |
| 11 | dispatcher AC11; refresh-feed > unsubscribed feeds | pass |
| 12 | dispatcher > real fan-out through ctx.exports (logic); manual `/cdn-cgi/local/scheduled` check not run | pass (logic) |
| 13 | bench.test.ts (harness dry run); deployed gate not run; bench-gate.test.ts (DEF-016, DEF-017) | pending deployment |
| 14 | refresh-feed > AC14 (two tests) | pass |
| 15 | refresh-feed > no oracle (AC15); adversarial > "last_error_code is always from the fixed set" | pass |
| 16 | dispatcher > FeedRefresher config guard (AC16) | pass |

Tests marked `it.fails` (DEF-014, DEF-016, DEF-017) pass while the defect exists and error once it is fixed;
the fix removes the marker without changing the assertion.

## TID-013 traceability (subscribe to a feed)

Worker tests run in workerd with local D1 and a fake network; the UI tests are jsdom. No Playwright spec covers `/manage/add` yet (gap, to be added after TID-013 is accepted).

| AC | Verdict | Tests |
|---|---|---|
| 1 | pass (API); UI to `/feeds/:id` jsdom only | `subscribe.test.ts` AC1 (4), `AddFeed.test.tsx` AC1 and AC8 |
| 2 | pass | `subscribe.test.ts` AC2 (6), `AddFeed.test.tsx` AC2 (3) |
| 3 | pass | `subscribe.test.ts` AC3 (2) incl. canonicalisation; `AddFeed.test.tsx` AC3 |
| 4 | pass | `subscribe.test.ts` AC4 (2) |
| 5 | pass | `subscribe.test.ts` AC5 (4), `AddFeed.test.tsx` AC5 |
| 6 | pass for typed URLs; fails for a discovered feed link (DEF-030) | `subscribe.test.ts` AC6 (12), `subscribe-adversarial.test.ts` SSRF spellings (18) |
| 7 | pass | `subscribe.test.ts` AC7 (2), `subscribe-adversarial.test.ts` insert-level limit |
| 8 | pass | `subscribe.test.ts` AC8 (4), `AddFeed.test.tsx` |
| 9 | pass | `subscribe.test.ts` AC9 (2, incl. the real `ctx.exports.FeedRefresher` path) |
| 10 | pass | `subscribe.test.ts` AC10 (7), `AddFeed.test.tsx` AC10 (3) |
| 11 | pass | `api-guard.test.ts` AC9 guard, `subscribe.test.ts` AC11 (5) |
| 12 | pass | `subscribe.test.ts` AC12 (5), `refresh-adversarial.test.ts` TID-013 AC12 (3) |

Known limit of the guard: it trusts `idInputs` for body and query inputs; only `:path` params are cross-checked against the route pattern.

## TID-014 traceability (folders and subscription management)

Worker tests in `apps/worker/test/folders.test.ts` (workerd, local D1, nothing faked); UI tests in `apps/web/src/manage/Manage.test.tsx` (jsdom, stateful fake API; the desktop sidebar is the drawer's `FeedNav`). No Playwright spec yet (gap). AC9 is deferred to the end-of-MVP UX pass.

| AC | Result | Where |
|---|---|---|
| 1 | pass | `folders.test.ts` AC1 (alphabetical, trimmed); `Manage.test.tsx` AC1 (manage list and drawer) |
| 2 | pass | `folders.test.ts` AC2 (create and rename, 409, per-user); `Manage.test.tsx` AC2 and AC3 (inline error) |
| 3 | pass | `folders.test.ts` AC3 (0, blank, 65, 1, 64; create and rename); `Manage.test.tsx` (no request sent) |
| 4 | pass | `folders.test.ts` AC4; `Manage.test.tsx` AC4 (drawer order, rollback on failure) |
| 5 | pass | `folders.test.ts` AC5 (null, blank, whitespace restore the feed title); `Manage.test.tsx` AC5 |
| 6 | pass | `folders.test.ts` AC6 (5 feeds stay, `folderId` null, article state kept); `Manage.test.tsx` AC6 (confirm, cancel) |
| 7 | pass | `folders.test.ts` AC7 (entries deleted, feed parked only for the last subscriber); `Manage.test.tsx` AC7 |
| 8 | pass | `folders.test.ts` AC8 (200 limit, per-user, slot freed); `Manage.test.tsx` AC8 |
| 9 | deferred | end-of-MVP UX pass |
| Isolation (ADR 0012) | pass | five new `isolation-cases.ts` rows, each with a B-against-A test in `folders.test.ts` |
| Rate limit (spec 10.7) | pass | `api-guard.test.ts` AC11: every non-public row of the route table gets `429` |
| `health.warning` | pass | `folders.test.ts` "health.warning comes from feeds.warning_code" |
| DEF-030 | closed (tester) | `subscribe-adversarial.test.ts` (flipped from `it.fails`, plus two candidate-filter tests) |

Tester additions (TID-014): `apps/worker/test/folders-adversarial.test.ts` (49 tests: malformed names and bodies, path-ID abuse, wildcard IDs, mass assignment, racing creates and the 200 limit; DEF-040 and DEF-041 are `it.fails`) and `e2e/specs/tid-014-folders.spec.ts` (golden path: add, folder, duplicate refused, move, drawer, unsubscribe). Guard mutations run and caught: scoping of rename, folder delete, subscription edit and read, `folderId` ownership check, `user_entries` delete, park-only-last-subscriber (both directions), folder unlink on delete, FOLDER_LIMIT, name max, NOCASE collation and sort, DEF-030 `checkUrl` and `blocked`. Two survivors are equivalent: the `AND user_id` on the final `DELETE FROM subscriptions` (the scoped read before it already refuses) and the explicit unlink in `deleteFolder` (the `ON DELETE SET NULL` foreign key does it too).

## QA round 3 traceability (TID-061, TID-067, TID-077, TID-078)

The AC-by-AC verdicts, the test names behind each, what can only be proven in production, and the open
defects are in `docs/testing/qa-r3-verification-2026-11-28.md`. Tester additions, all deterministic (fake
`fetch`, fake tagger and embedder, fixed clocks, local D1):

- `packages/shared/src/dedup-keys.adversarial.test.ts`, `apps/worker/test/dedup-qa.test.ts` (TID-061)
- `apps/worker/test/recommended-qa.test.ts` (TID-067, includes a spy proving no user request touches the AI binding)
- `apps/worker/src/recommend/topics.adversarial.test.ts`, `apps/worker/test/topic-qa.test.ts` (TID-077 and the server side of TID-078). The first re-scores the engineer's recorded model answers with the shipped parser, offline, so AC3's figures can be re-checked without calling Workers AI.
- `apps/web/src/lib/topics.adversarial.test.tsx`, `e2e/specs/tid-078-qa.spec.ts` (TID-078; all four projects, a real CDP touch drag, 200% text, CSP violation listener).
- Known-defect markers: `it.fails` for DEF-111 and `test.fail` for DEF-112. Remove the marker when the defect is fixed.
- E2E tip for shared machines: `E2E_APP_PORT` and `E2E_FIXTURE_PORT` move the app and fixture ports, so two runs do not reuse each other's server (the config reuses a server already on 8788 locally).

## TID-038 traceability (E2E harness stability)

| AC | Result | Where |
|---|---|---|
| 1 `test:e2e:full` under `caffeinate -ims` on macOS, direct elsewhere; documented | pass | `e2e/support/run-full.ts`; `e2e/test/run-gaps.test.ts` "TID-038 AC1" (both branches, arguments pass through); Commands table above. The macOS branch is proven by the command it builds, not run here (Linux container) |
| 2 gap note, unit test, one end-to-end proof | pass | `e2e/test/run-gaps.test.ts` "TID-038 AC2" (6 tests); proof run: a temporary spec slept 65 s and the summary printed `host slept or stalled: 65 s gap before mobile-light > zz-tid-038-proof.spec.ts > proof: a 65 s sleep-style gap`; the spec was then deleted |
| 3 explicit timeouts; a fixture or teardown error does not stop the run | pass | `e2e/playwright.config.ts`; proof run: a temporary spec with a throwing fixture and a throwing teardown failed 2 tests, and the 3 tests after them ran and passed; spec deleted |
| 4 3 vitest processes in parallel, 5 times, no `409` | pass | `scripts/parallel-worker-tests.mjs` (`npm run test:worker:parallel`): 15 process runs of 83 setup tests, 0 failures. The 409 did not reproduce; see DEF-115 for the likely source |
| 5 3 consecutive full runs via `test:e2e:full` on an unattended machine | untested | Needs the owner's unattended Mac. Done instead, on this Linux container: the three TID-006 specs (all four projects, 348 passed, 80 skipped, 0 failed, about 4.7 min) 3 times in a row, with no gap or flaky notes, plus the stress runs below. Record the Mac runs here when done: pass counts, wall time, gap notes |
| 6 retries unchanged, retried passes reported as flaky | pass | `retries: CI ? 1 : 0` unchanged; `summary-reporter.ts` lists tests whose outcome is `flaky`. Not exercised with a real retry here |
| 7 DEF-090 fixed by waiting on app state, not a longer timeout | pass | `tid-006-app-shell-qa.spec.ts` AC6 now waits for the shell h1 before going offline; the `--bottom-offset` test needed no change (DEF-090). 0 failures in 96 loaded runs after the fix, against 7 in 24 before |

Also fixed under TID-038 (DEF-114, DEF-115): the drawer tap-target test now waits for the slide to finish;
11 Worker test files load the seed with `seedDataset()` and the Worker suite has explicit 15 s and 30 s timeouts.
Stress evidence (6 to 8 busy processes on 4 cores): drawer tap-target test 7 failures in 50 runs before, 0 in 100
after; offline AC6 7 in 24 before, 0 offline failures after; Worker suite 4 files and 5 tests failed in 233 s
before, 66 of 66 files in 135 s after.
