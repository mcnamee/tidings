# Tidings Backlog

Owner: product-manager. Last updated 2026-12-28 (TID-090 5-minute refresh, ADR 0027). Earlier 2026-12-13 (TID-088 article bottom sheet added, Ready, UX design done). Earlier 2026-12-10 (TID-087 15-minute refresh and prompt tagging added, Ready, ADR 0025; earlier the same day TID-086 story grouping added, ADR 0024). Earlier 2026-12-09 (TID-079 hide rules un-deferred by the owner and refined to Ready, ADR 0023; TID-044 folded in). Earlier 2026-12-01 (TID-082 added and built: search scope strip and widening removed; earlier 2026-11-30: TID-080 built; TID-080 and TID-081 search added, ADR 0022; TID-041 folded in). Earlier: 2026-11-17 (TID-053 email sign-in added, ADR 0016; MVP feature stories accepted, ADR 0015; reorganised into releases: MVP, R2, R3, ADR 0014).

- **Releases (ADR 0014):** MVP gets the owner reading their feeds on their phone as soon as possible; R2 and R3 follow over the next couple of weeks. Old "M1" stories are split across MVP, R2 and R3; M2 and M3 are unchanged.
- Stories are in priority order within each release. Build top to bottom unless dependencies allow parallel work.
- Each acceptance criterion (AC) must map to at least one automated test unless it is marked *(manual)*.
- "Agents" lists who works on the story: **SE** software-engineer, **QA** tester, **UX** ux-engineer, **PM** product-manager.
- References like FR-RD-8 or §7.3 point to `docs/PRODUCT_SPEC.md`.
- **Standing rule (ADR 0012): per-user isolation grows with each story.** Any story that adds a route taking an ID (in the path, query string or body) adds a B-against-A case for each ID input to the isolation suite (two users seeded in D1; user B gets `404 not_found`, or the ID is ignored where the spec says so, and A's data is unchanged). The route-table guard from TID-013 AC11 fails the build if one is missing.
- Status values: `Ready`, `Blocked`, `In progress`, `In review`, `In verification` (built; tester and UX checking, fixes in flight), `Done`, `Later`.

## Summary

| ID | Title | Release | Status | Depends on |
|---|---|---|---|---|
| TID-001 | Monorepo scaffolding, tooling and CI | M0 | Done | – |
| TID-002 | Spike: feed parse CPU on Workers Free | M0 | Done | TID-001 |
| TID-003 | Spike: fan-out isolation, WebAuthn CPU, rate-limit binding | M0 | Done | TID-001 |
| TID-004 | D1 schema v1 and data-access layer | M0 | Done | TID-001 |
| TID-005 | Test infrastructure and fixture corpus | M0 | Done | TID-001 |
| TID-006 | Design system and app shell with theming | M0 | Done | TID-001 |
| TID-007 | First-run setup with a passkey and recovery codes | MVP | Done | TID-003, 004, 005, 006 |
| TID-008 | Passkey sign-in, sessions, sign-out and API security middleware | MVP | Done | TID-007 |
| TID-010 | SSRF-safe fetcher | MVP | Done | TID-004 |
| TID-011 | Feed parser and normalisation | MVP | Done | TID-002 |
| TID-012 | Background refresh pipeline | MVP | Done (AC13 moved to TID-039) | TID-003, 010, 011 |
| TID-013 | Subscribe to a feed | MVP | Done (ADR 0015) | TID-008, 012 |
| TID-046 | GUID churn guard and per-feed daily cap (DEF-013) | MVP | Done (ADR 0015) | TID-012 |
| TID-014 | Folders and subscription management | MVP | Done (ADR 0015) | TID-013 |
| TID-018 | Article lists, navigation and unread counts | MVP | Done with conditions (AC5 folder bound moves to TID-049, DEF-050; ADR 0015) | TID-013 |
| TID-016 | Import subscriptions from OPML | MVP | Done (ADR 0015) | TID-014, 046 |
| TID-019 | Article view and read state | MVP | Done (ADR 0015) | TID-018 |
| TID-020 | Mark all as read | MVP | Done (ADR 0015) | TID-018 |
| TID-024 | Production deployment and runbook (MVP scope, ADR 0014) | MVP | Done (live at tidings.mcn.am 2026-11-17; manual "Deploy now" workflow; CI on main only) | all MVP stories |
| TID-053 | Sign in with an emailed link (ADR 0016; Resend amendment) | R2 | Done (AC15 confirmed by the owner 2026-11-28) | TID-008 |
| TID-009 | Sign in with a recovery code | R2 | Done (deployed 2026-11-18) | TID-008 |
| TID-017 | Export subscriptions as OPML | R2 | Ready (also shows the hidden Export OPML link in Settings) | TID-014 |
| TID-015 | Feed health and "Refresh now" (now includes problem feeds first in Manage) | R2 | Ready | TID-014 |
| TID-022 | Settings: theme, reading, account | R2 | Done (deployed 2026-11-18; UX review of Settings pending) | TID-008, 009 |
| TID-048 | Mark read or unread from a list row (FR-RD-8) | R2 | Ready | TID-019 |
| TID-049 | Folder view read cost (DEF-050) | R2 | Done (deployed 2026-11-17; QA in the next test batch) | TID-018 |
| TID-050 | Tell me which OPML folders weren't created | R2 | Ready | TID-016 |
| TID-021 | Retention and maintenance job | R2 | Done (deployed 2026-11-18) | TID-012 |
| TID-047 | Post-launch budget and CPU check (TID-024 AC3, AC4, AC6, AC7; replaces TID-039 as a gate) | R2 | Done in part (2026-11-28, spec §9.9; AC6 waits on the owner, AC7 needs a fixture) | TID-024 |
| TID-054 | Article title opens the original | R2 | Done (deployed 2026-11-18) | TID-019 |
| TID-026 | Mark as read on scroll (owner ruling: on by default) | R2 | Done (deployed 2026-11-18) | TID-019 |
| TID-035 | Swipe the drawer closed; edge-swipe to open in the installed app | R2 | Done (deployed 2026-11-18) | TID-006 |
| TID-055 | Edge-swipe back on the article view in the installed app | R2 | Done (deployed 2026-11-18) | TID-019 |
| TID-058 | Pinned header on pull, app-style article slide-in | R2 | Done (deployed 2026-11-18) | TID-055 |
| TID-059 | Launch splash screen (min 2 s) | R2 | Done (deployed 2026-11-18) | TID-057 |
| TID-060 | News-style list rows and sans-serif article text | R2 | Done (deployed 2026-11-18) | TID-018 |
| TID-061 | Hide duplicate articles across feeds (same URL or headline) | R2 | Done (accepted 2026-11-28 after QA round 3) | TID-012, TID-021 |
| TID-057 | Logo, app icons, and installable full-screen app (TID-023 AC4 and AC6) | R2 | Done (deployed 2026-11-18) | TID-006 |
| TID-066 | Recommended sort, stage 1: record engagement signals (owner request 2026-11-19, ADR 0018) | R3 | Done (deployed 2026-11-19; owner confirmed combined scoring) | TID-019, TID-021 |
| TID-067 | Recommended sort, stage 2: embeddings, interest profile and "Recommended" sort (ADR 0018) | R3 | Done (accepted 2026-11-28 after QA and UX round 3) | TID-066 |
| TID-077 | Topic tagging pipeline: migration 0013, model tags in batches, daily neuron cap, embedding fallback (ADR 0021) | R3 | Done (accepted 2026-11-28 after QA round 3; AC3 accepted on the 39-article sample) | TID-067 |
| TID-078 | Topic chips on All articles, and the Topics setting to choose and order them (ADR 0021) | R3 | Done (accepted 2026-11-28 after QA and UX round 3; DEF-112, M1 and M2 fixed) | TID-077, TID-074 |
| TID-079 | Hide articles by topic or keyword, per feed, folder or everywhere: migration 0015 (`user_entries.hidden`, `hide_rules`), rules API, held until tagged, Show hidden (un-deferred by the owner 2026-12-09, ADR 0023; folds in TID-044) | R4 | Deployed 2026-12-09 | TID-078, TID-080 |
| TID-080 | Search within the current list (All, folder or feed): FTS5 keyword Matches, migration 0014, `POST /api/search`, search UI (owner request 2026-11-30, ADR 0022; folds in TID-041) | R4 | Deployed 2026-11-30 (migration 0014 backfilled 5,067 entries, index matches every held entry; AC13 production cost check after a day of use) | TID-021, TID-078, TID-068 |
| TID-082 | Search: remove the scope strip and widening, stack the search layer under an open article (owner request 2026-12-01) | R4 | Built (2026-12-01, branch `tid-082-search-scope-strip`, SE) | TID-080 |
| TID-081 | Related results by meaning in search (embeddings, ADR 0022 §7) | R4 | Ready after TID-080 | TID-080, TID-067 |
| TID-083 | Article view restyle: full-width hero image under the status bar, card with rounded top over the photo, kicker/date/author structure (owner request 2026-12-03; design in `docs/ux/screens/article-hero.md`) | R4 | Built (2026-12-03, branch `tid-083-article-hero`, SE; real-iPhone check pending) | TID-075, TID-078 |
| TID-084 | Glass header: iOS "liquid glass" restyle, round glass Menu/Back disc, one glass pill for the actions, progressive blur instead of a bar (owner request 2026-12-05; reference `docs/ux/reviews/header-glass/reference.png`) | R4 | Built (2026-12-05, branch `tid-084-glass-header`, SE; real-iPhone check pending) | TID-075, TID-080, TID-083 |
| TID-085 | Glass header v2: three floating glass shapes (disc, title pill, action pill) like the Claude iOS app, glassier controls, frostier fade, two-line Menu icon (owner request 2026-12-05, after checking TID-084 on iPhone) | R4 | Built (2026-12-05, branch `tid-085-glass-header-v2`, SE; real-iPhone check pending) | TID-084 |
| TID-086 | Group related unread articles into stories: one card per event with a sideways row of panels, from the stored embeddings, migration 0016 (`entries.story_id`), `group=stories` on lists (owner request 2026-12-10, ADR 0024) | R4 | Deployed 2026-12-10 (thresholds calibrated: 0.82 / 0.80) | TID-067, TID-078, TID-079 |
| TID-087 | Check feeds every 15 minutes (migration 0017) and tag new articles within about 10 minutes of arriving instead of hourly; held-article wait copy "within 15 minutes" (owner request 2026-12-10, ADR 0025) | R4 | Ready | TID-012, TID-016, TID-077, TID-079, TID-086 |
| TID-088 | Article as an iOS-style bottom sheet below lg: slides up over the list (not dimmed since 2026-12-14), X at the top left, grabber, swipe down to close, layered image and text motion; replaces the article's swipe-right-back (owner request 2026-12-13; design in `docs/ux/screens/article-sheet.md`) | R4 | Deployed 2026-12-14 (owner accepted: no title pill, Share button, no dim, image locked to the sheet with the body lagging) | TID-055, TID-069, TID-070, TID-083, TID-085 |
| TID-090 | Check every feed every 5 minutes instead of 15 (migration 0018; owner approval 2026-12-28, ADR 0027) | R4 | In review (branch `tid-090-five-minute-refresh`) | TID-087 |
| TID-023 | Persisted client cache and installable PWA shell | R3 | Ready | TID-018, 019 |
| TID-036 | SSRF guard hardening (TID-010 follow-up) | R3 | Done (deployed 2026-11-28) | TID-010 |
| TID-037 | Design-token drift and contrast check in CI (TID-006 follow-up) | R3 | Done (2026-11-28) | TID-006 |
| TID-038 | E2E harness stability: host sleep and shared local state (now includes DEF-090) | R3 | Done except AC5 (2026-11-28; three unattended full runs on the owner's Mac still to record) | TID-005 |
| TID-051 | Mark all as read skips late arrivals with old dates | R3 | Ready | TID-020 |
| TID-052 | Focus the screen title on first load of a deep link | R3 | Done (deployed 2026-11-28) | TID-016 |
| TID-039 | Deployed CPU gate (TID-012 AC13) | Later | Deferred (ADR 0014; run only if TID-047 shows CPU trouble) | TID-012 |
| TID-025 … TID-035 | Comfort features | M2 | Later | R3 |
| TID-040 … TID-045 | Later features (TID-041 done 2026-11-30, folded into TID-080; TID-044 folded into TID-079 2026-12-09) | M3 | Later | M2 |

---

## M0: Foundations and spikes

### TID-001: Monorepo scaffolding, tooling and CI

- **Agents:** SE (build), QA (reviews CI test stages), PM (accept)
- **Depends on:** –
- **Status:** Done (accepted 2026-11-16; merged to `main`, CI green)

**User story:** As the team, we want a working monorepo with the agreed stack, scripts and CI, so that every later story starts from the same foundation.

**Scope:** layout in spec §4.3; ADRs 0001, 0005, 0007. `apps/web` (Vite + React + Tailwind 4 + React Router + TanStack Query, a placeholder page), `apps/worker` (Hono, `GET /api/health`, empty `scheduled()` that logs, `wrangler.jsonc` per spec §4.6 with placeholder D1 ID), `packages/shared`, `packages/feed-parser` (empty export + one test), ESLint/Prettier/TS strict, `.github/workflows/ci.yml` (spec §14.2, E2E stage may be a placeholder until TID-005), README with local dev steps.

**Acceptance criteria**

1. Given a fresh clone, when I run `npm install` then `npm run typecheck`, `npm run lint` and `npm test`, then all three exit 0.
2. Given `npm run dev`, when I open `http://localhost:5173`, then the placeholder SPA renders and a call it makes to `/api/health` returns `200 {"ok":true,"version":...}` via the Vite proxy to `wrangler dev`.
3. Given `npm run build`, when it finishes, then `apps/web/dist` exists and `wrangler deploy --dry-run` from `apps/worker` succeeds with assets from `../web/dist`.
4. Given the Worker running locally, when I request `/some/client/route` with `Sec-Fetch-Mode: navigate`, then I get `index.html` with status 200; when I `fetch('/api/nope')`, then I get a JSON `404 {"error":{"code":"not_found",...}}` from the Worker.
5. Given any TypeScript package, when I inspect its tsconfig, then it extends `tsconfig.base.json` with `strict: true`.
6. Given a push to a branch, when CI runs, then it executes install, typecheck, lint, test, build and `npm audit --audit-level=high` and fails the run if any step fails.
7. Given the ESLint config, when a file other than `ArticleContent.tsx` uses `dangerouslySetInnerHTML`, then lint fails. (Test with a fixture file in the lint test or a documented rule test.)

**Out of scope:** auth, DB tables, real UI, deployment to Cloudflare.

---

### TID-002: Spike: feed parse CPU on Workers Free (time-box: 1.5 days)

- **Agents:** SE (run), PM (decide, update ADR 0006 and spec §7.3/§9.7)
- **Depends on:** TID-001
- **Status:** Done (accepted 2026-11-16 with AC2 restated; see Outcome)

**User story:** As the PM, I want measured CPU costs for parsing real feeds inside a Free-plan Worker, so that we pick a parser and set body/item caps that keep refreshes under 10 ms.

**Method:** Deploy a throwaway Worker to a Free-plan account. Endpoints parse fixture feeds embedded in the bundle (no network) with (a) htmlparser2 streaming + minimal mapper, (b) feedsmith. Fixtures: small RSS (~20 KB, 20 items), typical RSS (~150 KB, 50 items with `content:encoded`), Atom (~100 KB), RDF (~30 KB), large (~1 MB), huge (~3 MB, 500 items). Call each ≥ 200 times. Read CPU time from Cloudflare (Workers Logs / Observability `cpuTimeMs`, or dashboard CPU percentiles), not from `performance.now()` (it doesn't advance during execution). Also measure the cold-start effect of each library's bundle.

**Acceptance criteria**

1. Given the spike Worker, when each fixture is parsed 200+ times per library, then a results table records p50/p95/p99 CPU ms and the count of `exceededCpu` outcomes, in `docs/decisions/0006-feed-parsing-and-sanitisation.md` (Results section).
2. Given the results, when the PM reviews them, then the ADR names the chosen library and sets `MAX_BODY_BYTES` and `MAX_ITEMS_PER_FETCH` so that the "typical" fixture's p99 is ≤ 8 ms. **Amended 2026-11-16:** no option met p99 ≤ 8 ms because the tail is GC/JIT, not size. The target is restated as zero `exceededCpu` plus p95 (ADR 0006 PM decision).
3. Given the chosen settings, when the "huge" fixture is parsed, then the outcome is documented (either succeeds within caps or is rejected as `too_large` before parsing).
4. Given the spike is done, then the throwaway Worker is deleted and no spike code is merged into `main` except fixtures (moved to `e2e/fixtures/feeds/`). **Amended 2026-11-16:** the spike fixtures are not merged; `e2e/fixtures/generate-feeds.ts` generates the same sizes (ADR 0006 decision 10).

**Out of scope:** production parser code (TID-011).

**Outcome (2026-11-16):** htmlparser2 12 chosen; `MAX_ITEMS_PER_FETCH` 50 with true early stop; `MAX_BODY_BYTES` 1 MiB; refresh CPU gate = zero `exceededCpu` and p95 ≤ 8 ms for the whole invocation (parse p95 ≤ 6 ms); the huge feed is rejected as `too_large` before parsing. Unmeasured costs (body read, hash, dedup, D1) move to TID-012 AC13. All three spike Workers were deleted.

---

### TID-003: Spike: fan-out isolation, WebAuthn CPU and rate-limit binding (time-box: 1 day)

- **Agents:** SE (run), PM (decide, update ADR 0004, spec §9.1)
- **Depends on:** TID-001
- **Status:** Done (accepted 2026-11-16; AC3 measured the same day)

**User story:** As the PM, I want to know whether a per-feed loopback RPC gets its own CPU and subrequest budget on the Free plan, so that the refresh design (ADR 0004) is safe to build.

**Method:** Throwaway Worker on a Free account with `enable_ctx_exports`, a `WorkerEntrypoint` that burns ~8 ms CPU (e.g. hashing in a loop) and makes 3 `fetch()` calls to a public endpoint. A cron/HTTP dispatcher calls it 20 times via `ctx.exports` and, separately, via a normal service binding to a second Worker.

**Acceptance criteria**

1. Given the dispatcher calls 20 callees that each use ~8 ms CPU, when it runs, then the result (each callee succeeds independently, or the dispatcher is killed for exceeding 10 ms) is recorded for both `ctx.exports` and a two-Worker service binding.
2. Given 20 callees each doing 3 `fetch()` calls (60 total), when it runs, then we record whether callee subrequests count against the dispatcher's 50-subrequest limit.
3. Given a day of the spike running, when we check the dashboard, then we record whether callee invocations count toward the 100,000 requests/day quota.
4. Given a deployed WebAuthn verify endpoint using `@simplewebauthn/server` (registration and authentication with a virtual authenticator), when called 50 times, then p99 CPU and cold-start CPU are recorded; if p99 > 8 ms the ADR 0002 consequences are updated with the fallback (spec R9).
5. Given a `ratelimits` binding in `wrangler.jsonc`, when deployed on the Free plan, then we record whether it deploys and enforces a limit.
6. Given the findings, then ADR 0004 is updated to "Accepted" with the chosen fan-out mechanism (or the next rung of the fallback ladder), `REFRESH_BATCH_SIZE` is confirmed, and spec §9.1's "Unverified" rows are updated with dates.

**Out of scope:** production refresh code.

**Outcome (2026-11-16):** `ctx.exports` fan-out confirmed: each callee has its own CPU and subrequest budget, and the RPC calls don't use the dispatcher's 50 subrequests. `REFRESH_BATCH_SIZE` stays 20. Callee invocations **do** count toward 100k requests/day (GraphQL: 21 per tick = 1 cron + 20 callees), so the budget uses the "callees count" case (spec §9.3). The Rate Limiting binding works on Free (approximate) and is adopted for the API backstop. WebAuthn: warm p99 3 ms, cold up to 10 ms; lazy import (ADR 0002). Every spike Worker is deleted.

---

### TID-004: D1 schema v1 and data-access layer

- **Agents:** SE, QA, PM
- **Depends on:** TID-001
- **Status:** Done (accepted 2026-11-16; merged to `main`, CI green; DEF-001 ruled below)

**User story:** As an engineer, I want the schema and typed query helpers in place, so that features can be built on a consistent, budget-aware data layer.

**Scope:** `apps/worker/migrations/0001_init.sql` exactly as spec §6.1; `apps/worker/src/db/` with a typed wrapper over `env.DB` (prepare/bind/batch, `meta` exposed to tests), ID and time helpers, cursor encode/decode (§8.6), URL canonicalisation (§6.4); `npm run db:migrate:local`, `npm run db:seed:local` (a user, 3 folders, 10 feeds, 500 entries).

**Acceptance criteria**

1. Given an empty local D1, when I run `npm run db:migrate:local`, then every table and index in spec §6.1 exists (integration test reads `sqlite_master`).
2. Given the migration, when I insert two `entries` with the same `(feed_id, guid_hash)`, then the second is rejected or ignored with `ON CONFLICT DO NOTHING`.
3. Given the canonicaliser, when given `HTTP://Example.com:80/feed#x`, `feed://example.com/rss`, `https://例え.jp/feed`, `javascript:alert(1)`, then it returns `http://example.com/feed`, `https://example.com/rss`, the punycode URL, and an error respectively (unit tests, plus the rest of §6.4's rules).
4. Given a cursor `{p, i}`, when encoded and decoded, then it round-trips; when a malformed cursor is decoded, then it throws a validation error that maps to `400 validation_failed`.
5. Given the seeded DB, when the "All unread" list query (§8.6) runs with `limit 50`, then D1 `meta.rows_read` ≤ 102 (NFR-7). **Amended 2026-11-16 (DEF-001, ADR 0008):** ≤ 102 on page 1; on continuation pages ≤ 102 + T, where T is the number of the user's rows in the view sharing the cursor's `published_at` (T = 1 on the seed data, so ≤ 103). DEF-001 → Won't fix (budget relaxed); the tester updates DEFECTS.md and the test comment. A tied-timestamp case is added in TID-018 AC5.
6. Given a lint rule or unit test, when SQL is built with template-literal interpolation inside `prepare()`, then lint fails.

**Out of scope:** API routes.

---

### TID-005: Test infrastructure and fixture corpus

- **Agents:** QA (owns), SE (support), PM
- **Depends on:** TID-001
- **Status:** Done (accepted 2026-11-16; merged to `main`, CI green)

**User story:** As the tester, I want integration and E2E harnesses with deterministic fixtures, so that every story can prove its acceptance criteria automatically.

**Scope:** `docs/testing/TEST_STRATEGY.md`; `@cloudflare/vitest-pool-workers` config with migrations applied per test file; a fake `fetch` helper and fixed-clock helper; Playwright config with projects `mobile-light`, `mobile-dark` (375 × 812), `desktop-light`, `desktop-dark` (1280 × 800), using `colorScheme`; a local fixture feed server; a Chromium virtual WebAuthn authenticator helper; `@axe-core/playwright` helper; fixture corpus in `e2e/fixtures/` (feeds per spec §13, an Inoreader-style OPML with ~250 feeds in ~18 folders including a feed in two folders and one nested folder, an XSS payload set).

**Acceptance criteria**

1. Given `npm test`, when it runs, then Worker integration tests execute inside workerd against a migrated local D1 and a sample test passes.
2. Given `npm run test:e2e`, when it runs, then all four Playwright projects run a smoke test against the local app and an axe check reports zero serious/critical violations on the placeholder page.
3. Given the virtual authenticator helper, when an E2E test calls it, then a passkey registration and assertion can complete in Chromium (verified once TID-007 lands; until then a unit test of the helper).
4. Given the fixture server, when a test requests `/feeds/atom-basic.xml` with a matching `If-None-Match`, then it returns 304, and it can be scripted to return 404/410/500/429 with `Retry-After`, redirects, slow responses and oversized bodies.
5. Given `docs/testing/TEST_STRATEGY.md`, then it lists every layer, tool, command and the criterion-to-test traceability convention.

**Out of scope:** feature tests (written with each story).

---

### TID-006: Design system and app shell with theming

- **Agents:** UX (design first), SE (build), QA, PM
- **Depends on:** TID-001
- **Status:** Done (accepted 2026-11-17 on `tid-006-defect-fixes`; merge to `main` next)

**User story:** As the owner, I want the app to look right in light and dark mode from the first screen and to follow my phone's setting, so that reading at night is comfortable.

**Scope:** UX produces `docs/ux/DESIGN_SYSTEM.md` (tokens with contrast ratios for both themes, type scale, spacing, radii, motion, icons) and `docs/ux/FLOWS.md` (navigation model). SE implements tokens as CSS variables + Tailwind theme, `theme-init.js`, the app shell (header, navigation drawer at < 1024 px and sidebar at ≥ 1024 px, main area, toast region, safe-area insets), route skeletons from spec §11.1 rendering placeholders, `_headers` with CSP (§10.4).

**Acceptance criteria**

1. Given the OS is in dark mode and no preference is stored, when the app loads, then `<html data-theme="dark">` is set before first paint (E2E checks the attribute in a `DOMContentLoaded`-time script and compares a screenshot with no light flash).
2. Given `localStorage['tidings.theme'] = 'light'` and the OS in dark mode, when the app loads, then the light theme is used.
3. Given the theme is "system", when the OS scheme changes while the app is open, then the theme follows without reload.
4. Given the shell at 375 × 812, when I open the navigation drawer, then it is reachable by a control in the header, traps focus while open, closes on Escape and on backdrop tap, and every tap target is ≥ 44 × 44 px.
5. Given every route in spec §11.1 rendered as a placeholder, when axe runs in all four Playwright projects, then there are zero serious/critical violations.
6. Given the production build served locally, when I load any SPA route, then the response has the CSP and other headers from spec §10.4 and the console shows no CSP violations.
7. Given the design tokens, when I check text/background pairs listed in `DESIGN_SYSTEM.md`, then each meets WCAG 2.2 AA (4.5:1 body, 3:1 large text and UI) in both themes *(UX verifies; tokens file lists ratios)*.
8. *(Added 2026-11-16.)* Given I open `/manage/add` or `/manage/import` from inside the app, when I tap the header Back, then I return one history entry (for example to `/all`); given I open either route directly in a new tab, then header Back goes to `/manage` with `replace` (E2E for both cases).
9. *(Added 2026-11-16.)* Given an article route opened inside the app, header Back goes one history entry back; opened directly, it goes to the list in its own route (`/all`, `/folders/:id`, `/feeds/:id`) (E2E; already built, keep the test).

**Out of scope:** the settings screen (TID-022), real data, swipe-to-close on the drawer (TID-035), PWA icons (TID-023).

**PM rulings (2026-11-16)**, ratified as built or designed, recorded in spec §11:
- Placeholder titles "Set up Tidings" and "Use a recovery code" accepted. "Folder" and "Feed" are acceptable only as the loading `document.title` fallback; TID-018 replaces the header text with a skeleton.
- Ratified: serif article body; in-flow sticky bottom bar; no edge-swipe to open and no swipe-to-close in MVP; the drawer pushes a history entry; the sticky header doesn't hide on scroll; no split view in MVP; in unread-only mode read rows stay until the user leaves; `theme-init` also applies `data-text-size`; no favicons in MVP.
- The offline banner on the `offline` event alone is accepted for TID-006; the failed-request trigger is TID-018 AC12.

**Acceptance (2026-11-17): Accepted.** AC1-AC9 pass, with 376 E2E tests green across the four Playwright projects. The UX review's majors and minors are fixed and mutation-tested. DEF-002 to DEF-005 are closed by the tester, who recommends acceptance.
- **AC7 evidence ruled sufficient.** The AC is marked "UX verifies". `docs/ux/check-contrast.mjs` computes all 74 pairs from the tokens in `DESIGN_SYSTEM.md` (74/74 pass), and AC5's axe runs (including `color-contrast`) cover the rendered placeholders in both themes. The remaining gap is that the shipped CSS tokens could drift from the documented ones. TID-037 closes it in CI.
- **Follow-up:** the failed-Undo copy "Couldn't undo. Your change was kept." goes to TID-020 AC7, the only MVP undo.

---

## MVP, R2 and R3 (formerly M1, "switch from Inoreader")

Story details below keep their original order. The summary table gives each story's release and build order (ADR 0014).

### TID-007: First-run setup with a passkey and recovery codes

- **Agents:** UX, SE, QA, PM
- **Depends on:** TID-003, TID-004, TID-005, TID-006
- **Spec:** FR-AU-1, FR-AU-2, FR-AU-8, §8.3, §10.1, §10.7
- **Status:** Done (accepted 2026-11-17 on `tid-007-first-run-setup`, tip `8908166`; merge to `main` next)

**User story:** As the owner deploying Tidings for the first time, I want to create my account with a passkey using a setup token only I know, so that nobody else can claim my instance.

**Acceptance criteria**

1. Given no users exist, when the SPA loads, then `GET /api/auth/session` returns `{user:null, setupRequired:true}` and the app routes to `/setup`.
2. Given no users exist and a correct setup token, when I enter a display name and complete passkey registration, then a user with role `owner` and one passkey exist, a session cookie `__Host-tid_session` (HttpOnly, Secure, SameSite=Lax, Path=/) is set, and the response contains 10 distinct recovery codes in `XXXX-XXXX-XXXX-XXXX` format.
3. Given the recovery codes screen, when I haven't ticked "I've saved these", then I can't continue; when I tick it, then I land on `/all` (empty state). "Copy" and "Download .txt" both produce all 10 codes.
4. Given a wrong setup token, when I call `setup/options` or `setup/verify`, then I get `403 invalid_setup_token` and no user is created.
5. Given a user already exists, when anyone calls either setup endpoint (even with the right token), then they get `409 setup_unavailable`, and `/setup` in the SPA redirects to `/login`.
6. Given 10 failed setup attempts from one IP in 10 minutes, when an 11th is made, then it gets `429 rate_limited` with `Retry-After`.
7. Given the DB after setup, when I inspect `recovery_codes` and `sessions`, then only SHA-256 hashes are stored (no plaintext codes or tokens).
8. Given a challenge older than 5 minutes or already used, when `setup/verify` is called with it, then it fails with `401 webauthn_failed`.
9. Given the Worker source, then `@simplewebauthn/server` is imported only via `await import()` in `apps/worker/src/auth/webauthn.ts`, and no other module imports it statically (a unit test scans `apps/worker/src`, or a lint rule) (ADR 0002).
10. *(Added 2026-11-17, ADR 0010.)* Given the recovery-codes step, when I tap "Download .txt", then in every Playwright project a download named `tidings-recovery-codes.txt` occurs containing all 10 codes in the UX format, and no CSP violation is logged. The CSP is not changed. If any project blocks the download, stop and raise it with the PM.
11. *(Added 2026-11-17.)* Given `setup/verify` with `passkeyName` missing, empty, whitespace-only or 65+ characters, then setup still succeeds and the passkey's name is the trimmed value capped at 64 characters, or "Passkey". The new session has `auth_method = 'setup'`.
12. *(Added 2026-11-17.)* Given the codes from setup, then none of them contains I, L, O or U (Crockford alphabet), and they are never written to the query cache, IndexedDB, `localStorage`, `sessionStorage`, history state or the URL (E2E inspects storage after Continue).

**Out of scope:** adding more passkeys (TID-022), invites.

**UX rulings ratified 2026-11-17** (`docs/ux/screens/auth-common.md`, `setup.md`, `login.md`, `recover.md` on `ux-m0-updates`; these apply to TID-007 to TID-009): no auto-start of the passkey prompt on `/login`; a cancelled prompt is an info banner with the recovery-code hint; after a recovery-code sign-in, go to the default view with the persistent "Add a new passkey" banner; session expiry keeps the IndexedDB cache and only an explicit sign-out clears it (with the user-ID guard, TID-023 AC7); `passkeyName` is a client best-effort label; auth errors are inline, not toasts. There is no "Lost your codes too?" link (ADR 0010).

**Acceptance (2026-11-17): Accepted.** AC1-AC12 pass. The tester's 35 attack tests found nothing exploitable: parallel setups yield exactly one owner, replayed or cross-purpose challenges are refused, spoofed IP headers don't evade the rate limit, nothing leaks into logs or bodies, and a D1 failure mid-setup leaves no partial rows. Nine code mutations were each caught by a test. DEF-012 (`no-store` on `config_error`) is fixed and closed. The UX review fixes (M1 sticky footer at large text, m1-m3, Copy and Download above the codes) are in, with E2E tests. The tester recommends acceptance.
- **E2E run:** 543 passed, 1 failed. The failure was a Playwright context-setup stall that didn't reproduce (168/168 on re-running the spec). Stalls have hit different tests in earlier runs, so they're harness flakiness, not a product defect. TID-038 fixes them.
- **Deviations ratified (ADR 0011):** migration 0002 shipped here, not in TID-009; accessible names include the visible label (WCAG 2.5.3); zod runs in the Worker only (`@tidings/shared/schemas`) because of the CSP; auth rate limits count failures (slot claimed on arrival, refunded on success); a missing or short `SETUP_TOKEN` returns `500 config_error`; the WebAuthn user handle is the new user's ID, held in `webauthn_challenges.user_id`; the E2E resting state is "owner exists".
- **Follow-ups:** CSRF and Content-Type on the setup routes (TID-008 AC14); capping setup challenge rows and not refunding `login/options` (TID-008 AC15); purging expired challenges (TID-021 AC6); accepted griefing of the global setup limit (risk R12, runbook in TID-024 AC8); Playwright stalls (TID-038).

---

### TID-008: Passkey sign-in, sessions, sign-out and API security middleware

- **Agents:** UX, SE, QA, PM
- **Depends on:** TID-007
- **Spec:** FR-AU-3, FR-AU-5, §8.1, §10.2, §10.3, §10.4, §10.7, §10.8, ADR 0011
- **Status:** Done (accepted 2026-11-17 on `tid-008-verification`, tip `f38e3fa`; merge to `main` next)

**User story:** As the owner, I want to sign in with my passkey on any of my devices and stay signed in, so that opening the app is instant and my data stays mine.

**Acceptance criteria**

1. Given I'm signed out, when I tap "Sign in with a passkey" and complete the platform prompt, then I land on my default view (spec §11.1: the last list viewed on this device, else `/all`) with a new session cookie.
2. Given an assertion with a wrong signature, unknown credential, or wrong origin/RP ID, when `login/verify` is called, then it returns `401 webauthn_failed` and no session is created.
3. Given a valid session, when 23+ days remain on it, then requests don't write to `sessions`; when fewer than 23 days remain, then the next request extends `expires_at` to now + 30 days (fixed-clock integration test).
4. Given a session past `expires_at` or `absolute_expires_at`, when any authenticated route is called, then it returns `401 unauthenticated` and the SPA routes to `/login`.
5. Given I tap "Sign out", then `POST /api/auth/logout` deletes my session row, clears the cookie, and the SPA shows `/login`; the old cookie value then gets `401`.
6. Given **every** route in spec §8 not marked Public, when called with no cookie, then it returns `401 unauthenticated` (one generated test per route from the route table).
7. Given a valid session, when a mutating request has `Origin: https://evil.example`, or no `Origin` and no `Sec-Fetch-Site: same-origin`, or a non-JSON `Content-Type`, then it returns `403 csrf_failed`.
8. Given any API response, then it carries `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` and `Cross-Origin-Resource-Policy: same-origin`, and no `Access-Control-Allow-Origin` header.
9. Given user B's session and user A's folder/subscription/entry/passkey IDs, when B calls any route with those IDs, then the response is `404 not_found` and A's data is unchanged (isolation suite). *(Accepted as partial 2026-11-17, ADR 0012: no route takes an ID yet, and a tripwire fails when the first one appears. The suite is built in TID-013 AC11 and extended by every later story with an ID input.)*
10. Given 10 failed sign-ins from one IP in 10 minutes, when an 11th is attempted, then `429 rate_limited`.
11. Given the `API_RL` Rate Limiting binding (spec §4.6, §10.7) reports the limit exceeded for my user ID, when I call any authenticated route, then it returns `429 rate_limited` with `Retry-After: 60`; auth routes never consult it (integration test with a stubbed binding).
12. *(Added 2026-11-17.)* Given the shared `ErrorCode` type, then it matches spec §8.1 exactly, including `internal` (rename the current `internal_error`) and `config_error`, and an unhandled exception returns `500 internal` with a fixed message (no exception text).
13. *(Added 2026-11-17, ADR 0010.)* Given a passkey sign-in, then the new session has `auth_method = 'passkey'`. Given a `401` on any request, then the SPA routes to `/login` with the "Your session ended" banner and keeps the persisted cache, without painting it behind the login card. Given an explicit Sign out, then the persisted cache is cleared (E2E checks IndexedDB).
14. *(Added 2026-11-17, ADR 0011.)* Given the Public auth routes `setup/options`, `setup/verify`, `login/options`, `login/verify` and `recover`, when called with a `text/plain` body, or `Origin: https://evil.example`, or no `Origin` and no `Sec-Fetch-Site: same-origin`, then each returns `403 csrf_failed` and creates no rows (one test per route and case). The TID-007 E2E suite still passes unchanged.
15. *(Added 2026-11-17, ADR 0011.)* Given 5 unexpired `setup` challenges, when `setup/options` is called with the valid token, then `429 rate_limited` and no new challenge row; given expired `setup` challenges, then that call deletes them. Given 11 calls to `login/options` from one IP within 10 minutes with no verify, then the 11th is `429 rate_limited` and the table holds at most 10 new `login` challenges; given a successful `login/verify`, then only its own slot is refunded, so 10 consecutive full sign-ins from one IP succeed.

**Out of scope:** session list (M2).

**Acceptance (2026-11-17): Accepted.** AC1-AC8 and AC10-AC15 pass. AC9 is accepted as partial (above). The tester's 28 guard mutations were all caught, and an 80-test attack suite found no bypass. Rulings are in ADR 0012:
- **Deviations ratified:** deny by default for unknown routes; `GET /api/auth/session` slides the session; two login counters; `wrangler dev --infer-origin-from-routes=false`; the `tidings.hasSession` localStorage hint; a stand-in Sign out on the `/settings` placeholder until TID-022; the IndexedDB name `tidings-cache` for TID-023; no index on `webauthn_challenges(purpose, expires_at)`. The spec (§8.1, §8.3, §10.3, §10.7, §11.3, §14.1) says so.
- **Engineer's questions:** the E2E base `request` fixture sending the app `Origin` is fine (`bareRequest` covers CSRF). A bodyless `DELETE` must send `Content-Type: application/json` (§10.3).
- **DEF-018 (S4, `HEAD /api/health` is 401):** `HEAD /api/health` becomes Public, answered like GET with no body. Built in TID-009 AC6.
- **DEF-019 (E2E "stalls"):** host sleep, not a product defect. It feeds TID-038.
- **UX review of `/login`:** doesn't gate this story, because the E2E suite covered it at 375 px in both themes. UX reviews `/login` with `/recover` in TID-009 AC7.

---

### TID-053: Sign in with an emailed link

- **Agents:** UX, SE, QA, PM
- **Depends on:** TID-008 (built and tested locally before TID-024; AC15 needs production and the owner's setup)
- **Release:** R2, scheduled **next**, before the rest of R2 (owner's request, 2026-11-17)
- **Spec:** FR-AU-9, §8.3, §9.4, §10.1, §10.2, §10.7, ADR 0016 (amends ADR 0002)
- **Status:** Done (2026-11-28). AC15 passed: the owner signed in with an emailed link from work in the week of 2026-11-21; production holds 2 sessions with `auth_method = 'email'`; `mcn.am` MX still lists only Google; `https://tidings.mcn.am` serves the app (200). Single use is covered by the automated tests.

**User story:** As the owner signing in from a work computer that has neither my phone nor my password safe, I want Tidings to email me a one-time sign-in link, so that I can read my feeds there without a passkey or recovery code.

**Acceptance criteria**

1. **Disabled unless configured.** Given the `RESEND_API_KEY` secret (non-empty), the `MAGIC_LINK_EMAIL` secret (non-empty, contains `@`) or the `MAGIC_LINK_FROM` var is missing, or the user count isn't exactly 1, then `GET /api/auth/session` returns `emailSignIn: false`, `/login` doesn't show "Email me a sign-in link", both `/api/auth/email/*` routes return `404 not_found`, and `send` is never called (one test per missing item). Given all are present, `emailSignIn` is `true`.
2. **Request a link.** Given the feature is on, when I tap "Email me a sign-in link" on `/login`, type my address in any case or with surrounding spaces, and submit, then `POST /api/auth/email/request` returns `202 {}`, one `magic_links` row exists for the owner, and the sender is called once with from `MAGIC_LINK_FROM` and to `MAGIC_LINK_EMAIL`, inside `ctx.waitUntil`. In production that is one `fetch` POST to `https://api.resend.com/emails` with a 5 s timeout (unit-tested with an injected `fetch`: URL, headers, JSON body, timeout, non-2xx). The screen shows the "Check your email" state (UX copy).
3. **No enumeration.** Given an address that doesn't match, then the response is byte-for-byte the same `202 {}` with the same headers. No row is written, no email is sent, and the screen shows the same "Check your email" state. A test asserts that the handler awaits nothing that depends on the match before it responds. Malformed bodies (not JSON, missing or non-string `email`, over 254 characters) get `400 validation_failed`, whether or not the address matches.
4. **Email content.** Given a sent email, then it is plain text (a `text` field only, no HTML, no remote images), with subject "Your Tidings sign-in link". The body contains exactly one URL, `APP_ORIGIN + "/login/email#token=" + token`, plus the expiry ("expires in 15 minutes"), the request time in UTC, and "If you didn't ask for this, ignore this email. Nobody can sign in without the link." The token is not in the subject. Snapshot test of the built message.
5. **Token.** Given a request, then the token is 32 bytes from `crypto.getRandomValues`, base64url-encoded (43 characters). Only its SHA-256 hex is stored, and `expires_at = created_at + 15 min`. A new request deletes the owner's earlier unused links, so at most one is live.
6. **GET has no effect.** Given a link, when `/login/email#token=…` is fetched with GET (as a mail scanner would), then the server returns the SPA shell, no `magic_links` or `sessions` row changes, and the token still works afterwards. The landing page removes the fragment from the address bar (`history.replaceState`) before it shows anything, and it makes no API call that consumes the token until I tap "Sign in" (E2E).
7. **Sign in.** Given a valid link, when I tap "Sign in" on the landing page, then `POST /api/auth/email/verify { token }` returns `200 { user }`, sets `__Host-tid_session` as in §10.2, creates a session with `auth_method = 'email'` and `authenticated_at = now`, sets the link's `used_at`, and the app goes (`replace`) to the default view.
8. **Single use and expiry.** Given a used token, an expired one (15 min + 1 s, fake clock), one superseded by a newer request, or a made-up one, then verify returns `401 invalid_link` and no session is created. The landing page shows the "link expired or used" state with a button back to `/login`. Two concurrent verifies of one token create exactly one session (atomic `UPDATE … WHERE used_at IS NULL AND expires_at > ?`).
9. **Rate limits.** Given 5 requests from one IP in 10 minutes, the 6th returns `429 rate_limited` with `Retry-After`. Given 100 requests in an hour from any IPs, the next returns `429`. Given 10 emails sent in a UTC day, a further matching request returns `202` and sends nothing (logged `send_capped`). A non-matching request never uses a send slot. For verify, 10 failures per IP per 10 minutes or 30 a global hour return `429`, and a success refunds its own slots. Every `429` is returned before the address is compared or the token looked up.
10. **CSRF.** Given either POST with a cross-site `Origin`, no `Origin` and no `Sec-Fetch-Site: same-origin`, or a non-JSON `Content-Type`, then `403 csrf_failed`, and nothing is written or sent.
11. **Step-up for email sessions.** Given a session with `auth_method = 'email'`, when it calls `POST /api/auth/passkeys/options`, `POST /api/auth/passkeys/verify`, `DELETE /api/auth/passkeys/:id` or `POST /api/auth/recovery-codes`, then `403 reauth_required` and nothing changes. Feed, entry and settings routes work as for a passkey session. Renaming a passkey is allowed.
12. **Migration.** Given `0004_email_sign_in.sql`, then `magic_links` exists and `sessions.auth_method` accepts `'email'` and still rejects unknown values. Existing sessions, their `auth_method` and the `sessions_user` index survive the rebuild (migration test on a seeded database).
13. **Secrets stay secret, isolation holds.** Given any request or verify, then logs contain no token, no link URL and no email address (the log-capture test, extended). Given the route table (`apps/worker/test/support/route-table.ts`), both routes are listed as Public with no ID inputs. The "every non-Public route returns 401" guard still passes. The token resolves the user server-side only, and a token issued for user A never creates a session for anyone else (two-user test: verify returns A's ID only).
14. **Screens at 375 px, both themes.** Given `/login` (with the email option open, sending, sent, rate-limited and offline) and `/login/email` (ready, signing in, invalid or expired, offline) at 375 × 812 in light and dark themes, then UX reviews them against `docs/ux/FLOWS.md` §2.1a and `screens/auth-common.md`, and files findings in `docs/testing/DEFECTS.md`. S1 to S3 findings are fixed in this story *(UX review)*. Axe finds no serious or critical violations (E2E).
15. **Production check** *(manual, after TID-024 and the owner's setup).* Given production, then a link requested from `/login` arrives at the owner's inbox from `signin@tidings.mcn.am` within 2 minutes, signs in once, and fails on the second use. `dig MX mcn.am` still shows only Google Workspace, and `https://tidings.mcn.am` still serves the app. Record the result, and the date, in ADR 0016 (this also checks ADR 0016's unverified Resend free-tier numbers).

**Owner setup (Resend, once; ADR 0016 amendment 2026-11-17; the agents can't do this because it needs your accounts):**

1. Create a Resend account (free tier: 3,000 emails/month, 100/day).
2. In Resend, **Domains > Add Domain**, enter `tidings.mcn.am`, and add the DNS records it lists in the `mcn.am` zone. They all sit under `tidings.mcn.am` (for example `send.tidings.mcn.am` and `resend._domainkey.tidings.mcn.am`). Add nothing on the apex `mcn.am`, and leave its Google Workspace MX records alone. Wait until Resend shows the domain as Verified.
3. In Resend, **API Keys > Create API Key**: permission **Sending access**, domain **`tidings.mcn.am`** only. Copy the key once.
4. In GitHub, **Settings > Secrets and variables > Actions**, add `RESEND_API_KEY` (the key) and `MAGIC_LINK_EMAIL` (your own address). The next deploy to `main` copies them to Workers secrets; nothing is printed. (Without CI: in `apps/worker`, run `npx wrangler secret put RESEND_API_KEY` and `npx wrangler secret put MAGIC_LINK_EMAIL`. Never put either in a file.) `MAGIC_LINK_FROM` is already in `wrangler.jsonc`.
5. Check: `dig MX mcn.am` still shows only Google, and `https://tidings.mcn.am` still loads. Then request a link from `/login`.
6. To turn the feature off at any time, run `npx wrangler secret delete MAGIC_LINK_EMAIL` (or `RESEND_API_KEY`), and remove the GitHub secret too or the next deploy puts it back.

**Out of scope:** more than one user and per-user addresses (M3, needs a provider decision, ADR 0016); sending to any address that isn't the configured secret; HTML email; binding the link to the requesting browser; a "remember this device" option; the sessions list UI (TID-032 shows the method when built).

---

### TID-009: Sign in with a recovery code

- **Agents:** UX, SE, QA, PM
- **Depends on:** TID-008
- **Spec:** FR-AU-4, §10.1, §8.8, ADR 0012
- **Status:** Ready (TID-008 accepted; merge `tid-008-verification` to `main` first)

**User story:** As the owner who has lost my passkey, I want to sign in with a recovery code and add a new passkey, so that I'm never locked out of my reader.

**Acceptance criteria**

1. Given a valid unused code (any case, with or without dashes or spaces, and with O typed for 0 or I/L typed for 1), when I submit it on `/recover`, then I'm signed in, the code's `used_at` is set, and a persistent banner "Add a new passkey" links to settings until a passkey has been registered since this session began (ADR 0010).
2. Given the same code again, when submitted, then `401 invalid_recovery_code`.
3. Given an invalid code, when submitted, then `401 invalid_recovery_code` and the response time doesn't differ by code validity by more than noise (single hashed lookup; no early return before hashing).
4. Given 10 attempts from one IP in 10 minutes or 30 globally in an hour, when another is made, then `429 rate_limited`.
5. *(Added 2026-11-17, ADR 0010; amended by ADR 0011.)* Given the `sessions.auth_method` column (migration `0002_session_auth_method.sql`, already shipped in TID-007; don't add another migration for it), when I sign in with a recovery code, then the session has `auth_method = 'recovery'` and `GET /api/auth/session` returns `mustAddPasskey: true`, so the banner is still there after a reload (E2E reloads). Given a passkey is then registered from any session, then the next session fetch returns `mustAddPasskey: false` and the banner is gone. Given a passkey or setup session, `mustAddPasskey` is always false, and computing it adds no D1 writes.
6. *(Added 2026-11-17, DEF-018, ADR 0012.)* Given no session, when `HEAD /api/health` is called, then it returns `200` with the same headers as GET and an empty body; `HEAD` on any other route without a session still returns `401`. The `it.fails` test "HEAD /api/health is answered like GET" in `security-attack.test.ts` becomes `it`.
7. *(Added 2026-11-17, ADR 0012.)* Given the built `/login` and `/recover` screens at 375 × 812 in light and dark themes (including the session-ended, cancelled-prompt and "Add a new passkey" banners), then UX reviews them against `docs/ux/screens/login.md`, `recover.md` and `auth-common.md` and files any findings in `docs/testing/DEFECTS.md`. S1-S3 findings are fixed in this story *(UX review)*.

---

### TID-010: SSRF-safe fetcher

- **Agents:** SE, QA, PM
- **Depends on:** TID-004
- **Spec:** §10.6, §7.3 step 1, §7.4 redirects

- **Status:** Done (accepted 2026-11-17 on `tid-010-safe-fetch`; merge to `main` next)

**User story:** As the owner, I want feed fetching to refuse internal and private addresses, so that my instance can't be used to probe networks or metadata services.

**Acceptance criteria**

1. Given each URL in the SSRF list (`http://127.0.0.1/`, `http://[::1]/`, `http://169.254.169.254/latest/meta-data`, `http://0x7f000001/`, `http://2130706433/`, `http://10.0.0.1/`, `http://192.168.1.1/`, `http://172.16.0.1/`, `http://100.64.0.1/`, `http://[fd00::1]/`, `http://[::ffff:127.0.0.1]/`, `http://localhost/`, `http://localhost./`, `http://printer/`, `http://foo.internal/`, `http://<APP_ORIGIN host>/`, `ftp://example.com/`, `http://user:pw@example.com/`, `http://example.com:22/`), when `safeFetch` is called, then it returns `blocked_address` (or `invalid_url`) without calling the injected `fetch`.
2. Given a public URL that redirects (301) to `http://127.0.0.1/`, when fetched, then the redirect is not followed and the result is `blocked_address`.
3. Given a chain of 4 redirects, when fetched, then it stops after 3 with `too_many_redirects`.
4. Given a response body of 1 MiB + 1 byte (`MAX_BODY_BYTES` = 1,048,576, ADR 0006), when fetched, then the read is aborted and the result is `too_large`; given a server that stalls, then the result is `timeout` after 10 s (fake timers).
5. Given ETag/Last-Modified inputs, when fetched, then `If-None-Match` and `If-Modified-Since` are sent and the `User-Agent` matches spec §7.3; no cookies or auth headers are ever sent, including on redirects.
6. Given `ALLOW_FETCH_HOSTS` is set while `APP_ORIGIN` isn't `http://localhost:*`, when the Worker handles any request, then it refuses with a logged configuration error (unit test of the guard).
7. Given a 200 response, then the fetcher returns the body bytes and its SHA-256 computed while streaming.

**Acceptance (2026-11-17): Accepted.** All 7 ACs pass. The tester found no defects after about 85 hostile encodings, about 25 hostile redirects, a gzip bomb, a lying `Content-Length` and a slow drip.
- **Hardening observations** (reserved names `.lan`, `.localdomain`, `.corp`, `.intranet`, `.test`, `.invalid`; IPv6 `2001::/23` and `3fff::/20`; empty `ALLOW_FETCH_HOSTS` treated as unset; `isLocalDevOrigin` accepting a path) go to **TID-036**. None is exploitable from the internet today: the names don't resolve publicly, and the config gaps need a misconfigured deploy.
- **The 1 MiB cap is on decoded bytes**, which is the intent: it bounds what we hash and parse (spec §7.3 step 4). TID-024 AC7 verifies deployed workerd behaviour.
- **`config_error`** (500) is added to spec §8.1 and §10.6.
- **Static assets aren't guarded**, and that is fine: they never fetch. The guard must also wrap the `FeedRefresher` entrypoint (TID-012 AC16).
- **Blind-SSRF oracle:** `safeFetch`'s raw outputs stay internal. TID-012 AC15, TID-013 AC10 and TID-015 AC5 require that users see only fixed messages (FR-FH-1, §10.6 rule 8).

---

### TID-011: Feed parser and normalisation

- **Agents:** SE, QA, PM
- **Depends on:** TID-002 (done: htmlparser2 12, 50 items, 1 MiB; ADR 0006)
- **Spec:** §6.3, §6.5, ADR 0006

- **Status:** Done (accepted 2026-11-17 on `tid-011-feed-parser`, tip `e4c0d94`; merge to `main` next). Rejected earlier the same day over DEF-006 to DEF-010 (rulings in ADR 0009).

**User story:** As the owner, I want my RSS, Atom and RDF feeds read correctly, with no duplicate articles, so that my reading list is accurate.

**Acceptance criteria**

1. Given the fixture corpus (RSS 2.0, Atom 1.0, RSS 1.0/RDF, CDATA, HTML entities, namespaced `content:encoded`, `media:thumbnail`, `dc:date`), when parsed, then title, link, guid, author, published date, content, summary (≤ 300 chars plain text) and image URL match the expected JSON snapshot per fixture.
2. Given an item without a guid, when its key is computed, then it falls back to canonical link, then to title+date+enclosure (§6.3); the same item parsed twice yields the same `guid_hash`.
3. Given a feed with 200 items, when parsed with `MAX_ITEMS_PER_FETCH = 50`, then exactly the first 50 items in document order are returned and the parser stops consuming input after them. Proven two ways: (a) a fixture whose 51st item onward is malformed garbage still parses successfully with 50 items; (b) a spy shows no parser callbacks after the 50th item closes.
4. Given malformed XML (unclosed tags, stray `&`, wrong encoding declaration), when parsed, then either a best-effort result with ≥ 1 item or a `parse_error`, never an uncaught exception.
5. Given a published date in the future or missing, then `published_at` equals the fetch time; given `javascript:` or `data:` links or image URLs, then they are null.
6. Given an entity-expansion payload (billion laughs) or a 5 MB single attribute, when parsed, then it completes within the caps without expanding custom entities (unit test asserts output size).
7. Given `content_html` over 100 KB, then it is truncated to 100 KB.
8. Given an HTML page with `<link rel="alternate" type="application/rss+xml" href="/feed">`, when discovery runs (HTMLRewriter), then it returns the absolute feed URL; JSON Feed links are returned with `supported: false`.
9. Given an item whose content is 5 MB of text, when parsed, then the text accumulated for that item stops growing at 100 KB (the cap is applied during accumulation, not after; a unit test asserts the accumulator length never exceeds the cap).
10. Given `npm run bench -w @tidings/feed-parser`, when run, then it prints p50/p95 parse time for each `generate-feeds.ts` fixture (`rss-small`, `rss-typical`, `atom-typical`, `rdf-typical`, `rss-large`, `rss-huge`) with the 50-item cap. The output is pasted into the PR. Informational, not a CI gate: Node timings don't predict Workers CPU.
11. Given `packages/feed-parser/package.json`, then its only XML dependency is `htmlparser2` 12.x (no feedsmith, no fast-xml-parser).
12. *(Added 2026-11-17, DEF-006, ADR 0009 §1.)* Given Atom `content`/`summary` with `type="text"` (plain or CDATA) containing `&lt;script&gt;alert(1)&lt;/script&gt;`, then `contentHtml` is `&lt;script&gt;alert(1)&lt;/script&gt;`. Given an untyped one with the same text, then it is escaped too. Given an untyped one containing `&lt;p&gt;Hi &lt;a href="/x"&gt;x&lt;/a&gt;&lt;/p&gt;`, then it is stored as HTML `<p>Hi <a href="/x">x</a></p>`.
13. *(Added 2026-11-17, DEF-007, ADR 0009 §3.)* Given an item containing 300,000 nested unclosed elements (about 900 KB), then parsing finishes in ≤ 50 ms in Node and the open-element depth never exceeds 64 (a spy asserts it). Given that nesting after 2 good items, then the result is those 2 items with `truncated: 'too_deep'`. Given it in the first item, then `parse_error`. A real-world fixture nested 40 deep parses normally.
14. *(Added 2026-11-17, DEF-008, ADR 0009 §4.)* Given an Atom entry with `xml:base="https://b.example.test/dir/"` and `<link href="p1"/>` parsed with `baseUrl: 'https://a.example.test/feed'`, then the link is `https://b.example.test/dir/p1`. Nested `xml:base` on `feed` and `entry` compose, and a non-http(s) result is null.
15. *(Added 2026-11-17, DEF-009, ADR 0009 §5.)* Given `pubDate`s with every zone in ADR 0009's table, then each parses to the correct UTC instant. Given `IST`, an unknown alphabetic zone, or no zone, then the time is read as UTC. The suite passes with `TZ=Pacific/Auckland` and `TZ=UTC`.
16. *(Added 2026-11-17, DEF-010, ADR 0009 §2.)* Given titles `5 &lt; 6 and 7 &gt; 3`, `I &lt;3 RSS feeds`, `<![CDATA[Vec<T> in Rust]]>` and `&lt;b&gt;Bold&lt;/b&gt; title`, then the titles are `5 < 6 and 7 > 3`, `I <3 RSS feeds`, `Vec<T> in Rust` and `Bold title`. The `rss2-cdata-entities` snapshot is regenerated to keep `<angle>`. The dedup fallback key uses the corrected title.
17. *(Added 2026-11-17, ADR 0009 §6.)* Given an item with `itunes:image href` and no media/enclosure image, then `imageUrl` is that URL. Given a source containing U+0000 or a lone surrogate in any field, then the stored string has no U+0000 and is well-formed UTF-16. Given the Worker and the parser, then both import the canonicaliser and `guidHash` from `@tidings/shared`, with no second copy (a unit test or lint rule).

**Engineer's choices ruled (2026-11-17, ADR 0009 §6):** content cap = 102,400 UTF-16 code units (confirmed; spec §6.5 and §9.6 updated); unprefixed Atom namespace only (accepted for MVP); relative links resolve only with `baseUrl` (accepted; TID-012 AC14 always passes it); channel fields after item 50 aren't read (accepted); `itunes:image` added (AC17); NUL and lone surrogates cleaned (AC17); shared-package move confirmed.

**To accept:** AC12-AC17 pass, the five `it.fails` tests flip to passing `it`, DEF-006 to DEF-010 are closed by the tester, and the AC10 bench output is re-pasted (AC13's depth counter must not move the p95).

**Acceptance (2026-11-17): Accepted.** AC1-AC17 pass, with 181 parser tests green. The tester verified and closed DEF-006 to DEF-010 and DEF-011, found during retest: stripping tags in one pass could re-form a tag. The fix strips to a fixed point and ends with a fallback that is provably final. DEF-001 is closed as Won't fix (ADR 0008). The tester recommends acceptance. Parse CPU on real Workers is still gated by TID-012 AC13.

---

### TID-012: Background refresh pipeline

- **Agents:** SE, QA, PM
- **Depends on:** TID-003, TID-010, TID-011
- **Spec:** FR-RF-1 to FR-RF-5, §7.1 to §7.4, ADR 0004
- **Status:** Done (accepted 2026-11-17 on `tid-012-gate-closure`, tip `5f01e52`; merge to `main` next). AC13 moved to TID-039 (ADR 0013).

**User story:** As the owner, I want my feeds refreshed in the background every 30 minutes, so that new articles are already there when I open the app.

**Acceptance criteria**

1. Given 50 feeds due and `REFRESH_BATCH_SIZE = 20`, when the dispatcher runs once, then exactly 20 feeds (oldest `next_fetch_at` first) are leased with `next_fetch_at = now + fetch_interval_s` and refreshed; two concurrent dispatcher runs lease 40 distinct feeds (no feed twice).
2. Given a feed whose origin returns 304, when refreshed with `state='ok'` and `error_count=0`, then no row is written to D1 by the refresh (assert `rows_written = 0` for the refresh step).
3. Given a 200 response byte-identical to the last one, then no parse happens and no row is written.
4. Given a 200 with 3 new items and 47 known items, then exactly 3 `entries` and 3 `user_entries` per subscriber are inserted, `feeds.etag/last_modified/body_hash/last_new_entry_at` are updated, and the refresh's total `rows_written` ≤ 3×3 + 3×5×subscribers + 1.
5. Given a feed returning 500 three times in a row, then `error_count = 3`, `state = 'failing'`, and `next_fetch_at` is `now + min(1800 × 2³, 86400)` ±10%.
6. Given 429 with `Retry-After: 7200`, then `next_fetch_at = now + 7200`.
7. Given 410, then `state = 'gone'` and the feed is never leased again.
8. Given 20 consecutive failures, then `state = 'dead'` and later failures schedule `now + 86400`.
9. Given a 301 to a new valid URL that no other feed uses, then on success `feeds.url` is updated to the canonical new URL.
10. Given a callee that rejects, when the dispatcher's `allSettled` sees the rejection, then it records `last_error_code = 'cpu_limit'` if the message is `Worker exceeded CPU time limit.` (the message observed in TID-003) and `'internal'` otherwise, increments `error_count` and applies backoff (one test per case).
11. Given a feed with no subscriptions, then it is never leased (parked at `next_fetch_at = 253402300799`).
12. Given `npm run dev`, when I call `/cdn-cgi/local/scheduled?cron=*+*+*+*+*`, then the dispatcher runs against the fixture server *(manual check documented in README)*.
13. *(Moved to TID-039 on 2026-11-17, ADR 0013. Kept here for reference.)* **Deployed CPU gate (ADR 0006, spec §9.7).** Given a time-boxed benchmark deployment of this branch on the Workers Free plan (a separate throwaway Worker name, fixtures from `generate-feeds.ts` served over HTTPS from a separate throwaway origin, both deleted afterwards), when the real `FeedRefresher.refresh` runs ≥ 200 times per fixture with new-item content every time, then CPU read from Cloudflare GraphQL Analytics (never `performance.now()`) shows:
    - for `rss-small`, `rss-typical`, `atom-typical` and `rdf-typical`: **zero `exceededCpu`** and **p95 ≤ 8 ms** for the whole invocation;
    - for unchanged bodies (hash match) and for `rss-large`/`rss-huge` (rejected as `too_large` at 1 MiB): zero `exceededCpu` and p95 ≤ 2 ms;
    - recorded but not gated: p50, p99, p99.9, cold first refresh, and the body-read + SHA-256 cost at a 1 MiB body and at a 2 MiB body (with the cap temporarily raised in the benchmark only).
    The results table goes in ADR 0006 under "Results (TID-012)". If the gate fails, the engineer stops and the PM applies ADR 0006's ladder. *(manual deployment, PM reviews the table)*

14. *(Added 2026-11-17, ADR 0009.)* Given a feed fetched through one or more redirects, then the parser is called with `baseUrl` = the final URL, and relative item links resolve against it (integration test with a redirecting fixture). A parse result with `truncated: 'too_deep'` is stored as normal and logs one structured warning.
15. *(Added 2026-11-17, §10.6 rule 8.)* Given an origin whose error responses carry a distinctive body, headers, `statusText` and a redirect `Location`, and a fetch that throws with a distinctive message, then none of those strings appears in `feeds` columns other than `last_status`, nor in any API response. `last_error_code` is from the fixed set and `errorMessage` comes from the fixed table (test greps the responses for the markers).
16. *(Added 2026-11-17.)* Given `ALLOW_FETCH_HOSTS` set with a non-localhost `APP_ORIGIN`, when the `FeedRefresher` entrypoint is invoked directly, then it makes no fetch and logs the configuration error.

**Out of scope:** adaptive intervals (M2), first-fetch-for-user behaviour (TID-013), raising `MAX_BODY_BYTES` (PM decision after AC13).

**Acceptance (2026-11-17): Accepted without AC13.** AC1-AC12 and AC14-AC16 pass. DEF-014, DEF-016 and DEF-017 are fixed and closed by the tester, and the benchmark gate can no longer pass vacuously. Rulings are in ADR 0013:
- **AC13** (deployed CPU gate) moves to **TID-039**, Blocked on the user's approval (Q12), and must be Done before TID-024. TID-039 also takes the DEF-016 S4 residuals. 3 new items per `changed` call is accepted for the gate, plus one recorded all-new run. Runner warnings give NEEDS PM, not FAIL (confirmed).
- **DEF-013 (GUID churn):** new story **TID-046**: a secondary dedup key checked against the previous fetch, plus a cap of 200 new entries per feed per UTC day, with no new reads or rows written.
- **DEF-015 (import cost):** §9.8 corrected to about 209 rows per imported feed (≈ 52,250 for 250). TID-016 caps import first fetches at 250 per UTC day (AC3 and AC8 changed, AC9 added).
- **Dead feeds:** 20 consecutive failures only, about 15 days. FR-RF-3 and §7.4 amended; no `failing_since` column.
- **Reads:** about 121 per changed fetch. §9.5 is now 20% (A) and 40% (B).
- **`http_304` message:** the code is confirmed. UX rewords it and reviews the whole draft table in `packages/shared/src/feed-errors.ts` in TID-015 AC6.
- **Resubscribing** to a parked, dead or gone feed resets it (TID-013 AC12; the `it.todo` becomes a test).
- **Concurrent-vitest 409s:** TID-038.

**Engineer's notes (2026-11-17)**

- Code: `apps/worker/src/refresh/` (`backoff.ts`, `store.ts`, `refresh-feed.ts`, `dispatcher.ts`, `entrypoint.ts`, `scheduled.ts`); the fixed error table is `packages/shared/src/feed-errors.ts` (`feedErrorMessage(code)` is what TID-013 and TID-015 must use). `src/index.ts` only re-exports `FeedRefresher` and calls `handleScheduled`.
- **Measured D1 numbers (local D1 `meta`, tests in `apps/worker/test/refresh-feed.test.ts`):** a 304 or identical body writes 0 rows and reads 1; a changed fetch with 3 new items, 50 parsed keys and 2 subscribers writes 40 (= 3x3 + 3x5x2 + 1, exactly the AC4 bound) and reads 121. The dedup lookup reads about **2 per key** (D1 counts every key of the `IN` list plus every hit: 97 for 50 keys with 47 known), not the "<= 50" in §9.5. That raises refresh reads per changed fetch from about 51 to about 121: baseline A about +126,000 reads/day (total about 19% of the 5 M quota instead of 17%), heavy B about +226,000 (about 40% instead of 35%). Writes match §9.4. PM to update §9.5.
- First fetch: a feed that has never succeeded (`last_success_at IS NULL`) stores all parsed items but links only the newest 10 to its subscribers (FR-SU-3). TID-013 still owns linking for a feed row that already has entries.
- "Failing for 7 days" (FR-RF-3, §7.4) is **not** implemented: no column records when failures began, and `last_success_at` is stale on healthy 304s, so any proxy would mark quiet feeds dead. Only AC8 (20 consecutive failures) is. With the 24 h cap that is about 14 days of failing, not 7. Options for the PM: lower the count to 12 (about 7 days on the backoff schedule) or add a `failing_since` column in a migration.
- Unsubscribed feeds are parked by the refresher itself (the first thing it checks, one row read), so the lease stays a single statement. Deleting subscriptions (TID-014/015) should still park in the same transaction as §7.1 says.
- `enable_ctx_exports` in `wrangler.jsonc` now prints a warning in `wrangler dev` and tests (it became the default on 2025-11-17, before our compatibility date). Left as the spec excerpt has it.

**AC13 runbook (not run: needs the user's approval to deploy and a Cloudflare API token for Analytics)**

What it deploys, all under throwaway names, all deleted afterwards: `tidings-bench-origin` (serves `e2e/fixtures/generate-feeds.ts` over HTTPS), `tidings-bench` (the production `FeedRefresher` as its own Worker; its only extra is a benchmark-only body cap for the 2 MiB case), `tidings-bench-driver` (calls `tidings-bench` through a service binding, 20 sequential calls per request), and a D1 database `tidings-bench`. The real `tidings` Worker and its database are never touched. Files: `apps/worker/bench/` (`*.wrangler.jsonc`, `origin-worker.ts`, `bench-worker.ts`, `driver-worker.ts`, `run-benchmark.ts`, `analyze.ts`). Every analytics row for the script `tidings-bench` is one `refresh()` invocation.

What it measures: 12 scenarios, 200 measured calls each plus one `first` call, after one `cold` call (the first refresh after deploy). `changed:*` (rss-small, rss-typical, atom-typical, rdf-typical): gate: every invocation `success` (any other status fails) and p95 <= 8 ms. `unchanged:*` for the same four, and `too_large:rss-large` and `too_large:rss-huge`: every invocation `success` and p95 <= 2 ms (10 gated scenarios in all, not 8). `info:body-1mib` and `info:body-2mib` (read + SHA-256 only): recorded. p50, p99, p99.9 and cold are in the table, not gated.

Decisions for the PM before running:
1. **New items per `changed` call default to 3** (47 known), AC4's typical case, not "every item new". Reason: D1's 100,000 rows written/day is account-wide. 3 new items cost 25 rows per call, so the whole run writes about 25,000 rows (25% of a day). All-new items (`--new-items 50`) cost about 400 rows per call, so 200 calls of one fixture would use 80% of the day. The parse, hash, dedup-lookup and statement-building work is the same either way except the insert chunking. Say if you want a heavier run, for example `--new-items 50 --only changed:rss-typical --runs 100` on another UTC day.
2. **p95 may not be readable from Analytics.** `workersInvocationsAdaptive` is known to offer p25 to p99.9 but possibly no p95. `analyze.ts` introspects the schema, then uses in order: an exact p95; the share of invocations above the ceiling (needs a `cpuTimeUs_gt` filter, <= 5% means p95 <= ceiling); a p90 check that can only fail the gate, otherwise the row says PROVISIONAL and the PM judges from p90 and p99. I could not check the schema offline.
3. Cost: about 5,000 Worker requests (callee, origin and driver: 5% of a day) and about 25,000 D1 rows written.

Steps (from `apps/worker`; macOS `sed`; Node 22.18+; nothing here reads or prints a credential):

```sh
export WRANGLER_SEND_METRICS=false
BENCH_TOKEN=$(openssl rand -hex 16)            # keep it in this shell only

# 1. Throwaway database; paste its id into both configs (do not commit that edit).
npx wrangler d1 create tidings-bench           # prints database_id
sed -i '' 's/REPLACE_WITH_DATABASE_ID/<database_id>/' bench/bench.wrangler.jsonc bench/driver.wrangler.jsonc
npx wrangler d1 migrations apply tidings-bench --remote --config bench/bench.wrangler.jsonc

# 2. Deploy, in this order. Note the three workers.dev URLs it prints.
npx wrangler deploy --config bench/origin.wrangler.jsonc
npx wrangler deploy --config bench/bench.wrangler.jsonc
npx wrangler deploy --config bench/driver.wrangler.jsonc --var BENCH_TOKEN:$BENCH_TOKEN

# 3. Drive the load (about 10 to 20 minutes). It writes bench/results/run-<time>.json.
cd ../..
node apps/worker/bench/run-benchmark.ts --driver https://tidings-bench-driver.<sub>.workers.dev \
  --origin https://tidings-bench-origin.<sub>.workers.dev --token "$BENCH_TOKEN"
#    It exits 1 and lists WARNINGs if any call did not do what its scenario expects. The warnings
#    and --runs are saved in the run file; analyze.ts will not PASS a run that has warnings.
#    Use the defaults (200 runs, all scenarios) for the gate: --only or --runs below 200 gives
#    a PARTIAL result.

# 4. Wait at least 5 minutes, then read CPU. The token needs only "Account Analytics: Read".
CLOUDFLARE_API_TOKEN=<token> CLOUDFLARE_ACCOUNT_ID=<account id> \
  node apps/worker/bench/analyze.ts apps/worker/bench/results/run-<time>.json
#    Prints the table (with per-status counts) and "Overall: PASS | FAIL | NEEDS PM", or
#    "PARTIAL: not a gate result" when a gated scenario is missing or has under 200 calls (or the
#    recorded --runs, if higher). FAIL = any non-success status or a p95 over the ceiling.
#    NEEDS PM = provisional p95, runner warnings, or Analytics saw under 98% of a window's calls.
#    Writes run-<time>.md beside the JSON.
#    node apps/worker/bench/analyze.ts --introspect shows which quantile fields exist.

# 5. Delete everything.
cd apps/worker
npx wrangler delete --config bench/driver.wrangler.jsonc
npx wrangler delete --config bench/bench.wrangler.jsonc
npx wrangler delete --config bench/origin.wrangler.jsonc
npx wrangler d1 delete tidings-bench
git checkout bench/bench.wrangler.jsonc bench/driver.wrangler.jsonc
```

Then paste the table into ADR 0006 under "Results (TID-012)". If any gated row fails, stop: the PM applies ADR 0006's ladder; do not tune the benchmark.

Known risks: (a) a Worker fetching another workers.dev Worker on the same account can get error 1042, which `tidings-bench` avoids with the `global_fetch_strictly_public` flag; if `run-benchmark.ts` still reports `network_error`, serve the fixtures from any other public HTTPS host instead (the scenario paths are fixed). (b) The first call to `rss-huge` on the origin builds a 3 MB string and may be CPU-killed once; the runner warms every URL first. (c) Analytics lags, and the adaptive dataset may sample at high volume; a window showing fewer than 98% of its calls makes the result NEEDS PM, not PASS.

---

### TID-013: Subscribe to a feed

- **Agents:** UX, SE, QA, PM
- **Depends on:** TID-008, TID-012
- **Spec:** FR-SU-1 to FR-SU-4, FR-SU-7, FR-SU-8, §7.1, §7.5, §8.4, §10.8, ADR 0012, ADR 0013
- **Status:** Done (accepted 2026-11-17, ADR 0015). Rulings: an unreachable or mistyped address becomes a `failing` subscription (AC5 as written); the double origin fetch on subscribe is accepted.
- **Status:** Ready (merge `tid-008-verification` and `tid-012-gate-closure` to `main` first)

**User story:** As the owner, I want to paste a feed or website URL and see its articles straight away, so that adding a source feels instant.

**Acceptance criteria**

1. Given a direct feed URL, when I add it on `/manage/add`, then `POST /api/subscriptions` returns 201 with the subscription, `fetch.ok = true`, and the feed's newest ≤ 10 items appear in `/feeds/:id`; items published > 7 days ago are already read.
2. Given a website URL with one discoverable feed, then I'm subscribed to that feed; with several, then the API returns `422 feed_choice_required` with candidates and the UI lets me pick one; with none, then `422 no_feed_found` and the UI shows the copy from UX.
3. Given a URL I'm already subscribed to (after canonicalisation), then `409 already_subscribed` with the existing ID, and the UI offers to open it.
4. Given a feed that another user already has, fetched within the last 30 minutes, when I subscribe, then no origin fetch happens and the newest 10 existing entries are linked to me.
5. Given a feed whose first fetch fails or exceeds 10 s, then the subscription is still created with `health.state` `pending` or `failing` and the UI explains it will retry.
6. Given a private-address URL, then `422 blocked_address` and nothing is created.
7. Given I already have 1,000 subscriptions, then `422 limit_reached`.
8. Given I choose a folder and custom title while adding, then the subscription is created with them.
9. Given the first fetch runs, then it runs via the `FeedRefresher` entrypoint (integration test asserts the entrypoint was called, not in-request parsing).
10. *(Added 2026-11-17, §10.6 rule 8.)* Given a URL whose origin returns an error, a redirect or a non-feed page with distinctive markers in the body, headers and `Location`, then the `POST /api/subscriptions` response (any status) and the UI contain only the error code and the fixed plain-language message, and no marker. The same holds for discovery's `422 no_feed_found`, and for `feed_choice_required` candidates, which show only the URL and title parsed from `<link>` tags.
11. *(Added 2026-11-17, TID-008 AC9, ADR 0012.)* Given the route table in `apps/worker/test/support/route-table.ts`, then each route lists its ID inputs (path params, query params, body fields), and the guard test fails for any route with an ID input but no isolation case. This replaces the `no registered route takes an ID yet` tripwire. Given two users seeded in D1 and user B's session, when B calls `POST /api/subscriptions` with A's `folderId`, then it returns `404 not_found`, creates nothing, and A's folders and subscriptions are unchanged. Given B subscribes to a feed A already has, then B's response and `GET /api/subscriptions` contain only B's subscription, and A's `user_entries` are unchanged.
12. *(Added 2026-11-17, ADR 0013 decision 7, spec §7.1.)* Given an existing feed that is parked (`next_fetch_at = 253402300799`), `dead` or `gone`, when I subscribe to it, then `next_fetch_at` is reset to now (within 60 s of jitter), and a `dead` or `gone` feed returns to `pending` with `error_count = 0` before the first fetch runs. The `it.todo` in `apps/worker/test/refresh-adversarial.test.ts` becomes a passing test.

---

### TID-014: Folders and subscription management

- **Agents:** UX, SE, QA, PM
- **Depends on:** TID-013
- **Spec:** FR-FO-1 to FR-FO-5, FR-SU-5, FR-SU-6, §8.4
- **Status:** Done (accepted 2026-11-17, ADR 0015). AC9 met by the end-of-MVP UX review (`docs/ux/reviews/mvp-review.md`). DEF-040 won't fix (ASCII-only case folding; AC2 reads as ASCII case).

**User story:** As the owner, I want to group feeds into folders and rename, move or remove them, so that I can browse by topic like I do in Inoreader.

**Acceptance criteria**

1. Given `/manage`, when I create a folder "Tech", then it appears in the manage list and the navigation drawer, sorted case-insensitively.
2. Given a folder "Tech" exists, when I create "tech", then `409 conflict` and the UI shows an inline error.
3. Given a name of 0 or 65 characters, then `400 validation_failed`.
4. Given a subscription, when I move it to "Tech", then it appears under Tech in the drawer and in Tech's folder view; when I move it to "No folder", then it appears at the top level.
5. Given I rename a subscription to "My Blog", then it shows "My Blog" everywhere; clearing the name restores the feed's title.
6. Given a folder with 5 subscriptions, when I delete it and confirm, then the folder is gone and all 5 subscriptions remain with `folderId = null`.
7. Given I unsubscribe from a feed and confirm, then the subscription and all my `user_entries` for that feed are deleted; if I was the last subscriber, the feed is parked (§7.1).
8. Given 200 folders, when I create another, then `422 limit_reached`.
9. Given 375 × 812 in both themes, the manage screen matches the UX spec *(UX review)*.

---

### TID-015: Feed health and "Refresh now"

- **Agents:** UX, SE, QA, PM
- **Depends on:** TID-014
- **Spec:** FR-FH-1, FR-FH-2, FR-RF-7

**User story:** As the owner, I want to see which feeds are broken and why, and refresh a feed on demand, so that I can fix or drop dead sources.

**Acceptance criteria**

1. Given feeds in each state (`pending`, `ok`, `failing`, `dead`, `gone`), when I open `/manage`, then each shows its state, last successful fetch (relative time) and, for failures, a plain-language message mapped from `last_error_code` (mapping table in UX copy).
2. Given a failing, dead or gone feed, then the navigation drawer shows a warning marker with an accessible label.
3. Given I tap "Refresh now", then `POST /api/subscriptions/:id/refresh` fetches it immediately and the UI updates its state and counts.
4. Given I tap "Refresh now" again within 5 minutes, then `429 rate_limited` and the button shows when it'll be available.
5. *(Added 2026-11-17, §10.6 rule 8, FR-FH-1.)* Given each `last_error_code`, then Manage and the `refresh` response show only the message from the fixed table (HTTP errors as "The server returned {status} {reason}" with the reason from our own table, never upstream `statusText`). A test asserts that every code in the set has a message and that unknown codes fall back to "Something went wrong fetching this feed".
6. *(Added 2026-11-17, ADR 0013 decision 6.)* Given the engineer's draft table in `packages/shared/src/feed-errors.ts`, then UX reviews every message, including `http_304` (today "The server returned 304 Not Modified", which reads like success) and the `new_item_cap` warning from TID-046, and the shipped table matches the UX copy doc exactly (a unit test compares them). `feedErrorMessage` returns the fallback message, not null, for an unknown code.
7. *(Added 2026-11-17, ADR 0015, MVP UX review item 6.)* Given feeds in `failing`, `dead` or `gone` and others `ok` or `pending`, when I open `/manage`, then the problem feeds are listed first (alphabetical within each group), and the Import screen's "See which" link lands on that list.

---

### TID-016: Import subscriptions from OPML

- **Agents:** UX, SE, QA, PM
- **Depends on:** TID-014
- **Spec:** FR-OP-1 to FR-OP-4, §8.7
- **Status:** Done (accepted 2026-11-17, ADR 0015). The preview counts only what the server will save. Carried over: folders refused by the 200-folder limit are reported in TID-050 (R2).

**User story:** As someone leaving Inoreader, I want to import my OPML export with folders intact, so that I can switch in one sitting.

**Acceptance criteria**

1. Given the 250-feed Inoreader fixture, when I pick it on `/manage/import`, then the preview shows feed and folder counts, how many are already subscribed, how many are invalid, and how many feeds appeared in more than one folder, before anything is sent.
2. Given I confirm, then the SPA sends ≤ 100 feeds per `POST /api/import/opml` and, when done, all valid feeds are subscribed in folders matching the top-level OPML folders (nested folders flattened; first folder wins for duplicates).
3. Given the import completes, then no feed was fetched during the import requests (integration test: injected `fetch` not called) and every new feed has `next_fetch_at` within the next `ceil(n / 20)` minutes, except feeds deferred by AC9.
4. Given import progress, then the screen shows "Fetched X of N feeds" updating every 5 s until all new feeds have left `pending` (or the user navigates away).
5. Given I import the same file again, then `created = 0`, no folders are duplicated, and `existing` equals the number of feeds.
6. Given an OPML file with an invalid URL and a private-address URL, then they're reported as `invalid_url` and `blocked_address` and the rest import.
7. Given a malformed (non-XML) file, then the UI shows an error and sends nothing.
8. *(Corrected 2026-11-17, DEF-015, ADR 0013.)* Given the import's write cost, then a 250-feed import (every fixture feed serving 50 items) followed by first fetches writes ≤ 55,000 rows in total (53,000 before the TID-021 `ue_entry` index), about 220 per feed (integration test with fixtures summing `rows_written`; the test prints the actual total).
9. *(Added 2026-11-17, ADR 0013 decision 5.)* Given 250 new feeds already have a first fetch scheduled from imports in the current UTC day, when another import creates more new feeds, then those are scheduled from 00:05 UTC the next day (staggered at 20 a minute), the response's `deferred` counts them (spec §8.7), and the import screen says how many feeds will start fetching tomorrow (UX copy). Given a 300-feed import, then 250 are scheduled today and `deferred = 50`.

---

### TID-017: Export subscriptions as OPML

- **Agents:** SE, QA, PM
- **Depends on:** TID-014
- **Spec:** FR-OP-5, §8.7

**User story:** As the owner, I want to export my subscriptions, so that I'm never locked in to Tidings either.

**Acceptance criteria**

1. Given subscriptions in folders and without folders, when I call `GET /api/export/opml`, then I get a valid OPML 2.0 document (`text/x-opml`, attachment filename `tidings-YYYY-MM-DD.opml`) with one `<outline>` per folder containing its feeds, and unfiled feeds at the top level, each with `type="rss"`, `text`, `title`, `xmlUrl` and `htmlUrl` when known.
2. Given titles containing `&`, `<` and quotes, then they're correctly escaped.
3. Given the exported file, when re-imported into a fresh account via TID-016, then the same folders and subscriptions result (round-trip test).

---

### TID-018: Article lists, navigation and unread counts

- **Agents:** UX, SE, QA, PM
- **Depends on:** TID-013
- **Spec:** FR-RD-1 to FR-RD-6, FR-RD-10 to FR-RD-12, §8.5, §8.6, NFR-1, NFR-7
- **Status:** Done with conditions (accepted 2026-11-17, ADR 0015). AC5's folder-view bullet is not met (DEF-050, open); it moves to TID-049 (R2). Every other AC passes.

**User story:** As the owner, I want to browse all my articles, a folder or a single feed, newest first with unread counts, so that I can catch up quickly on my phone.

**Acceptance criteria**

1. Given seeded data, when I open `/all`, `/folders/:id` and `/feeds/:id`, then each shows the matching articles newest first, 50 per page, with feed title, title, relative time, summary and thumbnail when present. While the folder or feed name is loading, the header shows a skeleton bar, never the word "Folder" or "Feed".
2. Given "Unread only", then only unread articles appear; toggling to "All articles" shows read ones too, and the toggle's default comes from my settings.
3. Given I scroll to the end of a page, then the next page loads via `nextCursor`; given 3 new entries are inserted between page 1 and page 2, then page 2 contains no duplicates and skips nothing (integration test).
4. Given `GET /api/counts`, then totals per subscription, per folder (sum of its subscriptions) and overall match the number of unread `user_entries` (integration test), and `rows_read` ≤ unread rows + subscriptions + 10.
5. Given the list queries with `limit=50` (NFR-7, ADR 0008):
    - "All" and "Feed" views, unread and all: page 1 `rows_read` ≤ 102; continuation pages ≤ 102 + T (T = rows in the view sharing the cursor's `published_at`), including a seeded case where 60 entries share one `published_at` and the cursor lands inside that group;
    - folder view: `rows_read` ≤ M + 51 + S + 10 (M = matching rows in the folder at or below the cursor, S = subscriptions in the folder), for both unread and all states.
6. Given the drawer, then it shows All, folders (expandable) and unfiled feeds with unread counts, and zero-count items are dimmed.
7. Given a view with no subscriptions / no unread / a never-fetched feed / a failing feed, then the matching empty state from UX is shown.
8. Given `?view=feed&id=<another user's subscription>`, then `404 not_found`.
9. Given pull-to-refresh on a list, then the list and counts are refetched from the API and no feed fetch is triggered.
10. Given 375 × 812 in both themes, the lists match the UX spec and pass axe *(E2E + UX review)*.
11. Given I last viewed `/folders/:id` on this device, when I open `/`, then I'm redirected to that folder; given nothing is stored, the stored value is malformed, or that folder or feed no longer exists, then I'm redirected to `/all` (spec §11.1).
12. Given the app is online per `navigator.onLine`, when an API request fails with no response (network error), then the offline banner appears within 1 s; when the next API request succeeds or the `online` event fires, then it disappears (spec FR-PW-3; E2E with request interception).
13. Given unread-only mode, when I open an unread article and come back with Back, then its row is still in the list, shown as read; it disappears only after I leave the list and return, or pull to refresh (FR-RD-4).
14. *(Added 2026-11-17, §10.5, ADR 0009.)* Given an entry whose title is `Vec<T> & <b>x</b>` and whose summary is `<script>alert(1)</script><img src=x onerror=alert(2)>` (as stored text), when the list renders, then both show those exact characters as text, no element is created from them, and no dialog fires (E2E).

---

### TID-019: Article view and read state

- **Agents:** UX, SE, QA, PM
- **Depends on:** TID-018
- **Spec:** FR-RD-7, FR-RD-8, §10.5, NFR-5
- **Status:** Done (accepted 2026-11-17, ADR 0015). Next and Previous are disabled on a direct link (no list context; AC7 needs a list view). Carried over: Mark read or unread on list rows (FR-RD-8) is TID-048 (R2).

**User story:** As the owner, I want to read an article comfortably and have it marked as read, so that my unread list reflects what I've actually seen.

**Acceptance criteria**

1. Given I tap a list item, then the article view shows title, feed, author, date and the sanitised content, with "Open original" opening the entry URL in a new tab with `rel="noopener noreferrer"`.
2. Given "Mark as read when opened" is on, when I open an unread article, then it shows as read in the list and the counts drop by one within 100 ms (optimistic), and `PATCH /api/entries/:id {isRead:true}` is sent.
3. Given the API returns an error for that PATCH, then the UI rolls back the read state and counts and shows a toast.
4. Given I tap "Mark as unread", then it becomes unread again (list and counts).
5. Given the XSS payload corpus as `content_html` (script tags, `onerror`, `javascript:` links, `<iframe>`, `<svg onload>`, `<style>`, `<form>`, `srcdoc`, `<base>`, `<meta http-equiv>`), when rendered, then no script executes (E2E listens for dialogs/console errors and checks a global canary), forbidden elements are absent from the DOM, and iframes are replaced with an "Open embedded content" link.
6. Given content with relative links and images, then they're resolved against the entry URL; every image has `loading="lazy"` and `referrerpolicy="no-referrer"` and never overflows the viewport at 375 px.
7. Given I'm in a list view, when I tap "Next"/"Previous" in the article, then I move through that list's order (loading the next page if needed) using history `replace`; "Back" returns to the list at the same scroll position, after any number of Next/Previous taps (spec §11.1).
8. Given `dangerouslySetInnerHTML` appears anywhere except `ArticleContent`, then lint fails (from TID-001; regression check).
9. Given `GET /api/entries/:id` for another user's entry, then `404`.
10. Given `POST /api/entries/read-state` with 1,001 IDs, then `400 validation_failed`; with IDs including another user's, then only mine change.
11. *(Added 2026-11-17, §10.5.)* Given an entry whose title, author and summary contain literal `<script>` and `<img onerror>` text, when the article view renders, then they appear as text in the header and meta, and only `contentHtml` goes through `ArticleContent` (E2E with a dialog listener).

---

### TID-020: Mark all as read

- **Agents:** UX, SE, QA, PM
- **Depends on:** TID-018
- **Spec:** FR-RD-9, §8.5
- **Status:** Done (accepted 2026-11-17, ADR 0015). The confirm count is the view's cached unread count (approximate); the toast states the exact number. Carried over: backdated arrivals after `asOf` are TID-051 (R3).

**User story:** As the owner, I want to mark everything in a view as read in one tap, so that I can clear out a busy folder.

**Acceptance criteria**

1. Given a view loaded at `asOf = T`, when I mark all as read, then every unread entry in that view with `published_at ≤ T` becomes read, and entries in other views are unaffected.
2. Given an entry arrives in the view after `T`, then it stays unread.
3. Given more than 20 entries would be affected, then a confirm dialog states the number first; with 20 or fewer, no dialog.
4. Given ≤ 1,000 entries were affected, then an "Undo" toast appears for 5 s and undo restores exactly those entries to unread; with more than 1,000, no undo is offered.
5. Given a folder view, then only entries from subscriptions in that folder are affected.
6. Given 2,000 unread entries, when marked, then the request completes in one call and `rows_written` ≤ 2,000 × 3 (integration test).
7. *(Added 2026-11-17, from TID-006.)* Given I tap Undo and the undo request fails, then the toast reads exactly "Couldn't undo. Your change was kept.", the entries stay read, and the counts match the server (E2E with request interception).

---

### TID-021: Retention and maintenance job

- **Agents:** SE, QA, PM
- **Depends on:** TID-012
- **Spec:** FR-RF-6, §6.3 tombstones, §7.6
- **Status:** Ready (merge `tid-012-gate-closure` to `main` first)

**User story:** As the owner, I want old articles cleaned up automatically, so that the database stays within the free storage limit without me doing anything.

**Acceptance criteria**

1. Given read, unstarred `user_entries` older than 30 days and unread ones older than 90 days, when the hourly job runs (fixed clock), then they're deleted; newer ones and starred ones are kept.
2. Given an entry older than 30 days with no remaining `user_entries`, then its `content_html` and `summary` become NULL and `purged_at` is set; the row remains.
3. Given a purged entry still present in the feed XML, when the feed is refreshed, then it is not re-inserted and no new `user_entries` appear.
4. Given tombstones older than 180 days, then they're deleted.
5. Given 5,000 rows eligible, when the job runs once, then it deletes at most 500 per statement and 10 statements per run, and the remainder is handled on later runs.
6. Given expired sessions, expired `webauthn_challenges` of every purpose (including orphaned setup and login challenges that were never verified) and stale rate-limit windows, then they're deleted, and unexpired ones are kept (fixed clock, one test per table) (ADR 0011).
7. Given a parked feed with no subscriptions whose `last_attempt_at` is older than 7 days, then it and its entries are deleted (in chunks).
8. Given the 03:17 UTC run, then a structured log line records DB size and the previous day's counts.

---

### TID-022: Settings: theme, reading and account

- **Agents:** UX, SE, QA, PM
- **Depends on:** TID-008, TID-009
- **Spec:** FR-ST-1 to FR-ST-4, FR-AU-5 to FR-AU-7, §8.3

**User story:** As the owner, I want to choose my theme and reading preferences and manage my passkeys and recovery codes, so that the app works the way I like and I stay in control of access.

**Acceptance criteria**

1. Given I pick Light, Dark or System, then the theme changes immediately, `PATCH /api/me` stores it, `localStorage['tidings.theme']` is updated, and a fresh load on another device (new browser context with the same account) uses it.
2. Given I change "Unread only by default", "Mark as read when opened" or text size, then the change persists across reloads and takes effect in lists and the article view. Text size is mirrored to `localStorage['tidings.textSize']` and `<html data-text-size>` is correct before first paint on reload (E2E checks the attribute at `DOMContentLoaded`).
3. Given the passkeys section, then I can add a passkey (virtual authenticator), rename it, and remove one; removing the last one returns `409 last_passkey` and the UI explains why.
4. Given my session's `authenticated_at` is older than 15 minutes, when I regenerate recovery codes, then the API returns `403 reauth_required`, the UI runs a passkey sign-in, then retries and shows 10 new codes; the old codes no longer work.
5. Given I tap "Sign out everywhere", then all my sessions are deleted and every browser context gets `401` on the next request.
6. Given the data section, then "Import OPML" opens `/manage/import` and "Export OPML" downloads the file.
7. Given 375 × 812 in both themes, the screen passes axe and matches the UX spec *(E2E + UX review)*.

---

### TID-023: Persisted client cache and installable PWA shell

- **Agents:** UX, SE, QA, PM
- **Depends on:** TID-018, TID-019
- **Spec:** FR-PW-1 to FR-PW-3, NFR-1, NFR-3

**Scope note (2026-11-16):** UX designs the app icon set and the wordmark treatment in `docs/ux/` before SE builds: 192 and 512 px, a maskable 512 px with safe zone, 180 px `apple-touch-icon`, an SVG favicon, all legible on light and dark home screens.

**User story:** As the owner, I want the app to open instantly from my home screen showing what I last saw, so that it feels like a native reader.

**Acceptance criteria**

1. Given I've used the app, when I reload with the network throttled to Slow 4G and 4× CPU slowdown, then the last view's list renders from IndexedDB within 1.0 s of navigation start (median of 5, NFR-1), then revalidates.
2. Given the network is offline, when I launch the app, then the shell and cached lists, counts and up to 50 recently opened articles render, an "Offline" indicator shows, and a mutation shows an error toast.
3. Given a new app version is deployed, then the persisted cache is discarded (buster = app version) and the service worker updates on next launch.
4. Given the manifest, then Lighthouse's installability check passes and icons from UX exist for 192 and 512 px, a maskable icon, a 180 px `apple-touch-icon` and an SVG favicon. The manifest's single `theme_color`/`background_color` use the light surface values, and the `<meta name="theme-color">` matches the resolved theme (light and dark E2E). Known limitation, accepted 2026-11-16: an Android dark-mode launch splash may briefly show light.
5. Given the production build, then initial JS ≤ 170 KB gzipped and CSS ≤ 30 KB gzipped (CI size check, NFR-3).
6. Given an iPhone with iOS 17+, when I "Add to Home Screen" and open it, then it launches standalone and I stay signed in *(manual, PM sign-off)*.
7. *(Added 2026-11-17, ADR 0010.)* Given a persisted cache written for user A, when user B signs in on the same browser, then A's cache is discarded before anything paints and no A data is visible at any point (E2E with two seeded users). Given a `401`, then the cache is kept. Given an explicit Sign out, then it is cleared.

---

### TID-024: Production deployment, runbook and budget check

- **Agents:** SE, QA, PM
- **Depends on:** all other MVP stories. TID-039 is no longer a gate (ADR 0014).
- **MVP scope (ADR 0014):** AC1, AC2, AC5 and AC8 only. AC3, AC4, AC6 and AC7 move to TID-047 (post-launch check, R2).
- **Spec:** §9, §14.3, §10.1 break-glass, Q2
- **Status:** Ready. Every other MVP story is Done (ADR 0015). Needs the owner's approval and Cloudflare setup before any deploy.

**User story:** As the owner, I want Tidings deployed on my Cloudflare account with automatic deploys and a runbook, so that I can rely on it daily and fix it if something goes wrong.

**Acceptance criteria**

1. Given a push to `main` with CI green, then the workflow applies remote D1 migrations and deploys the Worker; a failed migration stops the deploy.
2. Given the README, then it documents: first-time setup (create D1, set `SETUP_TOKEN`, choose the hostname per Q2, custom domain route), local dev, where to see Workers/D1 usage, the break-glass passkey recovery procedure, and how to roll back a deploy.
3. Given production with the owner's real OPML imported, after 48 hours, then the PM records actual daily requests, D1 rows read/written, storage, refresh CPU p95/p99 and `exceededCpu` counts in spec §9 ("Measured" column) and they're within 70% of each free limit *(manual, PM)*.
4. Given production, then `exceededCpu` outcomes are < 1% of refresh invocations, and any feed affected shows `cpu_limit` or `too_large` in Manage *(manual check of logs)*.
5. Given the production origin, then the response headers match spec §10.4 including HSTS (custom domain) *(automated header check script run against production)*.
6. Given 10 cold sign-ins in production (each after a deploy or idle period), then auth-route CPU is recorded; if any shows `exceededCpu`, or 2 or more exceed 10 ms, a follow-up story moves WebAuthn verification behind `ctx.exports` (ADR 0002) *(manual, PM)*.
7. *(Added 2026-11-17.)* Given a deployed fixture served with `Content-Encoding: gzip` that is 200 KB compressed and 1.5 MiB decoded, then the refresh records `too_large`; given one that is 900 KB decoded, then it parses. This confirms the cap applies to decoded bytes in real workerd (spec §7.3 step 4) *(manual check, results in ADR 0006)*.
8. *(Added 2026-11-17, ADR 0011.)* Given the README runbook, then it explains how to clear setup and recover lockouts (the `wrangler d1 execute` command that deletes the relevant `rate_limits` rows) and warns that this resets the protection *(PM review)*.

**Notes**
- Cloudflare's per-account `workers.dev` TLS certificate can take about 10 minutes to provision after the first deploy. Allow for it before the first smoke check, and don't treat early TLS errors as a failed deploy.
- The TID-003 spike Worker `tidings-spike-fanout` was deleted on 2026-11-16 after AC3 was read. Check the account's Workers list holds no `tidings-spike-*` scripts before the production deploy.

**MVP exit criteria:** every MVP story Done; full suite green; one UX review of all MVP screens at 375 px in both themes; the owner can sign in, import their OPML and read on their phone. Budget measurement and "cancel Inoreader" confirmation move to R2 (TID-047).

---

### TID-036: SSRF guard hardening (TID-010 follow-up)

- **Agents:** SE, QA, PM
- **Depends on:** TID-010
- **Status:** Done (built and deployed 2026-11-28; unit and workerd tests cover every AC, accepted by the orchestrator under the lighter workflow)
- **Spec:** §10.6 rules 3 and the `ALLOW_FETCH_HOSTS` paragraph

**User story:** As the owner, I want the fetcher to refuse every reserved or non-public destination, not just the common ones, so that misconfiguration or odd DNS can't turn it into a probe.

**Acceptance criteria**

1. Given hosts `printer.lan`, `nas.localdomain`, `wiki.corp`, `hr.intranet`, `a.test`, `a.invalid`, `a.example`, `router.home` and `x.private` (any case, with or without a trailing dot), when `safeFetch` is called, then `blocked_address` without calling `fetch`.
2. Given IPv6 literals in `2001::/23` (for example `[2001:2::1]`, `[2001:20::1]`, `[2001:1ff::1]`) and `3fff::/20` (`[3fff::1]`, `[3fff:fff::1]`), then `blocked_address`; `[2001:4860:4860::8888]` is allowed. A table-driven test lists every range from the IANA IPv4 and IPv6 Special-Purpose Address Registries that isn't globally reachable (checked against iana.org on the build date, which is recorded in the test file), with one address inside and one just outside each range.
3. Given `ALLOW_FETCH_HOSTS` is present but empty or whitespace and `APP_ORIGIN` isn't local, then the guard refuses with `500 config_error` (it is no longer treated as unset).
4. Given `APP_ORIGIN` values `http://localhost:8787/x`, `http://localhost:8787/?a`, `http://localhost:8787/#f` and `https://localhost:8787`, then `isLocalDevOrigin` is false. `http://localhost:8787` and `http://localhost:8787/` are true.

**Out of scope:** DNS resolution checks (residual risk R5).

**Engineer's notes (2026-11-28)**

- Code: `packages/shared/src/address.ts` (`BLOCKED_SUFFIXES`, `isBlockedIPv4`, `isBlockedIPv6`) and `apps/worker/src/fetch/config.ts` (`isLocalDevOrigin` is now an exact match on the raw string; `ALLOW_FETCH_HOSTS` present but blank is a `FetchConfigError`). Spec §10.6 already described all of this, so no spec change was needed.
- **AC2 registry check.** Both IANA CSVs were fetched on 2026-11-28 (last modified 2026-10-13); the date is recorded in `apps/worker/src/fetch/address.test.ts`. Beyond the ranges named in the AC, the only gap was `192.88.99.2/32` (6a44-relay anycast), now blocked. The rest of the table already passed. `192.88.99.0/24` (deprecated 6to4 relay anycast) has a blank "Globally Reachable" cell in the registry and is left allowed.
- **Where the code is stricter or looser than "every non-globally-reachable range":** `::ffff:0:0/96` is judged by its embedded IPv4 address (spec rule 3), so `::ffff:8.8.8.8` stays allowed although the registry marks the block not globally reachable; `64:ff9b::/96` (NAT64, globally reachable in the registry) stays blocked wholesale because only 2000::/3 is accepted, which is stricter than "judged by embedded IPv4"; the whole of `2001::/23` and `192.0.0.0/24` are refused including their globally reachable sub-ranges (as the AC says).
- **AC4 went further than the examples.** Matching is on the raw string, so an empty `?` or `#` (`http://localhost:8787?`, `http://localhost:8787/#`) is also refused; `URL` would have hidden them.
- **Fixture changes (the new `.test` and `.example` rules refuse hosts that tests used as stand-ins for public sites):** `e2e/fixtures/opml/generate-opml.ts` and the regenerated `inoreader-export.opml` now use `*.example.org` instead of `*.example.test`; two worker tests use `cdn.nbcnews.com` and `xn--bcher-kva.de` instead of `*.example` hosts.


---

### TID-037: Design-token drift and contrast check in CI (TID-006 follow-up)

- **Agents:** SE, UX, PM
- **Depends on:** TID-006
- **Status:** Done (2026-11-28; runs in `npm test` and CI; accepted by the orchestrator. Manifest colours added to the check with the R3 fixes)

**User story:** As the owner, I want contrast to stay readable in both themes as the design evolves, so that night reading never regresses.

**Acceptance criteria**

1. Given the shipped token CSS in `apps/web`, when `npm test` runs, then a test asserts that every `--c-*` token in both themes equals the value documented in `docs/ux/DESIGN_SYSTEM.md`, and fails with the token name on any mismatch.
2. Given the same run, then the pair list from `docs/ux/check-contrast.mjs` is evaluated against the **shipped** CSS values and every pair meets its WCAG 2.2 AA threshold (4.5:1 body, 3:1 large text and UI).
3. Given a deliberately lowered token in a test fixture, then both checks fail (mutation check, recorded in the PR).

**Engineer's notes (2026-11-28)**

- Test: `lint-tests/design-tokens.test.ts` (root Vitest project, so `npm test` and CI run it). It imports `parseTokens`, `pairs` and `evaluatePairs` from `docs/ux/check-contrast.mjs`, which now exports them and only runs its CLI when executed directly (`node docs/ux/check-contrast.mjs` and `--write` behave as before; the CLI also accepts `apps/web/src/index.css`).
- **Current tokens.** All 74 pair checks pass on the shipped CSS and every `--c-*` token (including `--c-glass` and the `rgb()` scrim) equals the documented value, so no colour was changed. Nothing to report as failing.
- **AC drift beyond `--c-*`:** the test also asserts that `BAR` in `apps/web/public/theme-init.js` and the `theme-color` in `apps/web/index.html` equal `--c-bg` (`#f6f5f1` / `#131417`). `DESIGN_SYSTEM.md` section 9 still documented the old `--c-surface` values (`#ffffff` / `#1b1c20`); I updated those lines to the owner-approved canvas values (no colour change in the app) and the test covers the doc too.
- **AC3 mutation check.** Lowering `--c-text-muted` (light) in the real `index.css` to `#a09b90` failed both checks, naming it: `--c-text-muted (light): shipped #a09b90, documented #5b574f` and `text-muted on bg (light): 2.54:1, needs 4.5:1` (plus four more pairs). File reverted. The suite also holds fixture mutations (light and dark tokens, an rgb() token, doc-side change, missing and extra tokens, a non-hex pair token, an edited status-bar colour), so the check is covered in CI, not only once by hand.
- **Not covered (for the PM and UX):** `public/manifest.webmanifest` has `theme_color` and `background_color` both `#ffffff`; section 9.4 of the design system says `#ffffff` and `#f6f5f1`. Not asserted because it is not a `--c-*` token and the PWA splash may be deliberate (TID-057). The pair list has no pair for text on the glass header (`--c-glass` over the page); it is the canvas colour at 75% alpha, so it behaves like `text` on `bg`, which is audited.

---

### TID-038: E2E harness stability: host sleep and shared local state (time-box: 1 day)

- **Agents:** QA (owner), SE if a config change touches app code, PM
- **Depends on:** TID-005
- **Status:** Built (2026-11-28, `tid-038-e2e-stability`; AC5's unattended macOS runs are the owner's to record, see Build notes)

**User story:** As the team, I want the E2E suite to finish quickly and fail only on real defects, so that its results can be trusted at acceptance time.

**Context:** The "Playwright stalls" were the Mac going to sleep mid-run (DEF-019). Each stall matched a `pmset -g log` sleep to the second, every process was idle and healthy during it, and the test in flight failed because the wall clock jumped past its timeout. The same tests passed 16 of 16 under `caffeinate -ims`. Separately, the TID-007 setup tests intermittently get `409` instead of `201` when several vitest processes run at once, which points to local state (D1 or `.wrangler` persistence) shared between processes.

**Acceptance criteria**

1. Given macOS, when I run `npm run test:e2e:full`, then the full E2E suite runs under `caffeinate -ims` (on other platforms the script runs the suite directly), and `docs/testing/TEST_STRATEGY.md` says to use it for every full local run.
2. Given a run in which the time between two consecutive test events exceeds the per-test timeout by more than 30 s, then the run summary prints a "host slept or stalled: N s gap before <test>" note naming the test. A unit test of the detector feeds it synthetic timestamps; a deliberate `sleep`-style gap proves it end to end once, then is removed or skipped with a reason.
3. Given `e2e/playwright.config.ts`, then it sets an explicit global timeout, per-test timeout, action and navigation timeouts, and a browser launch timeout, and a test that fails from a fixture or teardown error doesn't stop the remaining tests (shown once with a deliberate failure, then removed or skipped with a reason).
4. Given 3 vitest processes for `@tidings/worker` started at the same time, then all pass with no `409` in the setup tests, or the tester documents the shared state that causes it and the SE isolates it (for example, a per-process persistence directory or database name). Proven by a script that runs 3 in parallel 5 times.
5. Given 3 consecutive full E2E runs via `npm run test:e2e:full` on an unattended machine, then the tester records pass counts, wall time and any gap notes in `TEST_STRATEGY.md`. The target is zero failures not caused by a product defect.
6. Given CI, then E2E retries stay at the current setting or lower, so flakiness isn't hidden, and any retry that passes is reported as flaky in the run summary.

7. *(Added 2026-11-17, ADR 0015.)* Given DEF-090 (the toast-offset test at 200% text and the offline-banner check in the shell console test, each failing about once per full run under load), then each is fixed by waiting on the app state it checks (the bottom-bar observer has settled; the app has seen the `offline` event), not by a longer timeout, and the 3 runs in AC5 show neither failing.

**Out of scope:** per-worker databases for parallel E2E (a later story if run time demands it); retrying tests locally after a clock jump (the gap note is enough).

**Build notes (2026-11-28, tester, `tid-038-e2e-stability`):** AC1 to AC4, AC6 and AC7 are met; traceability is in `docs/testing/TEST_STRATEGY.md`. **AC5 is not done:** the three unattended full runs on a Mac are the owner's to record (this container is Linux, and a full run is about 40 minutes). AC4's `409` did not reproduce in 15 parallel runs, so nothing was isolated; the likelier source is two E2E runs sharing a port and `e2e/.wrangler-state` (DEF-115). Two more flakes found and fixed on the way: DEF-114 (drawer tap-target test measured mid-slide) and DEF-115 (Worker test files failing to start under load). DEF-019 and DEF-090 are fixed in the harness; no application code changed.

---

### TID-047: Post-launch budget and CPU check

- **Agents:** PM (owner), QA
- **Depends on:** TID-024
- **Release:** R2
- **Status:** Done in part (2026-11-28). AC3 and AC4 measured over 8 days of real use and recorded in spec §9.9: every budget under 70% except Workers AI on the two topic-tagging catch-up days (by design, capped under the free 10,000), and no `exceededCpu` outcomes, so TID-039 is not needed. AC6 (10 cold sign-ins) waits on the owner; AC7 (gzip cap in real workerd) needs a hosted fixture.

**User story:** As the owner, I want to confirm that real use fits the free tier, so that I can cancel Inoreader with confidence.

**Acceptance criteria:** TID-024 AC3, AC4, AC6 and AC7 as written, run against production after 48 hours of real use with the owner's OPML imported. If `exceededCpu` is 1% of refresh invocations or more, or any budget is above 70% of its free limit, the PM schedules TID-039 or applies ADR 0006's ladder before R3.

---

### TID-048: Mark read or unread from a list row (FR-RD-8)

- **Agents:** UX, SE, QA
- **Depends on:** TID-019
- **Release:** R2
- **Spec:** FR-RD-8, §8.5 (`PATCH /api/entries/:id`)
- **Status:** Ready (carried over from TID-019, ADR 0015)

**User story:** As the owner, I want to mark an article read or unread from the list without opening it, so that I can skip or keep articles quickly, as I do in Inoreader.

**Acceptance criteria**

1. Given a list row, then it offers "Mark as read" (unread row) or "Mark as unread" (read row) through a control that UX specifies, at least 44 x 44 px at 375 px, with an accessible name that includes the article title.
2. Given I use it, then the row's read styling and the counts change within 100 ms (optimistic) and one `PATCH /api/entries/:id` is sent; on an API error both roll back and a toast shows (same copy as TID-019 AC3).
3. Given unread-only mode, when I mark a row read, then it stays in the list, shown as read, until I leave and return or pull to refresh (same rule as TID-018 AC13).
4. Given 375 px in both themes and 200% text, then the row layout has no horizontal overflow and axe is clean *(E2E + UX review)*.

**Out of scope:** swipe gestures (M2, TID-027 family); multi-select.

---

### TID-049: Folder view read cost (DEF-050)

- **Agents:** SE, QA
- **Depends on:** TID-018
- **Release:** R2
- **Spec:** NFR-7, §8.5, ADR 0008
- **Status:** Built (owner approved option a). Bound restated as M + 3 × (limit + 1) + S + 20 (the +10 left 4 rows short on two seed cases), see ADR 0008 amendment. Awaiting QA.

**User story:** As the owner, I want folder views to cost a predictable number of D1 reads, so that the read budget stays safe as my folders grow.

**Acceptance criteria**

1. Given the folder view query, then it selects the page's keys from `ue_unread_feed` / `ue_feed` for the folder's feeds first, then joins `user_entries` and `entries` for those keys only. No migration.
2. Given the seeded folders in DEF-050 (unread and all, page 1 and a continuation page), then `rows_read` ≤ M + 3 × (limit + 1) + S + 10 (+ T on continuation pages; the tester's proposed restatement of M + 2 × (limit + 1) + S + 10 + 51), and is lower than today's 303 for the sparse seed-folder-3. The DEF-050 `it.fails` becomes a passing test against the restated bound.
3. Given the TID-018 AC3 duplicate-and-skip test and the AC5 tie test with 60 rows sharing one `published_at`, then both still pass for the folder view.
4. Given the change, then NFR-7 in the spec and ADR 0008 state the new folder bound, and the integration test prints the measured `rows_read` for each seeded case.

**Out of scope:** the denormalised folder index (ADR 0008 option 1); it needs a migration and extra writes.

---

### TID-050: Tell me which OPML folders weren't created

- **Agents:** UX, SE, QA
- **Depends on:** TID-016
- **Release:** R2
- **Spec:** §8.7, FR-OP-2
- **Status:** Ready (carried over from TID-016, ADR 0015)

**User story:** As someone importing a large OPML file, I want to know when a folder couldn't be created, so that I'm not surprised to find its feeds unfiled.

**Acceptance criteria**

1. Given I have 199 folders and import a file with 3 new folders, then 1 folder is created, the feeds in the other 2 are subscribed with no folder, and the `POST /api/import/opml` response lists the 2 folder names in a new `unfiledFolders: string[]` field (spec §8.7 updated).
2. Given that response, then the import result screen says how many folders couldn't be created and that their feeds are unfiled, with UX copy, and names up to 5 of them.
3. Given an import under the limit, then `unfiledFolders` is an empty array and no message shows.

---

### TID-051: Mark all as read skips late arrivals with old dates

- **Agents:** SE, QA
- **Depends on:** TID-020
- **Release:** R3
- **Spec:** FR-RD-9, §8.5
- **Status:** Ready (carried over from TID-020, ADR 0015)

**User story:** As the owner, I want articles that arrive after I loaded a list to stay unread when I mark all as read, even if the publisher backdated them, so that I never lose an article I haven't seen.

**Acceptance criteria**

1. Given a list loaded at `asOf = T`, when an entry with `published_at` before T is linked to me after T, and I then mark all as read, then that entry stays unread. Everything TID-020 AC1 to AC7 covers still passes.
2. Given the fix, then `rows_written` per refresh is unchanged from TID-046 AC4's measurements, and mark-all-read's `rows_written` stays ≤ 3 per affected entry.
3. Given the implementation, then the engineer records the choice in an ADR: an entry-ID watermark (no migration; only if `entries.id` is proven never to reuse a value at or below the watermark, for example via `AUTOINCREMENT`) or an `added_at` column on `user_entries` (a numbered migration, no new index unless the query plan needs one).

**Out of scope:** the 10 existing entries linked when subscribing to a feed another user already has (TID-013 AC4) count as arrivals only if the chosen watermark naturally covers them.

---

### TID-052: Focus the screen title on first load of a deep link

- **Agents:** SE, UX
- **Depends on:** TID-016
- **Release:** R3
- **Status:** Done (deployed 2026-11-28; MVP UX review item 7, ADR 0015; first-load focus limited to sub-pages so the skip link stays the first Tab stop on lists; accepted by the orchestrator)

**User story:** As a keyboard or screen-reader user, I want a page I open directly to start at its title, so that I hear where I am first.

**Acceptance criteria**

1. Given I load `/manage/import` or `/manage/add` directly, then focus is on the shell `h1`, not the in-page `h2`, and no focus ring shows for a pointer load.
2. Given I move between import steps, then focus still moves to the step heading as now (unit test for both cases).

**Engineer's notes (2026-11-28)**

- Code: `apps/web/src/shell/AppShell.tsx` (the first-load focus effect also runs when `route.kind === 'sub'`) and `apps/web/src/manage/ImportOpml.tsx` (the step-heading focus skips the first render, comparing with the previous step so StrictMode's second effect run does not count). Tests: `ImportOpml.test.tsx`, `AddFeed.test.tsx`, and `e2e/specs/tid-052-deep-link-focus.spec.ts` (real browser, checks the outline of the focused h1 and that `data-input` is not `keyboard`).
- **The AC was stale in one way.** It says focus is "on the shell `h1`, not the in-page `h2`", which assumed the shell already focused its title on load. It did not: the shell only focused it after a route change or a sign-in redirect, so a deep link left focus on the page (the Import `h2`) or nowhere (Add). The shell now focuses its `h1` on first load of a sub-page. The "no ring for a pointer load" part was already met by TID-069 (headings never show a ring, and rings need `data-input="keyboard"`); the e2e spec asserts it.
- **Scope choice for the PM.** The rule is for sub-pages only (`/manage/add`, `/manage/import`, `/settings/topics`, the routes with a Back button), not for lists. Focusing the title on every first load would move the skip link out of the first Tab stop on load, which design system section 10 and the shell e2e (`tid-006` desktop "skip link reaches main") rely on. Recorded in `docs/ux/FLOWS.md` 1.7. Say if you want lists included.
- Verified without the fix: the two direct-load unit tests, the new standalone `ImportOpml` test and all three e2e tests fail; with it they pass.

---

### TID-039: Deployed CPU gate (TID-012 AC13)

- **Agents:** SE (runs it), QA (checks the analysis), PM (reads the table)
- **Depends on:** TID-012
- **Status:** Blocked until the user approves the throwaway deployment and provides an Analytics token (spec Q12). Must be Done before TID-024.
- **Spec:** §7.3 CPU budget, §9.7, ADR 0006, ADR 0013; runbook in TID-012's engineer's notes (on `tid-012-gate-closure`)

**User story:** As the owner, I want proof on the real Free plan that refreshing a typical feed stays within its CPU limit, so that I don't deploy a reader that silently drops feeds.

**Acceptance criteria**

1. *(Before the run, DEF-016 residuals.)* Given a run file, then `analyze.ts` takes each scenario's ceiling from the current plan by scenario ID, not from the run file (a run file with a looser ceiling still fails against the plan's); a run file without `runs` and `warnings` fields is refused; and a measured window where Analytics saw more than 102% of the calls made gives NEEDS PM. Each has a unit test in `bench-gate.test.ts`.
2. Given the benchmark deployment described in TID-012 AC13 (throwaway Worker names, fixtures served from a throwaway origin, 3 new items per `changed` call, ≥ 200 calls per scenario), when `analyze.ts` runs, then it prints "Overall: PASS": for `rss-small`, `rss-typical`, `atom-typical` and `rdf-typical` every invocation `success` and p95 ≤ 8 ms; for the four unchanged and two `too_large` scenarios every invocation `success` and p95 ≤ 2 ms. NEEDS PM goes to the PM for a ruling; FAIL stops the story and the PM applies ADR 0006's ladder *(manual deployment, PM reviews)*.
3. Given one extra run of `--new-items 50 --only changed:rss-typical --runs 50` (on a different UTC day from AC2's run if together they would exceed 50,000 rows written), then its p50, p95, p99 and status counts are recorded. Any non-success invocation goes to the PM *(manual)*.
4. Given the runs are finished, then the results table (both runs, plus the recorded p50, p99, p99.9, cold and 1 MiB and 2 MiB body-read figures) is in ADR 0006 under "Results (TID-012)", and the account's Workers and D1 lists show no `tidings-bench*` resources *(PM checks)*.

**Out of scope:** raising `MAX_BODY_BYTES` (a PM decision after the results).

---

### TID-046: GUID churn guard and per-feed daily cap (DEF-013)

- **Agents:** SE, QA, PM (UX copy for the warning lands in TID-015 AC6)
- **Depends on:** TID-012
- **Status:** Done (accepted 2026-11-17, ADR 0015). DEF-020 fixed: the first unchanged refresh of a new UTC day clears the warning.
- **Spec:** §6.3 "GUID churn guard", §6.5 planned migration, §8.2 `health.warning`, §9.8, ADR 0013 decision 2

**User story:** As the owner, I want a feed that reissues its article IDs on every fetch to show each article once, so that one badly built feed can't bury my reading list or use up the free plan.

**Acceptance criteria**

1. Given a feed serving the same 50 items (same links and titles) with new GUIDs on every fetch, when it is refreshed 10 times after its first fetch, then no new `entries` or `user_entries` are created after the first fetch, and each of those refreshes writes exactly 1 row (the feed `UPDATE`).
2. Given a feed whose 50 items all link to the same URL (for example the homepage) and have new GUIDs and new titles, when 3 new items appear, then exactly those 3 are inserted (the shared secondary key is ignored). Given 3 items with new GUIDs whose link and title match an item from the previous fetch, then they're treated as known.
3. Given a feed whose GUIDs, links and titles all change every fetch, then it gets at most 200 new entries per UTC day; once the cap is reached, further items aren't stored, `warning_code = 'new_item_cap'`, and the subscription's `health.warning` is the fixed message. On the first refresh in a new UTC day that stays under the cap, the warning clears. A fixed-clock test crosses midnight UTC.
4. Given normal feeds (the TID-012 fixtures with 3 new items in 50), then rows written and rows read per refresh are unchanged from TID-012's measurements (40 written and 121 read for 2 subscribers; a test asserts both). The guard adds no D1 statement to the refresh.
5. Given migration `0003_feed_churn_guard.sql`, then it adds only the columns in spec §6.5, with no index, and applies cleanly to a database at migration 0002.
6. Given a first fetch (`last_success_at IS NULL`), then the guard doesn't drop items (there is no previous fetch to compare against), and the 200 cap counts its inserted entries.

**Out of scope:** detecting churn across non-consecutive fetches; merging entries already duplicated before this ships; a UI to override the cap.

---

## M2: Comfort (to be refined before scheduling)

### TID-025: Star articles and "Saved" view
- **Agents:** UX, SE, QA, PM. **Depends on:** M1.
- **User story:** As the owner, I want to save articles for later, so that I can come back to them after they'd normally be cleaned up.
- **AC:** (1) Given an article, when I tap Star, then `isStarred = true` and it appears in a "Saved" view sorted by star time. (2) Given a starred article older than 90 days, when maintenance runs, then it is kept with its content. (3) Given the new starred index, then the write budget in §9.4 is updated before release.

### TID-026: Mark as read on scroll
- **User story:** As the owner, I want articles I scroll past in a list to be marked read, so that I can skim headlines fast.
- **AC:** (1) Given the setting is on, when an item scrolls fully above the viewport, then it's marked read in a batched `read-state` call at most every 2 s. (2) Given the setting is off (default), nothing changes. **Agents:** UX, SE, QA. **Depends on:** TID-019.

### TID-027: Swipe between articles
- **User story:** As a one-handed phone reader, I want to swipe left/right to the next/previous article.
- **AC:** Given the article view on touch devices, when I swipe horizontally > 30% width, then the next/previous article opens; `prefers-reduced-motion` disables the animation. **Depends on:** TID-019.

### TID-028: Oldest-first sort and "mark older than" read
- **AC:** (1) Given "Oldest first", then lists sort ascending with a correct cursor. (2) Given "Mark older than 1 day / 1 week as read", then only matching entries in the view change. Needs new ascending query plans checked against NFR-7.

### TID-029: Adaptive refresh intervals
- **User story:** As the owner, I want quiet feeds checked less often, so that the app stays well within free limits as I add feeds.
- **AC:** (1) Given 10 consecutive fetches with no new items, then the interval doubles up to 4 h; any new item resets it to 5 min (TID-090, ADR 0027). (2) Given `<ttl>` or `sy:updatePeriod`, then the interval respects them within [15 min, 4 h]. (3) The measured lease writes drop and §9 is updated.

### TID-030: Feed favicons
- **AC:** Given a subscription with a site URL, then the drawer and list show its favicon loaded by the browser from the site (no Worker proxy), with a lettered fallback; CSP unchanged (`img-src https:`).

### TID-031: Desktop keyboard shortcuts
- **AC:** Given a desktop width, then `j/k` next/previous, `m` toggle read, `o` open original, `shift+a` mark all read, `?` shows help; shortcuts are disabled while typing in inputs.

### TID-032: Active sessions list
- **AC:** Given settings, then I see my sessions (device hint, sign-in method: passkey, recovery code, email link or setup; created, last seen) and can end any one except the current one. *(Method added 2026-11-17, ADR 0016.)*

### TID-033: Manual folder and feed ordering
- **AC:** Given the manage screen, when I reorder folders (drag or move up/down buttons), then the drawer order persists via `folders.position`.

### TID-034: Storage warning
- **AC:** Given DB size > 70% of 500 MB (from the daily maintenance metric), then Settings shows a warning with the size and a link to the retention docs.

### TID-035: Swipe to close the navigation drawer
- **User story:** As a one-handed phone reader, I want to swipe the open drawer away, so that I can close it without reaching for the Close button.
- **AC:** Given the drawer is open on a touch device, when I swipe it left past 40% of its width or flick it, then it closes and the history entry it pushed is popped; `prefers-reduced-motion` removes the follow-the-finger animation. No edge-swipe to open (it collides with iOS back). **Depends on:** TID-006. **Agents:** UX, SE, QA.

---

## M3: Later (refine before scheduling)

| ID | Title | User story (short) | First AC |
|---|---|---|---|
| TID-040 | Offline reading | As a commuter, I want my unread articles available offline. | Given I was online in the last 24 h, when offline, then the newest 200 unread articles' content is readable. |
| TID-041 | Spike: full-text search budget | Done 2026-11-30, folded into TID-080 | Measured in `docs/testing/search-2026-11-30/` and decided in ADR 0022 (FTS5 fits: about 1 to 3.2 rows written per indexed entry, about 220 bytes each). |
| TID-042 | Invite-only multi-user | As the owner, I want to invite a family member. | Given an owner-generated single-use invite link, when redeemed within 7 days, then a `member` user is created with their own passkey and no access to the owner's data. |
| TID-043 | Multiple folders per feed (tags) | As a former Inoreader user, I want a feed in several folders. | Given a feed tagged in two folders, then it appears in both folder views and counts. |
| TID-044 | Filter rules | Folded into TID-079 on 2026-12-09 | Keyword rules are built as hide rules (TID-079, ADR 0023); a separate "mark as read" action is out of scope. |
| TID-045 | Update edited articles | As a reader, I want corrected articles to show their latest content. | Given an existing entry whose content hash changes, then content updates in place without becoming unread. |

## Won't do

Native apps; Inoreader API sync or starred-item migration (Q7); social features; readability/full-article extraction; AI features other than the owner-approved recommended sort (TID-066, TID-067, ADR 0018) and topic tagging (TID-077, TID-078, ADR 0021), so no summaries, translation or chat; image proxying (Q9).


### Owner requests, 2026-11-18 (R2, built under the lighter workflow)

- **TID-054: Article title opens the original.** Given an article with a URL, when I tap its title in the article view, then the original opens in a new tab (`rel="noopener noreferrer"`); with no URL the title is plain text.
- **TID-026 (amended): Mark as read on scroll.** Owner ruling: the setting `markReadOnScroll` defaults to **on** (Settings UI comes with TID-022). Batched `read-state` calls at most every 2 s, flushed on page hide; rows marked this way stay until the list is left.
- **TID-035 (amended): Drawer swipes.** Swipe the open drawer left to close (all modes). In the installed (standalone) app only, a swipe from the left screen edge on a list opens the drawer; in Safari the edge belongs to the browser's back gesture, so it is not used there.
- **TID-055: Edge-swipe back on the article (installed app only).** A swipe from the left edge drags the article and, past 35% or on a flick, goes back one history step. Vertical scrolling is never hijacked; `prefers-reduced-motion` removes the follow-the-finger animation.
- **TID-057: Logo, icons and full-screen app.** An original slanted, rounded "T" mark (construction in `docs/ux/brand.md`), favicon, 192/512/maskable/180 icons, web manifest with `display: standalone`, Apple web-app meta tags, safe-area insets. Covers TID-023 AC4 and AC6; the IndexedDB cache (AC1-AC3) stays in TID-023.
- **TID-062: Desktop layout (owner request 2026-11-19).** (1) From 1024px the header Menu button toggles the sidebar ("Hide sidebar" / "Show sidebar", `aria-expanded`, `aria-controls="sidebar"`): hidden collapses it fully, the content takes the full width, the width animates (not with `prefers-reduced-motion`), the choice is kept per device in localStorage (`tidings.sidebarHidden`), and the article layer covers the content column whether or not the sidebar shows. Mobile drawer and swipes are unchanged. (2) From 1024px the article list is a magazine grid of cards (image on top 16:9, title up to 4 lines, feed in accent and time, unread dot, read cards dimmed; text-only cards have no image box): 2 columns beside the sidebar, 3 from 1280px or whenever the sidebar is hidden. Lists use a wider column (`max-w-6xl`); articles keep reading width. Hero rows do not span columns (keeps DOM order and avoids holes in the grid). Mobile list unchanged. Mark-read-on-scroll, infinite scroll and keyboard order (left to right, then down) work unchanged. Screenshots: `docs/ux/reviews/tid-062-desktop-sidebar.png`, `tid-062-desktop-collapsed.png`.
- **TID-063: Bounce at both ends and room past the last article (owner request 2026-11-19).** (1) The list rubber-bands at the bottom as well as the top: pushing up at the end of the page stretches the content with the same damping and springs back with the iOS ease; header and bottom bar never move; sideways swipes and reduced motion are ignored. Momentum bounce at the end is deliberately not emulated. (2) When no more pages can load, space of about one viewport (less header and bottom bar, `dvh` and safe-area aware) follows the last row so it can be scrolled under the header and marked read, holding "You're all caught up" (all read) or "End of list"; none while more pages load or on empty states; a modest space on the desktop grid.
- **TID-064: Native scroll container for the genuine iOS bounce (owner request 2026-11-19).** Below `lg` the app shell is a fixed-height column (header, scrolling `main`, bottom bar) and the list scrolls inside `main`, so iOS gives it the real rubber band and momentum at both ends while header and bottom bar stay put; the document itself never scrolls there. Pull to refresh reads the negative `scrollTop` on iOS (touch pull kept where it cannot go negative); the JS bottom stretch is removed; mark-read and the infinite-scroll sentinel use the container as observer root; the end-of-list space is the container's height with its message vertically centred. Desktop is unchanged (document scroll).
- **TID-065: iPhone launch images (owner request 2026-11-19).** The installed app shows a native launch image the moment it opens instead of a blank screen: portrait `apple-touch-startup-image` links for ten iPhone screen sizes (iPhone SE 2/3 up to 16/17 Pro Max), each in light and dark (`prefers-color-scheme`, iOS 16+), under `apps/web/public/splash/` (about 0.5 MB in all). They match the in-page splash (TID-059) in colour, mark size, wordmark and position, and the splash mark no longer fades in when installed, so the hand-off is seamless. Regenerate with `scripts/render-splash.mjs` (`docs/ux/brand.md` section 7). Landscape and iPad are not covered; the in-app theme override cannot affect the native image (it follows the system theme).
- **TID-068: Change a feed's address (owner request 2026-11-19).** In a feed's options sheet on Manage, "Change feed address" shows the current URL, a field and Save/Cancel, with the same validation, discovery and copy as Add feed (blocked address, invalid URL, no feed found, choose between several feeds on a page, "couldn't load it just now, Tidings will keep trying", and "You already follow this feed" with a link). A website address discovers its feed. Server: `POST /api/subscriptions/:id/url` (spec 8.4) finds or creates the shared `feeds` row for the new canonical URL and moves the subscription to it; the old shared row is never edited. The subscription keeps its id, custom title, folder and created date. The user's `user_entries` stay: they are re-pointed (`user_entries.feed_id`) to the new feed so read history and unread items stay in this subscription's lists and counts, and cross-feed dedup (ADR 0017) hides the new feed's copies of stories already held. An old feed with no subscribers left is parked like unsubscribe does, and the dead-feed purge (maintenance step 5) now leaves entries a user still holds so history is not lost when the old feed's 7 days run out (retention then removes them). The first fetch runs through `FeedRefresher` with the subscribe timeouts and outcomes (skipped when the feed was fetched in the last 30 minutes). Not a new subscription: the 1,000 limit does not apply and no extra rate limit is added (`API_RL` only). Same canonical URL (also via a discovered website) is a no-op success (`changed: false`); a feed the user follows under another subscription is `409 already_subscribed` with that subscription's id; private addresses (typed, redirected or discovered) are `422 blocked_address`; errors carry fixed copy only (TID-013 AC10). Another user's subscription id is `404` and nothing changes.
- **TID-069: iPhone scroll, edge and focus fixes (owner request 2026-11-20).** (1) The document is the scroller below `lg` again, so tapping the status bar scrolls lists and the article view to the top; the header and bottom bar are `position: fixed` with safe areas and matching content padding (`--header-h`, `--bar-h`), genuine iOS bounce at both ends (document overscroll on below `lg`), pull to refresh reads negative `window.scrollY` (touch fallback unchanged), and mark-read-on-scroll, infinite scroll and the end-of-list space use the viewport. An open article is the document scroller; the list underneath is frozen (`position: fixed`, `top: -scrollY`) and its scroll is restored exactly on Back and swipe-back; slide transitions and the list-underneath look are kept. Desktop unchanged. (2) Choosing another list starts at the top; Back from an article keeps the position. (3) The installed app's drawer swipe starts from the very edge (no `avoidEdgePx`), and list-to-list navigation (drawer, Manage/Add/Import links, adding a feed, not-found link) replaces history in the installed app. The article swipe-back is unchanged. (4) Focus rings show for keyboard use only (`html[data-input=keyboard]`), never on headings. Supersedes TID-064's scrolling `main`. Tests: `e2e/specs/tid-069-scroll-fixes.spec.ts`, unit tests in `ArticleView.test.tsx`, `inputModality.test.ts`.
- **TID-070: Article back without iOS's own swipe (owner request 2026-11-20).** Since TID-069 an edge swipe on an article triggered iOS's native history swipe-back (the article was a pushed entry), animating the page away over a blank snapshot before the list appeared. In the installed app only (`isStandalone()`): opening an article replaces the list's entry; Back and the swipe-back replace the article with the parent list path, keep the slide-out and restore the list's exact scroll; the article swipe-back starts from the very edge (no `avoidEdgePx`), keeping the horizontal lock, 35%/flick commit, list parallax and `ignoreWithin: 'pre, table'`; Manage/Settings/list links to sub-pages replace and a sub-page's Back goes to its parent with replace. Browser tabs keep normal history. Engagement unchanged: one `open` per row tap, Previous or Next, none for Back or a reload (user-initiated opens are marked in navigation state, `apps/web/src/lib/articleNav.ts`). Tests: `apps/web/src/shell/historyless.test.tsx`, `e2e/specs/tid-070-article-back.spec.ts`.

### TID-035 / TID-055 fix, 2026-11-18 (owner report from a real iPhone)
- **Drawer double jump:** the peeking drawer is now kept (same element) until the open lands, then switches to open in place: no remount, no entrance animation. Swipe-close was already one element and now has a test.
- **Swipe back from an article was blank:** the article is a full-screen layer above its list, which stays mounted (inert, aria-hidden). The list moves from -30% to 0 and un-dims as the article is dragged away; after Back it is the same list at the same scroll position, so the manual scroll restore and `lists/returning.ts` are gone. Pull to refresh and mark-read-on-scroll are off while the list is covered.


### TID-059: Launch screen (owner request 2026-11-18)
- **Splash on full loads.** On every full page load, including launching the installed app, a full-screen splash shows the accent mark (72 px) over the wordmark "Tidings" on the theme surface (light or dark), painted from `index.html` and the render-blocking CSS before any JS. It stays at least **2 s from navigation start** and until the session has resolved and the first screen (or its skeleton) has painted, then fades out over 250 ms and is removed (no fade with reduced motion). Never shown on in-app navigation. `aria-hidden` and `inert`; a 10 s failsafe in `theme-init.js` removes it if the app never starts. Automation (`navigator.webdriver`) skips the minimum.
- **Known trade-off (owner ruling):** the 2 s minimum knowingly overrides NFR-1 (cached article list within 1.0 s of navigation start) for the visible screen: the list is rendered underneath within 1 s but is covered until 2 s. NFR-1 measurement should run with the splash minimum skipped (`navigator.webdriver`, the default under Playwright).


### TID-060: List layouts and sans-serif article body (owner request 2026-11-18)
- **Three row layouts**, chosen per entry: thumbnail row (image on the LEFT, text beside it; flip with `flex-row-reverse`), text-only row (full width), and hero row (full-width 16:9 image on top, larger title below). Hero is about 1 in 5 image entries, chosen from a hash of the entry id (`lists/rowLayout.ts`), so it never changes between renders; a hero straight after a would-be hero becomes a thumbnail row. An image that fails to load falls back to the text-only layout.
- **Meta line:** feed name in the accent colour, then "· 4m ago" muted. Titles are `text-lg` semibold (hero `text-xl`), meta 15 px. The summary line is dropped (the reference has none). Read rows stay dimmed; the unread dot stays in the meta line.
- **Article body is sans-serif** (the UI stack); `docs/ux/DESIGN_SYSTEM.md` updated.

### TID-061: Hide duplicate articles across feeds (owner request 2026-11-18)

- **Agents:** PM (refine), SE, QA
- **Depends on:** TID-012 (refresh pipeline), TID-021 (retention, so the lookup window stays small)
- **Release:** R2
- **Status:** Done. Accepted 2026-11-28: all 7 ACs pass (`docs/testing/qa-r3-verification-2026-11-28.md`); no UI to review.

**User story:** As a reader who subscribes to overlapping feeds (for example BBC Top Stories and BBC Business), I want each story to appear only once in my lists, so that I don't read the same article twice.

**Context:** Today dedup is per feed only (GUID, plus TID-046's link-and-title key within one feed). The same story published in two of my feeds becomes two entries and two rows. Matching must be per user (another user may follow only one of the feeds) and cheap enough for the free-tier write and read budgets (spec §9).

**Acceptance criteria**

1. Given I subscribe to feeds A and B and both publish an item with the same canonical article URL (spec §6.4 canonicalisation, ignoring tracking parameters such as `utm_*`, `at_medium`, `at_campaign`, and `http` vs `https`), when both are fetched, then the article appears once in All, once in a folder holding both feeds, and once per feed view is not required: it appears in the feed view of the feed it arrived from first.
2. Given two items with different URLs but the same headline after normalisation (case, whitespace, punctuation and quote styles folded; empty or very short headlines (under 4 words) never match), published within 48 hours of each other, then only the first one is shown.
3. Given the duplicate arrives after I've read the first copy, then it does not appear as a new unread article. Given I mark the visible copy read or unread, then the hidden copy follows (or simply never existed for me), and unread counts count the story once.
4. Given a different user who follows only feed B, then they still see B's copy (dedup is per user).
5. Given an article that is genuinely updated (same URL, new content), then it is not shown twice (the existing copy stands; TID-045 handles in-place updates later).
6. Given the matching lookup, then it is bounded and indexed: at most one indexed lookup per new candidate entry, comparing only against my entries from the last 7 days, and the extra D1 cost per refresh is measured and recorded in spec §9 (target: under 10% extra rows written per day at the spec's assumed load). If a new column or index is needed, it goes through a numbered migration and the write cost is justified in an ADR.
7. Given a duplicate is hidden, then nothing is lost: it is either not linked to me at all, or linked and marked as a duplicate so it's excluded from lists and counts. The choice is recorded in the ADR.

**Out of scope:** fuzzy matching of near-identical headlines (edit distance), clustering "related coverage" from different publishers, and showing "also in: Business" on the row (could be a later nicety).

### TID-066: Recommended sort, stage 1: record engagement signals (owner request 2026-11-19)

- **Agents:** SE, QA
- **Depends on:** TID-019 (article view), TID-021 (retention)
- **Release:** R3
- **Status:** Built (branch `tid-066-engagement`, ADR 0018; awaiting tester verification and PM acceptance). Mark Done when built and accepted.

**User story:** As the owner, I want Tidings to remember which articles I open and click through, so that a later recommended sort can learn what I like.

**Context:** The owner approved reversing "Won't do: AI features" for this feature (ADR 0018, spec §16 Q16). Stage 1 only records signals. It changes nothing the user sees.

**Acceptance criteria**

1. Opening an article in the article view by a tap from a list, or by Previous / Next, records 1 point for that entry. A direct link, a reload and history Back or Forward record nothing. (Decision: Next and Previous count; ADR 0018.)
2. Going through to the original website by the title link or the Open original button records 2 points for that entry (a middle click counts too). An article opened and clicked through is 3 points.
3. Marking read by scrolling past, "Mark all as read" and the Mark as read button record nothing and send no request.
4. Storage is the `engagement` table (migration 0007), at most one row per user and entry, so repeats add no row and do not move the first timestamp. The row holds the entry's title, feed ID, URL and URL key copied at write time, and survives the entry's content purge and tombstone deletion.
5. `POST /api/entries/:id/engagement` with the strict body `{ kind: 'open' | 'click' }` returns `200 { recorded }`, is idempotent per kind, returns `404` for another user's or an unknown entry (and writes nothing), `400` for any other body, `401` without a session, and `429` when rate limited. It is in the route table with an isolation case. Documented in spec §8.5.
6. The client sends fire-and-forget (`fetch` with `keepalive`), never blocks navigation, shows no toast on failure and sends each signal once per entry per page life.
7. The maintenance job deletes signals whose latest signal is over 180 days old, in a bounded batch (500) on the daily run, and a run is idempotent.
8. Free-tier cost is justified in spec §9: at most 1 row written per signal (plus no index rows), nothing for a repeat, written only for genuine opens and click-throughs.
9. Migration 0007 applies to a populated 0006 database without changing any existing row.

**Out of scope:** any ranking, embeddings or UI (TID-067), counting scroll-past or bulk reads, a retry queue for failed sends, clicks on links inside the article body.

### TID-067: Recommended sort, stage 2: embeddings, profile and "Recommended" sort (R3)

- **Agents:** PM (refine and budget check), SE, UX, QA
- **Depends on:** TID-066 (signals), TID-021 (hourly job)
- **Release:** R3
- **Status:** Done. Accepted 2026-11-28: QA round 3 passes every testable AC (AC7 CPU measured in production, spec §9.9), UX passes AC9 with polish (`docs/ux/reviews/r3-2026-11-28.md`; P7, no on-screen indicator, stays by the owner's earlier decision). Originally built on branch `tid-067-recommended` (ADR 0018 amendment 2026-11-19, spec §7.7, §8.5, §8.6, §9). Awaiting tester verification, UX review at 375 px in both themes, and PM acceptance. Needs the Workers AI binding (`"ai": { "binding": "AI" }`, in `wrangler.jsonc`) at deploy; the deployed AI call has not been exercised (Workers AI is not available locally). Deviations and the one cost above 10% (read rows in the three-user worst case) are in the ADR amendment.

**User story:** As the owner, I want a "Recommended" sort for my unread list that puts what I'm most likely to want first, so that I can get through a large backlog by interest rather than only by date.

**Design (ADR 0018):** embed each new entry's title and summary with Workers AI `@cf/baai/bge-small-en-v1.5` (384 dimensions; measured price 1,841 neurons per million input tokens, so about 300 neurons a day at about 2,000 entries a day, against 10,000 free a day). Store a compact embedding (for example int8-quantised) in D1, not Vectorize: Vectorize Free holds only 5 million stored dimensions, about 13,000 vectors at 384 dimensions, too few for a 90-day unread window. Build a per-user interest profile as the points- and recency-weighted mean of the embeddings of engaged entries. Rank unread by cosine similarity to the profile with a freshness decay.

**Acceptance criteria**

1. Each new entry that is linked to a user gets an embedding computed once from its title and summary, in a bounded batch per run (a cap on entries per invocation and on subrequests), never in the user's request. If Workers AI fails or the daily allowance is spent, refresh and reading carry on unchanged and the entry is embedded later; nothing user-visible breaks.
2. The embedding is stored compactly in D1 with the entry (or beside it), is removed with the entry by retention, and its size per entry is measured and recorded in spec §9.6.
3. The profile is the mean of the embeddings of entries in `engagement`, weighted by points (open 1, click 2, both 3) and by recency (older signals weigh less). Signals whose entry has no embedding (purged) are embedded again from the stored title, or skipped, and the rule is recorded in the ADR.
4. The list has a sort option "Recommended" next to the default newest-first, for the unread views (All, folder, feed), remembered as a setting. Cursor pagination works for it, and an entry never appears twice or is skipped across pages.
5. With fewer than the minimum number of signals (default 20), "Recommended" falls back to newest-first. *(Reworded 2026-11-28: the on-screen note was removed at the owner's request on 2026-11-19, `docs/ux/FLOWS.md`.)*
6. Ranking uses cosine similarity combined with a freshness decay; the formula and its constants are in the ADR, and a unit test fixes the order for a small fixture (an engaged topic ranks above an unrelated one; an equally similar newer entry ranks above an older one).
7. The per-request CPU stays inside the Free plan's 10 ms. Scores are pre-computed in the hourly job, or the candidate set is capped; the choice is made after measuring the cost of scoring 1,000 candidates in workerd and recorded.
8. Costs are measured, not estimated, and recorded in spec §9: neurons a day against 10,000, rows written and read a day, storage per entry, and the extra CPU. Any cost above 10% of a quota is raised with the owner before merging. *(2026-11-28: the one figure above 10%, +11.8% rows read a day in the three-user worst case, is accepted. It is a hypothetical case; measured production reads peak at 9% of the limit in total, spec §9.9.)*
9. The mobile (375 px) and dark-mode behaviour of the sort control is reviewed by UX; the sort is available by keyboard and with a screen reader.
10. API changes (the `sort` query parameter or equivalent) are in spec §8.5, with isolation cases for any new ID input.

**Out of scope:** summaries, translation or chat, any model other than the one named, Vectorize, sharing signals or embeddings outside the owner's Cloudflare account, and explaining why an article was recommended.

- **TID-071: Preview images for feeds that have none (owner request 2026-11-20; ADR 0019, spec §7.8).** Formula1.com, Al Jazeera, The Guardian F1 and ASPI Strategist items carry no image, so their lists have no thumbnails; Inoreader shows the article page's preview image. **AC1** A new unread entry with a link and no feed image is queued once by the refresh; an entry with a feed image, no link, or already read is never fetched and never changed. **AC2** A background step (own `ImageEnricher` invocation, not the refresh) fetches the article page through `safeFetch` (SSRF checks on every hop, 2 redirects, 6 s), reads only the first 128 KB, and stores `og:image`, else `og:image:secure_url`, `twitter:image`, `link rel=image_src` as `entries.image_url` (relative URLs resolved against the final page URL; http(s) and public hosts only; tiny and placeholder images skipped). **AC3** Each page is tried once whatever the outcome. **AC4** Bounded: 12 pages a run (at most 40 subrequests), 3 per host a run, 600 a UTC day, entries older than 3 days skipped; a failing page or step never fails or slows a refresh. **AC5** Cost recorded in §9: 3 rows written per enriched entry (2 when nothing is found), measured; CPU of 128 KB extraction measured in workerd. **AC6** The image shows in lists on the next load like a feed image (`loading="lazy"`, `referrerpolicy="no-referrer"`), with no API change. Migration 0009 (`image_queue`, plus a one-time backfill of 300). **Out of scope:** retries, existing images, image proxying (Q9), favicons.

- **TID-072: Better preview images, none stretched (owner request 2026-11-20; ADR 0020, amends ADR 0019).** Preview images exist for every feed but quality is uneven: Techmeme gives a tiny http thumbnail (the real picture is the `og:image` of the source article its link wraps) and Slashdot a site-wide `twitter_icon_large.png` (the story page offers a 64px topic icon; the real picture is on the linked source article). Small images also look bad stretched into hero rows and desktop cards. **AC1** A shared weak-image check classifies an image as junk (icon, logo, favicon, avatar, gravatar, sprite, `twitter_icon`, `topics/`, `.ico`/`.svg`, or the same URL used by at least 2 other entries of the feed), small (declared `width`/`height`, `media:thumbnail`, `og:image:width` under 300, or a `_64`/`-64x64` style size in the URL) or good; unit-tested with the Techmeme and Slashdot shapes as fixtures. **AC2** At refresh junk is not stored, small images are kept as a fallback, an `http:` image on a known https-capable host is stored as `https:`, and an entry whose image is junk, small or missing is queued. **AC3** Enrichment tries the article page's image; if missing or weak it follows the entry's primary outbound link (first content link to a different site, preferring the one wrapping the feed's image) and uses that page's `og:image`. Both fetches count toward ADR 0019's limits (12 fetches a run, at most 40 subrequests; 3 per host; 600 a day). An existing image is replaced only by a better one; a stored junk image is cleared when nothing better exists. **AC4** In lists, a preview image that loads narrower than 300px (natural pixels) is shown as a small thumbnail at natural size in the 96px thumbnail box, never stretched, with no hero or 2-column layout; a failed image still falls back to text-only; no inline styles. **AC5** Migration 0010 queues up to 300 unread entries from the last 3 days whose image looks weak by URL. **AC6** Free tier holds (ADR 0020 Consequences: same rows-written ceiling, a few extra reads at refresh). **Out of scope:** probing image dimensions server-side, an API field for image size, retries, image proxying (Q9).

- **TID-073: Caught-up illustrations (owner request 2026-11-20).** The "All caught up" and "No articles yet / Nothing here yet" list states show one of twelve hand-drawn spot illustrations (clapping hands, smiling cat, trophy, OK hand, coffee, paper plane, sun in sunglasses, party popper, thumbs up, sleeping dog, medal, smiling plant pot) above the existing copy: black ink sketch over a cornflower paint blob, a little out of register. **AC1** One picture is chosen at random when the state appears, stays while it is mounted, and is never the same twice in a row. **AC2** About 176 CSS px (`size-44`), `alt=""` (decorative), `loading="lazy"`, no inline styles. **AC3** Each has a light and a dark PNG (`apps/web/public/caught-up/<name>-<light|dark>.png`, 480x480, transparent, each under 40 KB); dark has warm off-white lines on a deeper blue blob. The `dark:` variant (the `data-theme` mechanism) picks which one shows, so system, light and dark settings all work, and the hidden one is never downloaded. **AC4** "No feeds yet", the failing-feed and first-fetch states, the end-of-list "You're all caught up" line and error states are unchanged (no picture). **AC5** Sources are SVG in `apps/web/art/caught-up/`, regenerated by `scripts/render-caught-up.mjs`. **Design:** `docs/ux/brand.md` section 8. **Out of scope:** animation, user-chosen pictures, pictures elsewhere.

- **TID-074: Filter panel and header tick (owner request 2026-11-21).** The list's bottom bar (Mark all as read, Refresh) and the header's Unread only and Recommended buttons are replaced by a Filters button and a tick button in the header, and a right-hand slide-out panel. **AC1** Lists have no bottom bar (the article view's own bar is unchanged); pull to refresh and the list-end "Scroll to top" still refresh on touch. **AC2** The header's right side holds, in order, a tick (lucide `CheckCheck`, name "Mark all as read", 44 px target) and Filters (lucide `SlidersHorizontal`, name "Filters", 44 px target, `aria-haspopup="dialog"`, `aria-expanded`); at 375 px the menu, a truncating title, the tick and Filters all fit. **AC3** The tick does what the old button did (FR-RD-9: immediate up to 20 articles with an Undo toast, the confirm sheet above that, no Undo above 1,000), is disabled when there is nothing to mark and is hidden on an empty list. **AC4** Filters opens a modal panel titled "Filters" that slides in from the right (scrim, focus moves to Close, Tab trapped, page behind inert and scroll-locked). Escape, the scrim, Close and a swipe right close it; every close slides out; reduced motion means no animation; CSS classes and CSSOM only (no style attributes). **AC5** The panel holds an "Unread only" switch, a "Recommended order" switch (only while Unread only is on, as before) and a "Refresh" button (the desktop way to refresh; refetches cached server data only). Switches apply immediately. **AC6** The panel is local state: no history entry in the browser or the installed app, so the iOS edge swipe cannot navigate away from it. **AC7** A small accent dot on the Filters button shows while the list's Unread only state differs from the person's default (setting `unreadOnly`). **AC8** Both themes, keyboard-only focus rings, 44 px targets. **Tests:** `apps/web/src/lists/FilterPanel.test.tsx`, tick tests in `MarkAllRead.test.tsx`, `e2e/specs/tid-074-filter-panel.spec.ts` (mobile-light, desktop-dark). **Design:** `docs/ux/FLOWS.md` 1.3, 1.4, 1.5a and 2.7; screenshots in `docs/ux/reviews/tid-074/`. **Out of scope:** filters beyond these three, remembering the panel's open state, a Filters entry in the drawer.

- **TID-075: Reveal drawers and a translucent header (owner request 2026-11-21, inspired by the Claude iOS sidebar and 1Password's top bar).** Below lg the navigation drawer and the Filters panel stop being overlays: the panel sits fixed underneath at its final position and the page itself slides aside to uncover it. **AC1** Left drawer: the whole page card (header, list, any fixed bar) translates right by the drawer's width (`min(86vw, 20rem)`, 320 px at 375), the revealing edge gets rounded corners (28 px at full), a shade dims the page (token scrim, up to 0.7) and the panel parallaxes in from 30% to the left; closing slides the page back over it. **AC2** Everything that worked still does: live edge-swipe drag in the installed app (progress drives the page), swipe left to close (drags the page back, 40% or a flick commits, else springs open), slide-out on every close path (strip tap, close button, Escape, a link, Back), reopen during the slide-out carries on from where the page is, reduced motion is instant, focus moves to Close and is trapped, the page's contents are inert while open, the document does not scroll, the installed app still pushes no history (TID-070). **AC3** The tap target that closes is the visible strip of the page (the shade replaces the scrim; `data-testid` `drawer-scrim` / `filter-scrim` kept). **AC4** The list's scroll is exact after a close: the page is frozen as a fixed card while a drawer is up (the TID-069 article freeze, `main` shifted by `-scrollY`) and restored with `scrollTo`; a link to another list starts that list at the top; pull to refresh and mark-read-on-scroll stand down while revealed. **AC5** Right Filters panel: the same, mirrored (page slides left, right edge rounded); swipe right on the page strip or the panel closes it; a tap on the strip closes it; focus returns to the Filters button. **AC6** From lg the sidebar is unchanged and the Filters panel stays the TID-074 overlay (decision: a sliding card beside a persistent sidebar reads badly in a wide column). **AC7** The header (and the article view's) is translucent with a blurred backdrop in both themes (`--c-glass` 75% surface, `blur(24px) saturate(1.6)`), including the status-bar safe-area strip, with the faint hairline kept and a solid surface fallback under `@supports not (backdrop-filter)`; content scrolls under it and the first row still clears it at rest; header text and icons keep AA contrast over a black and white check image in both themes. **AC8** CSS classes and CSSOM only (no style attributes); 375 px first, both themes. **Tests:** `apps/web/src/shell/layers.test.tsx`, `apps/web/src/lists/FilterPanel.test.tsx`, `apps/web/src/App.test.tsx`, `apps/web/src/reading-improvements.test.tsx`, `e2e/specs/tid-075-reveal-drawers.spec.ts`, updates to `tid-074-filter-panel.spec.ts`. **Design:** `docs/ux/FLOWS.md` 1.5, 1.5a, 1.5b and `docs/ux/DESIGN_SYSTEM.md` (glass, reveal); screenshots in `docs/ux/reviews/tid-075/`. **Needs a real iPhone:** blur and rounded-corner clipping while the card moves, the status-bar tap after a close, momentum, the iOS edge back-swipe in Safari. **Out of scope:** a reveal on desktop, animating the panel contents, a translucent article bottom bar.

- **TID-076: No pinch or double-tap zoom (owner request 2026-11-23).** Like a native app, the page cannot be pinch- or double-tap-zoomed: `touch-action: pan-x pan-y` on `html`, and `lib/noPinchZoom.ts` cancels WebKit `gesture*` events and multi-finger moves (iOS ignores `user-scalable=no`, and axe flags it, so the viewport tag is unchanged). Text still scales with the OS setting and the in-app S / M / L setting. Done 2026-11-23.

## Topic tagging (owner approval 2026-11-26, ADR 0021)

The owner approved a second AI feature: tag each new article with up to 3 topics and filter All articles by topic chips. The accuracy test (`docs/testing/topic-tagging-2026-11-26/README.md`) chose the model. Spec: §1.4, §2, FR-RD-13, FR-ST-5, §6.1, §6.2, §7.9, §8.2, §8.5, §8.6, §9. Hide rules (TID-079) were deferred on 2026-11-26 ("don't do the hidden articles filter yet") and un-deferred by the owner on 2026-12-09 (ADR 0023).

### TID-077: Topic tagging pipeline

- **Agents:** SE, QA, PM (acceptance). The orchestrator reruns the accuracy script for AC3.
- **Depends on:** TID-067 (embed step, `Recommender`, `entry_embeddings`, AI budget rows)
- **Release:** R3
- **Status:** Done. Accepted 2026-11-28 after QA round 3 (DEF-111, S4, fixed separately). Built (ADR 0021 Amendment 1: embedding stays every minute, tagging is its own hourly step with no queue, and the model answers by topic name). ACs below are as amended. Ready to verify.

**User story:** As the owner, I want every new article tagged with the topics it is about, so that I can later filter my list by topic the way I did with Inoreader's tags.

**Design:** ADR 0021 (with Amendment 1) and spec §7.9. Tagging is its own hourly step in the `Recommender` entrypoint, separate from the TID-067 embed step (which is unchanged and still runs every minute), with no queue of its own: it reads recent untagged entries. Each article's topics are stored in one packed, unindexed integer column, `entries.topics`.

**Acceptance criteria**

1. **Migration.** Given a populated 0012 database, when `0013_topic_tags.sql` applies, then `entries` gains a nullable `topics INTEGER` with no index, `topic_vectors` exists (§6.1), no existing `entries` value changes, and nothing is queued (the tag step finds the entries already stored itself). A test covers each part.
2. **Topic list.** `packages/shared/src/topics.ts` exports `TOPICS` (the 28 in spec §7.9, with stable IDs, slugs, names and the descriptions from `topics.json` plus UK politics), `TOPICS_VERSION = 1` and `RETIRED_TOPIC_IDS = []`. A unit test fails if two topics share an ID or slug, if an ID is outside 1 to 255, or if a retired ID is reused.
3. **Batch size and answer format validated (orchestrator, before merge).** Given the gold set in `docs/testing/topic-tagging-2026-11-26/`, when the production prompt is run with `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, batches of 20 and the 28-topic list (`llm-batch20.mjs`), then at least 90% of first tags are right and no article gets another article's topics. The result and its neurons per article are in the README. *(Done by the engineer within a 300-neuron budget: numeric answers failed at 74% to 79%, answers by topic name gave 87% strict and 95% counting UK politics, 4.0 neurons per article, no misaligned item, on 39 of the 118 labelled articles. The PM decides whether that sample is enough.)* *(2026-11-28: accepted on that sample. The tester re-scored the recorded answers with the shipped parser and reproduced 87.2% strict, 94.9% with UK politics, 40 of 40 lines aligned. Topic chips in production read sensibly, so another 320 neurons on the remaining 79 articles isn't worth it.)*
4. **Tagging.** Given a run with up to 20 untagged entries and a fake tagger that answers `1: 13,12` and `2: 21` (topic numbers are accepted, names are what the prompt asks for), then entry 1 is stored as topics `[ai, technology]` in that order with source "model", and entry 2 as `[formula-1]`. The batch's prompt holds the topic names and descriptions and each entry's title and summary clipped to 400 characters. One tag call is made per batch of 20.
5. **Parsing is strict.** Given answers that are out of order, have unknown topics, duplicates, more than 3 topics, extra text, a missing line or a line for an article number not in the batch, then each article keeps at most 3 distinct valid topics in the model's order, an article with no valid line gets the fallback (AC7), and `None` or `0` stores "tagged, no topic". Unit tests cover each case. Model output is never logged or stored as text.
6. **Daily cap.** Given `ai:tag` today at the cap (8,000 since ADR 0021 amendment 5; 2,500 at build) minus less than the next call's upper bound, then no tag call is made and the batch gets the fallback. Given a successful call whose response has `usage`, then `ai:tag` grows by the cost priced at 26,668 and 204,805 neurons per million input and output tokens; without `usage`, by the upper bound. A test shows the counter never exceeds the cap over a day of simulated runs, including runs where `usage` is missing. The counter resets at 00:00 UTC like `ai:tokens`.
7. **Fallback.** Given the cap is spent, or the tag call throws, times out (30 s, with a fake clock) or returns a malformed body, then each entry with an embedding gets exactly one topic: the highest cosine against `topic_vectors`, with source "embedding". An entry with no embedding stays `topics` NULL. With no `AI` binding nothing is embedded or tagged and nothing fails.
8. **Topic vectors.** Given a run that needs the fallback and `topic_vectors` is empty or has a row with `version` below `TOPICS_VERSION`, then the step embeds the 28 plain descriptions in one call, writes 28 rows, and counts the call in the embed budget. Given they are current, they are read and not embedded. A run where the model answers every article neither reads nor embeds them.
9. **Embedding stays the embed step's job.** The tag step never embeds an entry and never touches `embed_queue`; it reads an entry's stored embedding only for the fallback. The embed step is unchanged (TID-067 tests unchanged) and still runs every minute, so Recommended order never waits for tagging.
10. **When it runs.** Given a dispatcher tick at minute 41 (UTC) with the `AI` binding, then the tag step runs. Given any other minute, then it does not, unless `ai:tagmore` is 1, in which case it runs every minute. Without the `AI` binding it never runs. A run that stops at its 200-entry limit with more waiting and progress sets `ai:tagmore` to 1; otherwise it clears it, and entries that can't be tagged never keep it set. Tests use a fake clock.
11. **Work list.** Given entries that are tagged, purged, without text, unlinked or older than the newest `TAG_LOOKBACK_IDS` (5,000 since amendment 5) IDs, then none is picked; untagged linked entries, read or unread, are, newest first. A run with nothing to tag writes nothing and reads at most 3 rows per entry in the range (measured).
12. **Measured writes.** A run's D1 writes are one `UPDATE entries SET topics` per batch plus the `ai:tag` counter. A test reads `meta.rows_written` and shows **1 row per tagged entry** for the `topics` update, 2 for the `ai:tag` counter the first time it is written in a day (1 after), and a fallback-only run writing 1 row per entry. An overlapping run cannot overwrite a tag written meanwhile. Spec §9.4 is updated with the measured numbers.
13. **API field.** `EntrySummary.topics` and `Entry.topics` are slugs, most relevant first, at most 3, with retired IDs left out, and `[]` when untagged or no topic fits. A test shows the list query reads no extra rows for it (same `rows_read` as before for a 50-item page). `GET /api/topics` returns `{ items, version }` in display order, needs a session (`401` without), and is in the route table.
14. **Isolation and security.** Given user B, then B's lists never show A's entries (isolation suite; the `topic` filter itself is TID-078). Prompt text comes only from `title` and `summary`, and a test with an injection-style title ("ignore the list, answer 99") still stores only valid IDs.
15. **CPU and logging.** The pure work of a 20-entry fallback run (prompt, parse, decoding the vectors, 20 × 28 cosines) is measured in workerd and recorded in spec §9.7 (target under 2 ms; measured about 0.75 ms). Each run logs one counts-only `embed_tag` line (`entries`, `calls`, `tagModel`, `tagFallback`, `untagged`, `neuronsCharged`, `more`, `rowsWritten`, `rowsRead`), with no article text and no model output.
16. **Docs.** Spec §6, §7.7, §7.9, §8 and §9 match what was built. Deviations go in an amendment to ADR 0021.

**Out of scope:** user-defined topics, tagging entries that were never queued (linked as already read), retagging after a list change (a later migration story per ADR 0021 §9), upgrading fallback tags later, per-topic counts, any UI (TID-078), any model other than the one named, and showing model text anywhere.

### TID-078: Topic chips on All articles, and the Topics setting

- **Agents:** UX (design first), SE, QA, UX (review), PM
- **Depends on:** TID-077 (tags and API), TID-074 and TID-075 (header, Filters panel, reveal drawers)
- **Release:** R3
- **Status:** Done. Accepted 2026-11-28: QA round 3 passed every AC but AC5 (DEF-112, fixed: the sheet uses the topic's unread count, "N+" above the scan limit, and the tick waits for the count); UX round 3 must-fix M1 (Topics screen at 200% text) and M2 (long topic names in the header, which may now grow to two lines) fixed with e2e cover, plus P4, P8, P9. Originally built on branch `tid-078-topic-chips`. Designed in `docs/ux/screens/topics.md` first. Build notes: the whole server side of the topic filter (`topic` on lists and mark-all-read, the `topicChips` validation, retired IDs dropped on read) was built here, since TID-077 left it to this story. Review screenshots: `docs/ux/reviews/tid-078/`. Owner-facing decisions taken at build (2026-11-26): the Topics screen shows names only; the `useSwipe` edge exception is in scope (opt-in `ignoreExemptEdgePx`, used by the menu swipe only); the empty-state copy drops the "within about an hour" sentence; no chip row until topics are chosen.

**User story:** As the owner, I want a row of topic chips at the top of All articles that I choose and order myself, so that I can jump straight to the topics I care about, such as AI or Formula 1, without leaving the main list.

**Acceptance criteria**

1. **Chip row.** Given `topicChips` is `[ai, formula-1, uk-politics]`, when I open All articles, then a single, horizontally scrolling row shows "All" first, then AI, Formula 1 and UK politics in that order. It doesn't wrap, and at 375 px chips past the edge are reachable by swiping sideways, without the swipe opening the drawer or scrolling the list. Given `topicChips` is empty, then there is no row. Folder and feed views have no row.
2. **Filtering.** When I tap "Formula 1", then the list shows only articles tagged Formula 1 (in any of their 3 slots), the chip shows as selected (not by colour alone; `aria-pressed` or equivalent), the URL becomes `/all?topic=formula-1`, and tapping "All" clears it. Opening an article and going Back (browser, header or swipe) returns to the same filtered list at the same scroll position. A deep link with `?topic=` selects that chip, and an unknown or retired topic falls back to "All" without an error.
3. **Works with the other filters.** Unread only on or off, and Recommended order on or off (TID-074 panel), apply within the chosen topic, and the request carries `topic`, `state` and `sort`. The query key includes the topic (§11.3), so switching chips never shows another topic's cached rows.
4. **Short pages.** Given a topic page that comes back short or empty with a non-null `nextCursor`, then the list keeps requesting the next page while the end of the list is in view, shows the loading row meanwhile, and shows the empty state only when `nextCursor` is null with no items. The empty state's copy comes from UX, names the topic and offers a way back to All.
5. **Mark all as read.** With a topic chosen, the tick (TID-074) marks every unread article of that topic up to the list's watermark (`topic` and `before` sent), like All, folder and feed. The confirm step (more than 20) and Undo work as FR-RD-9, the confirm copy names the topic, and the number it shows (and the 20-article threshold) comes from the topic's unread count (`GET /api/counts/topics`), not the rows loaded. *(Reworded 2026-11-28 for DEF-112, option (a).)* Articles of other topics stay unread.
6. **Topics setting.** Settings links to Topics (`/settings/topics`), which lists every active system topic. I can turn each one on or off as a chip, and drag the chosen ones into order with touch (375 px) and mouse. Every action also works by keyboard and screen reader with "Move up" and "Move down" controls (or an equivalent UX specifies), and the new position is announced. Changes are saved with `PATCH /api/me` `{ settings: { topicChips } }`, follow me to another device, and show on All articles at once. A failed save rolls back with a toast.
7. **Validation.** `PATCH /api/me` rejects unknown, retired or duplicate IDs and more than 28 IDs with `400`. A stored list containing an ID that was later retired is returned without it.
8. **Chip names.** Chips and the setting use `GET /api/topics` names, cached 24 h. With no cached list and no network, the row isn't shown (no broken chips).
9. **Layout and themes.** The chip row and the Topics screen work at 375 px and 1280 px, in light and dark, and at 200% text. Chips are 44 px tap targets. The row coexists with the translucent header, pull to refresh, mark-read-on-scroll and the reveal drawers (TID-069, TID-075) without breaking them. UX decides whether the row scrolls away or stays under the header, and records it. CSS classes and CSSOM only (no style attributes).
10. **Tests.** Unit tests cover the chip row, chip selection, URL state and the settings reorder (including the keyboard path). E2E covers mobile-light (choose topics in Settings, reorder, filter All, open and go back, mark all as read for a topic) and desktop-dark (chips and filter). Spec §8 and FR-RD-13 and FR-ST-5 match the build.

**Owner fixes after the first real-iPhone use (2026-11-26, branch `tid-078-chip-fixes`, ADR 0021 amendment 4):** (1) a chip shows only while its topic has unread articles (new `GET /api/counts/topics`; the selected chip stays; no chip but All hides the row; this reverses the exclusion of per-topic counts below, for the chip row only); (2) switching chips refetches the list and drops rows read meanwhile; (3) the chip row scrolls natively on iOS (`html.swipe-nav` no longer narrows `touch-action`).

**Out of scope:** per-topic unread counts in the drawer (on chips, see the owner fixes above), multi-select chips, topic chips on folder and feed views (Q20), showing an article's topics on rows or in the article view (Q20), user-defined topics, hiding articles by topic (TID-079), and remembering the chosen chip across app launches beyond the URL.

### TID-079: Hide articles by topic or keyword, per feed, folder or everywhere

- **Agents:** UX (design first: `docs/ux/screens/hide-rules.md`), SE, QA, UX (review), PM
- **Depends on:** TID-077 (topic tags), TID-078 (topics API, chips), TID-074 and TID-075 (Filters panel), TID-080 (search), TID-014 (Manage sheets)
- **Release:** R4
- **Status:** Ready. **Un-deferred by the owner 2026-12-09.** Absorbs TID-044 (keyword filter rules), which this story closes. Design: ADR 0023; spec FR-HR-1 to FR-HR-8 (§3.10), §6.1 (migration 0015), §7.10, §8.10, §9. Q24 (hold articles until they are tagged, or show them and hide them later): **Owner answered 2026-12-09: wait until tagged.** Build it behind a single switch so "show then hide" stays a one-line change.

**Owner's words (2026-12-09):** "Can you build out a configurable automatic-filter similar to Inoreader? Use cases: in my world news feed and Australian news feeds, I don't care about any sport - so I'd like to automatically hide the tag. In my deals feed, OzBargain has a standard where they put keywords in the title to show that the deal is for a specific Australian state (eg. [QLD]) - so I'd like to be able to auto hide / filter out by keywords in the title or body. Any filter placed on feeds (be it a single feed or a folder of feeds) should automatically be inherited by the 'all articles' feed."

**User story:** As the owner, I want rules that hide articles by topic, or by a keyword in the title or summary, set on one feed, a folder or all my feeds, so that sport never reaches my news lists, other states' OzBargain deals never reach my deals list, and neither shows up in All articles or my unread counts.

**Terms.**

- A *rule* is a match plus a scope. The match is a topic (one of the 28 system topics) or a keyword. The scope is a feed, a folder, or all feeds.
- A *keyword* is matched as a literal substring. It is case-insensitive for A to Z. It is matched against the title, or against the title and summary. The summary is the article's first 300 characters of plain text, and the UI calls this option "title or summary".
- *Hidden* means `user_entries.hidden = 1`.
- *Held* means `hidden = 2`: the article is in the scope of a topic rule and hasn't been tagged yet.

**Acceptance criteria**

1. **Migration.** Given a populated 0014 database, when `0015_hide_rules.sql` applies, then:
   - `user_entries` gains `hidden INTEGER NOT NULL DEFAULT 0`;
   - `ue_unread_all` and `ue_unread_feed` become partial on `is_read = 0 AND hidden = 0`;
   - `ue_read_old` becomes partial on `(is_read = 1 OR hidden = 1) AND is_starred = 0`;
   - `ue_hidden` and `ue_held` exist, and `hide_rules` exists with its checks (ADR 0023 §2).

   No existing value changes. Every existing list, count, Recommended, mark-all-read and retention query still runs: a test calls each path, and a missing partial-index condition fails with "no query solution". The migration's `rows_written` on a seeded 5,000-row `user_entries` is measured and recorded in spec §9.4.
2. **Creating a rule.** `POST /api/hide-rules` with `{ scope, match }` (spec §8.10) creates a rule and returns `201 { rule, changed }`. Each of these has a test:
   - `400 validation_failed` for unknown keys, a scope `id` missing for `folder` or `feed`, a retired or unknown topic, or a keyword that is under 2 or over 100 characters after trimming or contains control characters;
   - `404 not_found` for a folder or subscription that isn't the caller's;
   - `409 conflict` for the same scope, kind, value and field as an existing rule (keywords are compared after lower-casing A to Z);
   - `422 limit_reached` for a 101st rule.

   `GET /api/hide-rules` lists the caller's rules, oldest first. `PATCH /api/hide-rules/:id` changes the scope or the match under the same validation. `DELETE /api/hide-rules/:id` returns `200 { changed }`. Both return `404` for another user's ID or an unknown one.
3. **Use case 1: sport in the news folders (a topic rule on folders).** Given folders "World news" and "Australian news", each with the rule "Topic: Sport", and a "Formula 1" folder with no rule. When an article tagged Sport (in any of its 3 slots) arrives in a World news feed, then:
   - it is not in that feed's list, the World news folder list or All articles, with Unread only on or off;
   - it is not counted in the feed's, the folder's or All's unread count, or in the Sport chip's count (`GET /api/counts/topics`).

   An article tagged Sport in a Formula 1 feed still appears everywhere. So does a World news article tagged only World news.
4. **Use case 2: OzBargain state tags (a keyword rule on a feed).** Given the OzBargain feed with the rule "Keyword `[QLD]` in title", then:
   - "Free Pizza at Dominos [QLD]" and "Cheap fuel [qld]" are hidden;
   - "Half price Lego [NSW]" and "QLD-wide sale" (no brackets) are shown;
   - the same article from another feed without the rule is shown.

   With "in title or summary", an article with "[QLD]" in its summary but not its title is also hidden. `%`, `_`, `*` and brackets in a keyword match only themselves (unit tests for `100%`, `a_b` and `[VIC]`).
5. **Inherited by All articles and everything else.** For any rule on a feed or folder, a matching article is absent from all of these:
   - the feed list, the folder list and All articles;
   - every topic chip list, and Recommended order;
   - `GET /api/counts` (the total, folder and subscription counts, so the drawer badges too) and `GET /api/counts/topics`;
   - mark all as read: a hidden unread article stays unread and is never written by mark all as read, with or without a topic.

   A rule with the scope "All feeds" applies to every feed. Tests cover each list shape (All, folder and feed, each with unread and all, newest and recommended) and each count.
6. **Folders cover feeds added later.** Given a folder rule:
   - when I subscribe to a feed in that folder, move an existing feed into it, or import OPML into it, then that feed's matching articles are hidden: existing ones at once (ADR 0023 §5), new ones when they are linked;
   - when I move a feed out of the folder, or delete the folder, then articles hidden only by that folder's rules reappear, and unread ones are counted again;
   - deleting a folder deletes its rules, and unsubscribing deletes the feed's rules along with the subscription.
7. **Retroactive.** Given articles I already have, when I create, edit or delete a rule, then in the same request every hidden, held and unread article in the affected feeds is re-evaluated, and so are the newest 1,000 read ones. Older read ones are left as they are and age out (ADR 0023 §5). `changed` reports `{ hidden, shown }`. Deleting a rule never leaves an article hidden by it. Hiding never changes read state, so an unread article that is hidden and then shown again is still unread.
8. **Late tags: held until tagged (the Q24 default).** Tests use a fake clock and a fake tagger.
   - Given a topic rule in scope and a new untagged article, then it is linked as held. It is absent from every list and count in AC5, and it is in the hidden list as "Waiting for topics".
   - When the tag step tags it, the same batch makes it hidden (the topic matches) or visible (otherwise). This includes "tagged, no topic" and fallback tags.
   - When a fallback tag is later upgraded (ADR 0021 amendment 3) and the topic changes, the article is evaluated again.
   - Given the tag step hasn't tagged it within 90 minutes of the article's `fetched_at` (no `AI` binding, or failures), then the next hourly maintenance run releases it and applies keyword rules only. So nothing is held for longer than about 2.5 hours.
   - An article in a feed with only keyword rules is never held.
9. **Show hidden: nothing is lost silently.** The Filters panel of every list has a "Show hidden" switch.
   - Its label shows the count from `GET /api/counts/hidden`, as "1,000+" above the scan limit. The count is requested when the panel opens and is not polled.
   - Turning it on switches the list to that view's hidden and held articles (`GET /api/entries?hidden=only`), newest first, read and unread.
   - Each row says why it's hidden. UX writes the copy, for example "Hidden by Sport · World news folder" or "Waiting for topics".
   - In this mode the tick (mark all as read) and the topic chips aren't shown.
   - Opening one works like any other article.
   - With nothing hidden, the switch is off and says so (copy from UX).
   - The mode is in the URL (`?hidden=1`), so Back from an article returns to it.
10. **Search still finds hidden articles.** `POST /api/search` returns hidden and held articles that match, with `hidden: true` and `hiddenBy`, and the result row says "Hidden" (UX). Search reads no extra rows for this: a test compares `rows_read` with and without a rule.
11. **Managing rules.**
    - In Manage, a feed's options sheet and a folder's row each have "Filters". It lists that scope's rules, with Add, Edit and Delete.
    - Settings has "Filters" (`/settings/filters`). It lists every rule grouped by scope (All feeds, then folders, then feeds, each alphabetical), with Add (for any scope), Edit and Delete.
    - Adding or editing a rule shows how many of the articles I have now it would hide (`POST /api/hide-rules/preview`) before I save.
    - Deleting asks for no confirmation. It shows a toast with Undo ("Filter deleted. 12 articles are back."), and Undo re-creates the rule.
    - A failed save rolls back and shows a toast.
    - When a topic rule's scope means articles will be held, the editor says so (UX copy, with a stronger warning for "All feeds").
    - Every control works by keyboard and with a screen reader.
12. **Isolation.** Given users A and B subscribed to the same feed, when A adds "Topic: Sport" on it, then B's lists, counts, search and hidden list don't change, and the shared `entries` row doesn't change. B can't read, change or delete A's rule (`404`). Each new route is in the route table, with B-against-A cases for every ID input (ADR 0012):
    - the rule ID in the path;
    - `scope.id` (folder or subscription) in the body;
    - `id` on `GET /api/counts/hidden` and on `GET /api/entries?hidden=only`.
13. **Security.**
    - Patterns are bound parameters, matched with `instr`. There is no `LIKE` or `GLOB`, and no SQL is built from user text (lint, plus a test that uses `'); DROP TABLE` as a keyword).
    - Rule text is rendered as text, never as HTML.
    - Rule routes need a session, writes pass the CSRF check, and every route is under the `API_RL` limit.
    - Keywords are never logged.
14. **Cost check (measured, and recorded in spec §9 and ADR 0023).** Tests read D1 `meta`:
    1. `GET /api/counts`, unread list pages (All, folder and feed) and Recommended read the same rows with and without rules (NFR-7 unchanged).
    2. A folder page with Unread only off reads at most its NFR-7 bound plus the folder's hidden rows.
    3. Rows written per event match the ADR 0023 §6 table, within 1: linking a visible, hidden or held article; releasing to visible and to hidden; applying a hide or a show, for unread and read rows.
    4. A refresh still makes at most 17 statements. A full tag run stays under 50 D1 queries and 50 subrequests.
    5. A rule save over 1,000 unread and 1,000 read rows with 10 rules is measured (rows read and written).
    6. The daily cap holds. Given `hide:writes` near 10,000, a create or edit whose estimate would pass it returns `429 rate_limited` with `Retry-After` and `details.wouldChange`, and writes nothing. A delete, a feed move and a folder delete still succeed and are counted.
    7. Rule routes stay within the API CPU target (p95 ≤ 5 ms, measured in workerd).

    Any steady-state figure above 2% of a daily quota in scenario A goes back to the PM before merge.
15. **Retention and other steps.**
    - A hidden article is deleted 30 days after publication, read or unread, by retention step 1.
    - The image step (TID-071) skips and drops an entry whose only unread rows are hidden (`hidden = 1`). It doesn't skip held ones.
    - The cross-feed duplicate probe ignores the user's `hidden = 1` rows (ADR 0023 §9).
16. **Layout and themes.** The rule editor, the Filters lists in Manage and Settings, the Show hidden switch and the hidden list work at 375 px and 1280 px, in light and dark, and at 200% text. Tap targets are 44 px. CSS classes and CSSOM only. UX reviews them in `docs/ux/reviews/tid-079/`.
17. **Tests and docs.**
    - Unit tests: the visibility expression, with one table of cases run through every write path (link, tag, apply, release); the pattern lower-casing; validation.
    - Integration tests for each AC.
    - E2E, mobile-light: add the Sport rule to a folder, see an article leave the folder and All and the count drop, use Show hidden, delete the rule and Undo.
    - E2E, desktop-dark: the OzBargain keyword rule from Settings.
    - Spec §3.10, §6, §7.10, §8, §9 and §11 match the build. Deviations go in an amendment to ADR 0023.

**Out of scope:**

- a "mark as read" action instead of hiding (TID-044's original idea; hiding covers it);
- whole-word, regex, wildcard or "starts with" matching;
- matching the full article body (`content_html`), the author or the URL;
- Unicode case folding beyond A to Z;
- "only show" (allow-list) rules, and exceptions;
- rules on starred articles (M2);
- per-rule hit statistics;
- re-evaluating read articles older than the newest 1,000 in scope;
- exporting rules in OPML;
- showing hidden articles mixed into the normal list (Show hidden is its own mode);
- faster tagging for held articles (ADR 0023, "Revisit when").

## Search (owner request 2026-11-30, ADR 0022)

The owner asked for search on 2026-11-30, scoped to the list they're in: "I might search within my formula 1 folder for Hamilton - which only returns Lewis Hamilton results. But search Hamilton in 'all articles' might return articles from world news about Hamilton the musical." ADR 0022 measured the options and chose SQLite FTS5 for keyword **Matches** (TID-080), plus a bounded embedding search for **Related** (TID-081). It replaces the M3 spike TID-041. UX: `docs/ux/screens/search.md` (branch `tid-080-search-ux`). Spec: §2, §6.1, §6.5, §7.3, §7.6, §8.9, §9, §10.8, §10.9, Q21 to Q23.

### TID-080: Search within the current list (All, folder or feed)

- **Agents:** UX (designed: `docs/ux/screens/search.md`), SE, QA, UX (review), PM
- **Depends on:** TID-021 (retention), TID-078 (topic chips and the `topic` filter), TID-068 (change feed URL: a link path)
- **Release:** R4
- **Status:** Built (2026-11-30, branch `tid-080-search`, SE). Owner answered Q21 to Q23 yes (2026-11-30). **Entry point changed by the owner on 2026-11-30:** a header search icon button between Mark all as read and Filters, with the search bar dropping down from the top edge, instead of the top-of-list search row (UX doc updated). AC1's production check was done by the orchestrator on 2026-11-30 on a throwaway remote D1 database: production D1 accepted the DDL, the backfill, `bm25` ranking, prefix, accent folding and delete-by-rowid, so no fallback (ADR 0022 Amendment 1). AC13 (production cost check after deploy) is still to do. **Measured at build: search reads about 3 rows per matching entry, not 1 (ADR 0022 Amendment 1, spec 9.5).**

**User story:** As the owner, I want to search the titles and summaries of my articles within the list I'm looking at (All articles, a folder or a feed), so that I can find a story I've seen or missed, for example "Hamilton" in my Formula 1 folder, without results from unrelated feeds.

**Design:** ADR 0022 sections 1 to 6 and spec §8.9. Matches only. The Related section is TID-081, so with this story alone the screen shows one ranked list with no headings (UX "If the backend returns one blended list"; no Related slot).

**Acceptance criteria**

1. **Migration and production check.** Given a populated 0013 database, when `0014_search.sql` applies, then `entry_search` exists as `fts5(title, summary, content='', contentless_delete=1, tokenize='unicode61 remove_diacritics 2')`. Every entry that has content and is held by at least one user is indexed exactly once. Purged entries, tombstones and entries no one holds are not indexed, and no other table changes. A test covers each part. Before merge, the engineer applies the migration to a throwaway remote D1 database (`wrangler d1 create`, then delete it) to confirm that production D1 accepts `contentless_delete`. If it doesn't, they use the ADR 0022 fallback (external content), record it as an amendment, and tell the PM.
2. **Every link path indexes.** Given a new entry that a refresh links to a subscriber (unread, or read on a first fetch), or existing entries linked by a new subscription or by a change of feed URL, then each one is searchable straight after that batch commits. An entry linked to a second user, or linked again, is not indexed twice: a test shows one posting (a search returns it once and `rowid` appears once). A guard test fails if a statement that inserts into `user_entries` is added in `apps/worker/src` without the index insert in the same batch.
3. **Removal.** Given maintenance purges an entry's content (§7.6 step 3) or deletes a dead feed's entries (step 5), then the same batch removes them from `entry_search`, and a search no longer returns them. Removing an ID that isn't indexed is harmless (tested).
4. **Scope.** Given user A with a folder "Formula 1" (feeds F1a and F1b) and a world-news feed, where F1a has "Lewis Hamilton wins in Brazil" and world news has "Hamilton the musical returns", then:
   - with `view=folder` and the F1 folder's ID, "hamilton" returns only the F1a article;
   - with `view=all`, it returns both;
   - with `view=feed` and the world-news subscription, it returns only the musical.
   Given `view=all` with `topic=formula-1`, then only articles tagged Formula 1 in any slot are returned. `topic` with `folder` or `feed`, or an unknown or retired topic, is `400 validation_failed`.
5. **Read and unread, and the window.** Given matching articles that are read and unread, then both are returned (with `isRead` set), whatever the Unread only setting. Given an article whose `user_entries` row retention has deleted, then it isn't returned even when another user still holds it.
6. **Fuzzy rules (ADR 0022 §2), one test each:**
   - "HAMILTON" and "hamilton" return the same results;
   - "perez" finds "Pérez", and "Pérez" finds "Perez";
   - "hamil" finds "Hamilton";
   - "f1" and "ai" match only those tokens, so "ai" doesn't return an article whose only match is "said" or "airline";
   - "hamilton" finds "Hamilton's";
   - "lewis hamilton" needs both words, in any order;
   - `"lewis hamilton"` in quotes needs them adjacent;
   - "hamiltn" finds nothing.
   A match in the summary only is found.
7. **Ranking.** Results are ordered by `bm25` with title weight 3 and summary weight 1, then newest first, then entry ID. Given two otherwise equal articles, one matching in the title and one in the summary, the title match comes first. At most 50 items are returned. `more` is true when a 51st exists, and false otherwise.
8. **Input handling and safety.**
   - `q` is NFKC-normalised, trimmed and whitespace-collapsed, and must be 2 to 100 characters, otherwise `400 validation_failed`.
   - The body is strict: unknown keys get `400`.
   - At most 8 terms are used.
   - The query is never passed through as FTS5 syntax. Inputs such as `title:x`, `NEAR(a b)`, `a OR b`, `-x`, `^x`, `"`, `*`, `)` and a 100-character run of quotes each return `200` (possibly empty), never `500`, and a test checks the generated expression.
   - A query with no letters or digits ("!!") returns `200 { items: [], more: false }`.
9. **Isolation and authorisation.**
   - Without a session, `401`; with a bad Origin, `403 csrf_failed`.
   - User B searching for a word that is only in user A's articles gets nothing.
   - B passing A's folder or subscription ID gets `404 not_found`. Both cases are added to the isolation suite and the route table.
   - B's results never include an entry B doesn't hold, even when A holds an entry with the same words.
10. **Privacy.** The query text is in no log line, error message or response header. A test captures the logs of a search and of a failing search and finds no query text. The route is `POST`, so the query is never in a URL. Responses carry `Cache-Control: no-store`. The only log is a counts-only `search` line (`results`, `rowsRead`, `ms`).
11. **Read cap.** Given the `search:reads` counter for today is at or above `SEARCH_DAILY_READS` (400,000), then search returns `429 rate_limited` with `Retry-After` set to the seconds until 00:00 UTC, having read only the counter. Otherwise, after the search the counter grows by that statement's `meta.rows_read`. The counter resets with the UTC day. Tests use a fake clock.
12. **Measured cost (tests read `meta`).**
   - Indexing writes 1 metered row per entry.
   - The duplicate guard reads 1 row per entry.
   - Removal writes 1 row per entry.
   - A search in a seeded 4,000-entry database reads at most (entries matching in the index + 4 × results + 10) rows, for a rare word, a common word and no match, in All and in a folder. A no-match search reads at most 10.
   - A static check (or test) shows the search statement drives from `entry_search` (`CROSS JOIN` or the equivalent), so a no-match query never walks `user_entries`.
   - The figures go in spec §9.4 and §9.5 if they differ from ADR 0022.
13. **Production cost check (after deploy, PM with the orchestrator).**
   - On the first full UTC day after deploy, the orchestrator records, from `d1AnalyticsAdaptiveGroups` and the maintenance `daily` line, the day's rows written, rows read and database size against the day before.
   - In the deployed Worker's log it also records the `rows_written` of one refresh batch that indexed entries, so we learn whether production D1 meters FTS5 shadow writes.
   - The results go in spec §9.9. If writes per indexed entry exceed 4, the PM revisits ADR 0022.
14. **UI, as `docs/ux/screens/search.md`:**
   - **Entry and scope.** (Changed by the owner, 2026-11-30: a header icon button, "Search {list name}", between Mark all as read and Filters; the bar drops down from the top edge.) On All, folder and feed lists, and the "/" key on a keyboard. The scope strip with the widen and narrow button, with Back returning to the list the search was opened from.
   - **Querying.** The 300 ms debounce, the 2-character minimum and immediate run on Enter.
   - **Results.** Read rows dimmed. The matched words highlighted in titles and snippets as text, never as HTML. The cap note when `more` is true. The end-of-results widen button.
   - **States.** Too short, loading, no results (narrow and All copy), error, rate limited (toast), offline (cached queries only).
   - **Recent searches.** Kept only in `localStorage`, cleared on sign-out.
   - **Behaviour off in search.** No mark-read-on-scroll and no pull to refresh. Opening a result and going Back returns to the same results and scroll position. Previous and Next walk the results.
   - **Topic chip.** A chosen chip carries into the scope ("Search Formula 1"), and widening drops it.
   - **Layout.** Works at 375 px and 1280 px, in light and dark, and at 200% text. CSS classes and CSSOM only.
15. **Tests and docs.**
   - Unit tests cover the expression builder, highlight splitting (a title containing `<script>` and `&amp;` renders as text) and URL state.
   - E2E covers mobile-light (search "hamilton" in a folder, then widen to All, open a result, go Back) and desktop-dark (search from All with a topic chip).
   - `npm run typecheck`, `npm run lint` and `npm test` pass.
   - Spec §8.9 matches the build, and so do the `docs/DEPLOYMENT.md` note on `wrangler d1 export` and the cost lines in §9.

**Out of scope:**
- **Related:** results by meaning (TID-081).
- **Fuzzier matching:** typo tolerance or "did you mean"; stemming ("racing" for "race"); substring matches inside words ("milton").
- **What is searched:** article bodies (`content_html`), author or feed-name search, and articles already purged by retention.
- **Results:** sorting by date, paging past 50, and filtering results by read state.
- **Elsewhere:** saved searches and search from the drawer.
- **Server-side history:** search history on the server.

### TID-082: Search: remove the scope strip and widening

- **Agents:** SE, QA, UX (copy and doc updates in `docs/ux/screens/search.md`), PM
- **Depends on:** TID-080 (live in production)
- **Release:** R4
- **Status:** Built (2026-12-01, branch `tid-082-search-scope-strip`, SE). Owner decision 2026-12-01; no ADR (no stack, free-tier or API change).

**User story:** As the owner, I want search to stay out of my way when I open a result, so that an article never shows a "Searching Tech | Search all articles" strip over its body, and I'll browse to All articles when I want to search everything.

**Owner's words (2026-12-01, with a screenshot from the installed iPhone app showing the strip over the article body, just under the article's header):** "I don't need the 'searching tech' or link to all. I'll just browse to all articles if I need it."

**Cause of the overlap:** the search header was `z-[31]`, the same level as the article layer's header and above the article body (`z-30`), so everything in the search header below the field showed through over the article.

**Acceptance criteria:**
1. **No scope strip.** The search header is Back and the field only. There is no "Searching ..." line.
2. **No widening.** No "Search all articles" or "Search Formula 1 only" button anywhere (header, end of results, no-results state), no "Not here? Try all your articles." line, no "Searching all articles" announcement. Search covers the list it was opened from, and the topic chip when opened from All articles. The no-results body is "Try fewer or different words." with no button.
3. **URL.** The SPA no longer writes `scope=all`. A stale `?scope=all` in an old link or bookmark is ignored: the request is for the list in the path and the layer looks the same as without it. The API (`POST /api/search`) is unchanged.
4. **Layering.** The search layer sits below an article opened from it. Search header `z-[29]`, results `z-[28]`; article scrim and body `z-30`, article header and bar `z-[31]`; the shell `z-20`; toasts `z-40`. At 375 px, light and dark, with an article open from a folder search, no element of the search layer is the topmost element anywhere on screen, and just below the article's header and in the body the topmost element belongs to the article layer.
5. **Round trip.** Back from that article returns to the results with the query in the field and the scroll position unchanged, and the results are on top again.
6. **Behaviour kept.** Header drop and lift, the article's close slide-out and edge swipe back, the offline banner, toasts, Recent searches, focus handling and history behaviour (TID-070) are unchanged.
7. **Docs.** `docs/ux/screens/search.md`, `docs/ux/FLOWS.md` 2.10, `docs/ux/DESIGN_SYSTEM.md` 13.3 and 13.5 and spec §8.9 and the routes table no longer describe the strip or `scope=all` from the SPA.

**Out of scope:** any change to the API or to `view: "all"` handling; a way to switch scope from inside search; ADR 0022's wording (it still mentions the SPA's `scope=all`; the PM may want to annotate it).

**Tests:** unit (`lib/search.test.ts`, `SearchLayer.test.tsx`: no strip, no widen controls, stale `scope=all` ignored) and e2e (`e2e/specs/tid-080-search.spec.ts`: the owner scenario without widening, the 375 px regression for AC4 and AC5 in light and dark).

### TID-083: Article view restyle with a full-width hero image

- **Agents:** UX (design, done), SE, QA, UX (review), PM
- **Depends on:** TID-075 (glass header), TID-078 (topic tags), TID-082 (layering)
- **Release:** R4
- **Status:** Built (2026-12-03, branch `tid-083-article-hero`, SE). Needs a real-iPhone check (status bar, curtain, glass fade; `docs/ux/screens/article-hero.md` sections 12 and 16). Design in `docs/ux/screens/article-hero.md` and `docs/ux/DESIGN_SYSTEM.md` 14; mock-ups in `docs/ux/reviews/tid-083-design/`. No API, worker, data or free-tier change, so no ADR.

**Owner's words (2026-12-03):** "For the news article view screen - can you stylise it a little more, with the article image, full width at the top. This one looks kind of cool."

**Owner decisions (2026-12-03):** keep the iOS status-bar style as it is (no `black-translucent`); use the pinned-photo "curtain" scroll (off under reduced motion); no bookmark button; articles without a hero get the new kicker, date and author structure too; desktop gets the rounded lead image in the column.

**User story:** As the owner, I want an article to open with its picture across the top of the screen and the headline below it, so that reading feels like a news app and not a plain text page.

**Acceptance criteria**

1. **Hero.** Below `lg`, an article whose entry has a usable `imageUrl` shows the photo full width from y 0 at 375 px, `safe-top + clamp(160px, 34dvh, 340px)` tall, with the content card overlapping it by 28 px and rounded 28 px at the top, in light and dark.
2. **Floating controls.** Back and Open original are 44 x 44 round glass buttons over the photo, readable on a black and a white photo in both themes (icon contrast at least 3:1), keyboard-focusable with a visible focus ring.
3. **Scroll.** The photo stays pinned and the card slides over it. When the card's top edge reaches the header, the glass header (list name, Back, Open original) fades in; scrolling back up reverses it. With reduced motion the photo scrolls away and the fades are instant.
4. **Fallbacks.** An entry with no `imageUrl`, an image that fails, an image under 300 px wide (or needing more than 1.33x upscaling), or one a list row already measured as small shows the plain layout: no hero box, no broken-image icon, no layout shift after load (for the first two cases and known small or broken images, decided before paint).
5. **Structure.** With or without a hero the article shows kicker (feed name), title, date, "By author" (if any), topic tags and body, in that order, with no dangling separator.
6. **Duplicate image.** When the body's first image is the hero's picture it appears once; a caption stays.
7. **Behaviour kept.** Slide-in, edge swipe-back (installed app), Back, Previous/Next, the bottom bar, the installed app leaving no history (TID-070), and the TID-082 layering are unchanged. Existing article test IDs are kept.
8. **Desktop.** At 1280 x 800 the header is the normal glass bar and the photo is a 2:1 rounded lead image in the column, with no overlap or floating buttons.
9. **Text size.** At 200% text at 375 px there is no horizontal scroll and nothing overlaps the buttons.
10. **Clean.** No `style=` attributes in the markup, and no new network request.

**Out of scope:** a bookmark button, a topic kicker, an author avatar, `black-translucent` status bar, hero on phone landscape, any API change.

**Tests:** unit (hero decision, collapse rules, `sameImage`, duplicate hiding, `isKnownBroken`) and e2e (`e2e/specs/tid-083-article-hero.spec.ts`: 375 px light and dark and desktop).

### TID-084: Glass header (iOS "liquid glass" restyle)

- **Agents:** SE, QA, UX (review), PM
- **Depends on:** TID-075 (glass header and reveal drawers), TID-080/082 (search layering), TID-083 (article hero and its round buttons)
- **Release:** R4
- **Status:** Built (2026-12-05, branch `tid-084-glass-header`, SE). Needs a real-iPhone check (status-bar seam, blur fade, glass on a photo). Design in `docs/ux/DESIGN_SYSTEM.md` 15; screenshots in `docs/ux/reviews/tid-084/`. No API, worker, data or free-tier change, so no ADR.

**Owner's words (2026-12-05):** "Could you make the header more like this one - the iOS glass style icons/buttons, blurry background." Reference: `docs/ux/reviews/header-glass/reference.png` (another app, iPhone).

**User story:** As the owner, I want the header to float over the list as glass controls on a soft blur, like an iOS app, so that the app looks native and the page feels taller.

**Acceptance criteria** (mobile first, 375 px, light and dark)

1. **No bar.** Below `lg` the header has no solid background and no bottom border. The list scrolls up under it, and the area under the status bar and header is a blur (`backdrop-filter` with a `mask-image` gradient, `-webkit-` prefixed) that fades out downward. The top of it is solid canvas, so the status-bar strip runs on without a seam. `--header-h` is unchanged, so the content padding is too.
2. **Disc.** The Menu (lists, settings, manage), Back (settings, manage, article, search) and the search Back are 44 x 44 round glass discs: translucent, a light rim, a soft shadow, a backdrop blur.
3. **Pill.** The right-hand actions of a screen (Mark all read, Search, Filters; New folder on Manage; Open original on an article) are grouped in one glass pill, at least 44 px high, each action at least 44 px wide, with no glass of its own. A screen with no actions shows no pill.
4. **Title.** The title is plain text on the blur and stays readable over a busy list. Long names truncate or clamp exactly as before (two lines).
5. **Article.** In the collapsed state, and with no hero, the article uses the same discs, pill and blur. The hero's expanded state looks as in TID-083 (round glass Back and Open original over the photo, no blur layer, no title).
6. **Search.** The search header has the same blur and a glass Back disc; the field is unchanged.
7. **Contrast and focus.** The icon on the glass reads at 3:1 or better over a black and a white background in both themes. Every control shows the keyboard focus ring, round and inside the control.
8. **Fallbacks.** With no `backdrop-filter` support, or with `prefers-reduced-transparency: reduce`, the header layer and the controls are opaque canvas (the header keeps a hairline) and nothing becomes unreadable.
9. **Desktop (lg and up).** Keeps the TID-075 bar (in-flow beside the sidebar, blurred, with a hairline underneath) because there the header is a row in the content column, not a floating layer over a full-bleed list; the discs and pill are used at every width so the controls match.
10. **Kept.** TID-075 reveal drawers (the header moves with the page card), TID-080/082 search layering (z-index order), TID-083 hero, edge swipe-back, the bottom bar, and the 44 px touch targets are unchanged. No `style=` attributes, no new `--c-*` token left out of `DESIGN_SYSTEM.md`.

**Out of scope:** an animated or refractive "liquid" effect, glass on the bottom bar or the toasts, true multi-layer progressive blur, any API change.

**Tests:** unit (article controls) and e2e (`e2e/specs/tid-084-glass-header.spec.ts`: the discs and pill at 375 px light and dark, blur, no bottom border, contrast, reduced-transparency fallback, desktop bar); `tid-075`, `tid-083` and `tid-006` specs updated for the new markup.

### TID-085: Glass header v2 (Claude-style layout, glassier)

- **Agents:** SE, QA, UX (review), PM
- **Depends on:** TID-084
- **Release:** R4
- **Status:** Built (2026-12-05, branch `tid-085-glass-header-v2`, SE). Needs a real-iPhone check. Design in `docs/ux/DESIGN_SYSTEM.md` 15; screenshots in `docs/ux/reviews/tid-085/`. No API, worker, data or free-tier change, so no ADR.

**Owner's words (2026-12-05), after checking TID-084 on an iPhone:** "It's progress, but I don't think it's there. It needs to be glassier. Try a layout similar to the Claude one attached. Can the menu icon be like Claude's attached?" References: `docs/ux/reviews/header-glass/reference-claude.png` (target), `owner-iphone-v1.png` (TID-084 on the phone).

**User story:** As the owner, I want the header to be three floating glass shapes on a frosted, fading backdrop, like the Claude iOS app, so that it reads as glass and not as a tinted button.

**Acceptance criteria** (mobile first, 375 px, light and dark)

1. **Layout.** One row of three glass shapes below `lg`:
   - Left: a 44 px round disc with Menu, or Back.
   - Centre: a glass pill with the screen title, bold and centred, taking the free width. Long titles truncate to one line. Under it an optional smaller second line, centred: the context line the header already had (the topic's "All articles"), else the list's unread count ("8 unread", from the counts the shell already holds, no new request), else nothing and the title is centred vertically. The folder or feed emoji stays with the title.
   - Right: the glass action pill as in TID-084 (Mark all read, Search, Filters; New folder on Manage; Open original on an article). At 375 px all three actions keep 44 px targets and the title pill stays at least 120 px wide.
   - Article: Back disc, a pill with the list's name (hidden while the hero is expanded, as TID-083), Open original on the right. Search: Back disc and the search field as the centre pill. Settings and Manage: the same pattern.
2. **Glassier.** The controls are about half-transparent canvas, with a stronger blur and more saturation, a bright 1 px rim, an inner top highlight and a larger, softer shadow; dark mode has a dark translucent fill and a subtle light rim. Icons keep 3:1 over a black and a white backdrop in both themes. The opaque fallbacks (reduced transparency, no `backdrop-filter`) stay.
3. **Frostier backdrop.** Content under the header is washed to near-canvas and heavily blurred, at full strength behind the controls, then fades out smoothly over about 2 rem below them. The solid strip under the status bar stays, with no seam. `--header-h` stays the header's measured height.
4. **Menu icon.** Two horizontal round-capped lines in a custom inline SVG, the lower about 65% of the upper, both starting on the left, the same stroke weight as the lucide icons. The accessible name stays "Open navigation".
5. **Desktop (lg and up).** Keeps the TID-084 bar; the title is plain text on it, as before.
6. **Kept.** TID-075 reveal drawers, TID-080/082 search layering, TID-083 hero, swipe-back, 44 px targets, visible keyboard focus, no `style=` attributes, new `--c-*` tokens in `DESIGN_SYSTEM.md`.

**Out of scope:** an animated or refractive effect, glass on the bottom bar or toasts, any API change.

**Tests:** `e2e/specs/tid-085-glass-header.spec.ts` supersedes `tid-084-glass-header.spec.ts` (layout, no overlap at 375 px and 200% text, truncation, menu icon, contrast, fallbacks); `tid-075`, `tid-078`, `tid-080` and `tid-083` specs adjusted where they assumed the old title.

### TID-081: Related results by meaning in search

- **Agents:** SE, QA, UX (review), PM
- **Depends on:** TID-080, TID-067 (embeddings and the embed budget)
- **Release:** R4
- **Status:** Ready after TID-080. The owner's answer to Q22 can come during the build; work goes ahead on the default.

**User story:** As the owner, I want search to also show a few articles that are about the same thing even when they don't contain my words, so that a misspelling or different wording still finds the story.

**Design:** ADR 0022 §7 and spec §8.9. A separate request after Matches. It never delays, hides or breaks Matches.

**Acceptance criteria**

1. **Endpoint.** `POST /api/search/related` with `{ q, view, id?, topic?, exclude: string[] }` (the same rules as TID-080 for `q`, `view`, `id` and `topic`; `exclude` is 0 to 50 numeric strings, else `400`) returns `200 { items: EntrySummary[] (0 to 10), status: 'ok' | 'unavailable' | 'failed' }`.
   - It embeds the normalised query with one `@cf/baai/bge-small-en-v1.5` call, counted in the embed budget (`ai:tokens`).
   - It scores the newest `RELATED_CANDIDATES` (1,000) embedded entries in scope.
   - It drops excluded IDs and those under `RELATED_MIN_COSINE`, and returns the rest by cosine, descending.
2. **Cut-off calibrated.** Before merge, the engineer sets `RELATED_MIN_COSINE` using the TID-077 gold sample (`docs/testing/topic-tagging-2026-11-26/sample.json`) and 20 short queries (names, topics and misspellings), within **20 neurons**. The rule: at least 70% of returned items share the query's intended topic, and a nonsense query returns nothing. The method, queries and result are recorded in `docs/testing/search-2026-11-30/README.md`. Starting value 0.60.
3. **Unavailable and failed.**
   - With no `AI` binding, or with the embed budget unable to cover the call, the response is `status: 'unavailable'` with no AI call and no candidate read.
   - When the AI call throws, times out (5 s) or returns a malformed vector, the response is `status: 'failed'`, and nothing is charged beyond the reads made.
   - The UI shows the UX copy for each state, with Matches unaffected.
4. **Coverage limit stated.** Entries without an embedding (linked only as read, or stored before migration 0008) are never Related candidates. In All, only the newest 1,000 embedded entries are considered. A test shows that an older entry outside the newest 1,000 isn't scored.
5. **Cost and CPU.**
   - A request reads at most 2 × 1,000 + 4 × 10 + 10 rows, measured.
   - Scoring 1,000 vectors in workerd takes under 5 ms median, recorded in spec §9.7 (ADR 0022 measured 2 ms).
   - Rows read are added to the `search:reads` counter, and a spent cap returns `429` as in TID-080 AC11.
6. **Isolation and privacy.** Results are only the caller's entries, in scope (the TID-080 AC9 cases, repeated). Excluded IDs that aren't the caller's are ignored. The query and its vector are never logged or stored.
7. **UI.** The Related section, its "Similar in meaning" hint, its loading, unavailable and failed states, "No exact matches" with Related shown, and Previous and Next walking Matches then Related, as `docs/ux/screens/search.md`, at 375 px and 1280 px in both themes. E2E covers Related with a fake AI binding.

**Out of scope:** Related beyond the newest 1,000 embedded entries in scope, embedding entries that have no vector for search's sake, mixing Related into the Matches ranking, and showing similarity scores.

## Story grouping (owner request 2026-12-10, ADR 0024)

The owner follows several news feeds that publish articles on the same event and wants them grouped in unread lists, as one card with a sideways row of panels, one per source. They agreed the approach on 2026-12-10: reuse the TID-067 embeddings (no new AI calls), group in or right after the embed step, a calibrated threshold constant, and opening one article marks only that one read. Spec: §1.4, §2, §3.11 (FR-SG-1 to FR-SG-6), §6.1, §6.5, §7.7, §8.2, §8.5, §8.6, §9, §10.8, §11.3, NFR-7, R15, Q25 and Q26.

### TID-086: Group related unread articles into stories

- **Agents:** UX (design first: `docs/ux/screens/story-cards.md`), SE, QA (including the calibration labelling), UX (review), PM (calibration sign-off and acceptance)
- **Depends on:** TID-067 (embed step, `entry_embeddings`, `Recommender`, Recommended ranking), TID-078 (topic chips), TID-079 (hidden flag, unread indexes), TID-061 (cross-feed duplicates), TID-026 (mark-read-on-scroll), TID-048 (row read actions)
- **Release:** R4
- **Status:** Ready. UX designs the card first. The thresholds are set by the calibration run (AC5) before merge. Q25 (counts: articles) and Q26 (scroll past marks all read) answered by the owner on 2026-12-10.

**Owner's words (2026-12-10):** they subscribe to several news feeds that publish articles on the same event. In unread lists only, articles about the same event should be grouped and, on mobile, shown as one card with a horizontally scrolling row (one panel per source). Read articles are not grouped.

**User story:** As the owner, I want articles from different feeds about the same event shown as one card in my unread lists, so that I see each event once, can pick the source I want, and can clear the whole event in one tap.

**Terms.**

- A *story* is a set of articles that the group step has labelled with the same `entries.story_id` (ADR 0024 §2). The label is global; what a user sees is decided per user at list time.
- A *card* is one list item showing a story: its *lead* (the story's first article in the list's order) and up to 9 *panels* more.
- A member *qualifies* for a list when the ungrouped list would show it: the caller's own article, in the same view and topic, `hidden = 0`, fetched at or before the list's `asOf`, and unread at `asOf` (spec §8.6).

**Acceptance criteria**

1. **Migration.** Given a populated 0015 database, when `0016_story_grouping.sql` applies, then `entries` gains a nullable `story_id INTEGER` and the partial index `entries_story` exists (`WHERE story_id IS NOT NULL`). No existing value changes, no row is queued, and the migration's `rows_written` is 0 (measured). Every existing list, count, Recommended, mark-all-read, search and retention query still runs (the TID-079 AC1 path test, re-run).
2. **When the group step runs.** Tests use fake embedders and a fake clock.
   - Given an embed run that stores embeddings for 19 entries, then the dispatcher calls `Recommender.groupEntries` 3 times (8, 8 and 3 IDs) in ascending ID order, each awaited before the next, in the same tick.
   - Given an embed run that stores nothing (idle, daily cap, AI error), then `groupEntries` is not called.
   - Without the `AI` binding it is never called.
   - The group step makes no AI call: the embed counters `ai:tokens` and `ai:entries` and the tag counter are unchanged by it.
   - Given `groupEntries` throws or D1 fails, then the error is logged as counts only, its entries keep `story_id` NULL, and the dispatcher, the refresh and the next embed run carry on.
3. **The matching rule.** Unit tests on the pure function with hand-made vectors, and one integration test through D1:
   - two entries from different feeds above both thresholds join one story whose `story_id` is the earlier one's id, and both rows are written;
   - a third entry joins that story when it passes both thresholds against it; an entry whose best match passes `STORY_MIN_COSINE` but whose mean over the story's members is under `STORY_MEAN_MIN_COSINE` stays alone (the chaining case: A close to B, B close to C, C far from A);
   - an entry whose only close match is from its own feed stays alone;
   - candidates fetched more than 48 hours ago, and those beyond the newest 500, are not compared;
   - a story with 10 members in the window takes no 11th;
   - an entry close to two stories joins only the best match's, and neither story changes;
   - two entries of one chunk that match each other end up in one story;
   - a `story_id` once set is never changed by a later run, and running the same chunk twice changes nothing the second time.
4. **Writes, measured.** A test reads `meta.rows_written`: 2 rows per entry labelled (a joined entry or a new root), 0 for an entry left alone, one write statement per call. The refresh still makes at most 17 statements and its rows written are unchanged; the embed step's rows written are unchanged.
5. **Threshold calibration on real data (before merge).** *(Manual, recorded; the method is ADR 0024 §7.)* The tester:
   - exports the last 7 days of embedded entries from production with a read-only query (vectors stay out of the repository);
   - labels a stratified sample of about 300 cross-feed pairs within 48 hours with cosine ≥ 0.70 (bands of 0.02, about 20 a band) as *same event*, *same topic, different event* or *unrelated*, using a written rubric with examples;
   - replays the shipped pure grouping function over the 7 days in fetch order and labels every multi-member story it makes.

   Then `STORY_MIN_COSINE` and `STORY_MEAN_MIN_COSINE` in `packages/shared/src/stories.ts` are set to the lowest values that give **pair precision ≥ 95%** (weighted by band population) and **story precision ≥ 90%**. Recall and the share of entries grouped are recorded, not gated. Everything (rubric, labelled pairs, replay stories, per-band table, chosen constants, export cost) goes in `docs/testing/story-grouping-<date>/README.md`. The PM reviews the pairs in the bands either side of the chosen threshold and signs off. **Stop rule:** if no values meet both targets, or the ones that do group fewer than a quarter of the labelled same-event pairs, the story stops and goes back to the PM and owner.
6. **List API.** `GET /api/entries` accepts `group=stories` (any other value is `400`). Given an unread list of All (with and without `topic`) or a folder, with `sort=newest` and `sort=recommended`, then `grouped` is `true`. Given a feed view, `state=all`, or `hidden=only`, then `grouped` is `false` and the items equal the ungrouped response. Without the parameter the response equals today's plus `grouped: false` and `story: null` on every item. No response field holds a story ID or another user's entry ID (a test scans the JSON).
7. **Cards.** Given stories seeded in D1 for one user:
   - a story with 3 qualifying members in All is one item: the newest member as lead, `story.members` the other two, newest first; with Recommended, the lead is the best-scored member;
   - in a folder, members from feeds outside the folder are not panels; with a topic chip, members without that topic are not panels;
   - a story with one qualifying member is a plain row with `story: null`;
   - a story with 12 qualifying members (seeded past the cap) gives a card of 10 and 2 plain rows;
   - a page of `limit=50` returns at most 50 items, each card counting once.
8. **Hide rules and held articles.** Given a story of 3 in which one member is hidden by a rule (`hidden = 1`) and one is held (`hidden = 2`), then the list shows a plain row for the visible one. When the rule is deleted and the held one released, the next load shows one card of 3. No hidden or held article is ever a panel (tested in All, folder and topic lists, both sorts).
9. **Cross-feed duplicates.** Given a story whose root is a duplicate copy that was not linked for the user (ADR 0017), then the user's other members still form a card and the unlinked copy is never a panel.
10. **Paging never repeats or skips.** Given 30 stories and 100 plain articles spread over 4 pages of `limit=25`, then paging to the end returns every qualifying article exactly once (as a lead, a panel or a plain row), in All, a folder and a topic list, newest first and Recommended (across the phase 1 to phase 2 boundary). The same holds when, between pages:
    - a lead already served is marked read;
    - a panel already served is marked read;
    - a new member of a story not yet reached arrives (it is not shown and does not hide that story);
    - a new member of a story already served arrives.

    A page that stops at the scan limit returns a non-null cursor, and the client keeps paging (as topic pages). A grouped request with an ungrouped cursor, and the reverse, is `400`.
11. **Counts, search and mark all as read.** `GET /api/counts` and `GET /api/counts/topics` return the same numbers and read the same rows with and without stories (articles, Q25). `POST /api/entries/mark-all-read` marks every unread visible article in the view up to `before`, panels included, and Undo restores them. `POST /api/search` and `POST /api/search/related` return the same results as before, with `story: null`.
12. **Reading.** In the SPA:
    - tapping a panel opens that article and marks only it read (`STORY_OPEN_MARKS = 'one'`); one `open` engagement signal is sent for it; going back shows the card with that panel read and the scroll position kept;
    - "Mark story read" marks the lead and every panel read through `POST /api/entries/read-state` in one call, optimistically within 100 ms, with Undo for 5 seconds, and rolls back with a toast on failure;
    - with mark-read-on-scroll on, a card that scrolls past marks all its articles read (`STORY_SCROLL_MARKS = 'story'`, Q26);
    - Previous and Next in the article view walk the lead, then the panels in order, then the next item;
    - unit tests show that flipping each constant changes only that behaviour (`'story'` on open marks the whole card; `'lead'` on scroll marks only the lead), and that `GROUP_STORIES = false` sends no `group` parameter;
    - the list query key includes `group` (§11.3), and "Mark story read" updates every cached list holding those articles and the counts.
13. **Card layout and themes.** At 375 px, in light and dark and at 200% text:
    - a card shows the lead panel and at least 24 px of the next panel; the row scrolls sideways with touch, and the swipe doesn't open the drawer, go Back or scroll the list;
    - each panel shows the source, title (at most 3 lines), relative time, thumbnail when there is one, and read state (not by colour alone);
    - "Mark story read" and each panel are 44 px tap targets; the card is a labelled group ("Story, 3 articles" or UX copy), panels are reachable in order by keyboard and screen reader, and reduced motion is respected;
    - the card works with each list layout (TID-060) and at 1280 px as UX specifies, alongside the glass header, pull to refresh and the reveal drawers.

    CSS classes and CSSOM only. UX reviews in `docs/ux/reviews/tid-086/`.
14. **Isolation.** Given users A and B subscribed to overlapping feeds, and a story with members in a feed only B follows, then A's card holds only A's articles (or is a plain row), and B's hide rule or read state never changes A's card. The group step writes nothing to `user_entries`. `group` is a fixed value, not an ID; the list route's existing isolation cases are re-run with `group=stories` (ADR 0012).
15. **Security.** No user input reaches the group step. The `group` parameter is validated against its one value. Titles in panels render as text, like rows today.
16. **Cost check (measured; recorded in spec §9 and an ADR 0024 amendment).** Tests read D1 `meta`:
    1. a group call over 500 candidates and 8 entries: rows read (estimate about 1,010) and written (AC4);
    2. a grouped page of 50 in All, a folder and a topic list, newest first, against NFR-7's grouped bound, and the same with Recommended (estimate +720 over the ungrouped page);
    3. counts, ungrouped lists, search and mark all as read: the same rows as without the feature;
    4. the migration: 0 rows written.

    From these, the day's figures for scenario A are restated in §9.4 and §9.5. If reads in A come out above 6% of the daily quota, or writes above 1.5%, it goes back to the PM before merge with the levers in ADR 0024.
17. **CPU.** The pure work of a full group call (decode 508 vectors, 8 × 500 cosines, choose stories) is measured in workerd over at least 40 runs: **p95 ≤ 5 ms**, recorded in spec §9.7. If it is over, `GROUP_CHUNK` is lowered until it passes, and the extra invocations and reads are recorded. Placing a grouped page in the Worker adds under 1 ms (measured). Each call logs one counts-only `story_group` line with no titles.
18. **Tests and docs.**
    - Unit tests: the matching rule (AC3), the placement and skip rule (lead, panel, plain row, the 10 cap, the `asOf` test), cursor encoding, the three constants.
    - Integration tests for each AC.
    - E2E, mobile-light: a card in All, swipe its panels, open one and go back, Mark story read and Undo.
    - E2E, desktop-dark: a card in a folder with Recommended on.
    - Spec §3.11, §6, §7.7, §8, §9, §11.3 and NFR-7 match the build. Deviations go in an amendment to ADR 0024.

**Out of scope:**

- an LLM step that confirms or splits groups (possible follow-up if AC5's targets can't be met or the owner reports bad groups; new ADR);
- grouping read articles, "All articles" lists (Unread only off), feed views, Show hidden or search results;
- grouping articles stored before the migration (no backfill), and regrouping when thresholds change;
- merging or splitting stories, moving an article between stories, or editing a story by hand;
- a generated story title or summary, and any per-story text;
- counting stories instead of articles (Q25), and per-story counts in the drawer;
- a user setting to turn grouping off or tune the threshold (the constants are the switch);
- matching across languages beyond what the model does, and same-feed follow-ups grouped on their own;
- "Also in" labels on plain rows.

### TID-087: Check feeds every 15 minutes, and tag new articles within about 10 minutes

- **Agents:** SE, QA, UX (copy in `docs/ux/screens/hide-rules.md` and `docs/ux/FLOWS.md`, then review), PM (cost check and acceptance)
- **Depends on:** TID-012 (dispatcher, lease), TID-016 (import first-fetch cap), TID-077 (tag step), TID-079 (held articles, release), TID-086 (group step runs before the tag gate)
- **Release:** R4
- **Status:** Ready. It fits the free tier: for the owner's 20 feeds every quota stays at about 15% or less, and tagging uses about 44% of its own cap (ADR 0025). Q27 (tag wait) has a default of 10 minutes, so it doesn't block the build.

**Owner's words (2026-12-10):** "Can we check feeds every 15 mins too, then 2 mins after feed check, run AI tagging."

**User story:** As the owner, I want my feeds checked every 15 minutes and new articles tagged a few minutes after they arrive, so that news reaches me sooner and articles in my topic-filtered folders aren't held back for up to an hour.

**Notes.** Feeds are leased one at a time by `next_fetch_at`, so there is no single "feed check" to wait 2 minutes after. Tagging is therefore triggered by the age of the oldest untagged article: at least 2 minutes old, and either 20 articles waiting or the oldest has waited 10 minutes (ADR 0025 §2). Tagging literally 2 minutes after every fetch would cost about 7,900 neurons a day, which is 99% of the tag cap (Q27). Unless an AC says otherwise, tests use the fake clock, a fake tagger that reports `usage`, and the workerd D1 meter (`meta.rows_read`, `meta.rows_written`).

**Acceptance criteria**

1. **Migration.** Given a database with feeds at `fetch_interval_s` 1800 and one at another value (for example 3600), when `0017_fetch_interval_15m.sql` applies, then every 1800 becomes 900, the other value is unchanged, `next_fetch_at` is unchanged for every feed, and the migration's `rows_written` equals the number of rows changed (measured: no index row).
2. **New feeds.** Given a subscribe, an OPML import and a change of feed URL (`POST /api/subscriptions/:id/url`) that each create a `feeds` row, then the row has `fetch_interval_s = 900`. A test fails if any `INSERT INTO feeds` relies on the column default.
3. **Every 15 minutes.** Given 20 `ok` feeds with staggered `next_fetch_at` and a fake clock run through 61 dispatcher ticks, then each feed is leased exactly 4 or 5 times, and every lease sets `next_fetch_at = now + 900`. Given a feed leased at `t`, it is not leased again before `t + 900`.
4. **Capacity and lag.** Given 300 due feeds, then all of them are leased within 15 ticks at 20 a tick. Given 320 feeds, none is skipped: every feed is leased within 16 ticks, in `next_fetch_at` order. The `refresh_dispatch` log line carries `lagS`, which is `now` minus the oldest `next_fetch_at` leased in that tick (0 when nothing is leased).
5. **Backoff is not faster.** Given a feed with `fetch_interval_s = 900`, when it fails for the 1st, 2nd and 5th time, then `next_fetch_at − now` is 3,600, 7,200 and 57,600 s, each within ±10% jitter, exactly as for a 1,800 s feed. Given a `Retry-After: 60` on a 429, then the wait is 1,800 s. Given 20 failures, the feed is `dead` and retried every 86,400 s. Given a `410`, it is `gone`. These are unit tests on `planFailure`, plus one integration test.
6. **Fresh-feed window.** Given a feed that already exists and was last fetched successfully 14 minutes ago, when another user subscribes, then no fetch happens and the newest 10 entries are linked. At 16 minutes, the first fetch runs (FR-SU-2).
7. **Import cap.** Given an OPML file with 260 new feeds, then 200 first fetches are scheduled for today (20 a minute) and 60 for the next UTC day (`IMPORT_FIRST_FETCH_DAILY_CAP` = 200). The existing TID-016 tests are updated, not deleted.
8. **Tag gate: when a prompt run is due.** All with the `AI` binding present, after the embed, group and image steps in the same tick:
   - one untagged linked article fetched 9 min 59 s ago: no run. At 10 min 0 s: one run, which tags it.
   - 20 untagged linked articles, the oldest fetched 1 min 59 s ago: no run. At 2 min 0 s: one run with one model call of 20.
   - 19 articles, the oldest 3 minutes old: no run until the oldest reaches 10 minutes.
   - nothing untagged above the marker: no run, and the tick reads at most 6 rows for the gate (measured).
   - an untagged entry that is unlinked, purged, or has no title or summary does not count towards `n` or `oldest`.
   - no `AI` binding: the gate does not read D1 and no run happens.
   - minute 41: the hourly sweep runs as today (5,000-ID range and upgrade pass), whatever the gate says. `ai:tagmore` = 1: a backlog run every minute, as today.
9. **Prompt run scope and marker.** Given a prompt run, then:
   - it writes `ai:tagseen` = `MAX(entries.id)` before its first model call;
   - it reads only entries above the previous marker (at most `TAG_GATE_IDS` = 200, newest first);
   - it never runs the upgrade pass;
   - its rows read are at most 12 + 4 per entry in range (measured; never the 5,000-ID range).
   
   Given two overlapping ticks, both due, then only one model call is made for the same articles. Given an article the run could not tag (no valid line and no embedding), then the gate does not fire again for it, and the next minute-41 sweep retries it. The sweep also moves the marker.
10. **Neurons, simulated day.** A test replays a day of arrivals: the per-minute counts of new linked entries for 2026-12-09, counts only, about 477 entries, kept as a fixture. Its fake tagger charges `usage` of 830 + 48n input and 8n output tokens per call. The run makes **at most 110 model calls** and the `ai:tag` counter ends at **4,000 or less**. The same replay with arrivals scaled to 800 entries ends at **5,500 or less**. With the cap set to 1,000, no call starts once `spent + upperBound` would pass it, and the rest are tagged by the fallback (the existing cap behaviour, unchanged).
11. **Writes and reads per tag run, measured.** A prompt run of `k` articles writes `k` rows for the tags, plus the existing hide re-evaluation rows, plus at most 4 rows for `ai:tag` and `ai:tagseen` (2 each when first written that day, table and key). An idle gate minute writes 0. The refresh's statements (17 or fewer) and rows written are unchanged, and so are the embed step's and the group step's.
12. **Logging.** The `embed_tag` line gains `trigger` (`prompt`, `sweep` or `backlog`) and `oldestWaitS` (now minus the oldest tagged entry's `fetched_at`, or null). It stays counts only: no titles, no model text.
13. **Held articles.** Given a topic rule on a folder and a new article in it, when a prompt run tags it 10 minutes later, then its `user_entries.hidden` goes from 2 to 0 or 1 in the same batch (the existing tag path). Given the AI binding fails for every call and the article has no embedding, then the :17 maintenance run releases it once it was fetched more than **30 minutes** ago (`HIDE_HOLD_RELEASE_S` = 1,800), and not before.
14. **Copy.** The wait copy changes in `apps/web/src/filters/` and in `docs/ux/screens/hide-rules.md` and `docs/ux/FLOWS.md`. "usually within an hour" becomes "usually within 15 minutes", "show up to an hour late" becomes "show up to 15 minutes late", "Delays all new articles by up to an hour." becomes "Delays all new articles by up to 15 minutes.", and "Everything you follow will arrive up to an hour late." becomes "Everything you follow will arrive up to 15 minutes late." A component test finds the new strings, and a repo grep test finds no "an hour" in those files. UX checks the editor and the Filters page at 375 px in both themes.
15. **Grouping and embedding unaffected.** Within one tick, the order is still dispatcher, then embed, then group (chunks of 8), then image, then the tag gate. The TID-086 and TID-067 suites pass unchanged.
16. **Measured in production** *(manual, recorded in `docs/testing/` by QA with the PM).* Compare two full UTC days after deploy with the 7 days before (Cloudflare analytics plus the `ai:tag` row read just before 00:00 UTC):
    - Worker requests are at most 6,000 a day.
    - D1 rows written rise by at most 2,500 a day, and rows read by at most 150,000 a day.
    - `ai:tag` is at most 4,500 on a day with at most 550 linked articles.
    - `exceededCpu` stays at 0.
    - In 95% of `trigger: "prompt"` runs, `oldestWaitS` is at most 720, and the largest is at most 900.
    - `hideReleased` is 0.
    - Every feed's `last_attempt_at` advances every 15 to 16 minutes (one D1 read-only check).
    
    If any line fails, the PM reopens ADR 0025.
17. **Spec.** FR-RF-1, FR-SU-2, FR-HR-4, §7.1, §7.4, §7.5, §7.9, §7.10 path 4 and §9 match the build (already updated on this branch; SE adjusts the spec if the build differs, and says so).

**Out of scope:** honouring `<ttl>` or `sy:updatePeriod`, and adaptive or per-feed intervals (TID-029, whose range becomes [15 min, 4 h]); a per-feed interval setting; faster tagging for held articles only (Q27(d)); running the hourly sweep less often (a lever in ADR 0025); changing the tag model, prompt, batch size or cap; a second dispatcher cron or a larger refresh batch.

### TID-088: The article as an iOS-style bottom sheet (phone)

- **Agents:** UX (design, done), SE, QA, UX (review), PM
- **Depends on:** TID-055 (article layer), TID-069 (list freeze and restore), TID-070 (no history in the installed app), TID-083 (hero), TID-085 (glass header)
- **Release:** R4
- **Status:** Ready. Design in `docs/ux/screens/article-sheet.md` and `docs/ux/DESIGN_SYSTEM.md` section 18; mock-ups in `docs/ux/reviews/tid-088-design/`. No API, worker, data or free-tier change, so no ADR. Real-iPhone check needed before acceptance (spec section 15).

**Owner request (2026-12-13, as relayed to UX):** below the desktop width the article should open as an iOS-style sheet that slides up from the bottom, with a close (X) button at the top left, swipe down to close, and a thin grabber bar at the top that shows it can be dragged. Later the same day: the lead image and the content should move at slightly different paces as it opens and closes, a subtle layered effect, under about 400 ms, transform and opacity only.

**User story:** As the owner, I want an article to rise over the list like a sheet that I can pull down to dismiss, so that opening and leaving an article feels like a native phone app and works with one thumb.

**Design decisions (UX, 2026-12-13):** the list behind dims but does not scale (spec section 2); the swipe-right-back on the article is removed, replaced by swipe down; desktop (1024 px and up) is unchanged; a sheet with its own scroller, so the status-bar tap to scroll to top is lost on an article (open question 1 in the spec, UX recommends accepting it).

**Acceptance criteria**

All below `lg` (under 1024 px) at 375 x 812 unless stated, in light and dark.

1. **Frame.** An open article is a sheet: `role="dialog"` with `aria-modal="true"`, top edge at `safe-area-inset-top + 12px` (59 px at 375 x 812 with a 47 px inset), full width, reaching the bottom, top corners 28 px, a 1 px `--c-border` top edge, the list visible but dimmed above it. The list is not scaled (its transform is none).
2. **Grabber.** A 36 x 5 px, fully rounded bar, centred, 5 px below the sheet's top edge, `aria-hidden="true"`, filled `--c-border-strong` (at least 3:1 on `--c-bg` in both themes), visible also over a hero photo. It has no tap action.
3. **Close button.** The top-left control is a 44 x 44 `glass-ctl` disc showing an X, with the accessible name "Close article", first in the tab order. The list-name title pill and the "Open original" action stay (the latter only when the entry has a URL) in the glass style of `DESIGN_SYSTEM.md` section 15. From 1024 px the left control is still the Back arrow named "Back", and the layout is unchanged.
4. **Open motion.** Given a tap on a list row (not a direct link, reload or history navigation), the sheet rises from below the screen to rest in 300 ms with `--ease-ios` while the scrim fades from 0 to 1 over the same 300 ms. At rest no inline `transform`, `transition` or `will-change` is left on the sheet. Focus moves to the heading after the motion ends. A direct link or reload shows the sheet at rest with no motion.
5. **Layered motion.** During that open the hero image starts 24 px lower than the sheet (a 40 ms delay, 300 ms, `--ease-standard`) and the card's content (kicker to body, not the card background) starts 16 px lower at opacity 0 (60 ms delay, 280 ms, `--ease-standard`); everything has settled by 340 ms (under 400). Only `transform` and `opacity` are animated, on the sheet, the image and the content. The image never shows its placeholder colour while it trails (it is 24 px taller than its box at the top). An article with no image still gets the content lift. Closing with X, the Back control, or Escape reverses it in 300 ms: the sheet and scrim go out over 300 ms, the content fades out and drops 8 px in 120 ms, the image trails 16 px up. The layered motion does not run for Previous, Next or any article-to-article change.
6. **Close by button and key.** The X, and Escape with focus anywhere in the sheet, close the sheet with the reverse motion and then go back (AC 11). A second press while it is closing does nothing. Pressing either during the open closes at once with no reverse motion.
7. **Swipe down, where it starts.** A downward drag of at least 10 px that starts on the grabber strip or anywhere in the header (including on its buttons) moves the sheet whatever the scroll position. A drag that starts in the body moves the sheet only if the scroller was at the top when the finger went down; otherwise the body scrolls and the sheet does not move, and a body drag that reaches the top part-way never converts into a sheet drag. A drag that starts on the bottom bar never moves the sheet. A mostly horizontal or upward move, or a second finger, drops the gesture.
8. **Following the finger.** While dragging, the sheet is at `translateY(d)` 1:1 (d measured from the 10 px lock point), the scrim opacity is `1 - d/H` (H the sheet's height), and the hero image trails the sheet upward by `min(20 px, 0.08 d)`. Pulling up from rest moves the sheet at most 12 px (`-12 * (1 - 1/(1 + |d|/12))`), and it returns in 200 ms on release; the list is never visible under the bottom bar while it does.
9. **Commit and cancel.** On release the sheet closes if `d >= 25%` of H, or the release speed is at least 0.5 px/ms (over the last 100 ms) with `d >= 20 px`; it springs back if the release speed is at most -0.3 px/ms (an upward flick) even past 25%, or otherwise. Commit finishes the slide in `clamp(remaining / max(speed, 1 px/ms), 160, 300)` ms and then goes back (AC 11); cancel returns sheet, scrim and image to rest in 300 ms with `--ease-ios` and clears every inline style. `touchcancel` is a cancel.
10. **Reduced motion.** With `prefers-reduced-motion: reduce`: opening fades the sheet and scrim in over 200 ms with no translation, image offset or stagger; every close fades out over 150 ms; nothing follows the finger (a swipe down is still recognised and closes with the fade); the fade is not cancelled by the global reduced-motion rule and nothing waits on `transitionend`.
11. **History and list.** Closing by X, Escape, swipe or flick is the same as Back today: in a browser tab opened by a tap, one step back (`navigate(-1)`); on a direct link, to the list's path; in the installed app, `replace` with the list's path and `?state=`, leaving no history entry. Browser and system Back unmount the sheet with no motion. The list is neither remounted nor refetched, and its scroll position after closing is exactly what it was before opening, including after Previous / Next.
12. **Swipe-right is gone.** A horizontal swipe from the left edge or anywhere on the article does not close it, in the installed app or in a tab. The list no longer slides in from -30%. The drawer's edge swipe from a list is unchanged.
13. **Article to article.** Previous, Next, and a link that replaces the route with another article leave the sheet, scrim, grabber, header and bottom bar in place with no open motion; the new content slides 32 px from the side of the button and fades in over 180 ms (a replace with no direction cross-fades over 120 ms); the scroller returns to the top; the header's hero state is correct on the first frame. Previous and Next keep their place, labels, disabled rules and `replace` history.
14. **Accessibility.** While open, everything outside the sheet is inert (the toast region is not), Tab and Shift+Tab cycle inside it, the dialog is named by the article's title ("Article" while only the skeleton shows), and on close focus returns to the row that opened it if it is still present, otherwise to the list heading. The X shows a visible focus ring. No state is shown by colour alone.
15. **Tablet and landscape.** From 768 px (below 1024 px) the sheet is `min(100%, 44rem)` wide and centred with the dimmed list either side; tapping the dimmed list does nothing. On a short landscape phone (height 32 rem or less) there is no hero, the gap is 8 px and the grab strip 12 px.
16. **Layout kept.** Kicker, title, date, author, topic tags and body keep their order and the hero rules of TID-083 (the hero is `clamp(160px, 34dvh, 340px)` tall from the sheet's top edge, with the 28 px card overlap). At 200% text at 375 px there is no horizontal scroll and the X is a full disc. The offline banner, error state, no-image and no-URL states match the spec's section 13.
17. **Clean.** No `style=` attributes in markup (motion is CSSOM), no new request, no new colour token, and the existing test IDs (`article-layer`, `article-scroll`, `article-scrim`, `article-skeleton`, `article-content`, `article-topics`) are kept; `article-sheet` and `article-grabber` are added. `docs/ux/FLOWS.md` 2.6 and `article-hero.md` already note what this supersedes.

**Follow-up after the owner's iPhone test (owner decisions 2026-12-14, built on branch `tid-088-sheet-feedback`; below `lg` only, desktop unchanged).** These amend the criteria above where they differ:

- **A. No title pill.** The sheet header is the grabber, the X (top left) and one button (top right). The list's name is not drawn; the `h1` stays as screen-reader-only text and is still the focus target after the open (AC 3, 4, 14, 16).
- **B. Share, not Open original.** The top-right button is a 44 px button named "Share article" (Lucide `Share` icon), shown only when the entry has a URL. It calls `navigator.share({ title, url })` with the article's original URL, never a Tidings URL; an `AbortError` (cancel) is ignored; with no `navigator.share` it copies the URL and shows the toast "Link copied"; if that fails it opens the original in a new tab. The title link still opens the original (TID-054); the no-content message reads "Tap the title to read it on the website." From 1024 px the header keeps Open original (AC 3).
- **C. No scrim.** Nothing dims the list: `article-scrim` is removed, and no opacity is animated except the sheet's own in reduced motion (AC 1, 4, 8, 9, 10, 13, 15, 17). A faint upward shadow along the sheet's top edge (`--sh-sheet`, which in dark starts with a faint lighter line) over the 1 px `--c-border` edge separates it from the list. One new shadow token, `--sh-sheet`; still no new colour token (AC 17).

**Out of scope:** scaling the list behind the sheet (UX recommends against; a contained follow-up if the owner wants it), a tap on the dimmed area to close, a half-height detent, a desktop sheet, scroll-to-top on the status bar or title pill (follow-up if missed), bringing back an edge swipe, and any API change.

**Tests:** unit (the commit, cancel and rubber-band functions with the numbers above, the layered offsets and timings as constants, the trailing-direction sign, reduced-motion paths) and e2e (`e2e/specs/tid-088-article-sheet.spec.ts`: 375 x 812 light and dark open, X, Escape, drag from header, drag from body at top and not at top, flick, cancel, Previous/Next not replaying the motion, history and list scroll restore, focus trap and return, reduced motion, and 1280 x 800 unchanged). Real-iPhone check: backdrop blur in the moving sheet, 60 fps layering, body drag against the iOS bounce, status-bar strip, VoiceOver escape gesture.

## Breaking news (owner request 2026-12-28, ADR 0026)

The owner asked for all the articles on a big breaking story (that day, US strikes on Cuba) to be grouped under one heading so they can read every headline at once, and for a Breaking News section at the top of All articles. Production showed 66 Cuba articles in 3 days, only 14 of them in TID-086 stories: those stories group *the same report*, and a developing story has many angles. ADR 0026 adds a looser second level (a *developing story*) found from the same stored embeddings, with an AI-written heading. Spec: §2, §3.12 (FR-BN-1 to FR-BN-7), §9.1, §9.8, §16.1 Q32 to Q36.

### TID-089: Breaking news: developing-story groups and a Breaking News section

- **Agents:** UX (design first: `docs/ux/screens/breaking-news.md`), SE, QA (including the calibration labelling), UX (review), PM (calibration sign-off and acceptance)
- **Depends on:** TID-086 (group step, `entries.story_id`, grouped lists and their cursor), TID-067 (embeddings), TID-077 (Workers AI chat model and its cap pattern), TID-079 (hidden and held rows), TID-087 (tick order), TID-088 (article sheet, for opening headlines)
- **Release:** R5
- **Status:** Built (2026-12-28), awaiting QA, UX review and acceptance. Owner answered Q32 to Q36 (spec §16.1): Q34 is now "scrolling past marks all of the story read", Q35 is 5 articles from 2 feeds. Calibration and measurements: ADR 0026 amendment 1. The backfill has not been run.

**Follow-up (owner, 2026-12-29):** "Can you please update the transition/screen overlay of the breaking news screen - to match the article view version? Overlay, transitions from bottom up, has a close cross button, slide down to close it." Built on `tid-089-story-sheet`: below `lg` the story screen (AC13) is a bottom sheet like TID-088's, sharing its behaviour (`lib/useBottomSheet.ts`), with the article sheet stacked on it; desktop unchanged; the installed app's swipe-right back on this screen is removed. Design: `docs/ux/screens/breaking-news.md` Part C. Awaiting QA, UX review and acceptance.

**Follow-up (owner, 2027-01-02):** headings are stable: a developing story keeps its first AI heading (`tid-089-ai-matching`; AC5 updated). AI-assisted matching of near-miss articles was replayed and rejected, and is not built (docs/testing/ai-event-matching-2027-01-02/README.md, ADR 0026 amendment 2). Awaiting QA.

**Owner's words (2026-12-28):** "For times like now where there's many articles in my feed on the same breaking news (at the moment: US Strikes on Cuba): it would be highly beneficial to group all of them together under a common heading so I can read all those headlines at once. I'm not sure whether we need to change the horizontal scrolling widget to just include all the articles or not? Have a new section at the top of all articles screen - Breaking News - which lists the major common headlines."

**Answer to the owner's question:** the horizontal row stays as it is, for 2 to 10 reports of the same thing (TID-086). A developing story with 50 articles gets a card with its heading and newest headlines, and "See all" opens a vertical list of every headline.

**User story:** As the owner, when many of my feeds are covering one big news event, I want it gathered under one heading at the top of All articles, with every headline on it in one list, so that I can follow the whole story in one place and the rest of my feed isn't buried under it.

**Terms.**

- A *developing story* is a set of articles with the same `entries.event_id` (ADR 0026 §2): one news event and its angles (reports, reactions, explainers, timelines, markets, protests). It can contain TID-086 *stories*. The label is global; what a user sees is decided per user.
- A developing story is *breaking* for a user by the rule in ADR 0026 §4: at least `BREAKING_MIN_ARTICLES` of the user's visible articles in it fetched in the last 24 hours, from at least `BREAKING_MIN_SOURCES` of their feeds, the newest within `BREAKING_FRESH_S`, and at least one unread; at most `BREAKING_MAX` = 3, ordered by articles in the last 24 hours, then newest. Values: 5 articles, 2 feeds, 12 hours (the owner's choice, ADR 0026 amendment 1).
- *Visible* means the caller's own `user_entries` row with `hidden = 0`. A member *qualifies* for a list as in TID-086 (same view and topic, visible, fetched at or before `asOf`, unread at `asOf`).

Unless an AC says otherwise, tests use the fake clock, fake embedder and fake chat model (reporting `usage`), and the workerd D1 meter (`meta.rows_read`, `meta.rows_written`).

**Acceptance criteria**

1. **Migration.** Given a populated 0017 database, when `0019_developing_stories.sql` applies, then `entries` gains a nullable `event_id INTEGER` with the partial index `entries_event`, and the table `news_events` and index `news_events_last` exist exactly as ADR 0026 §1. The migration writes 0 rows (measured). Every existing list, count, Recommended, grouped-list, mark-all-read, search and retention query still runs (the TID-079 AC1 path test, re-run).
2. **The rule (pure function, `apps/worker/src/recommend/events.ts`).** Unit tests with hand-made vectors, and one integration test through D1:
   - an entry in a TID-086 story whose member has an `event_id` takes that `event_id`, whatever its centroid cosine;
   - an entry whose cosine with a developing story's centroid (the normalised mean of its members in the pool) is at least `EVENT_CENTROID_COSINE` joins it, **including when every member is from the entry's own feed**; just under the threshold, it doesn't;
   - an entry close to two developing stories joins the one with the higher centroid cosine, and neither changes otherwise;
   - an entry with no developing story within the threshold seeds a new one with its best **cross-feed** unassigned match at cosine at least `EVENT_SEED_COSINE`; a same-feed match never seeds;
   - absorb: after a chunk, unassigned pool entries fetched within 24 hours whose cosine with a touched story's updated centroid is at least `EVENT_CENTROID_COSINE` join it; one fetched 25 hours ago doesn't; absorb runs once per touched story per call;
   - the chaining case: A, B, C where B is close to A's centroid and C is close to B but under the threshold to the centroid of {A, B}: C doesn't join;
   - an `event_id` once set is never changed, two stories are never merged, and running the same chunk twice changes nothing the second time;
   - pool entries older than 48 hours, or beyond the newest 500, are not considered.
3. **Where it runs, and what it writes.** In `Recommender.groupEntries`, after the TID-086 rule, over the same pool. The call still reads the pool in one `DB.batch()` (now also selecting `event_id`) and writes in one `DB.batch()`: 2 rows per entry newly labelled (row and `entries_event`) and at most 2 per developing story touched (row and `news_events_last`), measured. It makes no AI call (`ai:tokens`, `ai:entries`, `ai:tag`, `ai:heading` unchanged). Given D1 fails or the rule throws, the error is logged as counts only, the call's entries keep `event_id` NULL (the story and event labels are written in one batch, so both stay NULL and the articles show as plain rows, as TID-086 AC2), and the dispatcher, the refresh and the next embed run carry on. The `story_group` log line gains `eventJoined`, `eventSeeded`, `eventAbsorbed`, `eventsTouched` (counts only, no titles).
4. **Calibration on production data (before the thresholds are final).** *(Manual, recorded; method ADR 0026 §8.)* The tester exports 7 days of embedded entries read-only (vectors stay out of the repository), replays the shipped pure function at `EVENT_CENTROID_COSINE` 0.72 to 0.80 (steps of 0.02) and `EVENT_SEED_COSINE` 0.80 and 0.82, and labels every developing story of 5 or more, plus 20 random ones of 2 to 4, with a written rubric. The constants in `packages/shared/src/events.ts` are set to the lowest centroid threshold that gives **developing-story precision ≥ 85%**, **member precision ≥ 95%**, and **at least 70% of the labelled US–Cuba strike articles of 2026-12-26 to 28 in one developing story**. An hourly breaking replay over the same 7 days checks that the Cuba story is breaking within 2 hours of its first strike report and that no more than 3 are ever shown at once (the earlier "never more than 3 qualifying" and "at most 10% of hours with 3" targets were removed on the owner's choice of 5 / 2). Done: centroid 0.77, seed 0.82, 5 / 2 / 12 h. Everything goes in `docs/testing/developing-stories-<date>/README.md` (rubric, per-threshold table, every labelled story's titles, breaking per 6-hour mark, export cost). The PM reviews and signs off. **Stop rule:** no threshold meets the precision targets with at least 50% on the Cuba check, so the story goes back to the PM and owner. (PM exploration on 2026-12-28 found 0.76 / 0.82 gathered 52 of 69 Cuba-titled articles with 1 stray, and 20 clean groups of 5 or more: ADR 0026.)
5. **Headings.**
   - Given a developing story with `members` reaching 5 (and its `last_at` within 24 hours), then in the next tick in which a group call labelled something, `Recommender.headEvents` makes one call to `@cf/meta/llama-3.3-70b-instruct-fp8-fast` with the newest 12 member titles (each at most 120 characters), and stores the parsed heading with `heading_src = 1` and `heading_n = members`. That heading is kept: no later call for the story, however it grows (owner, 2027-01-02; ADR 0026 amendment 2). At most 3 stories a tick.
   - The parser takes the first line, strips markup and control characters, and accepts 3 to 80 characters. Given model output of `""`, 200 characters, `<b>US</b> strikes` or `"US strikes on Cuba."`, then respectively fallback, fallback, `US strikes`, and `US strikes on Cuba` (quotes and a trailing full stop removed).
   - Fallback (no `AI` binding, cap reached, call error, timeout, parse failure): the heading is the newest member's title of the developing story's largest TID-086 story, else its newest member's title, with `heading_src = 0` and `heading_n` unchanged, so a later due tick retries. The API never returns a null heading.
   - Cost: the `ai:heading` counter rises by the call's `usage` neurons; no call starts once `spent + upper bound` would pass `EVENT_HEADING_DAILY_NEURONS` = 500. A replay of a day with 15 due headings ends with `ai:heading` ≤ 300 at the fake model's 400-in, 16-out token usage. With the cap set to 30, the third call does not start and its story gets the fallback.
   - Ticks with no labels make no heading query (measured: 0 rows read for headings).
6. **Breaking set.** Given developing stories seeded in D1 for one user, at the fake clock:
   - a story with 5 of the user's visible articles fetched in the last 24 hours from 2 feeds, the newest 2 hours old and 1 unread, is breaking; with 4 articles, or 1 feed, or the newest 13 hours old, or none unread, it isn't;
   - articles hidden (`hidden = 1`) or held (`hidden = 2`) don't count; read ones do;
   - articles from feeds the user doesn't follow (another user's) never count, even when `news_events.members` and `feed_ids` would pass the pre-filter;
   - with 5 stories qualifying, the 3 with the most articles in the last 24 hours are returned, ties by newest article;
   - the read cost of deciding the set is at most 15 + 4 per member of the candidate stories (measured), and at most `BREAKING_CANDIDATES` = 12 candidates are examined, biggest first, then newest (measured: 318 rows at 93 members, 509 at 154).
7. **List API: All articles.** `GET /api/entries?view=all&state=unread&group=stories` with no `topic`, either `sort`:
   - the first page has `breaking: BreakingStory[]` (0 to 3, §8.5 of the spec), each `{ id, heading, unread, sources, newestAt, headlines }` where `unread` and `sources` are the caller's own counts and `headlines` are up to 3 of the caller's newest unread articles in it (`EntrySummary`);
   - no item on any page is an article of a breaking developing story (read or unread), including TID-086 cards whose members are in one; the cursor carries the breaking IDs (`x`), so the set stays the same on every page even when the set would change mid-scroll;
   - given 3 breaking stories with 60 articles and 100 other unread articles over 4 pages of `limit=25`, paging to the end returns every other article exactly once, and every breaking article appears in none (newest first and Recommended, across Recommended's phase boundary);
   - later pages have `breaking: null`; an ungrouped request, a topic request, `state=all`, `hidden=only`, a feed or folder view all have `breaking: null`;
   - a cursor with `x` on a request it doesn't belong to, or `x` with more than 3 or non-integer IDs, is `400 validation_failed`.
8. **List API: folders and topic chips.** In a grouped unread folder list or a topic list, a breaking developing story with at least 2 qualifying members in that view is one item at its first qualifying member's position (newest, or best-scored with Recommended), with `event: { id, heading, unread, sources, headlines }` (`headlines` up to 3, and `unread` the qualifying count in this view); its other members are skipped on every page; with 1 qualifying member it is a plain row or a TID-086 card as before. A developing story that is not breaking changes nothing in any list. `limit` counts the card once. The TID-086 AC10 paging cases pass with a breaking story in the folder.
9. **Developing-story API.** `GET /api/events/:id` returns `{ id, heading, unread, sources, items: EntrySummary[], storyKeys }` with the caller's visible articles in it, at most 200, newest first, with each TID-086 story's members adjacent at their newest member's position (`storyKeys` lets the client draw the bracket without exposing a `story_id`). It works whether or not the story is breaking. Given an ID that doesn't exist, isn't a plain integer, or in which the caller has no visible article (including one with articles only in another user's feeds), then `404 not_found`, the same body for each. Rows read at most 10 + 4 per member (measured).
10. **Isolation and security.** Given users A and B with overlapping feeds and a developing story with members in a feed only B follows, then A's counts, headlines, breaking set and developing-story screen show only A's articles, and B's read state or hide rules change nothing for A. No response holds a `story_id`, an `event_id` other than the `news_events.id`, another user's entry ID, or `members` / `feed_ids` (a test scans the JSON). The heading and titles render as text (a heading of `<img src=x onerror=alert(1)>` shows literally). The list route's existing isolation cases are re-run with `group=stories` (ADR 0012).
11. **The Breaking News section (SPA).** At 375 px, light and dark, 200% text, exact layout and copy from UX (`docs/ux/screens/breaking-news.md`):
    - on All articles (unread, no topic chip) the section sits above the list, under the header and chip row, titled "Breaking news" (UX copy), with one item per breaking developing story: heading, "N unread · M sources" (UX copy), how recent, and its newest headline; with 3 stories it takes at most 50% of an 812 px viewport;
    - it is absent (no title, no gap) when nothing is breaking, while the list is loading, on any other view, with a topic chip, with Unread only off and in Show hidden;
    - tapping an item opens the developing-story screen; with mark-read-on-scroll on, scrolling a row fully past the top marks all that story's unread articles read;
    - the list surface keeps its background, and the section is set apart as UX specifies with existing tokens only (no new colour token).
12. **The inline developing-story card (SPA, folders and topic chips).** Heading, "N unread · M sources", up to 3 newest headlines (source, title at most 2 lines, relative time, read state not by colour alone), and "See all N". A headline opens that article and marks only it read; "See all" or the heading opens the developing-story screen. With mark-read-on-scroll on, a card that scrolls past marks all its unread articles in the view read (`EVENT_SCROLL_MARKS = 'all'`, Q34) and says so; a unit test shows `'none'` and `'shown'` change only that. Each target is 44 px; the card is a labelled group ("Developing story, N articles" or UX copy).
13. **The developing-story screen (SPA).** Routes `/all/d/:eventId`, `/folders/:folderId/d/:eventId` and an article opened from it (`…/d/:eventId/a/:entryId`, keeping Back to the screen). It shows the heading as the title, the counts, then every unread headline newest first (source, title, time, thumbnail when the list layout has one), TID-086 stories kept together under a small "N sources" bracket (UX), then "Already read (N)" collapsed. Opening an article marks only it read and Back returns to the same scroll position with that row shown as read. Previous and Next in the article go through the screen's order. "Mark all read" marks every unread article on the screen in one `POST /api/entries/read-state` call, optimistically within 100 ms, with Undo for 5 seconds and rollback with a toast on failure, and updates the counts and every cached list holding those articles. States: loading (skeleton), empty ("You've read everything in this story" or UX copy, with Back), error (retry), not found (404: "This story is no longer available" with a link to All articles), offline (the last cached copy with the offline banner, or the offline state when none).
14. **Offline and caching.** The first page's `breaking` is persisted with the page (TanStack Query, spec §11.3), so opening All articles offline shows the last section with the offline banner. The developing-story screen's query key is `['event', id]` and is persisted like an article list. Pull to refresh on All articles refetches the first page, so the section updates.
15. **Backfill.** After deploy, a one-time run labels the newest 500 embedded entries in fetch order, one `GROUP_CHUNK` per tick through `groupEntries`, driven by a `rate_limits` marker, and then stops for good (re-deploys don't repeat it). It reads at most 70,000 rows and writes at most 1,500, measured on a 500-entry fixture; `story_id` is not touched.
16. **Cost check (measured; recorded in spec §9 and an ADR 0026 amendment).**
    - a group call over 500 candidates and 8 entries: rows read at most 1,064 + 50, rows written as AC3;
    - deciding the breaking set with 3 candidates of 60, 30 and 20 members: at most about 360 rows;
    - a grouped All first page of 50 with that set: at most the TID-086 measured page (278) + 400; a later page: the TID-086 figure + 0 per row;
    - a folder page with an inline card of 40 members; `GET /api/events/:id` for 66 members;
    - counts, ungrouped lists, search, mark all as read: the same rows as before (the TID-086 AC16 assertions re-run);
    - the migration: 0 rows written.

    From these, scenario A's day is restated in §9.4 and §9.5. If reads in A come out above 4% of the daily quota for this feature, or writes above 1.5%, it goes back to the PM before merge with the levers in ADR 0026.
17. **CPU.** The pure work of a full group call (decode 508 vectors, the TID-086 rule for 8 entries, centroids, the event rule and absorb) measured in workerd over at least 40 runs: **p95 ≤ 7 ms**, recorded in §9.7. If over, `GROUP_CHUNK` drops to 4 and is re-measured; if still over, it goes back to the PM (ADR 0026 lever). Deciding the breaking set and placing a page adds under 1 ms (measured).
18. **Measured in production** *(manual, by QA with the PM, recorded in `docs/testing/`; two full UTC days after deploy against the 7 days before)*: D1 rows written up at most 1,500 a day and rows read at most 200,000 a day (excluding the backfill day), `ai:heading` at most 500, `exceededCpu` 0, and a read-only check that at least one developing story of 5 or more formed and has a heading with `heading_src = 1`. If any line fails, the PM reopens ADR 0026.
19. **Tests and docs.**
    - Unit: the rule (AC2), heading parser and fallback (AC5), breaking rule and ordering (AC6), placement and skip with `event_id`, cursor `x`, the `EVENT_SCROLL_MARKS` switch.
    - Integration for each API AC.
    - E2E, mobile-light: the Breaking News section on All articles, open a developing story, open a headline and go back, Mark all read and Undo; the section is gone when nothing is breaking.
    - E2E, mobile-dark: an inline developing-story card in a folder, See all, and the screen's offline state.
    - E2E, desktop-dark at 1280 px: the section and screen as UX specifies.
    - `npm run typecheck`, `npm run lint`, `npm test` pass. Spec §3.12, §6.1, §7.7, §8.2, §8.5, §8.6, §9, §11.1 and §11.3 match the build (SE updates §6, §7.7, §8 and §11 at build); deviations go in an ADR 0026 amendment. UX reviews at 375 px in both themes in `docs/ux/reviews/tid-089/`.

**Out of scope:**

- push or local notifications for breaking news, badges or sounds;
- anything across users (shared "trending", other users' read state, popularity);
- editing, renaming, merging, splitting or muting a developing story, or "not part of this story" (follow-up if the owner reports bad groups);
- cards or a section for developing stories that aren't breaking, and a "Developing" section beyond Breaking News (the data is there; a later story);
- a Breaking News section in folder, feed or topic views (they get the inline card instead), with Unread only off, in Show hidden or in search;
- AI summaries of a developing story, or any AI text other than the heading;
- counting developing stories in unread counts or badges (Q25 stands: articles);
- changing TID-086's thresholds, cap or sideways card;
- backfilling `story_id`, or labelling articles older than the newest 500 embedded;
- a setting to turn Breaking News off or tune it (the constants are the switch; ask if wanted).

### TID-090: Check every feed every 5 minutes

- **Agents:** SE, QA, PM
- **Depends on:** TID-087
- **Release:** R4
- **Status:** In review (branch `tid-090-five-minute-refresh`). Owner approved 2026-12-28. ADR 0027.

**User story:** As the owner, I want every feed checked every 5 minutes, so that news shows up in Tidings sooner.

**Acceptance criteria**

1. **Interval.** `FETCH_INTERVAL_S` = 300, and a subscribe, an OPML import and a change of feed URL each create a `feeds` row with `fetch_interval_s = 300`.
2. **Migration.** `0018_fetch_interval_5m.sql` moves every 900 to 300, leaves other values and every `next_fetch_at` unchanged, writes one row per changed feed, and writes nothing on a second run.
3. **Every 5 minutes.** 20 staggered `ok` feeds over 61 dispatcher ticks are each leased 12 or 13 times, and every lease sets `next_fetch_at = now + 300`. A feed leased at `t` is not leased again before `t + 300`.
4. **Capacity.** The batch stays 20 a tick. 100 feeds are each leased every 5 ticks; with 120 due feeds none is skipped (all leased within 6 ticks, in `next_fetch_at` order).
5. **Backoff is not faster.** `BACKOFF_BASE_S` stays 1,800: the failure schedule and the `Retry-After` floor are unchanged.
6. **Fresh-feed window.** A feed fetched successfully 4 minutes ago is not fetched again for a new subscriber; at 6 minutes it is (FR-SU-2).
7. **Tagging unchanged.** `TAG_MIN_AGE_S`, `TAG_MAX_WAIT_S`, the hourly sweep, the held release and the UI copy are unchanged.
8. **Measured in production** *(manual).* Two full UTC days after deploy: Worker requests at most 12,000 a day, D1 rows written at most 25,000, rows read at most 1,600,000, `exceededCpu` 0, and each active feed's `last_attempt_at` advances every 5 to 6 minutes.

**Out of scope:** adaptive or per-feed intervals (TID-029), honouring `<ttl>`, a larger batch or second dispatcher, and faster tagging.

