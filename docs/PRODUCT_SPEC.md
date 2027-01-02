# Tidings: Product Spec

| | |
|---|---|
| Status | Draft v1.4: decision round 4 applied (TID-008 and TID-012 accepted; ADR 0012 and ADR 0013) |
| Owner | product-manager |
| Last updated | 2026-12-28 (5-minute refresh, TID-090, ADR 0027). Earlier: 2026-12-10 (15-minute refresh and prompt tagging, TID-087, ADR 0025; Cloudflare limits re-checked). Earlier the same day: story grouping, TID-086, ADR 0024. Earlier: 2026-12-09 (hide rules, TID-079, ADR 0023); 2026-11-26 (topic tagging, ADR 0021) |
| Cloudflare limits checked | **2026-12-10** (latest re-check, TID-087, §9.1); first checked **2026-11-16** against developers.cloudflare.com (see §9.1 for sources); spike measurements TID-002/TID-003 on 2026-11-16 |

This document is the single source of truth for what we build. Stories live in `docs/BACKLOG.md`. Decisions live in `docs/decisions/`. If code and this spec disagree, the spec wins until the PM changes it.

---

## 1. Problem, user and goals

### 1.1 Problem

The user pays for Inoreader to read a few hundred RSS/Atom feeds, mostly on a phone. They want to stop paying and own their data, without giving up what makes Inoreader usable day to day: feeds grouped in folders, unread counts, a fast mobile reading flow and a fresh feed list when they open the app.

### 1.2 Target user

- **Primary:** one person (the owner). Technical enough to deploy to Cloudflare from a repo. Reads in short sessions on a phone, often one-handed and in the dark. Has 150 to 300 feeds in about 10 to 25 folders, exported from Inoreader as OPML.
- **Secondary (later):** a few invited people (family or friends) on the same deployment. Not in MVP, but the data model is multi-tenant from day one.

### 1.3 Goals

1. **Switch in one sitting.** Import the Inoreader OPML and be reading within 15 minutes, with folders preserved.
2. **Fast on a phone.** Opening the app shows cached articles immediately. No waiting on feed fetches.
3. **Fresh without effort.** Feeds refresh in the background every 5 minutes (TID-090, ADR 0027; every 15 minutes from 2026-12-10, every 30 before).
4. **Near-zero cost.** Runs entirely on the Cloudflare Workers Free plan at the target load, with measured headroom.
5. **Private and secure.** Only the owner can see their account. Feed content can't run script in the app.

### 1.4 Non-goals

- Native iOS/Android apps. (The SPA is installable as a PWA.)
- Social features, sharing, comments, public profiles.
- Two-way sync with Inoreader or migration of Inoreader read state or starred items.
- Full-text article extraction (readability), AI summaries, translations. (Two AI features are allowed, both owner-approved: the recommended sort, built from the owner's own engagement signals (ADR 0018, TID-066, TID-067), and topic tagging, where a model picks up to three topics for each article from a fixed list (ADR 0021, TID-077, TID-078). The tagging model only chooses topics from the list. No generated text is stored or shown. Story grouping (TID-086, ADR 0024) reuses the recommended sort's stored embeddings and makes no AI call of its own. Summaries, translations and any chat or generative feature stay out.)
- Podcast playback beyond a link to the enclosure.
- Server-rendered pages. (Hard constraint: SPA + JSON API.)

### 1.5 Success measures (first 30 days after switch)

- The owner cancels Inoreader.
- ≥ 95% of healthy feeds are fetched within 35 minutes of their previous fetch (§7).
- Zero days on which a Cloudflare free-plan quota is exhausted (§9).
- Article list for any view renders from cache within 1 s of app launch on a mid-range phone (§12).

---

## 2. Scope by milestone

| Milestone | Theme | Contents |
|---|---|---|
| **M0 Foundations** | De-risk and scaffold | Monorepo, CI, test harness, D1 schema, design system and app shell, two time-boxed spikes (parser CPU, fan-out isolation). |
| **MVP** (release 1) | Read my feeds on my phone, as soon as possible | Passkey sign-in (done); background refresh with caching, conditional GET and backoff (done); GUID churn guard; subscribe by URL with autodiscovery; folders and subscription management; OPML import; article lists for All, Folder and Feed with unread-only filter, cursor pagination and unread counts; article view with sanitised content; mark read on open, toggle unread, mark all as read; production deploy and runbook. |
| **R2** (about 1 week after MVP) | Safe to cancel Inoreader | Sign in with a recovery code; OPML export; feed health and "Refresh now"; settings (theme, reading, passkeys, recovery codes, sign out); retention cleanup; post-launch budget and CPU check against real use (TID-047); mark read or unread from a list row (TID-048, FR-RD-8); folder view read cost (TID-049, DEF-050); report OPML folders that weren't created (TID-050). |
| **R3** (about 2 weeks after MVP) | Polish and hardening | Persisted client cache and installable PWA shell; SSRF guard hardening; design-token and contrast check in CI; E2E harness stability; mark all as read skips backdated late arrivals (TID-051); deep-link heading focus (TID-052); recommended sort, stage 1 engagement signals (TID-066) and stage 2 ranking (TID-067, ADR 0018). |
| **M2 Comfort** | Inoreader parity for daily use | Star / "Saved" view; mark-read-on-scroll; swipe to next/previous article; oldest-first sort; "mark older than X as read"; adaptive refresh interval (honour `ttl`, `sy:updatePeriod`, back off quiet feeds); feed favicons; desktop keyboard shortcuts; active sessions list; reorder folders. |
| **R4** (owner request 2026-11-30) | Search | Search within the current list (All, a folder or a feed; a chosen topic chip narrows it): keyword Matches over titles and summaries with SQLite FTS5 (TID-080), then Related results by meaning from the stored embeddings (TID-081). ADR 0022. **Hide rules** (owner un-deferred 2026-12-09): hide articles by topic or keyword per feed, folder or everywhere, inherited by All articles and every count, with Show hidden (TID-079, ADR 0023, §3.10). **Story grouping** (owner request 2026-12-10): articles about the same event from different feeds shown as one card in unread lists, from the stored embeddings (TID-086, ADR 0024, §3.11). **Faster refresh** (owner request 2026-12-10): every feed checked every 15 minutes, and new articles tagged within about 10 minutes of arriving instead of hourly, so articles held for a topic rule wait minutes, not up to an hour (TID-087, ADR 0025). Feeds are checked every 5 minutes since 2026-12-28 (TID-090, ADR 0027). |
| **R5** (owner request 2026-12-28) | Breaking news | **Developing stories and a Breaking News section** (TID-089, ADR 0026, §3.12): a looser second grouping above stories gathers every article on one news event (the owner's example: US strikes on Cuba, 66 articles in 3 days, only 14 in stories) from the stored embeddings, with a short Workers AI heading (Q32). Breaking developing stories show in a section at the top of All articles (their articles leave the list below), as one card in folder and topic lists, and on a screen listing every headline. |
| **M3 Later** | Nice to have | Offline reading of article bodies; invite-only multi-user; multiple folders per feed (tags); update-in-place for edited articles. (Filter rules, TID-044, moved into TID-079 in R4.) |
| **Won't do** | | Native apps, Inoreader API sync, social, readability extraction, AI features other than the recommended sort and topic tagging below, image proxying (see open question Q9). |

**Recommended sort (owner request 2026-11-19, ADR 0018).** The owner reversed "Won't do: AI features" for one feature, in two stages, both R3. **Stage 1, TID-066:** record engagement signals (opening an article 1 point, going through to the original website 2 points; marking read by scrolling or "Mark all as read" none) in the `engagement` table (§6.1), through `POST /api/entries/:id/engagement` (§8.5). It ranks nothing yet. **Stage 2, TID-067 (built):** embed new entries with Workers AI (`@cf/baai/bge-small-en-v1.5`, §7.7), build an interest profile from the signals, and add a "Recommended" sort next to newest-first (§8.5, §8.6, FR-RD-3). Without the AI binding, or under 20 signals, the list stays newest first and says so.

**Topic tagging (owner approval 2026-11-26, ADR 0021), R3.** **TID-077:** tag every new article with up to 3 topics from a fixed system list of 28 (§7.9), most relevant first. Tagging uses Workers AI `@cf/meta/llama-3.3-70b-instruct-fp8-fast` in batches, under a daily neuron cap. Past the cap, or when the call fails, the article gets the closest topic by its TID-067 embedding. **TID-078:** a horizontally scrolling row of topic chips on All articles filters the list by topic, and a Topics setting chooses which chips show and in what order. **TID-079 (R4, un-deferred by the owner 2026-12-09, ADR 0023):** rules that hide articles by topic or keyword per feed, folder or everywhere (§3.10).

The MVP, R2 and R3 together were previously "M1"; they were split on 2026-11-17 so the owner can use the product early (ADR 0014). The MVP is deliberately tight. Starring is M2 even though the `is_starred` column exists from the first migration, so adding it later is UI and API work only.

---

## 3. Functional requirements

Requirement IDs (`FR-xx-n`) are referenced from backlog acceptance criteria.

### 3.1 Authentication (AU)

Decision: **passkeys (WebAuthn) with single-use recovery codes**, opaque server-side sessions. Single owner in MVP. See ADR 0002 and §10. Email sign-in links are an additional method (FR-AU-9, ADR 0016).

- **FR-AU-1 First-run setup.** When no user exists, the app shows a setup screen. The owner enters a display name and the `SETUP_TOKEN` (a deploy-time secret) and registers a passkey. Setup is impossible once any user exists.
- **FR-AU-2 Recovery codes.** On successful setup, the app shows 10 single-use recovery codes once, with "copy" and "download as .txt". The owner must tick "I've saved these" to continue.
- **FR-AU-3 Sign in.** A single "Sign in with a passkey" button uses discoverable credentials (no username field). Success creates a session and lands on the default view.
- **FR-AU-4 Recover.** "Lost your passkey?" accepts a recovery code. A valid unused code signs the user in, burns the code, and shows a persistent banner "Add a new passkey" linking to settings.
- **FR-AU-5 Sessions.** Sessions last 30 days since last use (sliding) with a 180-day absolute cap. Sign out ends the current session. "Sign out everywhere" ends all sessions for the user.
- **FR-AU-6 Passkey management.** In settings the user can list passkeys (name, created, last used), add another, rename one, and remove one. Removing the last passkey is refused.
- **FR-AU-7 Regenerate recovery codes.** Replaces all codes. Requires a sign-in within the last 15 minutes, otherwise the API returns `reauth_required` and the UI runs a passkey sign-in first.
- **FR-AU-8 Closed sign-up.** There is no public registration. Additional users are M3 (invites).
- **FR-AU-9 Email sign-in link** (TID-053, ADR 0016). When it is configured (the `RESEND_API_KEY` and `MAGIC_LINK_EMAIL` secrets and the `MAGIC_LINK_FROM` var, with exactly one user), `/login` offers "Email me a sign-in link". The owner types their address. If it matches `MAGIC_LINK_EMAIL`, Tidings emails a single-use link from `signin@tidings.mcn.am`, sent through Resend's HTTP API, that expires after 15 minutes. The response never reveals whether the address matched. Opening the link shows a "Sign in" button. Tapping it (a POST, never the GET) creates a session with `auth_method = 'email'`. Email sessions can't add or remove passkeys or regenerate recovery codes (`reauth_required`). Without the configuration, the option is hidden and the routes return `404`.

### 3.2 Subscriptions (SU)

- **FR-SU-1 Add by URL.** The user pastes a feed URL or a website URL. If the URL returns a feed (RSS 2.0, RSS 1.0/RDF, Atom 1.0), subscribe to it. If it returns HTML, discover `<link rel="alternate">` feeds with types `application/rss+xml`, `application/atom+xml`, `application/feed+json` (JSON Feed is discovered but only RSS/Atom/RDF are supported in MVP, so JSON Feed candidates are shown as unsupported). One candidate: subscribe. Several: return them for the user to pick. None: error `no_feed_found`.
- **FR-SU-2 Immediate first fetch.** A new subscription's feed is fetched before the API responds (or within 10 s if the fetch is slow), so the user sees articles straight away. If the feed already exists in the system and was fetched within one refresh interval (the last 5 minutes, TID-090), no fetch happens; the newest stored entries are linked to the user instead.
- **FR-SU-3 First-fetch policy.** For a new subscription, at most the newest 10 items are added for the user. Items published more than 7 days ago are added as already read. (Prevents a 10,000-unread flood after import.)
- **FR-SU-4 Optional folder and title at add time.**
- **FR-SU-5 Edit.** Rename (custom title, empty resets to the feed's title) and move to a folder or to "no folder".
- **FR-SU-6 Unsubscribe.** Removes the subscription and the user's article state for that feed. Confirmation required.
- **FR-SU-7 Limits.** Max 1,000 subscriptions per user (error `limit_reached`).
- **FR-SU-8 Duplicates.** Subscribing to a feed the user already has (after URL canonicalisation, §6.4) returns `already_subscribed` with the existing subscription ID.

### 3.3 Folders (FO)

- **FR-FO-1** Create, rename and delete folders. Names are 1 to 64 characters, unique per user, case-insensitive.
- **FR-FO-2** A subscription is in **zero or one** folder in MVP. Feeds without a folder appear at the top level of the navigation.
- **FR-FO-3** Deleting a folder moves its subscriptions to "no folder". It never unsubscribes. Confirmation required.
- **FR-FO-4** Folders and feeds within the navigation are sorted alphabetically (case-insensitive) in MVP. Manual ordering is M2.
- **FR-FO-5** Max 200 folders per user.

### 3.4 OPML import and export (OP)

- **FR-OP-1 Import.** The user picks an `.opml`/`.xml` file. The **browser** parses it (`DOMParser`) and shows a preview: "Found 243 feeds in 18 folders. 3 already subscribed. 1 invalid." On confirm, the SPA sends the feeds to the API in chunks of up to 100.
- **FR-OP-2 Inoreader structure.** Top-level `<outline>` elements with children become folders (name from `title`, falling back to `text`). `<outline>` elements with `xmlUrl` become feeds. Nested folders deeper than one level are flattened into their top-level folder. A feed that appears in several folders goes in the first one; the preview says how many were affected.
- **FR-OP-3 No synchronous fetch on import.** Imported feeds are scheduled for immediate background fetch (`next_fetch_at = now`, staggered). The import screen shows progress: "Fetched 120 of 243 feeds", polling `GET /api/subscriptions` every 5 s until done or the user leaves.
- **FR-OP-4 Idempotent.** Re-importing the same file creates nothing new; existing folders are matched by name.
- **FR-OP-5 Export.** `GET /api/export/opml` downloads an OPML 2.0 file of the user's folders and subscriptions that Inoreader (and this importer) can read back.

### 3.5 Background refresh and caching (RF)

Full design in §7.

- **FR-RF-1** Every active feed is fetched every 5 minutes (`fetch_interval_s = 300`, `FETCH_INTERVAL_S`; TID-090, ADR 0027, owner approval 2026-12-28; was 900, and 1,800 before TID-087), up to 100 active feeds (§7.1; beyond that the interval stretches to feeds ÷ 20 minutes) regardless of whether anyone has the app open. Feeds are leased one at a time by `next_fetch_at`, so they are spread over the 5 minutes, not checked all at once. Failing feeds do not back off faster: backoff is based on at least 1,800 s (§7.4).
- **FR-RF-2** Fetches use conditional GET (`If-None-Match`, `If-Modified-Since`) and skip parsing if the body is byte-identical to the last one.
- **FR-RF-3** Failing feeds back off exponentially, capped at 24 hours. `410 Gone` stops fetching. A feed that fails 20 times in a row (about 15 days on the backoff schedule) is marked `dead` and retried daily (ADR 0013).
- **FR-RF-4** All fetches go through the SSRF-safe fetcher (§10.6).
- **FR-RF-5** Articles are stored once per feed and deduplicated by a stable key (§6.3), however many users subscribe.
- **FR-RF-6** Retention: read, unstarred articles older than 30 days and unread articles older than 90 days are removed for the user; stored content of articles nobody needs is purged. Starred articles are kept forever (M2).
- **FR-RF-7 Manual refresh.** "Refresh now" on a single feed fetches it immediately. Limited to once per 5 minutes per feed per user (`rate_limited`).

### 3.6 Reading experience (RD)

- **FR-RD-1 Views.** Three list views: **All** (every subscription), **Folder** (subscriptions in one folder, merged), **Feed** (one subscription).
- **FR-RD-2 Navigation.** A drawer (or sidebar at ≥ 1024 px; list and article are always separate screens, no split view in MVP) lists All, then folders (expandable to their feeds), then feeds without a folder, each with its unread count. Folders and feeds with zero unread are shown dimmed in unread-only mode and hidden if "Hide read feeds" is on (default off).
- **FR-RD-3 Sort.** Newest first by `published_at` (clamped to never be later than the time we fetched it). Oldest first is M2. **Recommended** (TID-067, owner setting `listSort`, default off) orders the unread lists (All, Folder, Feed) by the interest profile (§7.7); it is newest first until the profile has 20 signals, and for "All articles" lists.
- **FR-RD-4 Filter.** "Unread only" (default) or "All articles", per the user's setting, toggleable from the list header. In unread-only mode, an article read while the list is loaded stays in the list (shown as read) until the user leaves the list and comes back, or pulls to refresh, so rows never jump away under the thumb.
- **FR-RD-5 List item.** Feed title, article title (max 3 lines, ellipsis), relative time, up to 2 lines of summary text, thumbnail if `imageUrl` exists, and a read/unread visual state. Exact layout: UX.
- **FR-RD-6 Pagination.** Infinite scroll in pages of 50 using an opaque cursor. New articles that arrive while scrolling never cause duplicates or skips (keyset pagination, §8.6).
- **FR-RD-7 Article view.** Title, feed title, author, date, sanitised content (§10.5), "Open original" (new tab, `noopener noreferrer`; below 1024 px the header button is instead "Share article", which shares the original URL with the system share sheet and falls back to copying it, TID-088; the title link still opens the original), next/previous article within the current list, back to the list at the same scroll position.
- **FR-RD-8 Read state.** Opening an article marks it read (setting "Mark as read when opened", default on). The article view and list item have "Mark as unread"/"Mark as read". Updates are optimistic: UI reflects the change within 100 ms and rolls back with a toast on API failure.
- **FR-RD-9 Mark all as read.** Available on every list view. Marks only articles that were in the view when the user loaded it (`before` watermark, §8.5), with a confirm step when more than 20 articles would be affected. Shows "Undo" for 5 s (undo calls the batch mark-unread endpoint with the returned IDs; if more than 1,000 were affected, undo is not offered).
- **FR-RD-10 Unread counts.** Shown for All, each folder and each feed. Refetched on app focus, after any read-state mutation (debounced 2 s), and every 5 minutes while the app is visible.
- **FR-RD-11 Pull to refresh.** On a list, pull-to-refresh refetches the list and counts from the API (cached server data). It does not fetch feeds from origin.
- **FR-RD-13 Topic chips (TID-078, ADR 0021).** The All articles list starts with a horizontally scrolling row of chips: "All" first, then the topics the user chose in Settings, in their order. Choosing a chip filters the list to articles tagged with that topic (any of an article's up to 3 tags). It works with Unread only and Recommended order. The chosen chip is in the URL (`?topic=<id>`). "Mark all as read" marks only that topic's articles. There is no row when no topics are chosen. There are no chips on folder or feed views. With Unread only on, a chosen topic's chip shows only while that topic has unread articles (per-topic counts, §8.5), the selected chip always stays, and with no chip but "All" the row is hidden. Choosing a chip counts as leaving the list (FR-RD-4): the list for the new chip is fetched again, and rows read meanwhile are dropped from it when Unread only is on.
- **FR-RD-12 Empty states.** No subscriptions; no unread in this view ("All caught up"); feed never fetched yet; feed failing. Copy: UX.

### 3.7 Feed health (FH)

- **FR-FH-1** The Manage screen lists every subscription with its folder, state (`ok`, `pending`, `failing`, `dead`, `gone`), last successful fetch time, and the last error in plain language (for example "The server returned 404 Not Found", "Timed out after 10 s", "Too large (over 1 MB)", "Couldn't parse the feed"). **The message comes only from a fixed table keyed by `last_error_code`** (UX copy). The only value taken from the origin is the numeric HTTP status, with a reason phrase from our own table. Response bodies, headers, `statusText`, redirect `Location`s and exception messages never reach any API response (blind-SSRF oracle, §10.6 rule 8).
- **FR-FH-2** A failing feed shows a warning marker in the navigation drawer.

### 3.8 Settings and theme (ST)

- **FR-ST-1 Theme.** System (default), Light, Dark. Applies without a flash of the wrong theme on load. Stored on the server (follows the user across devices) and mirrored in `localStorage` for first paint.
- **FR-ST-2 Reading.** "Show unread only by default" (on), "Mark as read when opened" (on), "Hide feeds with no unread" (off), article text size (S / M / L, default M). Text size is mirrored in `localStorage['tidings.textSize']` and applied before first paint like the theme (§11.2).
- **FR-ST-3 Account.** Display name; passkeys (FR-AU-6); regenerate recovery codes (FR-AU-7); sign out; sign out everywhere.
- **FR-ST-5 Topics (TID-078, ADR 0021).** A Topics screen lists all system topics. The user chooses which show as chips on All articles and drags them into order (with a keyboard and screen-reader alternative). Saved on the server as the setting `topicChips`. Every article is still tagged against the full list.
- **FR-ST-4 Data.** Import OPML; export OPML; storage note ("Articles are kept for 30 days after you read them").

### 3.9 PWA and client cache (PW)

- **FR-PW-1** Web app manifest (name "Tidings", icons, `display: standalone`) so the app installs to the home screen on iOS and Android. The manifest can hold only one `theme_color`/`background_color`, so it uses the light values; the in-app `<meta name="theme-color">` follows the resolved theme. A dark-mode launch splash on Android may show light briefly: accepted known limitation (2026-11-16). Icons and wordmark are designed in TID-023.
- **FR-PW-2** A service worker precaches the app shell (HTML, JS, CSS, icons) so the app opens with no network.
- **FR-PW-3** The TanStack Query cache (lists, counts, folders, subscriptions, the last 50 opened articles) is persisted to IndexedDB and restored on launch, then revalidated in the background. When offline, the app shows cached data with an "Offline" indicator (shown on the browser `offline` event **or** on an API request that fails with no response; cleared on `online` or the next successful response) and queues nothing (mutations fail with a toast; offline mutation queue is M3).

### 3.10 Hide rules (HR) (TID-079, ADR 0023)

The owner's request (2026-12-09): hide sport from the World news and Australian news folders, hide OzBargain deals tagged for other states (for example `[QLD]`) by keyword, and have every feed or folder filter apply to All articles too.

- **FR-HR-1 Rules.** A rule is a match and a scope. The match is either a **topic** (one of the system topics, §7.9) or a **keyword**. A keyword is 2 to 100 characters, matched as a literal substring (so `[QLD]` matches with its brackets), case-insensitive for A to Z, in the **title** or in the **title or summary** (the summary is the article's first 300 characters of plain text, §6.5). The scope is one feed (a subscription), a folder (every feed in it, including feeds added later) or **all feeds**. A user can have up to 100 rules. Rules belong to one user and never affect another user.
- **FR-HR-2 Hiding.** An article that a rule in its feed's scope matches is hidden for that user everywhere it would appear: the feed, its folder, All articles, topic chips, Recommended order, every unread count and badge, per-topic counts and mark all as read. Hiding never changes read state.
- **FR-HR-3 Retroactive.** Creating, editing or deleting a rule, moving a feed between folders and deleting a folder re-evaluate the articles the user already has in the affected feeds: every hidden, held and unread one, and the newest 1,000 read ones (ADR 0023 §5). Deleting a rule brings back everything it hid.
- **FR-HR-4 Late topic tags.** A new article in the scope of a topic rule is held (not shown anywhere but the hidden list) until it is tagged, normally within about 12 minutes (§7.9; the UI says "usually within 15 minutes"), then hidden or shown. If it isn't tagged within 30 minutes (`HIDE_HOLD_RELEASE_S`), the next hourly maintenance run releases it, applying keyword rules only, so nothing is held for more than about 1.5 hours (TID-087, ADR 0025; was 60 minutes, 90 minutes and 2.5 hours). Keyword rules apply as soon as the article arrives. (Owner decision Q24, 2026-12-09: wait until tagged.)
- **FR-HR-5 Show hidden.** The Filters panel of every list has a "Show hidden" switch with the view's hidden count (capped at "1,000+"). It switches the list to that view's hidden and held articles, newest first, each saying why. Search still finds hidden articles and marks them "Hidden".
- **FR-HR-6 Managing rules.** Rules are managed per feed (the feed's options sheet in Manage) and per folder (the folder's row in Manage), and all together in Settings → Filters (`/settings/filters`). Adding or editing shows how many articles the rule would hide now. Deleting has Undo.
- **FR-HR-7 Retention.** A hidden article is removed 30 days after publication, like a read one, whether or not it was read.
- **FR-HR-8 Daily limit.** Creating or editing rules may write at most 10,000 D1 rows per user per UTC day (`HIDE_DAILY_WRITES`). A save that would pass it is refused with a message; deleting a rule, moving a feed and deleting a folder are never refused by this limit. A second limit, `HIDE_DAILY_SAVES` = 30, bounds the read cost: a create or an edit that changes what the rule matches counts as one re-evaluating save, and the 31st in a UTC day is refused; a delete is counted but never refused. Undo and a save that changes nothing are exempt and not counted.

### 3.11 Story grouping (SG) (TID-086, ADR 0024)

The owner's request (2026-12-10): several of their news feeds publish articles on the same event. In unread lists only, those articles should be grouped and, on mobile, shown as one card with a horizontally scrolling row, one panel per source. Read articles are not grouped.

- **FR-SG-1 Stories.** A background step (§7.7) compares each newly embedded article with the recent embedded articles of other feeds (the last 48 hours, at most 500) using the stored TID-067 embeddings, and puts it in the best-matching story when it is similar enough (thresholds calibrated on real data, ADR 0024 §7). It makes no AI call. Story membership is a label on the shared article (`entries.story_id`), set once and never changed. A story has at most 10 articles. Articles stored before the feature shipped are never grouped.
- **FR-SG-2 Where cards appear.** Unread lists of All articles (with or without a topic chip) and of a folder, in newest-first and Recommended order. Not in feed views, "All articles" lists (Unread only off), Show hidden, or search.
- **FR-SG-3 What a card holds.** A card sits where its first article in the list's order would be (the newest, or the highest-ranked with Recommended), and holds that article and up to 9 more of the same story that the list would otherwise show: the user's own articles in the same view and topic, not hidden by a rule or waiting for topics, unread when the list was loaded. Those articles are not listed again. A story with only one such article is a plain row. Pages never repeat or skip an article (§8.6).
- **FR-SG-4 Reading.** Tapping a panel opens that article and marks only that one read (FR-RD-8); the card stays with that panel shown as read (FR-RD-4). The card's "Mark story read" marks every article in the card read, with Undo for 5 seconds. With mark-read-on-scroll on, a card that scrolls past marks all of its articles read (Q26). Previous and Next in the article view go through a card's panels in order, then on to the next row. Both behaviours are constants (`STORY_OPEN_MARKS`, `STORY_SCROLL_MARKS` in `packages/shared/src/stories.ts`), so the owner can change their mind with a one-line change.
- **FR-SG-5 Card layout.** One card per story, with a horizontally scrolling row of panels: source (feed title), title, relative time and thumbnail, read state. At 375 px the next panel peeks into view. Sideways swipes scroll the row and never open the drawer or go Back. Exact layout, copy and the desktop form: UX (`docs/ux/screens/story-cards.md`).
- **FR-SG-6 Counts and bulk actions.** Unread counts, badges and per-topic counts count articles, not stories (Q25). "Mark all as read" marks every article in the view, including those inside cards, as today (FR-RD-9).

### 3.12 Developing stories and Breaking News (BN) (TID-089, ADR 0026)

The owner's request (2026-12-28): when many feeds cover one big breaking story (that day, US strikes on Cuba), group all of its articles under a common heading so every headline can be read at once, and add a Breaking News section at the top of All articles. TID-086 stories group the same report; a developing story has many angles, so it is a second, looser level above stories. The horizontal story card is unchanged.

- **FR-BN-1 Developing stories.** The group step (§7.7) also gives each newly embedded article a developing story (`entries.event_id`): the one whose centroid (the mean of its recent members' embeddings) is closest, above a calibrated threshold (0.77; cross-feed seed 0.82); or a new one with its best cross-feed match; an article in a story takes that story's developing story. Earlier unlabelled articles within 24 hours join a developing story that forms later. Labels are global, set once, never moved or merged. No AI call. Thresholds are calibrated on production data (ADR 0026 §8).
- **FR-BN-2 Heading.** A developing story of 5 or more articles gets a heading of at most 8 words, written once by Workers AI from its newest 12 titles and then kept (owner, 2027-01-02; ADR 0026 amendment 2), under a daily cap of 500 neurons (Q32). Without the AI, past the cap or on a bad answer, the heading is the title of its newest main report.
- **FR-BN-3 Breaking.** A developing story is breaking for a user when at least 5 of the user's visible articles in it were fetched in the last 24 hours, from at least 2 of their feeds, the newest within 12 hours, and at least one is unread; at most 3 shown at once, the biggest first, then the newest (owner's choice, 2026-12-28; Q35; ADR 0026 amendment 1).
- **FR-BN-4 Breaking News section.** On All articles (unread, grouped, no topic chip) a section above the list shows each breaking developing story: heading, unread and source counts, recency and its newest headline. It is absent when nothing is breaking. The articles of those developing stories do not appear in the list below (Q33). With mark-read-on-scroll on, scrolling a story's row fully past the top marks all its unread articles read (Q34). If every unread article is in the section, the list below is empty and does not say "All caught up". Only on All articles (Q36).
- **FR-BN-5 Inline card.** In grouped unread folder and topic lists, a breaking developing story with 2 or more articles in the view is one card at its first article's position: heading, counts, its 3 newest headlines and "See all N articles". With mark-read-on-scroll on, scrolling past it marks all the story's unread articles in the view read, as story cards do (Q26, Q34), and the card says so.
- **FR-BN-6 Developing-story screen.** Lists every one of the user's visible articles in the developing story (up to 200), unread newest first with each story's reports kept together, then "Already read (N)" collapsed, with "Mark all read" and Undo. Opening an article marks only it read.
- **FR-BN-7 Counts and isolation.** Unread counts and badges still count articles (Q25). Every count, headline and article shown is the caller's own; another user's feeds never contribute. API: §8.5 (`breaking`, an item's `event`, `GET /api/events/:id`) and §8.6 (cursor fields).

---

## 4. System architecture

### 4.1 Overview

```
 Phone / desktop browser
 ┌───────────────────────────────────────────┐
 │ React SPA (Vite build)                    │
 │  TanStack Query ── persisted to IndexedDB │
 │  DOMPurify (sanitises article HTML)       │
 │  Service worker (app shell precache)      │
 └───────────────┬───────────────────────────┘
                 │ HTTPS, same origin, cookie session
 ┌───────────────▼────────────────────────────────────────────────┐
 │ Cloudflare Worker "tidings" (one deployable)                    │
 │                                                                 │
 │  Static assets  ── SPA files, not_found_handling = SPA,         │
 │                    _headers (CSP etc.). Worker NOT invoked.     │
 │  fetch()        ── /api/* only (run_worker_first), Hono router  │
 │  scheduled()    ── cron "* * * * *": refresh dispatcher         │
 │                    cron "17 * * * *": maintenance/cleanup       │
 │  FeedRefresher  ── WorkerEntrypoint, called per feed via         │
 │                    ctx.exports loopback RPC (own invocation)    │
 └──────┬───────────────────────────────┬──────────────────────────┘
        │ binding                        │ fetch() (SSRF-guarded)
 ┌──────▼───────┐                 ┌──────▼──────────┐
 │ D1 "tidings" │                 │ Feed origins    │
 └──────────────┘                 └─────────────────┘
```

### 4.2 Cloudflare products used

| Product | Used for | Why |
|---|---|---|
| **Workers** (Free) | JSON API, cron handlers, per-feed refresh entrypoint | Required runtime. One Worker keeps deploys and bindings simple. |
| **Workers Static Assets** | Serving the SPA build | Asset requests don't invoke the Worker when they match a file or are navigations with `not_found_handling = "single-page-application"`; only `/api/*` runs the Worker (`run_worker_first: ["/api/*"]`). `_headers` sets CSP on SPA responses. |
| **D1** (Free) | All persistent data: users, auth, feeds, articles, read state | Relational queries (counts, keyset pagination, joins) and the highest free write allowance of the storage options. |
| **Cron Triggers** | Two triggers: refresh dispatcher every minute; hourly maintenance | Free plan allows 5 per account. We use 2. Up to 3 more dispatchers are possible, but each can add up to 30,240 requests/day (§9.3), so adding one needs an ADR. |
| **Service binding via `ctx.exports`** | Loopback RPC from the dispatcher (and the subscribe API) to `FeedRefresher`, one call per feed | Gives each feed its own invocation so one big feed can't blow the whole tick's 10 ms CPU budget. **Verified 2026-11-16 (TID-003):** own CPU and subrequest budget per callee; the RPC call itself doesn't use the dispatcher's 50 subrequests; each callee counts as one request toward 100k/day. ADR 0004. |
| **Rate Limiting binding** | Coarse per-user API limit (600/min backstop) | Verified on Free 2026-11-16 (TID-003): deploys and enforces, approximately. Never used for auth limits; auth endpoints use the D1 counter. |

**Deliberately not used in MVP**

| Product | Reason |
|---|---|
| **KV** | Free plan allows 1,000 writes/day. Nothing we'd cache in KV is worth a second consistency model; D1 is fast enough and TanStack Query caches on the client. |
| **Queues** | Free plan allows 10,000 operations/day and a message costs 3 operations (write, read, delete), so about 3,300 messages/day. Our baseline is 12,000 feed fetches/day. One message per feed doesn't fit. |
| **Durable Objects** | Not needed for one owner. Kept as a fallback for fan-out (ADR 0004). |
| **R2, Images, Email** | No need in MVP. |

### 4.3 Repository layout (npm workspaces monorepo)

```
tidings/
├── package.json              # workspaces, root scripts: dev, build, typecheck, lint, test, test:e2e
├── tsconfig.base.json        # strict: true
├── eslint.config.js          # flat config, typescript-eslint, react-hooks, jsx-a11y
├── .prettierrc
├── .github/workflows/ci.yml
├── apps/
│   ├── web/                  # React SPA
│   │   ├── index.html
│   │   ├── public/           # _headers, manifest icons, theme-init.js
│   │   ├── src/
│   │   │   ├── main.tsx, routes/, components/, features/{auth,reader,manage,settings}/
│   │   │   ├── api/          # typed client built on packages/shared
│   │   │   └── lib/sanitize.ts  # the ONLY place DOMPurify is called
│   │   └── vite.config.ts
│   └── worker/               # Cloudflare Worker
│       ├── wrangler.jsonc    # assets.directory = "../web/dist"
│       ├── migrations/       # 0001_init.sql, 0002_..., applied by wrangler d1 migrations
│       ├── src/
│       │   ├── index.ts      # default export {fetch, scheduled}; export class FeedRefresher
│       │   ├── api/          # Hono app, routes per resource, middleware (auth, csrf, errors)
│       │   ├── auth/         # webauthn, sessions, recovery codes
│       │   ├── refresh/      # dispatcher, refreshFeed, backoff, maintenance
│       │   ├── fetcher/      # safeFetch (SSRF guard, redirects, caps)
│       │   └── db/           # typed query functions; every user-data function takes userId first
│       └── test/             # integration tests (vitest-pool-workers)
├── packages/
│   ├── shared/               # API types, error codes, constants (web + worker); zod schemas in `@tidings/shared/schemas` (worker only, ADR 0011)
│   └── feed-parser/          # pure TS: parse RSS/Atom/RDF → NormalisedFeed; dedup key; summary/image extraction
├── e2e/                      # Playwright (owned by tester), fixture feed server
│   └── fixtures/feeds/, fixtures/opml/
└── docs/
```

`packages/feed-parser` has no Workers-specific APIs so it can be unit-tested and benchmarked in Node, and swapped if the spike picks a different library.

### 4.4 Backend stack

| Concern | Choice (version current on 2026-11-16) | Why |
|---|---|---|
| Language | TypeScript, `strict` | Constraint. |
| Router / middleware | **Hono 4.x** (4.13.18) | Built for Workers, zero dependencies, small, typed routes and middleware. |
| Validation | **zod 4.x** (4.6.7) + `@hono/zod-validator` | One schema per request body/query in `@tidings/shared/schemas`, imported by the **Worker only**. The SPA imports types from `@tidings/shared`, never zod: zod's `Function('')` probe breaks the CSP (§10.4), and it would bloat the bundle (ADR 0011). |
| DB access | **Raw SQL via the D1 binding** (`prepare().bind()`, `batch()`) behind typed functions in `apps/worker/src/db` | Our free-tier budget is measured in rows read/written; explicit SQL keeps every query and index visible and testable (`meta.rows_read`). No ORM. |
| WebAuthn | **@simplewebauthn/server 14.x** (14.1.0) | Maintained, documents Cloudflare Workers support, uses Web Crypto, no `nodejs_compat` needed. Measured 2026-11-16 (TID-003): warm p99 3 ms, cold up to 10 ms. Loaded only via `await import()` in auth routes (ADR 0002). |
| Feed parsing | **htmlparser2 12.x** (12.0.0) in `xmlMode`, streaming callbacks, with our own RSS/Atom/RDF mapper | Tolerant of malformed XML; true early stop after 50 items makes parse cost nearly independent of body size. Chosen over feedsmith 3.x after spike TID-002 (2-3x cheaper on typical feeds and on cold starts); ADR 0006. |
| HTML discovery | Workers **HTMLRewriter** (native) | Finds `<link rel="alternate">` in website HTML without JS parsing cost. |
| Hashing | Web Crypto `SHA-256`, Workers `crypto.DigestStream` for the body hash while streaming | Native, cheap. |

### 4.5 Frontend stack

| Concern | Choice (version current on 2026-11-16) | Why |
|---|---|---|
| Build | **Vite 8.x** (8.3.8) | Fast dev server, standard for React SPAs, proxy `/api` to `wrangler dev`. |
| UI | **React 19.x** (19.3.1) | Constraint. |
| Styling | **Tailwind CSS 4.x** (4.3.5) via `@tailwindcss/vite` | Constraint. CSS-first config; design tokens as CSS variables; dark mode via `@custom-variant dark` keyed on a `data-theme` attribute on `<html>` so "System/Light/Dark" all work. |
| Routing | **React Router 8.x** (8.5.1), declarative/data mode, no framework/SSR mode | Mature, nested routes for list → article, scroll restoration. |
| Server state | **TanStack Query 5.x** (5.107.1): `useInfiniteQuery` for cursor lists, optimistic mutations | Caching, background revalidation, optimistic updates and rollback out of the box. |
| Persistence | `@tanstack/react-query-persist-client` + `@tanstack/query-async-storage-persister` + **idb-keyval 6.x** | Restores the last-seen lists and counts from IndexedDB on launch: the "instant open" goal. Max age 7 days; cache buster = app version. |
| Sanitising | **DOMPurify 3.x** (3.4.18) | The standard HTML sanitiser; runs in the browser where CPU is free. |
| PWA | **vite-plugin-pwa 2.x** (2.0.0, Workbox) | Manifest + app-shell precache with no hand-written service worker. |
| Passkeys (client) | **@simplewebauthn/browser 14.x** (14.0.0) | Pairs with the server library. |
| Icons | `lucide-react` | Tree-shakeable, consistent stroke icons. UX may substitute. |

No other runtime libraries without PM approval (state management, UI kits, date libraries: use `Intl.RelativeTimeFormat` / `Intl.DateTimeFormat`).

### 4.6 Wrangler configuration (normative excerpt)

```jsonc
{
  "name": "tidings",
  "main": "src/index.ts",
  "compatibility_date": "<date of scaffolding>",
  "compatibility_flags": ["enable_ctx_exports"], // loopback RPC; verified by TID-003
  "assets": {
    "directory": "../web/dist",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api/*"]
  },
  "d1_databases": [{ "binding": "DB", "database_name": "tidings", "database_id": "<id>", "migrations_dir": "migrations" }],
  "triggers": { "crons": ["* * * * *", "17 * * * *"] },
  "ratelimits": [{ "name": "API_RL", "namespace_id": "1001", "simple": { "limit": 600, "period": 60 } }],
  "routes": [{ "pattern": "tidings.mcn.am", "custom_domain": true }],
  "vars": { "APP_ORIGIN": "https://tidings.mcn.am", "RP_ID": "tidings.mcn.am", "RP_NAME": "Tidings", "MAGIC_LINK_FROM": "signin@tidings.mcn.am" }
  // secrets: SETUP_TOKEN, RESEND_API_KEY and MAGIC_LINK_EMAIL (TID-053, ADR 0016: the Resend key, and the owner's address; both optional, deleting either disables email sign-in). No email binding.
}
```

`run_worker_first` needs Wrangler ≥ 4.20. Add `nodejs_compat` only if a chosen library needs it, and say so in the story report.

---

## 5. Users, roles and tenancy

- **MVP is single-user**: one `owner` created by first-run setup. No sign-up endpoint exists.
- **The data model is multi-tenant**: every user-owned row has `user_id`; feeds and entries are shared, deduplicated infrastructure that no user can read except through their own `subscriptions` and `user_entries`. Adding invited users (M3) needs no schema change to these tables.
- Feed URLs and article content are not secret (they're public), but *which* feeds a user follows and *what* they've read is private and always scoped by `user_id`.

---

## 6. Data model (D1)

Conventions: times are `INTEGER` Unix epoch **seconds** (UTC) in the DB and ISO-8601 strings in the API. User-facing IDs for users, folders, subscriptions and passkeys are random `TEXT` (`crypto.randomUUID()`); feeds and entries use `INTEGER PRIMARY KEY` to keep the hot indexes small. Booleans are `INTEGER` 0/1. All schema changes are numbered migrations in `apps/worker/migrations/`.

### 6.1 Tables (migration `0001_init.sql`, normative)

```sql
-- ── Users & auth ─────────────────────────────────────────────
CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  display_name  TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner','member')),
  settings_json TEXT NOT NULL DEFAULT '{}',   -- validated by zod (UserSettings)
  created_at    INTEGER NOT NULL
);

CREATE TABLE passkeys (
  id            TEXT PRIMARY KEY,             -- credential ID, base64url
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key    BLOB NOT NULL,
  counter       INTEGER NOT NULL DEFAULT 0,
  transports    TEXT,                         -- JSON array
  device_type   TEXT,                         -- 'singleDevice' | 'multiDevice'
  backed_up     INTEGER NOT NULL DEFAULT 0,
  name          TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  last_used_at  INTEGER
);
CREATE INDEX passkeys_user ON passkeys(user_id);

CREATE TABLE webauthn_challenges (
  id          TEXT PRIMARY KEY,               -- also stored in a short-lived __Host- cookie
  user_id     TEXT,                           -- setup: the new user's ID (the WebAuthn user handle), used by verify; login: NULL; add_passkey: the user (ADR 0011)
  purpose     TEXT NOT NULL CHECK (purpose IN ('setup','login','add_passkey')),
  challenge   TEXT NOT NULL,
  expires_at  INTEGER NOT NULL                -- now + 300
);

CREATE TABLE recovery_codes (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash   TEXT NOT NULL UNIQUE,           -- hex SHA-256 of normalised code
  used_at     INTEGER,
  created_at  INTEGER NOT NULL
);
CREATE INDEX recovery_codes_user ON recovery_codes(user_id);

CREATE TABLE sessions (
  id_hash          TEXT PRIMARY KEY,          -- hex SHA-256 of the cookie token; raw token never stored
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at       INTEGER NOT NULL,
  authenticated_at INTEGER NOT NULL,          -- last passkey/recovery auth, for step-up checks
  expires_at       INTEGER NOT NULL,          -- sliding, see §10.2
  absolute_expires_at INTEGER NOT NULL,
  user_agent       TEXT,
  auth_method      TEXT NOT NULL DEFAULT 'passkey' -- 'setup' | 'passkey' | 'recovery' | 'email'; added by migration 0002 (shipped in TID-007; ADR 0010, ADR 0011); 'email' added by 0004 (TID-053, ADR 0016)
);
CREATE INDEX sessions_user ON sessions(user_id);

-- Migration 0004_email_sign_in.sql (TID-053, ADR 0016): rebuilds sessions for the 'email' CHECK value and adds:
CREATE TABLE magic_links (
  token_hash  TEXT PRIMARY KEY,               -- hex SHA-256 of the emailed token; raw token never stored
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,               -- created_at + 15 min
  used_at     INTEGER
);
CREATE INDEX magic_links_user ON magic_links(user_id);

CREATE TABLE rate_limits (                    -- fixed-window counters for auth endpoints
  key           TEXT PRIMARY KEY,             -- e.g. 'recover:ip:203.0.113.9'
  window_start  INTEGER NOT NULL,
  count         INTEGER NOT NULL
);

-- ── Feeds (shared) ───────────────────────────────────────────
CREATE TABLE feeds (
  id                 INTEGER PRIMARY KEY,
  url                TEXT NOT NULL UNIQUE,    -- canonical, §6.4
  site_url           TEXT,
  title              TEXT,
  description        TEXT,
  etag               TEXT,
  last_modified      TEXT,
  body_hash          TEXT,                    -- SHA-256 of last 200 body
  fetch_interval_s   INTEGER NOT NULL DEFAULT 1800,
  next_fetch_at      INTEGER NOT NULL,        -- deliberately NOT indexed, see §9.4
  last_attempt_at    INTEGER,
  last_success_at    INTEGER,                 -- last 200 or 304 after an error, or last 200 with changes
  last_new_entry_at  INTEGER,
  error_count        INTEGER NOT NULL DEFAULT 0,
  last_error_code    TEXT,                    -- 'http_404','timeout','too_large','parse_error','cpu_limit','blocked_address',...
  last_status        INTEGER,
  state              TEXT NOT NULL DEFAULT 'pending'
                     CHECK (state IN ('pending','ok','failing','dead','gone')),
  created_at         INTEGER NOT NULL
);

-- ── Per-user organisation ───────────────────────────────────
CREATE TABLE folders (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL COLLATE NOCASE,
  position    INTEGER NOT NULL DEFAULT 0,     -- unused in MVP (alphabetical), used in M2
  created_at  INTEGER NOT NULL,
  UNIQUE (user_id, name)
);

CREATE TABLE subscriptions (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  feed_id       INTEGER NOT NULL REFERENCES feeds(id),
  folder_id     TEXT REFERENCES folders(id) ON DELETE SET NULL,
  title_override TEXT,
  created_at    INTEGER NOT NULL,
  UNIQUE (user_id, feed_id)
);
CREATE INDEX subscriptions_feed ON subscriptions(feed_id);          -- fan-out to subscribers
CREATE INDEX subscriptions_user_folder ON subscriptions(user_id, folder_id);

-- ── Articles (shared) ────────────────────────────────────────
CREATE TABLE entries (
  id            INTEGER PRIMARY KEY,
  feed_id       INTEGER NOT NULL REFERENCES feeds(id) ON DELETE CASCADE,
  guid_hash     TEXT NOT NULL,                -- dedup key, §6.3
  url           TEXT,                         -- http(s) only, else NULL
  title         TEXT,
  author        TEXT,
  summary       TEXT,                         -- plain text, ≤ 300 chars
  content_html  TEXT,                         -- raw, UNSANITISED, ≤ 100 KB; NULL after purge
  image_url     TEXT,                         -- http(s) only
  published_at  INTEGER NOT NULL,             -- clamped to ≤ fetched_at
  fetched_at    INTEGER NOT NULL,
  purged_at     INTEGER,                      -- content removed; row kept as dedup tombstone
  url_key       TEXT,                         -- cross-feed duplicate keys, §6.3 (0006); NULL = none
  headline_key  TEXT,
  UNIQUE (feed_id, guid_hash)
);
CREATE INDEX entries_published ON entries(published_at) WHERE purged_at IS NULL;  -- purge scans (0005)
CREATE INDEX entries_tombstones ON entries(purged_at) WHERE purged_at IS NOT NULL; -- tombstone expiry (0005)
CREATE INDEX entries_url_key      ON entries(url_key, published_at, feed_id)      WHERE url_key IS NOT NULL;      -- 0006
CREATE INDEX entries_headline_key ON entries(headline_key, published_at, feed_id) WHERE headline_key IS NOT NULL; -- 0006

-- ── Per-user article state ───────────────────────────────────
CREATE TABLE user_entries (
  user_id      TEXT NOT NULL,
  entry_id     INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  feed_id      INTEGER NOT NULL,              -- denormalised for view filters
  published_at INTEGER NOT NULL,              -- denormalised for ordering
  is_read      INTEGER NOT NULL DEFAULT 0,
  is_starred   INTEGER NOT NULL DEFAULT 0,    -- M2 UI; column exists now
  read_at      INTEGER,
  PRIMARY KEY (user_id, entry_id)
) WITHOUT ROWID;
CREATE INDEX ue_all        ON user_entries(user_id, published_at DESC, entry_id DESC);
CREATE INDEX ue_feed       ON user_entries(user_id, feed_id, published_at DESC, entry_id DESC);
CREATE INDEX ue_unread_all ON user_entries(user_id, published_at DESC, entry_id DESC) WHERE is_read = 0;
CREATE INDEX ue_unread_feed ON user_entries(user_id, feed_id, published_at DESC, entry_id DESC) WHERE is_read = 0;
CREATE INDEX ue_entry      ON user_entries(entry_id);                                  -- FK cascade, "unreferenced" check (0005)
CREATE INDEX ue_read_old   ON user_entries(published_at) WHERE is_read = 1 AND is_starred = 0; -- 30-day retention (0005)

-- ── Engagement signals (0007, TID-066, ADR 0018) ─────────────
CREATE TABLE engagement (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entry_id   INTEGER NOT NULL,                -- no FK: the row outlives the entry's purge and tombstone
  feed_id    INTEGER NOT NULL,                -- copied at write time
  title      TEXT,                            -- copied at write time
  url        TEXT,                            -- copied at write time
  url_key    TEXT,                            -- copied at write time (§6.3)
  opened_at  INTEGER,                         -- first open in the article view; NULL = never
  clicked_at INTEGER,                         -- first click-through to the original; NULL = never
  last_at    INTEGER NOT NULL,                -- latest signal; the 180-day retention clock
  PRIMARY KEY (user_id, entry_id)
) WITHOUT ROWID;                              -- TID-067 adds `embedding` and engagement_user_last (below)

-- ── Developing stories (0019, TID-089, ADR 0026): entries.event_id (nullable, partial index entries_event
--    ON entries(event_id) WHERE event_id IS NOT NULL) and news_events (id, heading, heading_src, heading_n,
--    members, feed_ids, first_at, last_at; index news_events_last). Exact DDL: the migration. Retention
--    deletes news_events quiet for 7 days, keeping the newest ID so none is reused.
-- ── Recommended sort (0008, TID-067, ADR 0018) ───────────────
-- Embeddings are base64 TEXT, not BLOB: D1 returns a BLOB as a JSON array of 388 integers (measured: 4 ms
-- to parse 1,000 rows, against under 1 ms for the text). 388 bytes = float32 scale + 384 int8, 520 characters.
CREATE TABLE entry_embeddings (
  entry_id INTEGER PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
  vec      TEXT NOT NULL
) WITHOUT ROWID;
CREATE TABLE embed_queue (                    -- linked, unread entries waiting for an embedding
  entry_id INTEGER PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
  tries    INTEGER NOT NULL DEFAULT 0         -- failed AI calls; 3 parks the row
) WITHOUT ROWID;
CREATE TABLE image_queue (                    -- 0009, TID-071, ADR 0019: new unread entries with a url and no image, waiting for a page fetch
  entry_id INTEGER PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE   -- inserted once by the refresh; deleted when tried or skipped
) WITHOUT ROWID;                              -- the migration also queues the newest 300 recent unread image-less entries, once
ALTER TABLE engagement ADD COLUMN embedding TEXT;   -- the entry's embedding, copied when the signal is recorded or filled in later
CREATE INDEX engagement_user_last ON engagement(user_id, last_at);  -- the profile reads a user's latest signals
CREATE TABLE user_profiles (                  -- one row per user; vec is a unit vector as base64 float32 (1,536 bytes)
  user_id     TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  vec         TEXT NOT NULL,
  signals     INTEGER NOT NULL,               -- signals that fed it; under 20 the list stays newest first
  computed_at INTEGER NOT NULL
) WITHOUT ROWID;

-- ── Topic tagging (0013, TID-077, ADR 0021 as amended) ───────
ALTER TABLE entries ADD COLUMN topics INTEGER;  -- NOT indexed. NULL = not tagged. Packed: bits 0-7, 8-15, 16-23 =
                                                -- topic IDs, most relevant first (0 = empty slot); bits 24-25 = source
                                                -- (1 model, 2 embedding fallback). Source bits only = tagged, no topic.
CREATE TABLE topic_vectors (                    -- the system topics' embeddings (TID-067 model, plain description)
  topic_id INTEGER PRIMARY KEY,                 -- stable ID from packages/shared/src/topics.ts
  version  INTEGER NOT NULL,                    -- TOPICS_VERSION it was computed for; lower = recompute
  vec      TEXT NOT NULL                        -- same 388-byte base64 form as entry_embeddings.vec
) WITHOUT ROWID;

-- ── Search (0014, TID-080, ADR 0022) ─────────────────────────
CREATE VIRTUAL TABLE entry_search USING fts5(   -- keyword index of title + summary; rowid = entries.id
  title, summary,
  content = '', contentless_delete = 1,         -- text not stored twice; delete by rowid
  tokenize = 'unicode61 remove_diacritics 2'    -- case and accent folding; no prefix index, no stemming
);                                              -- holds exactly the entries with content that some user holds

-- ── Hide rules (0015, TID-079, ADR 0023) ─────────────────────
ALTER TABLE user_entries ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;  -- 0 visible, 1 hidden by a rule,
                                                -- 2 held: in a topic rule's scope, not tagged yet (§7.10)
-- Rebuilt so hidden rows leave the unread indexes (counts and unread lists exclude them at no extra read),
-- and so retention treats a hidden row like a read one:
CREATE INDEX ue_unread_all  ON user_entries(user_id, published_at DESC, entry_id DESC)          WHERE is_read = 0 AND hidden = 0;
CREATE INDEX ue_unread_feed ON user_entries(user_id, feed_id, published_at DESC, entry_id DESC) WHERE is_read = 0 AND hidden = 0;
CREATE INDEX ue_read_old    ON user_entries(published_at) WHERE (is_read = 1 OR hidden = 1) AND is_starred = 0;
CREATE INDEX ue_hidden      ON user_entries(user_id, feed_id, published_at DESC, entry_id DESC) WHERE hidden != 0;  -- Show hidden, folder exclusion, apply
CREATE INDEX ue_held        ON user_entries(entry_id) WHERE hidden = 2;   -- tag-time and timeout release

CREATE TABLE hide_rules (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subscription_id TEXT REFERENCES subscriptions(id) ON DELETE CASCADE,  -- feed scope
  folder_id       TEXT REFERENCES folders(id) ON DELETE CASCADE,        -- folder scope; both NULL = all feeds
  kind            TEXT NOT NULL CHECK (kind IN ('topic','keyword')),
  topic_id        INTEGER,                      -- kind = 'topic' (stable ID, §7.9)
  pattern         TEXT,                         -- kind = 'keyword', as typed (trimmed), for display
  pattern_lc      TEXT,                         -- pattern with A-Z lower-cased (SQLite lower() folds A-Z only)
  field           TEXT CHECK (field IN ('title','title_summary')),
  created_at      INTEGER NOT NULL,
  CHECK (subscription_id IS NULL OR folder_id IS NULL),
  CHECK ((kind = 'topic' AND topic_id IS NOT NULL AND pattern IS NULL)
      OR (kind = 'keyword' AND topic_id IS NULL AND pattern IS NOT NULL AND pattern_lc IS NOT NULL AND field IS NOT NULL))
);
CREATE INDEX hide_rules_user ON hide_rules(user_id);

-- ── Story grouping (0016, TID-086, ADR 0024) ─────────────────
ALTER TABLE entries ADD COLUMN story_id INTEGER;  -- NULL = in no multi-article story (alone, or never grouped).
                                                -- Else the id of the story's first entry (its root). No FK: a label.
                                                -- Set once by the group step (§7.7), never changed. Never in the API.
CREATE INDEX entries_story ON entries(story_id) WHERE story_id IS NOT NULL;   -- a story's members, for grouped lists
```

Points are derived, never stored: `opened_at` set = 1, `clicked_at` set = 2, so an article opened and then clicked through is 3. Each kind counts once per entry, however often it is repeated.

Every index costs one extra row written per insert (and per update that touches its columns). The four `user_entries` indexes are the minimum for the four list queries (All/Feed × all/unread); partial indexes mean marking read *removes* rows from the unread indexes rather than rewriting them. Starred indexes are added in M2. Since migration 0015 (TID-079) the unread indexes also leave out hidden rows, so every query that names `ue_unread_all` or `ue_unread_feed` in `INDEXED BY` must say `is_read = 0 AND hidden = 0`, and one that names `ue_read_old` must say `(is_read = 1 OR hidden = 1) AND is_starred = 0` (SQLite refuses the query otherwise).

### 6.2 Settings document (`users.settings_json`)

```ts
type UserSettings = {
  theme: 'system' | 'light' | 'dark';     // default 'system'
  unreadOnly: boolean;                     // default true
  markReadOnOpen: boolean;                 // default true
  textSize: 's' | 'm' | 'l';               // default 'm'
  hideReadFeeds: boolean;                  // default false
  markReadOnScroll: boolean;               // default true (TID-026)
  listSort: 'newest' | 'recommended';      // default 'newest' (TID-067); kept across devices
  topicChips: string[];                    // default [] (TID-078): topic slugs shown as chips on All articles, in order;
                                           // unique, known active topics only, at most 28; retired IDs dropped on read
};
```

### 6.3 Article deduplication

For each parsed item the dedup key is `guid_hash = base64url(SHA-256(feedId + "\n" + key)).slice(0, 22)` where `key` is the first non-empty of:

1. RSS `<guid>` / Atom `<id>` / RDF `rdf:about`, trimmed, verbatim (case-sensitive).
2. The item link, canonicalised (§6.4).
3. `title + "\n" + (published date ISO or "") + "\n" + (enclosure URL or "")`.

`UNIQUE(feed_id, guid_hash)` enforces it. Insert uses `INSERT … ON CONFLICT(feed_id, guid_hash) DO NOTHING`. Before inserting, the refresher looks up which of the parsed keys already exist (`SELECT guid_hash FROM entries WHERE feed_id = ? AND guid_hash IN (…)`, ≤ 50 keys) so it only writes genuinely new items and their `user_entries`.

**Tombstones prevent resurrection.** When cleanup removes content, it sets `content_html = NULL, summary = NULL, purged_at = now` and keeps the row (≈ 100 bytes) for 180 days, so an old item still present in the feed XML is recognised and not re-added as unread. Tombstones older than 180 days are deleted.

Edited articles (same key, changed content) are **not** updated in MVP.

**Cross-feed duplicates (ADR 0017, TID-061).** The same story in two feeds is shown once per user. Each new entry that is going to be linked gets two keys, stored on `entries` (16 hex characters of SHA-256, `packages/shared/src/dedup-keys.ts`):

- `url_key`: the link without scheme, `www.`, fragment, trailing slash and tracking parameters (`utm_*`, `at_medium`, `at_campaign`, `ocid`, `cmpid`, and a few more), remaining query sorted. A home-page link (empty path, no query) has no key.
- `headline_key`: the title lower-cased, with apostrophes of every style removed and other punctuation, symbols and whitespace folded. Under 4 words has no key.
- A key shared by two items in one fetch is dropped. Entries that are not linked (the first fetch stores up to 50 and links 10) get no keys.

At fan-out (and when a new subscription links existing entries), an entry is **not linked** to a subscriber who already has a `user_entries` row for an entry of **another feed** with the same `url_key` published in the last 7 days, or the same `headline_key` published within 48 hours of it (and within the last 7 days). The skipped entry stays in `entries`, so nothing is lost and it is not re-added later. This is per user: someone who follows only the second feed still gets that copy. The read state is the visible copy's; counts count the story once. The test is two `NOT EXISTS` subqueries in the link statement, each answered by a covering key index and one `ue_entry` probe: no extra statements, about 4 rows read per candidate and subscriber. Entries stored before migration 0006 have no keys and never match (no backfill; the effect fades in 7 days). Within one feed, only the GUID and TID-046 rules apply. Fuzzy matching is out of scope.

**GUID churn guard (ADR 0013, TID-046).** Some feeds change every item's GUID on each fetch (timestamped or random GUIDs), which would make all 50 items look new on every refresh (every 5 minutes since TID-090). Two guards apply, neither adding D1 reads or rows written:

1. **Secondary key against the previous fetch.** Each parsed item also gets a secondary key: SHA-256 of canonical link + `\n` + title, or of title + published date when there's no link. A secondary key shared by two or more items in the same fetch is ignored. An item that is new by `guid_hash` but whose secondary key appears in `feeds.recent_keys` (the previous fetch's secondary keys, at most 50) is treated as already known and not inserted. Every changed fetch replaces `recent_keys` in the feed `UPDATE` it already makes.
2. **Daily cap.** At most `MAX_NEW_ENTRIES_PER_FEED_PER_DAY = 200` new entries per feed per UTC day, counted in feed columns on the same `UPDATE`. Items past the cap aren't stored (when a fetch has more candidates than the cap allows, the newest are kept), and the feed's `warning_code` is set to `new_item_cap` (shown in Manage as `health.warning`, fixed text from `feedWarningMessage` in `packages/shared`). The first changed fetch of a later UTC day that stays under the cap clears it. A first fetch (`last_success_at IS NULL`) has no previous keys, so the secondary guard drops nothing, and its inserted entries count towards the cap.

### 6.4 URL canonicalisation (feeds and links)

Lower-case scheme and host; drop default ports (`:80` for http, `:443` for https); drop the fragment; keep path and query exactly; percent-encoding left as is; IDN hosts converted to punycode via `new URL()`. `feed://` and `feed:https://` are rewritten to `https://`. Only `http` and `https` are accepted.

### 6.5 Other rules

- `published_at`: from `pubDate` / `published` / `updated` / `dc:date`. Missing or unparseable → `fetched_at`. Later than `fetched_at` → `fetched_at`.
- `summary`: plain text derived from description or content: strip tags with a bounded regex over the first 4 KB, decode entities, collapse whitespace, truncate to 300 characters at a word boundary. A literal `<` or `>` that isn't part of a tag is kept (ADR 0009). After decoding, a summary can contain text such as `<script>`, so it is always rendered as text (§10.5).
- Plain-text fields (`title`, `author`, feed title): after XML decoding, remove comments and tags whose name is an HTML element name, decode entities once, collapse whitespace. Other `<`/`>` stay literal (`Vec<T> in Rust`). (ADR 0009.)
- `image_url`: first of `media:thumbnail`, `media:content[medium=image]`, an image `enclosure`, the item's `itunes:image@href`, or the first `<img src>` in the first 8 KB of content. Must be http(s). When the feed gives none, the image step (§7.8, TID-071) may fill it later from the article page's preview image.
- Links: relative item links and image URLs are resolved against `xml:base` (on `feed`, `entry`/`item`, `link`) and then against `baseUrl`, the final fetched URL after redirects. The parser is always given `baseUrl` (ADR 0009).
- Dates: RFC 822 / ISO 8601 with the zone table in ADR 0009. Unknown alphabetic zones and zone-less dates are read as UTC.
- `content_html`: `content:encoded`, Atom `content`, else `description`/`summary`. Atom `type="text"` is HTML-escaped. Untyped Atom is escaped unless it contains a tag from the §10.5 allowlist (plus `div`, `span`), in which case it's HTML (ADR 0009). Truncated during accumulation at **102,400 UTF-16 code units** ("100 KB" elsewhere in this spec means this; at most ≈ 300 KB of UTF-8 for CJK text). The client sanitiser repairs any broken markup.
- Hostile-input bounds: at most 64 nested XML elements (`MAX_DEPTH`). Past that the parser stops and returns the items closed so far, or `parse_error` if there are none. U+0000 is removed and lone surrogates are replaced with U+FFFD in every stored string (ADR 0009).
- Atom is recognised only with the unprefixed namespace (`<feed xmlns="http://www.w3.org/2005/Atom">`). A prefixed root is `parse_error` (accepted for MVP).
- Per-user limits: 1,000 subscriptions, 200 folders.
- **Migration `0017_fetch_interval_15m.sql` (TID-087, ADR 0025):** `UPDATE feeds SET fetch_interval_s = 900 WHERE fetch_interval_s = 1800` (1 row written per feed, no index; 21 in production). The column's `DEFAULT 1800` stays (SQLite can't change a default without rebuilding the table), so every `INSERT INTO feeds` sets `fetch_interval_s` explicitly to `FETCH_INTERVAL_S`.
- **Migration `0018_fetch_interval_5m.sql` (TID-090, ADR 0027):** `UPDATE feeds SET fetch_interval_s = 300 WHERE fetch_interval_s = 900`, on the same terms (1 row per feed, `next_fetch_at` untouched, `DEFAULT 1800` stays). (0019 is TID-089's.)
- **Migration `0016_story_grouping.sql` (TID-086, ADR 0024):** adds `entries.story_id` (`ADD COLUMN` with no default writes nothing) and the partial index `entries_story` (it covers no rows yet, so creating it writes nothing). No backfill: entries stored before it are never grouped, and stories form from new entries, so the feature is fully effective about 48 hours after deploy. No other table changes.
- **Migration `0015_hide_rules.sql` (TID-079, ADR 0023):** adds `user_entries.hidden` (`ADD COLUMN` with a constant default writes nothing), drops and recreates `ue_unread_all`, `ue_unread_feed` and `ue_read_old` with the conditions in §6.1, creates `ue_hidden`, `ue_held` and `hide_rules`. No row changes. Rebuilding the three indexes costs about one row written per `user_entries` row they cover (about 5,000 to 10,000 once today; measured at build, §9.4). Deploy early in the UTC day and not on an import day.
- **Migration `0014_search.sql` (TID-080, ADR 0022):** creates `entry_search` (§6.1) and, in one statement, indexes every entry with `purged_at IS NULL` that at least one `user_entries` row references (title and summary, `COALESCE` to `''`). That is one FTS transaction, about 1 row written per entry (4,000 today, at most about 16,500 at the 30-day ceiling, once; Q21). No other table changes. `wrangler d1 export` does not work on a database with a virtual table (D1 limit); backups use Time Travel.
- **Migration `0013_topic_tags.sql` (TID-077, ADR 0021):** adds `entries.topics` (no index, so `ADD COLUMN` writes nothing and tagging costs 1 row written per entry) and creates `topic_vectors` (§6.1). It queues nothing: the tag step (§7.9) finds recent untagged entries itself, so the entries already stored are tagged by its first runs, newest first, inside the daily cap (about 400 rows written for the first 400 entries, once).
- **Migration `0008_recommended_sort.sql` (TID-067):** creates `entry_embeddings`, `embed_queue` and `user_profiles`, adds `engagement.embedding` and the index `engagement_user_last` (§6.1). Existing rows are untouched (`ADD COLUMN` and creating empty tables write nothing; the new index covers the few existing signals). Entries that exist before it ship are never embedded unless they are linked later (a new subscription) or are engaged with (their stored title is embedded). Costs are in §9.4 to §9.7.
- **Migration `0007_engagement.sql` (TID-066):** creates `engagement` (§6.1). It touches no existing table or row. Costs are in §9.4 and §9.5.
- **Migration `0006_cross_feed_dedup.sql` (TID-061):** `entries` gains nullable `url_key` and `headline_key` and the partial indexes `entries_url_key` and `entries_headline_key` (§6.3). Costs are in §9.4 and §9.5.
- **Migration `0003_feed_churn_guard.sql` (TID-046):** `feeds` gains `recent_keys TEXT` (JSON array of short hashes), `new_entries_day INTEGER` (UTC day number), `new_entries_count INTEGER NOT NULL DEFAULT 0` and `warning_code TEXT` (null or `new_item_cap`). None is indexed, so they add no rows written.

---

## 7. Background refresh design

### 7.1 Scheduling

- **Dispatcher** (`scheduled`, cron `* * * * *`, 1,440 runs/day). One statement leases due feeds:

  ```sql
  UPDATE feeds
     SET next_fetch_at = ?now + fetch_interval_s,
         last_attempt_at = ?now
   WHERE id IN (SELECT id FROM feeds
                 WHERE next_fetch_at <= ?now AND state != 'gone'
                 ORDER BY next_fetch_at
                 LIMIT ?batch)
  RETURNING id, url, etag, last_modified, body_hash, error_count, state;
  ```

  Feeds with no subscribers are parked rather than filtered here (a per-row `EXISTS` would double the scan's reads): when the last subscription to a feed is deleted, the same transaction sets `next_fetch_at = 253402300799` (year 9999); a new subscription resets it to `now` (plus jitter), and if the feed is `dead` or `gone` it also returns to `pending` with `error_count = 0`, because the user re-adding it is a reason to try again (ADR 0013, TID-013).

  `lagS` (TID-087) needs the oldest due time, which `UPDATE ... RETURNING` can't give (it only sees the new row), so the dispatcher first reads `SELECT MIN(next_fetch_at) FROM feeds WHERE next_fetch_at <= ?now AND state != 'gone'` (no index, so one scan of `feeds`) and skips the lease statement when nothing is due. An idle tick still scans `feeds` once, as before; a tick with something due scans it twice (about +22,000 rows read a day for 21 feeds, +0.4%; +432,000 for 300 feeds, which is the first thing to revisit if the feed count grows: a stored previous due time or an index would remove it). The read is for the log line only.

  Because the lease moves `next_fetch_at` forward atomically, overlapping ticks (or a second dispatcher cron) never fetch the same feed twice. If a refresh crashes, the feed is simply retried at its next interval.

- **Batch size `B = 20`** feeds per tick (constant `REFRESH_BATCH_SIZE`, confirmed by TID-003). Subrequests don't bound it (callee fetches and `ctx.exports` calls don't count against the dispatcher). It is sized for headroom over the ≈ 8 feeds per tick needed at baseline, and capped so that one full dispatcher stays at ≤ 30,240 requests/day (1,440 × (1 + 20); callees count as requests, §9.3).
- **Capacity:** 1,440 ticks × 20 = **28,800 feed fetches/day**. At 5-minute intervals that's **100 active feeds** (300 at 15 minutes, 600 at 30; TID-090, ADR 0027). The per-tick limit stays 20. Above that nothing is dropped: every feed is fetched late in `next_fetch_at` order, so the effective interval becomes feeds ÷ 20 minutes. The `refresh_dispatch` log line carries `lagS` (now minus the oldest `next_fetch_at` leased that tick) so this is visible. Each extra dispatcher cron adds the same again (max 3 more; 5 cron triggers per account), but also up to 30,240 requests/day, so adding one needs an ADR 0004 update and a re-run of §9.3.
- **Jitter.** New feeds get `next_fetch_at = now + random(0, 60)` s; imports stagger over `ceil(n / B)` minutes so they don't all land in one tick.

### 7.2 Fan-out

For each leased feed the dispatcher calls `ctx.exports.FeedRefresher.refresh(job)` (RPC to a `WorkerEntrypoint` in the same Worker) and awaits all with `Promise.allSettled`. Each RPC is a separate invocation, so **each feed gets its own 10 ms CPU budget** and a crash or CPU-limit kill affects only that feed. This isolation was verified on the Free plan on 2026-11-16 (TID-003, ADR 0004).

When an RPC rejects (exception, CPU limit, timeout), the dispatcher records the failure itself (`error_count + 1`, backoff), because the killed callee can't: `last_error_code = 'cpu_limit'` when the rejection message is `Worker exceeded CPU time limit.`, otherwise `'internal'`.

### 7.3 Refreshing one feed (`refreshFeed(job)`)

1. **Fetch** via `safeFetch` (§10.6): `GET`, `User-Agent: Tidings/1.0 (+<APP_ORIGIN>)`, `Accept: application/rss+xml, application/atom+xml, application/rdf+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.1`, `If-None-Match: etag`, `If-Modified-Since: last_modified`. Timeout 10 s. Redirects followed manually, max 3, each hop re-validated.
2. **304** → if the job sent neither `If-None-Match` nor `If-Modified-Since`, the 304 is meaningless: record a failure `http_304` (§7.4) and don't set `last_success_at` (DEF-014). Otherwise, if `error_count > 0` or `state != 'ok'`: write `state='ok', error_count=0, last_success_at=now`. Otherwise **no write**. Done.
3. **Non-2xx** → handle per §7.4. Done.
4. **200** → stream the body through `crypto.DigestStream` and into a buffer, aborting at **1 MiB** of **decoded** bytes (after the runtime's transparent `Content-Encoding` decompression; `MAX_BODY_BYTES` = 1,048,576; `too_large`). The cap bounds what we hash and parse, so it is measured after decoding. TID-024 verifies that deployed workerd decompresses before the cap applies. If `SHA-256(body) == body_hash` → same as 304. Done.
5. **Parse** with `packages/feed-parser` (htmlparser2, ADR 0006), stopping the tokenizer after the first **50 items** in document order (`MAX_ITEMS_PER_FETCH`; first fetch for a new subscription: 10 items are linked to the user, FR-SU-3). Parse errors → `parse_error`.
6. **Dedup** (§6.3): compute keys, query existing, keep new items only. For the items that will be linked, also compute the cross-feed `url_key` and `headline_key` (ADR 0017).
7. **Write** in one `DB.batch()`: multi-row `INSERT … ON CONFLICT DO NOTHING RETURNING id` into `entries` (chunked to stay within 100 bound parameters per statement: 8 rows, 12 columns), then `INSERT INTO user_entries … SELECT` for every subscriber (`subscriptions_feed` index) that does not already have the story from another feed (two `NOT EXISTS` probes, §6.3), then (TID-067) `INSERT OR IGNORE INTO embed_queue … SELECT` for the new entries that are now linked to a subscriber as unread, and no embedding is computed here: the embed step (§7.7) does it later, so a slow or failed AI call can never fail a refresh, then (TID-080) `INSERT INTO entry_search (rowid, title, summary) SELECT …` for the new entries now linked to any subscriber, read or unread, guarded by `NOT EXISTS (SELECT 1 FROM entry_search WHERE rowid = entries.id)` because a contentless FTS5 table accepts a duplicate rowid (1 row read and 1 metered row written per entry), then `UPDATE feeds SET etag, last_modified, body_hash, title (if changed), site_url, last_success_at, last_new_entry_at, state='ok', error_count=0`. Total statements per refresh ≤ 17 (one more each since TID-067 and TID-080; D1 free limit is 50 queries per invocation). Every other path that inserts `user_entries` (a new subscription's first link, a change of feed URL) adds the same index statement to its batch (ADR 0022 §1).

**CPU budget for one refresh invocation (ADR 0006, restated 2026-11-16):** for a changed feed ≤ 1 MiB, **zero `exceededCpu`** over ≥ 200 deployed invocations per fixture and **p95 ≤ 8 ms** for the whole invocation; parse alone p95 ≤ 6 ms. p99 (≈ 10-13 ms, GC/JIT tail) and cold first refresh (≈ 13-23 ms) are recorded, not gated; they rely on the isolate flexibility Cloudflare documents for infrequent overruns. We still design to the 10 ms limit. TID-012 proves this on the deployed Free plan; if it fails, ADR 0006's ladder applies (25 items, then a 50 KB content cap, then the Q6 rule). Caps: `MAX_BODY_BYTES` 1 MiB, `MAX_ITEMS_PER_FETCH` 50, content 100 KB per item. Heavy work we deliberately keep out of the Worker: HTML sanitisation (client), OPML parsing (client), thumbnails (none generated).

### 7.4 Errors and backoff

| Result | Action |
|---|---|
| Network error, timeout, 5xx, 429, `too_large`, `parse_error`, `cpu_limit` | `error_count += 1`; `next_fetch_at = now + min(max(fetch_interval_s, 1800) × 2^error_count, 86,400) × (0.9..1.1 jitter)` (`BACKOFF_BASE_S` = 1,800, so the shorter interval doesn't make failing feeds retry faster; TID-087, TID-090); `state = 'failing'`; store `last_error_code`, `last_status`. |
| 429 or 503 with `Retry-After` | As above but `next_fetch_at = now + clamp(Retry-After, 1800, 86,400)`. |
| 404, 401, 403 | As the first row (some recover). |
| 410 Gone | `state = 'gone'`; never fetched again. User sees it in Manage and can unsubscribe. |
| 301 / 308 to a valid URL | Fetch the target; on success, update `feeds.url` to the new canonical URL unless another feed already has it (then keep the old URL; merging feeds is M3). |
| `blocked_address` (SSRF guard) | `state = 'failing'`, `error_count += 1`; same backoff. |
| `error_count` reaches 20 (about 15 days after the first failure: 1, 2, 4, 8 and 16 h, then daily) | `state = 'dead'`; `next_fetch_at = now + 86,400` on every subsequent failure. There's no time-based rule (ADR 0013). |
| Any success | `error_count = 0`, `state = 'ok'`. |

### 7.5 Newly added feeds

`POST /api/subscriptions` canonicalises and validates the URL, upserts the `feeds` row, then **awaits** `ctx.exports.FeedRefresher.refresh(job, {firstFetchForUser})` with a 10 s timeout, so the first fetch runs in its own invocation and CPU budget rather than the API request's. The API responds 201 with the subscription and the fetch outcome. If the fetch failed or timed out, the subscription still exists, `state` is `pending` or `failing`, and the dispatcher will retry.

If the feed row already exists and `last_success_at` is within one refresh interval (300 s, TID-090; was 900 s, and 30 minutes before TID-087), no fetch happens: the newest 10 existing `entries` are linked to the user (FR-SU-3).

### 7.6 Maintenance (cron `17 * * * *`, hourly)

Every step is one self-contained, atomic statement of at most 500 rows (`CHUNK`), so a run is idempotent, safe next to refresh, and catches up over later runs. The retention steps (1 to 5) share a budget of **10 statements per run**, spent in order (an empty probe also costs one, so a deep backlog in step 1 delays step 3 to the next run). The engagement delete (step 6, 03:17 UTC run only) and the four housekeeping deletes (step 6a) are one statement each and sit outside that budget. A failed step is counted and does not stop the others. Each run logs one counts-only JSON line (`event: "maintenance"`, per-step counts, statements, `rowsRead`, `rowsWritten`, `errors`).

1. Delete `user_entries` where `is_read = 1 AND is_starred = 0 AND published_at < now − 30 d` (index `ue_read_old`), `RETURNING entry_id`.
2. Delete `user_entries` where `is_read = 0 AND is_starred = 0 AND published_at < now − 90 d` (index `ue_unread_all`, probed per user), `RETURNING entry_id`.
3. Purge content (`content_html = NULL, summary = NULL, purged_at = now`) of entries older than 30 days that no `user_entries` row references. Each statement re-checks "unreferenced", so a row a refresh links meanwhile is safe. Three triggers: (a) the entries that steps 1 and 2 just released (reads proportional to deletions); (b) the oldest 500 purge candidates every run, so an orphan is found at once in a small database; (c) on the 03:17 UTC run, every candidate, for orphans behind the window (unsubscribed feeds, items beyond the first-fetch link limit). Scanning all candidates hourly would cost 2 rows read per old-but-still-referenced entry per hour. The same batch removes the purged IDs from `entry_search` (`DELETE FROM entry_search WHERE rowid IN (…)`, TID-080: 1 metered row per entry, about 2.5 physical).
4. Delete tombstones where `purged_at < now − 180 d`. **Measured from the purge, not from `published_at`** (§6.3 says "kept for 180 days"): with `published_at` an item purged at 31 days and still in the feed would lose its tombstone within a day of a 211-day-old post and come back unread.
5. Delete feeds with no subscriptions whose `COALESCE(last_attempt_at, created_at)` is over 7 days old: pick up to 20 per run, delete their entries in chunks (cascades to `user_entries` through `ue_entry`), then the empty feed rows. Both statements re-check "no subscriptions". Entry deletes also remove those IDs from `entry_search` in the same batch (TID-080).
6. Engagement (TID-066, ADR 0018), on the 03:17 UTC run only, one statement outside the retention budget: delete up to 500 `engagement` rows with `last_at < now − 180 d`. The delete still scans the table rather than using `engagement_user_last` (that index, added by TID-067 for the profile, leads with `user_id`): a few thousand rows at most (§9.5). Reported as `engagementDeleted`.
6b. Embeddings (TID-067), on the 03:17 UTC run only, one statement outside the retention budget: delete the `entry_embeddings` of entries purged in the last 3 days (up to 500, probing `entries_tombstones`), so an embedding lives about as long as the entry's content (a signal keeps its own copy). Reported as `embeddingsDeleted`. Deleting an entry or tombstone cascades to its embedding and queue row.
6a. Housekeeping, one statement each: expired `sessions` (`expires_at` or `absolute_expires_at` passed), `webauthn_challenges` of every purpose past `expires_at`, `rate_limits` windows older than 86,400 s (the longest window in use, the daily email-send cap; DEF-110), `magic_links` that are expired or used (ADR 0016).
7. The 03:17 UTC run also logs `daily: { dbSizeBytes, entriesPublishedYesterday }`. D1 reports its size on every result (`meta.size_after`), so no `PRAGMA` is needed. Per-step deletion counts are in each hourly line; no counts are stored in D1 (that would cost rows written).

Migration `0005_maintenance_indexes.sql` (TID-021): `ue_read_old`, `ue_entry`, `entries_tombstones`, and `entries_published` made partial (`WHERE purged_at IS NULL`). Costs are in §9.4 and §9.5.

SQLite `DELETE … LIMIT` isn't available by default, so chunked deletes use `WHERE rowid IN (SELECT rowid … LIMIT 500)` (or the primary key for `WITHOUT ROWID` tables).

---

### 7.7 Recommended sort: embed step and profile step (TID-067, ADR 0018)

Both steps run in their own invocation through the `Recommender` entrypoint (`ctx.exports.Recommender`, the same mechanism as `FeedRefresher`), so the dispatcher and maintenance crons keep their CPU budget. Both do nothing visible when they fail: refresh and reading carry on, and the work is retried on a later run. Without the `AI` binding (local dev, E2E, tests, or a deploy that lacks it) nothing is embedded and "Recommended" is newest first.

**Embed step** (every minute, after the dispatcher, only when `embed_queue` has a row with `tries < 3`, so an idle minute costs one indexed read). Tagging (§7.9) is a separate step that runs after it in the same tick (after grouping and images), when its gate says it is due, so embeddings (and the Recommended order) never wait for tagging. It takes up to **25** queued entries (newest first), builds `title. summary` as plain text clipped to 400 characters (about 100 tokens), makes **one** `AI.run('@cf/baai/bge-small-en-v1.5', { text: [...] })` call (one subrequest), normalises each 384-dimension vector, quantises it to int8 with a float32 scale (388 bytes, stored as 520 base64 characters), and in one D1 batch inserts the vectors, deletes the queue rows and adds to two daily counters. A failed or malformed AI call increments `tries` (three parks the row) and writes nothing else. An entry with no title and no summary leaves the queue without an embedding. **Daily budget**, in `rate_limits` rows `ai:tokens` and `ai:entries` (UTC-day windows): at most **3,000 neurons** (30% of the 10,000 free, estimated at 1,841 neurons per million input tokens and 3 characters a token, an over-estimate) and **3,000 entries** a day, whichever comes first; the step then idles until 00:00 UTC.

**Profile step** (hourly, after maintenance, up to 10 users). For each user with signals it reads their latest **500** signals by `last_at` (index `engagement_user_last`) and builds the profile: the mean of the signals' embeddings, each weighted by `points × 0.5^(age / 14 days)` (points: opened 1, clicked 2, both 3; age from `last_at`), scaled to unit length, stored in `user_profiles` with the number of signals that fed it. A signal's embedding is, in order: its own copy; the entry's embedding if the entry still exists (then copied onto the signal, up to 100 a run, so the profile survives the entry's purge); else the stored title embedded again (up to 100 a run, same daily budget). A signal with none of these is skipped. With no usable signal the profile row is deleted.

**Story grouping step** (TID-086, ADR 0024; `Recommender.groupEntries(ids)`, `src/recommend/stories.ts`). It needs no AI call and spends no neurons; it reuses the vectors the embed step has just stored.

- **When.** In the same dispatcher tick, right after an embed run that stored at least one embedding. The embed step returns the IDs it stored; the dispatcher calls `groupEntries` for each chunk of up to `GROUP_CHUNK` = **8** IDs, in ascending ID order, awaiting each call before the next, so a later chunk sees the earlier one's writes. Each call is its own invocation (own CPU budget). Without the `AI` binding nothing is embedded, so nothing is grouped.
- **Candidates.** One `DB.batch()` of two statements per call: the newest `STORY_CANDIDATES` = **500** entries in `entry_embeddings` by entry ID (joined to `entries` for `feed_id`, `story_id`, `fetched_at`; ID order follows `fetched_at`, so it never walks the table), with their vectors, and the batch's own entries by ID. The `STORY_WINDOW_S` = **48 hours** window is applied in memory by `fetched_at`. **Measured 1,064 rows read** per call (TID-086 AC16; a single `UNION` read 1,508, so it is two statements). At scenario A's rate the 500 cap binds first (about 30 hours).
- **Matching**, for each entry `N` of the chunk in ascending ID order (constants in `packages/shared/src/stories.ts`):
  1. Ignore candidates from `N`'s own feed (cross-feed only, as ADR 0017).
  2. Best match `M` = the highest cosine (quantised vectors, as stored). Below `STORY_MIN_COSINE`, `N` stays alone.
  3. Story `S` = `M.story_id`, or a new story rooted at `M` when that is NULL.
  4. The mean cosine of `N` with `S`'s members among the candidates (including `M`) must be at least `STORY_MEAN_MIN_COSINE`, else `N` stays alone (this stops chaining by topic).
  5. If `S` already has `STORY_MAX_MEMBERS` = **10** members among the candidates, `N` stays alone.
  6. Stories are never merged, and an entry's `story_id` is never changed once set. Entries of the chunk handled earlier are candidates with the story they were just given (in memory).
  `STORY_MIN_COSINE` and `STORY_MEAN_MIN_COSINE` start at 0.85 and 0.80 as placeholders and are **set by the calibration run** (TID-086, ADR 0024 §7) before merge.
- **Write.** One statement per call: `UPDATE entries SET story_id = … FROM json_each(?) … WHERE story_id IS NULL` for the joined entries and any new roots (the guard makes an overlapping or repeated run harmless). 2 rows written per entry labelled (the row and `entries_story`); an entry left alone writes nothing.
- **Failure.** An exception, CPU kill or D1 error is logged and its entries stay NULL (plain rows in lists). No retry, no queue.
- **Logging.** One counts-only line per call: `event: "story_group"`, `entries`, `joined`, `newStories`, `candidates`, `rowsRead`, `rowsWritten`. No titles.

**Ranking** (in the request, `src/recommend/rank.ts`). Unread lists only, with a profile of at least **20** signals. Score of an entry at time `t`: `cosine(profile, entry) + 0.5 × 0.5^((t − published_at) / 3 days)`; an entry without an embedding uses a cosine of 0.3. A week-old strong match (cosine 0.7, score about 0.8) still beats an average new article (about 0.8), a two-week-old one (0.72) does not. The newest **500** unread entries of the view are ranked; the rest follow newest first, so every unread entry is reachable (§8.6).

**Developing stories in the group step (TID-089, ADR 0026 and its amendment 1).** After the story rule, the same `groupEntries` call runs the developing-story rule over the same pool and writes both labels in one batch. `headEvents` (only after a call that labelled something) writes at most 3 AI headings a tick under `ai:heading` (500 a day). A developing story gets one AI heading and keeps it (ADR 0026 amendment 2). Measured: group call of 8 over 500 entries, about 1,030 rows read (1,120 when all 8 get both labels); the whole pure work p95 about 5 ms in workerd.

### 7.8 Preview images from article pages (TID-071, ADR 0019)

Some feeds carry no image in any item (Formula1.com, Al Jazeera, The Guardian F1, ASPI Strategist) although each article page names a preview image. The image step reads it. It runs in its own invocation through the `ImageEnricher` entrypoint (`ctx.exports.ImageEnricher.enrichPending()`, the mechanism of `FeedRefresher` and `Recommender`), so its CPU is separate from the refresh. It never changes what a refresh stores or how long it takes beyond one small insert, and a failed page is simply recorded as tried.

**Queue.** When a refresh stores a new entry that is linked unread to someone, has a `url` and has no `image_url`, the same batch inserts its id into `image_queue` (`INSERT OR IGNORE`). Entries are stored once, so each is queued once; existing entries are not queued when someone subscribes (migration 0009 queued the newest 300 recent unread image-less entries once). Entries whose feed image exists are never queued, never fetched, never changed.

**Step** (every minute, after the dispatcher, only when `image_queue` has a row: one primary-key read otherwise). It reads the newest **60** queue rows with their entries and drops, without fetching, those that have no url, already have an image, are no longer unread for anyone, or were fetched more than **3 days** ago. Of the rest it fetches at most **12** pages a run and at most **3 per host** (the others stay queued for the next run), further limited by the **daily cap of 600 pages** (UTC day, `rate_limits` key `img:pages`; at the cap the step does nothing until 00:00 UTC and leaves the queue as it is). Each page is fetched with `safeFetch` (§10.6: `GET`, same user agent, SSRF checks on every hop, **at most 2 redirects**, **6 s** timeout, `Accept: text/html`), reading only the **first 128 KB of decoded bytes** (`truncate`: the stream is cancelled, the rest is never downloaded or decoded). A response that is not 2xx, or whose `Content-Type` is present and not HTML, yields nothing.

**Extraction** (`src/images/extract.ts`, pure). The head is scanned with a small linear tag scanner (no regex over the whole page) up to `</head>` or `<body`, skipping comments, scripts and styles, at most 2,000 tags. Candidates in priority order: `og:image` (and `og:image:url`), `og:image:secure_url`, `twitter:image` (and `:src`), `<link rel="image_src">`; the first usable one in document order wins. An `og:image` whose declared `og:image:width` or `height` is under 100 is skipped, as are file names starting with `logo`, `favicon`, `placeholder`, `blank`, `spacer`, `pixel` or `1x1`, and `.ico`. The value has entities decoded, is resolved against the **final page URL**, and must be an http(s) URL of at most 2,048 characters with no credentials, whitespace, quotes, angle brackets or control characters, that passes the same host check as a fetch target (§10.6 rule 3), so `data:`, `javascript:` and private or internal addresses are never stored. It is stored canonicalised (§6.4).

**Write.** One batch per run: one `UPDATE entries SET image_url = ? WHERE id = ? AND image_url IS NULL` per found image (never overwrites an image that arrived meanwhile), one `DELETE` of every handled queue row, one daily-counter upsert. **Every handled entry leaves the queue whatever the outcome**, so a page is fetched at most once. Lists show the image on the next load like a feed-provided one (same `imageUrl`, `loading="lazy"`, `referrerpolicy="no-referrer"`; no change to the API).

**Weak images (TID-072, ADR 0020).** `src/images/weak.ts` judges an image `junk` (icon, logo, favicon, avatar, sprite, placeholder, `topics/` or `icons/` directories, `.ico`/`.svg`, or the same URL used by at least 2 other entries of the feed), `small` (declared or URL-hinted size under 300 px on either side) or `good`. The refresh drops junk, keeps small images as a fallback, upgrades `http:` to `https:` on a short list of known hosts, and queues entries whose image is junk, small or missing. The step then tries the article page, and if that gives nothing good follows the entry's primary outbound link (first content link to another site, preferring the one wrapping the feed image) and reads that page's `og:image`. Both fetches count toward the 12-fetch run budget (at most 40 subrequests), the 3-per-host cap and the 600-a-day cap. An existing image is replaced only by a better one; a stored junk image is cleared when nothing better exists. `ParsedItem` carries `imageWidth` and `imageHeight` (spec 6.5 parser output). In lists an image that loads under 300 px wide renders as a small thumbnail at natural size, never as a hero or 2-column card. Migration 0010 queues up to 300 recent unread entries whose stored image looks weak by URL.

### 7.9 Topic tagging: the tag step (TID-077, ADR 0021 as amended; when it runs: TID-087, ADR 0025)

Every new article that is linked to a user (read or unread) is tagged with **up to 3 topics, most relevant first**, from the system list below. Tagging is its own step in the `Recommender` entrypoint (`tagPending`), separate from the embed step (§7.7), which still runs every minute. It has **no queue**: it finds its own work, so it adds one row written per article and nothing else. Like the embed step, it never runs in a refresh or a user request, and a failure never fails either.

**System topics** (`packages/shared/src/topics.ts`, `TOPICS_VERSION = 1`). IDs are stable and never reused, and the API uses the slug. Display order is as listed. Descriptions are those in `docs/testing/topic-tagging-2026-11-26/topics.json`, plus the one for UK politics in ADR 0021 §9.

| ID | Slug | Name | | ID | Slug | Name |
|---|---|---|---|---|---|---|
| 1 | `world-news` | World news | | 15 | `programming` | Programming |
| 2 | `middle-east` | Middle East | | 16 | `cybersecurity` | Cybersecurity |
| 3 | `ukraine-russia` | Ukraine and Russia | | 17 | `science` | Science |
| 4 | `us-politics` | US politics | | 18 | `space` | Space |
| 28 | `uk-politics` | UK politics | | 19 | `health` | Health |
| 5 | `australian-politics` | Australian politics | | 20 | `climate-environment` | Climate and environment |
| 6 | `canberra` | Canberra | | 21 | `formula-1` | Formula 1 |
| 7 | `public-service` | Public service | | 22 | `sport` | Sport |
| 8 | `defence-security` | Defence and security | | 23 | `deals` | Deals |
| 9 | `crime-justice` | Crime and justice | | 24 | `gaming` | Gaming |
| 10 | `economy` | Economy | | 25 | `entertainment` | Entertainment |
| 11 | `business-markets` | Business and markets | | 26 | `cars-transport` | Cars and transport |
| 12 | `technology` | Technology | | 27 | `osint` | Open-source intelligence |
| 13 | `ai` | AI | | | | |
| 14 | `apple` | Apple | | | | |

**When it runs** (TID-087, ADR 0025; was hourly only). Never without the `AI` binding. Three triggers, checked in each dispatcher tick after the embed, group and image steps:

- **Prompt run (the gate).** Every minute, one statement reads the `rate_limits` rows `ai:tagmore` and `ai:tagseen` (`count` = the highest entry ID the last tag run covered), and one probes the entries above that marker: `COUNT(*)` and `MIN(fetched_at)` of entries with `id > MAX(seen, MAX(id) − TAG_GATE_IDS)` (`TAG_GATE_IDS` = 200), `topics IS NULL`, not purged, with a title or summary, linked to a user. A primary-key range, measured at 10 rows read in production (ADR 0025) and, with both `rate_limits` rows present, **6 rows read on an idle minute and about 6 + 2 per waiting article** in the build (7 waiting: 18; TID-087 AC8), with no rows written. If `ai:tagmore` is 1 the probe is skipped, and at minute 41 nothing is read. A run is **due** when at least one is waiting, the oldest was fetched at least `TAG_MIN_AGE_S` = **120 s** ago, and either `TAG_BATCH` (20) are waiting or the oldest has waited `TAG_MAX_WAIT_S` = **600 s**. A prompt run writes `ai:tagseen` = `MAX(entries.id)` **before** its first model call (so an overlapping tick finds nothing due and an article never triggers two calls), tags only entries above the previous marker (newest first, at most 200), and makes no upgrade pass and no 5,000-ID read. It claims the marker with a compare-and-set (`UPDATE ... WHERE count = <the value it read>`, or an insert that does nothing on conflict), so two ticks that both saw the gate say "due" can't both take the articles: the one that loses the claim returns without a call. If the marker was more than `TAG_GATE_IDS` IDs behind, the run flags `ai:tagmore` (when it made progress) so the next minutes run the full range, as at the 200-entry limit. A sweep or backlog run sets the marker too, and writes nothing for it when it is already at the newest ID.
- **Hourly sweep.** The tick at **minute 41 of each UTC hour** (`TAG_FLUSH_MINUTE`, clear of the :17 maintenance run) runs the full step as before: the 5,000-ID work list and the upgrade pass. It also moves the marker. It picks up anything a prompt run left (an article with no valid answer and no embedding), which the gate does not fire on again.
- **Backlog.** Every minute while `ai:tagmore` is 1, as before (import day, model outage).

So an article is tagged on average about 6 minutes after it is fetched and within about **12 minutes** (10-minute wait, the 1-minute tick, a call of a few seconds); its embedding does not wait. Tagging literally 2 minutes after every fetch was rejected: about 300 calls a day at about 22 neurons of fixed prompt each, about 7,900 neurons, 99% of the cap (ADR 0025, Q27).

**The work list.** One query: `entries` with `id` in the newest `TAG_LOOKBACK_IDS = 5,000` (ADR 0021 amendment 5; was 1,000) IDs (a primary-key range; IDs are dense, so about 2 days at 400 articles a day), `topics IS NULL`, not purged, with a title or summary, and linked to at least one user, read or unread (`EXISTS` on `user_entries` through `ue_entry`), newest first. No index is added (a partial index on `topics IS NULL` would cost 2 rows written per article, which is what a queue costs). Entries already read are tagged too (owner decision 2026-11-26), so a topic filter with read articles shown still finds them; this is the volume the budget below already assumes (every new linked article).

**Upgrading fallback tags** (ADR 0021 amendment 3). After a run that left no backlog of new entries and made no fallback tags, with at least 100 neurons left under the cap, the step re-tags recent entries whose tag came from the embedding fallback (same 1,000-ID range, newest first, up to 200 a run) with the model, so a day that hit the cap is corrected on later days from spare budget. An upgrade only replaces a fallback tag and never passes the cap.

**A run:**

1. Read up to **200** work entries (`TAG_MAX_BATCHES` 10 × `TAG_BATCH` 20), newest first: in a prompt run only those above the previous `ai:tagseen` marker; in a sweep or backlog run the 5,000-ID range.
2. For each batch of 20: if `spent + upperBound ≤ TAG_DAILY_NEURON_CAP`, make **one** `AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', …)` call (system prompt with the topics and their descriptions, user message with the numbered articles: title and summary as embedded, plain text clipped to 400 characters; `max_tokens = 20 × n + 20`, `temperature` 0, 30 s timeout). The model answers `<article>: <topic name>; <topic name>` per line (or `None`). A call that throws or times out ends model use for the rest of the run.
3. Parse by article number (§ strict parser below). Keep at most 3 distinct valid topic IDs in the model's order. An article with no valid line gets the fallback.
4. **Fallback:** the topic whose stored vector (`topic_vectors`) has the highest cosine with the article's embedding (`entry_embeddings`), as a single tag with source 2. It applies when no call was made (cap), the call failed, timed out or was malformed, or the article had no valid line. An article with no embedding stays NULL and is looked at again next run.
5. One D1 batch per batch of 20: **one** `UPDATE entries SET topics = … FROM json_each(?) … WHERE topics IS NULL` for the whole batch (1 row written per article; the guard makes an overlapping run harmless) and, when the model was called, the `ai:tag` counter.
6. At the end, `ai:tagmore` is set to 1 when the run stopped at its 200-entry limit with more waiting **and made progress**, else 0 (written only when it changes). Entries that can't be tagged (no valid answer and no embedding) therefore never keep the step running every minute.

**Strict parser** (`apps/worker/src/recommend/topics.ts`). A line counts only as `<article>: <topics>`, the topics separated by `;` or `,`, each an exact topic name (any case) or a topic number; a token that is neither is dropped, and a line with no valid topic is not an answer. Answers are keyed by article number, not line order; an article number outside the batch and a repeated line are ignored; at most 3 distinct valid topics are kept, in the model's order; `None` or `0` alone means "tagged, no topic". Only IDs are stored. The model is asked for names because numbers were misread in the accuracy run (74% against 84% first tag right, 5% more neurons: `docs/testing/topic-tagging-2026-11-26/README.md`).

Entries are embedded by the embed step, never here. The topic vectors are the one thing this step embeds: when a fallback is needed and a row is missing or older than `TOPICS_VERSION`, it embeds the 28 plain descriptions in one call (about 2 neurons, counted in the embed budget `ai:tokens`) and writes 28 rows; otherwise it only reads them. With no `AI` binding nothing is tagged.

**Budget.** At most **8,000 neurons per UTC day** for tagging (`TAG_DAILY_NEURON_CAP`, 80% of the free 10,000; ADR 0021 amendment 5, was 2,500), counted in the `rate_limits` row `ai:tag`, separate from the embed step's 3,000-neuron cap.

- **Before each call:** check an upper bound, prompt characters ÷ 3 as input tokens plus `max_tokens` as output tokens. Prices: 26,668 neurons per million input tokens and 204,805 per million output tokens (§9.1).
- **After the call:** charge the response's `usage` when present, otherwise the upper bound.

So the cap is never overshot. A call that times out is charged its upper bound (it may have run); one that throws is not charged. Measured with the real model: about **4 neurons per article** (batch of 20: 1,734 to 1,854 prompt tokens, 118 to 184 completion tokens, 74 to 84 neurons). **Cost model (ADR 0025): neurons per call ≈ 22 + 2.8 × articles**: the system prompt (3,361 characters, about 830 tokens) is about 22 neurons in every call, so the number of calls drives the cost. Production on 2026-12-10 to 09:05 UTC: 760 neurons for 158 articles in 9 hourly runs. With prompt runs: about 92 calls and **about 3,350 to 3,500 neurons a day** at about 470 articles (42% to 44% of the cap); at most about 5,100 on a steady 800-article day (the wait rule allows at most 131 wait-triggered calls a day); the cap is still the ceiling.

**Logging:** one counts-only line per run (`event: "embed_tag"`: `trigger` (`prompt`, `sweep` or `backlog`, TID-087), `entries`, `calls`, `tagModel`, `tagFallback`, `untagged`, `neuronsCharged`, `more`, `oldestWaitS` (now minus the oldest tagged entry's `fetched_at`, TID-087), `rowsWritten`, `rowsRead`). No article text and no model output.

**Topic list changes:** see ADR 0021 §9. Existing tags aren't rewritten unless a migration re-queues entries. Retired IDs are ignored on read.

### 7.10 Hide rules: where visibility is decided (TID-079, ADR 0023)

Visibility is stored, not computed when reading: `user_entries.hidden` is 0 (visible), 1 (hidden by a rule) or 2 (held until tagged). One SQL expression (`apps/worker/src/hide/visibility.ts`) decides the value for a row from the row's user, its feed's subscription (`UNIQUE(user_id, feed_id)`, giving the subscription and folder), the entry's `title`, `summary` and `topics`, and that user's `hide_rules`:

- **1** when a rule in scope (`subscription_id` = the subscription, `folder_id` = its folder, or both NULL) matches: a keyword by `instr(lower(coalesce(title,'')), pattern_lc) > 0` (and on `summary` too for `title_summary`), a topic by the packed-slot test of §8.6 on a tagged entry;
- else **2** when holding is allowed on this path, `topics IS NULL` and a topic rule is in scope;
- else **0**.

It runs in D1, never in the Worker, on four paths, and each writes only rows whose value changes:

1. **Link** (refresh §7.3, a new subscription's first link, a change of feed address): the `INSERT INTO user_entries … SELECT` sets `hidden` per subscriber in the same statement (no extra statement; holding allowed). Reads about 1 row per rule of that user per linked row.
2. **Tag** (§7.9): each batch's write batch gets one more statement that re-evaluates every `user_entries` row of the batch's entries (through `ue_entry`), held or not, so held rows are released and an upgraded fallback tag is applied. A full run stays under 50 D1 queries.
3. **Apply** (rule create, edit, delete; feed moved between folders; folder deleted): one `UPDATE` over the user's rows in the affected feeds: every hidden or held row (`ue_hidden`), every unread visible row (`ue_unread_feed`, at most `HIDE_APPLY_UNREAD` 5,000) and the newest `HIDE_APPLY_READ` (1,000) read rows. Holding is allowed only for a row that is already held, so an apply never newly holds an old article. Creates and edits first count the changes (the same query as `POST /api/hide-rules/preview`) and are refused past the daily cap (§8.10).
4. **Release** (maintenance, hourly, one statement outside the retention budget): held rows (`ue_held`) whose entry was fetched more than 30 minutes ago (`HIDE_HOLD_RELEASE_S`, TID-087; was 90) are evaluated with holding not allowed (so topic rules can't match an untagged entry and only keywords count), at most 500 a run. Reported as `hideReleased`.

The cross-feed duplicate probe (§6.3) ignores the user's `hidden = 1` rows, so a story hidden in one feed is still linked from another feed without the rule. The image step (§7.8) skips an entry whose only unread rows are `hidden = 1`.

## 8. API

### 8.1 Conventions

- Base path `/api`. JSON in and out (`Content-Type: application/json`), except OPML export.
- Auth: session cookie `__Host-tid_session`. **Every route requires a session except those marked Public.** Missing/invalid/expired session → `401 unauthenticated`. This is deny by default: the Worker lists the Public routes (method and exact path) and treats every other `/api/*` request, including one no handler exists for, as needing a session. A session also gets the `API_RL` per-user limit (§10.7) after the CSRF check.
- Mutating methods (`POST`, `PATCH`, `PUT`, `DELETE`) must pass the CSRF check (§10.3) → otherwise `403 csrf_failed`.
- Objects owned by another user return **404 `not_found`** (never 403), so existence isn't leaked.
- Timestamps: ISO-8601 UTC strings. IDs: strings (entry IDs are numeric strings).
- Responses carry `Cache-Control: no-store`.
- Errors:

```ts
type ApiError = { error: { code: ErrorCode; message: string; details?: unknown } };
type ErrorCode =
  | 'unauthenticated' | 'reauth_required' | 'csrf_failed' | 'forbidden' | 'not_found'
  | 'validation_failed' | 'rate_limited' | 'limit_reached' | 'conflict'
  | 'already_subscribed' | 'feed_choice_required' | 'no_feed_found' | 'fetch_failed'
  | 'blocked_address' | 'setup_unavailable' | 'invalid_setup_token'
  | 'webauthn_failed' | 'invalid_recovery_code' | 'invalid_link' | 'last_passkey' | 'internal' | 'config_error';
```

  `validation_failed` → 400 with zod issues in `details`; `rate_limited` → 429 with `Retry-After`; `conflict`/`already_subscribed` → 409; `limit_reached`, `feed_choice_required`, `no_feed_found`, `fetch_failed`, `blocked_address` → 422; `setup_unavailable` → 409; `internal` → 500; `config_error` → 500, returned by every `/api/*` route when the Worker's configuration is unsafe (§10.6, `ALLOW_FETCH_HOSTS` guard), and by the setup endpoints when `SETUP_TOKEN` is missing or shorter than 32 characters (§10.1), with the fixed message "Server configuration error". An unhandled exception returns `500 internal` with the fixed message "Internal error" and never the exception text. `packages/shared` matches this list exactly (a test compares them).

- **Notes (TID-014).** Folder names are trimmed (including zero-width and other invisible characters at either end, so an invisible-only name is blank), then 1 to 64 characters (`400 validation_failed` otherwise); uniqueness is case-insensitive for ASCII (`COLLATE NOCASE`). `PATCH /api/folders/:id`, `DELETE /api/folders/:id`, `PATCH` and `DELETE /api/subscriptions/:id` return `404 not_found` for an ID that is missing or another user's, and `PATCH /api/subscriptions/:id` also returns `404 not_found` for a `folderId` that is not the caller's. `PATCH` needs `title` or `folderId` (else `400`); a `null` or blank `title` clears the custom title; an omitted field is unchanged. `DELETE /api/subscriptions/:id` deletes the user's `user_entries` for that feed and parks the feed (§7.1) when no subscriptions remain, in one batch. `health.warning` is the fixed message for `feeds.warning_code` (`feedWarningMessage`). All of these are covered by the `API_RL` limit (§10.7).
- **Pagination** (entries only): `limit` (1–100, default 50) and opaque `cursor`. Response `{ items, nextCursor }`; `nextCursor: null` means the end. Other collections are bounded by per-user limits and returned whole.

### 8.2 Shared types

```ts
type User = { id: string; displayName: string; role: 'owner' | 'member'; settings: UserSettings };

type Folder = { id: string; name: string };

type FeedState = 'pending' | 'ok' | 'failing' | 'dead' | 'gone';
type Subscription = {
  id: string; folderId: string | null;
  title: string;                // override ?? feed title ?? feed URL host
  customTitle: string | null;
  feedUrl: string; siteUrl: string | null;
  createdAt: string;
  health: { state: FeedState; lastSuccessAt: string | null; lastAttemptAt: string | null;
            errorCode: string | null; errorMessage: string | null; nextFetchAt: string;
            warning: string | null };   // fixed message for feeds.warning_code (e.g. new_item_cap, TID-046); null otherwise
};

type EntrySummary = {
  id: string; subscriptionId: string; feedTitle: string;
  title: string | null; author: string | null; url: string | null;
  summary: string | null; imageUrl: string | null;
  publishedAt: string; isRead: boolean; isStarred: boolean;
  topics: string[];             // TID-077: topic IDs, most relevant first, at most 3; [] when untagged or no topic fits
  hidden: boolean;              // TID-079: true only in hidden=only lists, search results and GET /api/entries/:id
  hiddenBy: string | null;      // TID-079: ID of the oldest matching rule; null when not hidden or held awaiting topics
  story: { members: EntrySummary[] } | null;   // TID-086: only on a card's lead in a grouped list (grouped: true): the card's
                                // other articles (1 to 9), in panel order, each with story null. null everywhere else.
};
type Entry = EntrySummary & { contentHtml: string | null };   // raw; client MUST sanitise

type Counts = { total: number; folders: Record<string, number>; subscriptions: Record<string, number> };
type Passkey = { id: string; name: string; createdAt: string; lastUsedAt: string | null; backedUp: boolean };
type Topic = { id: string; name: string };   // TID-077: system topics use the slug as id (§7.9); string so user topics can be added later
type HideRule = {                                // TID-079, §8.10
  id: string;
  scope: { kind: 'all' } | { kind: 'folder'; id: string } | { kind: 'feed'; id: string };   // feed id = subscription ID
  match: { kind: 'topic'; topic: string }                                                    // topic slug
       | { kind: 'keyword'; text: string; in: 'title' | 'title_summary' };                   // text as typed (trimmed)
  createdAt: string;
};

```

### 8.3 Auth and account

| Method & path | Auth | Request | Response |
|---|---|---|---|
| `GET /api/auth/session` | Public | – | `200 { user: User \| null, setupRequired: boolean, mustAddPasskey: boolean, emailSignIn: boolean }`. `emailSignIn` is true only when FR-AU-9 is configured (TID-053). `mustAddPasskey` is true only when this session signed in with a recovery code and the user has no passkey created since the session began (ADR 0010). `recoveryCodesRemaining` (unused codes) is present only on a recovery-code session, for the "Add a new passkey" banner (TID-009). |
| `POST /api/auth/setup/options` | Public, rate-limited | `{ setupToken: string, displayName: string (1–64) }` | `200 PublicKeyCredentialCreationOptionsJSON`; sets challenge cookie. `409 setup_unavailable` if a user exists; `403 invalid_setup_token`. |
| `POST /api/auth/setup/verify` | Public, rate-limited | `{ setupToken, displayName, response: RegistrationResponseJSON, passkeyName?: string }` (`passkeyName` is a best-effort client label. The server trims it, caps it at 64 characters, defaults it to "Passkey", and never rejects setup over it.) | `201 { user: User, recoveryCodes: string[10] }`; sets session cookie. |
| `POST /api/auth/login/options` | Public, rate-limited | `{}` | `200 PublicKeyCredentialRequestOptionsJSON` (empty `allowCredentials`, `userVerification: 'required'`); sets challenge cookie. |
| `POST /api/auth/login/verify` | Public, rate-limited | `{ response: AuthenticationResponseJSON }` | `200 { user: User }`; sets session cookie; `401 webauthn_failed`. |
| `POST /api/auth/recover` | Public, rate-limited | `{ code: string }` (as typed; the server normalises it, §10.1) | `200 { user: User, mustAddPasskey: true, recoveryCodesRemaining: number }`; sets session cookie, `auth_method = 'recovery'`; `401 invalid_recovery_code` (the same for wrong, used and malformed codes); `429 rate_limited` (failures only: a successful sign-in is refunded). Built in TID-009. |
| `POST /api/auth/email/request` | Public, rate-limited | `{ email: string (1–254) }` | `202 {}` whether or not the address matches; the email is sent after the response (`ctx.waitUntil`). `400 validation_failed`; `404 not_found` when FR-AU-9 isn't configured (TID-053, ADR 0016). |
| `POST /api/auth/email/verify` | Public, rate-limited | `{ token: string }` (from the link's `#token=` fragment) | `200 { user: User }`; sets session cookie, `auth_method = 'email'`; `401 invalid_link` (unknown, used, superseded or expired); `404 not_found` when not configured. |
| `POST /api/auth/logout` | Session | `{}` | `204`; clears cookie. |
| `POST /api/auth/logout-all` | Session | `{}` | `204`; deletes all the user's sessions and clears the cookie. |
| `GET /api/auth/passkeys` | Session | – | `200 { items: Passkey[] }`, oldest first: `{ id, name, createdAt, lastUsedAt }` (TID-022). |
| `POST /api/auth/passkeys/options` | Session | `{}` | `200 PublicKeyCredentialCreationOptionsJSON` (`excludeCredentials` = existing) |
| `POST /api/auth/passkeys/verify` | Session | `{ response: RegistrationResponseJSON, name: string (1–64) }` | `201 Passkey`; `401 webauthn_failed`; `409 conflict` if that credential is already registered. Built in TID-009 (the recovery banner uses it; TID-022 adds the Settings list). |
| `PATCH /api/auth/passkeys/:id` | Session | `{ name: string (1–64, trimmed) }` | `200 Passkey`; `404 not_found` for an ID that is missing or another user's (TID-022). |
| `DELETE /api/auth/passkeys/:id` | Session | – | `204`; `409 last_passkey` (one statement, so two removals can't both pass); `404 not_found` as for PATCH (TID-022). |
| `POST /api/auth/recovery-codes` | Session + `authenticated_at` within 15 min, not an `email` session | `{}` | `200 { recoveryCodes: string[10] }`: all the user's old codes, used or not, are deleted and the 10 new ones stored (hashes only) in one batch; `403 reauth_required` when `authenticated_at` is more than 15 minutes old (TID-022). |
| `GET /api/me` | Session | – | `200 User` |
| `PATCH /api/me` | Session | `{ displayName?: string (1–64), settings?: Partial<UserSettings> }`, at least one field; unknown settings keys and wrong types are `400 validation_failed` | `200 User`. Settings are merged into `settings_json` in the database (`json_patch`), so two devices changing different keys don't overwrite each other (TID-022). |

Each `/api/auth/session` call counts as use and slides the session like any authenticated request (§10.2), re-issuing the cookie when it does. `POST /api/auth/logout` deletes only the calling session.

Email sign-in (`email/request`, `email/verify`) has its own limits (§10.7). Sessions with `auth_method = 'email'` get `403 reauth_required` from `passkeys/options`, `passkeys/verify`, `DELETE passkeys/:id` and `recovery-codes` (ADR 0016).

Rate limits for Public routes: 10 requests / 10 min per IP per route family (setup, login, recover), plus 30 / hour global for `recover` and `setup` (D1 `rate_limits`, §10.7). For `setup` (TID-007), a slot is taken when a request arrives and handed back when it succeeds, so the limits count failed attempts: a normal setup (options, then verify) uses none, and 10 failures from one IP in 10 minutes block the 11th with `429 rate_limited` and `Retry-After`. Setup also needs `SETUP_TOKEN` of at least 32 characters; a shorter or missing one returns `500 config_error` rather than accepting any token.

### 8.4 Folders and subscriptions

| Method & path | Request | Response |
|---|---|---|
| `GET /api/folders` | – | `200 { items: Folder[] }` (alphabetical) |
| `POST /api/folders` | `{ name }` | `201 Folder`; `409 conflict` on duplicate; `422 limit_reached` |
| `PATCH /api/folders/:id` | `{ name }` | `200 Folder`; `409 conflict` |
| `DELETE /api/folders/:id` | – | `204` (subscriptions move to no folder) |
| `GET /api/subscriptions` | – | `200 { items: Subscription[] }` |
| `POST /api/subscriptions` | `{ url: string, folderId?: string \| null, title?: string }` | `201 { subscription: Subscription, fetch: { ok: boolean, newEntries: number, errorCode?: string } }`; `422 feed_choice_required` with `details.candidates: { url, title, type, supported }[]`; `422 no_feed_found`; `422 blocked_address`; `409 already_subscribed` with `details.subscriptionId`; `422 limit_reached` |
| `PATCH /api/subscriptions/:id` | `{ title?: string \| null, folderId?: string \| null }` | `200 Subscription` |
| `DELETE /api/subscriptions/:id` | – | `204` |
| `POST /api/subscriptions/:id/url` | `{ url: string }` | `200 { subscription: Subscription, fetch: { ok, newEntries, errorCode? }, changed: boolean }`; `422 feed_choice_required` / `no_feed_found` / `blocked_address` as for subscribe; `409 already_subscribed` with `details.subscriptionId` (another subscription of the caller follows that feed); `404 not_found` |
| `POST /api/subscriptions/:id/refresh` | `{}` | `200 { subscription, fetch: {...} }`; `429 rate_limited` (once per 5 min per feed per user) |

`POST /api/subscriptions` details (TID-013): `url` is trimmed, 1 to 2,048 characters; `title` is trimmed, at most 200 characters, and blank means none; a bad or non-http(s) URL, or one with credentials, is `400 validation_failed`. A `folderId` that is not the caller's is `404 not_found`, the same as one that does not exist. `fetch.newEntries` is how many articles the user has from the feed after the first fetch (at most 10 on a first fetch). An origin that errors, times out or serves something that is not a page still creates the subscription: the response is 201 with `fetch.ok = false` and a fixed `errorCode`. Discovery: a page whose `<link rel="alternate">` tags give exactly one feed subscribes to it; two or more give `feed_choice_required` with every candidate (JSON Feed ones with `supported: false`); none, or only JSON Feed, gives `no_feed_found`. A URL served as plain text that does not start like markup is `no_feed_found`; any other content type that is neither feed nor HTML, or markup the 4 KB sniff cannot place, subscribes and the refresher records `parse_error` if it is not a feed (DEF-031). `title` blank also covers invisible-only text. Candidate titles are cut to 120 characters. `GET /api/folders` and `GET /api/subscriptions` return only the caller's rows.

`POST /api/subscriptions/:id/url` details (TID-068): changes which feed a subscription follows. `url` is handled exactly as in subscribe (trimmed, 1 to 2,048 characters, canonicalised, address rules, discovery of a website's feed, `feed_choice_required` for several), and the error copy is the same fixed copy. The caller's subscription is resolved first: a missing or another user's id is `404 not_found` before any address is looked at. The subscription row keeps its `id`, `title_override`, `folder_id` and `created_at`; only `feed_id` changes, to the shared `feeds` row for the new canonical URL (created when new; a parked, `dead` or `gone` row is reset like subscribe does). The old `feeds` row is never edited, so other subscribers are unaffected; when no subscriptions remain on it, it is parked (`next_fetch_at` = never, §7.1). In one batch the user's `user_entries` rows for the old feed get `feed_id` set to the new feed (read state, stars and unread items stay, and show under this subscription), and the new feed's newest 10 entries are linked as for a new subscriber, skipping stories the user already has (ADR 0017). The dead-feed purge (§7.6) skips entries a user still holds. The first fetch runs as in subscribe (`FeedRefresher`, 10 s, skipped when the feed was fetched within 30 minutes); a failing or slow fetch is still `200` with `fetch.ok = false` and a fixed `errorCode`. An address that resolves (after canonicalisation and discovery) to the feed the subscription already follows changes nothing: `200` with `changed: false`. One that resolves to a feed the caller follows under another subscription is `409 already_subscribed` with that subscription's id. It is not a new subscription, so the 1,000 limit does not apply; only the general `API_RL` limit (§10.7) does.

### 8.5 Entries and counts

| Method & path | Request | Response |
|---|---|---|
| `GET /api/entries` | Query: `view=all\|folder\|feed`, `id` (folder or subscription ID; required unless `view=all`), `state=unread\|all` (default from settings), `sort=newest\|recommended` (default `newest`, TID-067), `topic` (a topic slug such as `formula-1`; an ID is `400`; `view=all` only, TID-078), `hidden=only` (TID-079, §8.10), `group=stories` (TID-086), `limit`, `cursor` | `200 { items: EntrySummary[], nextCursor: string \| null, asOf: string, sort: 'newest' \| 'recommended', sortNote?: 'cold_start' \| 'unavailable', grouped: boolean }` |
| `GET /api/entries/:id` | – | `200 Entry` |
| `PATCH /api/entries/:id` | `{ isRead?: boolean, isStarred?: boolean }` (`isStarred` accepted from M2) | `200 EntrySummary` |
| `POST /api/entries/:id/engagement` | `{ kind: 'open' \| 'click' }` (strict) | `200 { recorded: boolean }` (`false` when that kind was already recorded) |
| `POST /api/entries/read-state` | `{ entryIds: string[] (1–1000), isRead: boolean }` | `200 { updated: number }` (IDs not owned are ignored silently) |
| `POST /api/entries/mark-all-read` | `{ view, id?, before: string (ISO, the list's asOf), topic?: string (view=all only, TID-078) }` | `200 { updated: number, entryIds: string[] \| null }` (`entryIds` only when `updated ≤ 1000`, for undo) |
| `GET /api/counts` | – | `200 Counts` (unread only; folders aggregate their subscriptions) |
| `GET /api/counts/topics` | – | `200 { topics: Record<string, number> }` (TID-078, ADR 0021 amendment 4): unread articles per topic slug among the caller's newest 1,000 unread rows (`TOPIC_SCAN_LIMIT`); topics with none are absent, an article with 3 topics counts under each |
| `GET /api/topics` | – | `200 { items: Topic[], version: number }`: the active system topics in display order (TID-077). No database access |
| `GET /api/counts/hidden` | Query: `view`, `id` as for `GET /api/entries` | `200 { count: number, capped: boolean }` (TID-079, §8.10) |

`GET /api/entries` details (TID-018): `view` is required; `id` is required for `folder` and `feed` (the folder ID or the subscription ID), and ignored for `all`. A missing or invalid `view`, `id`, `state`, `limit` (1 to 100, default 50) or a malformed `cursor` is `400 validation_failed`. A folder or subscription that is not the caller's is `404 not_found`, the same as one that does not exist. `state` defaults to the user's `unreadOnly` setting (default unread). Items are newest first by `published_at`, then entry ID, unless `sort=recommended` applies (below). The route only reads cached data: it never fetches a feed (FR-RD-11). `GET /api/counts` returns the unread total, and a count for every subscription and for every folder that has a subscription (0 when nothing is unread); `total` equals the number of unread `user_entries`, and a folder's count is the sum of its subscriptions. It reads the unread index once plus the user's subscriptions (NFR-7: unread rows + subscriptions + 10).

Single-entry routes (TID-019): `GET /api/entries/:id` returns the `Entry` (raw `contentHtml`) for an entry in the caller's library; an ID that is not the caller's, does not exist, or is not a plain integer is `404 not_found`. `PATCH /api/entries/:id` takes exactly `{ isRead: boolean }` (any other key, `isStarred` included, is `400 validation_failed` until M2) and returns the `EntrySummary`. It sets `read_at` to the server time when marking read and to `NULL` when marking unread, and it only writes when the state changes (the `UPDATE` is guarded by `is_read = <opposite>`), so a repeat costs no rows written and one change costs the §9.4 figure of 3. `POST /api/entries/read-state` takes 1 to 1,000 string IDs (more, none, or a non-string is `400 validation_failed`) and runs one `UPDATE` with the IDs as a single JSON parameter (D1 allows 100 bound parameters per statement). IDs that are not integers or not the caller's are ignored, and `updated` counts only entries whose state actually changed.

`POST /api/entries/:id/engagement` (TID-066, ADR 0018) records one engagement signal for an entry in the caller's library: `open` (the user opened the article view, 1 point) or `click` (the user went through to the original website, 2 points). The body is exactly `{ kind }`; any other key or value is `400 validation_failed`. An entry that is not the caller's, does not exist, or is not a plain integer is `404 not_found`. It is idempotent per kind: one `INSERT … SELECT … ON CONFLICT DO UPDATE … WHERE <column> IS NULL` writes the `engagement` row (copying title, feed, url and url key from the entry) or fills the other kind's timestamp; a repeat changes and writes nothing and answers `recorded: false`. It never changes read state. It passes the per-user rate-limit backstop like every other write (§10.7). The SPA sends `open` once per user-initiated open of the article view (a tap from a list, or Previous / Next; not a direct link, reload or history Back/Forward) and `click` from the title link and the Open original button (including a middle click), with `fetch` `keepalive`, never waiting for the answer and never showing an error. Marking read by scroll, "Mark all as read" and the Mark as read button send nothing.

`sort=recommended` (TID-067, ADR 0018) is accepted for `view=all`, `folder` and `feed`. It applies only to an unread list (`state=unread`) for a user whose profile has at least 20 signals (§7.7); then `sort` in the response is `recommended` and the items are ranked. In every other case the list is newest first and `sort` is `newest`: with `sortNote: "cold_start"` when `recommended` was asked for but there is no profile yet or it has fewer than 20 signals, with `sortNote: "unavailable"` when there is no profile and the Worker has no `AI` binding, and with no note for `state=all` (always newest). An unknown `sort` is `400 validation_failed`. The preference itself is the setting `listSort` (`PATCH /api/me`, §6.2); the SPA passes it as `sort`, so the API default stays newest first. A cursor from one order is not valid in the other (`400 validation_failed`), except that a newest-first cursor continues a recommended list after its ranked part (§8.6). The route reads only cached data; ranking happens in the request but all embeddings and profiles are computed by background steps (§7.7). Every query is scoped to the caller's `user_id`, so another user's signals, profile or entries can never affect the result; there is no new ID input.

**Story grouping (TID-086, ADR 0024).**

- **`group=stories` on `GET /api/entries`.** Optional; any other value is `400 validation_failed`. It applies only to an unread list (`state=unread`) of `view=all` (with or without `topic`) or `view=folder`, with either `sort`, and not with `hidden=only`. Then `grouped` is `true` and a story's articles come as one item: the card's lead, with the others in `story.members` (§8.2, rules in §8.6). In every other case the list is as without it and `grouped` is `false` (no error, like `sort`). Without the parameter the response is unchanged apart from `grouped: false` and `story: null`, so the API default stays ungrouped; the SPA sends it while `GROUP_STORIES` (`packages/shared/src/stories.ts`) is `true`.
- **`limit` counts items**, so a card counts once, and a grouped page can hold up to `limit × 10` articles. A grouped page may come back short, or empty, with a non-null `nextCursor`; clients keep paging until it is null (as for topics).
- **No story ID is returned.** The label on `entries` is global (§6.1) and never leaves the server. "Mark story read" is `POST /api/entries/read-state` with the card's entry IDs (lead and members) and `isRead: true`; Undo is the same call with `isRead: false`. There is no new route and no new ID input.
- **Counts and other routes are unchanged.** `GET /api/counts` and `GET /api/counts/topics` count articles (Q25). `POST /api/entries/mark-all-read` marks every unread visible row in the view up to `before`, which includes every card member. Search, Related, Show hidden and single-entry routes never group and always return `story: null`.

**Topics (TID-077, TID-078, ADR 0021).**

- **`topics` on every `EntrySummary` and `Entry`.** It is decoded from `entries.topics`, which is already in the row each list and entry query reads, so it costs no extra reads. IDs are slugs, most relevant first, at most 3. Retired IDs are left out, and it is `[]` when the article is untagged or tagged with no topic.
- **`GET /api/topics`** returns the active system list. It needs a session like every route, and the SPA caches it for 24 hours.
- **`topic` on `GET /api/entries`.** It is accepted only with `view=all`. With `folder` or `feed`, or with an unknown or retired ID, the response is `400 validation_failed`. It filters to entries with that topic in any of their 3 slots, works with both `state` values and both `sort` values, and is scoped to the caller like the rest of the query. Each page scans at most **1,000** of the caller's index rows (`TOPIC_SCAN_LIMIT`, §8.6), so a page can hold fewer than `limit` items, or none, while `nextCursor` is not null. Clients must keep paging until `nextCursor` is null before concluding there is nothing more.
- **`topic` on `POST /api/entries/mark-all-read`.** It is optional, under the same rules, and marks only that topic's unread entries published at or before `before`.
- **The chip setting** is `topicChips` in `PATCH /api/me` settings (§6.2): an array of known, active, unique topic slugs, at most 28, and anything else is `400 validation_failed`. The array replaces the stored one whole (`json_patch` replaces arrays), which is what reordering needs.

**Per-topic unread counts (TID-078 amendment, ADR 0021 amendment 4).** `GET /api/counts/topics` is a sibling of `GET /api/counts`, so the sidebar's counts stay one cheap read and only a screen showing chips asks for it. It reads the caller's newest `TOPIC_SCAN_LIMIT` (1,000) unread `user_entries` rows from `ue_unread_all` (`user_id = ?` and `is_read = 0` in a bounded subquery), joins each to `entries` by primary key, and unpacks `entries.topics` in the Worker (no SQL on the packed bits, nothing written). At most about 2 × 1,000 = 2,000 rows read per call (§9.5); with more than 1,000 unread, a count is a floor for the newest 1,000. Retired and unknown IDs are left out. The SPA asks only while the chip row is wanted (All articles, chips chosen, Unread only on) and refetches it with the counts: on focus, every 5 minutes while visible, and after read-state changes (its query key is `['counts', 'topics']`, under `['counts']`). Apart from that, a topic is a value from a fixed list, not an object ID, so there is no new isolation input, but a test checks that a topic list holds only the caller's entries.

`POST /api/entries/mark-all-read` (TID-020, FR-RD-9) takes exactly `{ view, id?, before, topic? }` (`id` required unless `view=all`; `topic` only with `view=all`, TID-078; `before` an ISO timestamp, the list's `asOf`; anything else is `400 validation_failed`). A folder or subscription that is not the caller's is `404 not_found`, the same as one that does not exist. It runs one `UPDATE ... RETURNING entry_id` on `user_entries` scoped to `user_id`, the view, `is_read = 0` and `published_at <= before`, so only unread rows are written (at most about 3 rows written each, §9.4), entries published after the watermark stay unread, and a repeat changes and writes nothing. `updated` is the number changed. `entryIds` holds those IDs when `updated ≤ 1,000` and is `null` above that. Undo is `POST /api/entries/read-state` with those IDs and `isRead: false`. The route does not return a preview count: the SPA's confirm step (more than 20) uses the unread count it already holds for the view.

`asOf` is the server time of the first page. The SPA keeps it and passes it as `before` to mark-all-read so that articles that arrive after the user loaded the list stay unread.

**Developing stories (TID-089, ADR 0026).** `EntriesResponse.breaking` is an array (0 to 3) on the first page of a grouped unread All list with no topic, and `null` on every other response. Each is `{ id, heading, unread, total, sources, newestAt, headlines: EntrySummary[], members: {id, subscriptionId, isRead}[] }`, the caller's own articles only; `headlines` are up to 3 newest unread and `members` lets the client mark the story read on scroll. In grouped unread folder and topic lists an item may carry `event` (the same shape, for that view). `GET /api/events/:id` returns `{ id, heading, unread, total, sources, newestAt, items: EntrySummary[], storyKeys: (string|null)[] }`: at most 200 articles, newest first, one story's reports adjacent; `404 not_found` for an ID that is not an integer, does not exist, or has no visible article of the caller's. A heading is always present and is plain text. Cursors carry the breaking IDs (`ev` in a Recommended cursor, `x` in a newest one) and inline-card IDs (`k`), at most 3 each; on the wrong kind of request they are `400 validation_failed`.

### 8.6 Cursor format and list queries

Cursor = base64url of `{"p": published_at, "i": entry_id}`. Malformed cursor → `400 validation_failed`. Query shape (All, unread):

```sql
SELECT ue.entry_id, ue.feed_id, ue.published_at, ue.is_read, ue.is_starred,
       e.title, e.author, e.url, e.summary, e.image_url
  FROM user_entries ue INDEXED BY ue_unread_all
  JOIN entries e ON e.id = ue.entry_id
 WHERE ue.user_id = ?1 AND ue.is_read = 0
   AND (ue.published_at, ue.entry_id) < (?2, ?3)
 ORDER BY ue.published_at DESC, ue.entry_id DESC
 LIMIT ?4 + 1;
```

Feed views add `AND ue.feed_id = ?`. Folder views select the page's keys first, `SELECT feed_id, published_at, entry_id FROM user_entries INDEXED BY ue_unread_feed|ue_feed WHERE user_id = ?1 [AND is_read = 0] AND feed_id IN (SELECT feed_id FROM subscriptions WHERE user_id = ?1 AND folder_id = ?) [AND (published_at, entry_id) < (?, ?)] ORDER BY published_at DESC, entry_id DESC LIMIT limit + 1`, then join `user_entries` (primary key) and `entries` for those keys only. SQLite can't use the index order across an `IN` list, so the key step reads every matching key in the folder (≈ folder size, bounded by retention) from a covering index, but the row and entry lookups happen for one page only (TID-049, DEF-050). **Decision (ADR 0008, 2026-11-16): `folder_id` is not denormalised.** It would add writes (our scarcest quota) and can't represent M3 tags. The folder view has a stated ceiling (NFR-7) and a revisit trigger in ADR 0008.

Continuation pages read the boundary rows that share the cursor's `published_at` (at least the cursor row) in addition to the page, so NFR-7 allows `+ T` for them (ADR 0008). `feedTitle` and `subscriptionId` are joined in from a per-request map of the user's subscriptions, not per row.

**Topic filter (TID-078, ADR 0021 §7).** `entries.topics` is not indexed, so a topic page walks the same index as the unfiltered All list (`ue_unread_all`, or `ue_all` for `state=all`), reading at most `TOPIC_SCAN_LIMIT = 1,000` index rows after the cursor in a subquery. It joins each row to `entries` (primary key) and keeps those where `(topics & 255) = ?t OR ((topics >> 8) & 255) = ?t OR ((topics >> 16) & 255) = ?t`, up to `limit + 1`. The cursor keeps the ordinary `{p, i}` form:

- When the page fills, the cursor is the last item served.
- When the scan limit is reached first, the cursor is the last row **scanned**, and the page may be short or empty.
- When the index is exhausted, the cursor is `null`.

Rows read per page: a page that fills stops early. A page that does not fill reads the whole scan (1,000 index rows, and the `entries` row of each, about 2,000) and then one more covering-index read of up to 1,000 rows to find the last row scanned and whether the index goes on (as built in TID-078: `listTopicEntries` in `apps/worker/src/db/entries.ts`), so at most about 3,000 plus the page rows. With `sort=recommended`, phase 1 ranks the matching entries among the newest 1,000 unread (at most 500 candidates; one query returns every scanned row with a match flag and reads an embedding only for matches), and phase 2 is this topic scan below the ranked set (the cursor boundary is the last row scanned when the scan did not reach the end of the index).

**Hidden rows (TID-079, ADR 0023).** Unread lists, unread counts, per-topic counts and Recommended use the unread partial indexes, which leave hidden and held rows out, so they need no filter beyond the index condition and read what they read before. "All articles" lists (`state=all`) add `ue.hidden = 0` on the row they already read (All, feed and topic pages), reading the hidden rows they pass over. The folder key step with `state=all` is covering, so it excludes `entry_id NOT IN (SELECT entry_id FROM user_entries INDEXED BY ue_hidden WHERE user_id = ? AND feed_id IN (the folder's feeds))`, read once per page. `hidden=only` lists read `ue_hidden` (newest first; All sorts the user's hidden rows, which retention bounds to about 30 days' worth) and join the page's rows. Mark all as read updates only `hidden = 0` rows.

**Recommended cursor (TID-067).** Phase 1 ranks the newest 500 unread entries of the view (`CANDIDATE_LIMIT`): one query reads their keys and embeddings from the unread index with a `LEFT JOIN entry_embeddings` (`ue_unread_all`, or `ue_unread_feed` for a feed; a folder filters `feed_id IN (the folder's subscriptions)`), scores them in the Worker (about 1 ms of CPU for 500, §9.7), sorts by `(score, entry id)` and looks up the page's rows. The score is compared as the integer `round(score × 10^6)`. The cursor is base64url of `{"m":"r","t","s","i","bp","bi","x"}`: `t` the clock frozen at the first page (so an entry's score does not drift while the user scrolls), `(s, i)` the last item served, `(bp, bi)` the `(published_at, entry id)` of the oldest ranked candidate, `x` 1 when older unread entries exist. A page returns the ranked entries below `(s, i)`, so an entry marked read mid-scroll only drops out and nothing repeats or shifts; later pages re-read the candidates at or above `(bp, bi)` (at most 700). When the ranked part is exhausted the next cursor is an ordinary newest-first cursor `{p: bp, i: bi}` (phase 2), so every unread entry is reachable and nothing is served twice. A new profile built mid-scroll (hourly) can reorder the ranked part for a reader in the middle of it; the worst case is a skipped or repeated row until the list is refreshed. Rows read per page: about `2 × 501 + 4 × limit` (measured 1,202 for 50 items, §9.5).

**Grouped lists (TID-086, ADR 0024).** When `grouped` is true (§8.5), the page is built in three steps, all scoped to the caller:

1. **Scan.** Read the view's unread index after the cursor exactly as the ungrouped list does (All, topic and folder shapes above, and the Recommended phases), but join `entries` for `story_id` on every scanned row and scan at most `2 × limit + 1` rows (topic pages keep their `TOPIC_SCAN_LIMIT`).
2. **Members.** For the distinct non-null `story_id`s scanned, one query reads the story's members through `entries_story`, each joined to the caller's `user_entries` row by primary key, keeping those that **qualify**: in the same view (the folder's feeds) and topic filter, `hidden = 0`, `entries.fetched_at <= a` and unread at `a` (`is_read = 0 OR read_at >= a`), where `a` is the list's `asOf`. At most about 3 rows read per member, and a story has at most about 10 members.
3. **Place.** Order each story's qualifying members in the list's order and take the first `STORY_MAX_PANELS` = 10. A scanned row is **skipped** when it is one of those 10 but not the first; it is a **lead** when it is the first and at least one of the other 9 is unread now; otherwise it is a **plain row**. A lead's `story.members` are the others of the 10 in list order (each with its current `isRead`). The page takes items in scan order until it has `limit`.

The order for step 3 is newest first (`published_at`, then id). With Recommended it is the ranked order for members among the ranked candidates (a card sits at its best-scored member), then the members outside the candidates, newest first; every ranked candidate comes before every phase-2 row.

**Cursor.** Newest first: base64url of `{"p", "i", "a"}`, where `(p, i)` is the scanned row at which the page filled (or the last row scanned when the scan limit is reached first, so the page may be short) and `a` is `asOf` (epoch seconds) from the first page. A grouped request with a cursor that lacks `a`, or an ungrouped one with a cursor that has it, is `400 validation_failed`. Recommended keeps its cursor, with its frozen clock `t` used as `a`.

**Why no article repeats or goes missing.** Whether a member comes before a row depends only on stored state and `a`: an article read mid-scroll still counts (`read_at >= a`), so the rows of an earlier card stay skipped; an article that arrived after the first page (`fetched_at > a`) counts for nothing, so it can't hide a story that has not been shown yet. Pull to refresh starts a new list with a new `asOf`.

**Rows read.** A grouped newest-first page reads about `2 × (2 × limit + 1)` rows for the scan plus about 3 per member of the stories scanned (measured at build; about 370 for a 50-item All page against about 150 ungrouped). A grouped folder page adds the `entries` join for the scanned keys and the members to the folder bound. A grouped Recommended page adds `entries` for the 500 candidates and the members (about +720). Unread counts and every ungrouped list read what they read today.

### 8.7 Import/export

| Method & path | Request | Response |
|---|---|---|
| `POST /api/import/opml` | `{ folders: { name: string, feeds: ImportFeed[] }[], feeds: ImportFeed[] }` where `ImportFeed = { xmlUrl: string, title?: string, htmlUrl?: string }`; total feeds ≤ 100 per request. Names and titles are trimmed of invisible characters and clipped by code point. The preview in the browser applies the same `invalid_url` and `blocked_address` rules (`@tidings/shared/address`) so its counts match what is saved. | `200 { created: number, existing: number, deferred: number, invalid: { url: string, reason: 'invalid_url' \| 'blocked_address' \| 'limit_reached' }[] }`. `deferred` counts new feeds whose first fetch is scheduled for the next UTC day because 250 import first fetches are already scheduled today (ADR 0013, TID-016). |
| `GET /api/export/opml` | – | `200 text/x-opml; charset=utf-8`, `Content-Disposition: attachment; filename="tidings-YYYY-MM-DD.opml"` |

`POST /api/import/opml` details (TID-016): folders are matched to the caller's own folders by name (case-insensitive) and created when missing; a blank name means no folder; the first occurrence of a URL wins, so the first folder wins. More than 100 feeds in total, or a body of the wrong shape, is `400 validation_failed`. Feeds the user already follows count in `existing`; `title` becomes the custom title (`title_override`, clipped to 200 characters) and `htmlUrl` is accepted but not stored. Nothing is fetched: new feeds (and parked, `dead` or `gone` ones) are inserted or reset as `pending` with `next_fetch_at` staggered 20 a minute (jitter under 60 s). A feed another user already follows, and is healthy, is not rescheduled. The daily cap counts the user's first fetches already scheduled for each UTC day, derived from `subscriptions` and `feeds` (no extra table); a request costs about ten D1 statements, whatever its size. Feeds that do not fit under the 1,000-subscription limit are returned in `invalid` as `limit_reached`.

### 8.8 Health

| `GET /api/health` | Public | `200 { ok: true, version: string }` (no DB access) |
|---|---|---|
| `HEAD /api/health` | Public | `200`, same headers as GET, no body. For uptime monitors, which default to HEAD (DEF-018, ADR 0012). No other route answers HEAD without a session. |

### 8.9 Search (TID-080, TID-081, ADR 0022)

| Method & path | Request | Response |
|---|---|---|
| `POST /api/search` | `{ q: string, view: 'all' \| 'folder' \| 'feed', id?: string, topic?: string }` (strict) | `200 { items: EntrySummary[] (0 to 50), more: boolean }`; `400 validation_failed`; `404 not_found` (folder or subscription not the caller's); `429 rate_limited` (daily search read cap, `Retry-After` until 00:00 UTC) |
| `POST /api/search/related` (TID-081) | `{ q, view, id?, topic?, exclude: string[] (0 to 50 numeric IDs) }` (strict) | `200 { items: EntrySummary[] (0 to 10), status: 'ok' \| 'unavailable' \| 'failed' }`; the same errors |

**Why POST.** Search reads only. It is a `POST` so that the query is never in a URL, which keeps it out of Cloudflare's request logs and analytics, proxies and `Referer`. It passes the CSRF check (§10.3) like any `POST`, and responses carry `Cache-Control: no-store`. **The query text is never logged**: no log line, error message or header holds it (§10.9). The route logs one counts-only line: `event: "search"`, `results`, `rowsRead`, `ms`.

**Input.**

- `q` is NFKC-normalised, trimmed and whitespace-collapsed, and must be 2 to 100 characters (`400` otherwise).
- The server splits it into runs of Unicode letters, digits and combining marks and keeps at most 8 terms (counting the words of a phrase). One-character words are dropped (they would match a large part of the index). A balanced double-quoted part with two or more words becomes a phrase; an unbalanced quote is plain text.
- It builds the FTS5 expression itself:
  - a term of 3 or more characters becomes `"term"*` (prefix);
  - a term of 2 characters becomes `"term"` (exact, so `f1` and `ai` match only those tokens);
  - `"` inside a term is doubled;
  - terms are joined by spaces (AND).
- User text is never FTS5 syntax: `NEAR`, `OR`, `NOT`, `^`, `-`, `*`, column filters and stray quotes are words or are dropped.
- A query with no terms ("!!", quotes only, one-character words) returns `200 { items: [], more: false }` and reads nothing. A query of one character is `400` (the 2-character minimum applies to the normalised text).
- `view`, `id` and `topic` follow `GET /api/entries` (§8.5). `topic` is accepted with `view=all` only, and an unknown or retired slug is `400`.
- The SPA searches the list it was opened from and does not widen (TID-082, owner 2026-12-01); the API still accepts `view: "all"` without `topic`, and an old `?scope=all` in a SPA URL is ignored.

**Scope and window.**

- Results are the caller's `user_entries` in the view (All; the folder's subscriptions; the subscription), read **and** unread. `state` and the Unread only setting don't apply.
- Search reaches what retention leaves: **read articles up to 30 days after publication, unread up to 90 days**, starred while starred (M2).
- The index covers every entry with content that any user holds. It is filled when an entry is linked (§7.3) and emptied at purge (§7.6), so a new article is searchable as soon as it appears in a list.

**Matches query** (FTS drives; `INDEXED BY` the `user_entries` primary key and the `CROSS JOIN`s stop SQLite from walking `user_entries` first, which cost 30,202 rows read for a miss at 15,000 entries, and from probing by `ue_entry`, which costs twice the reads per match). Two stages: the inner one ranks and cuts to 51, the outer one fetches the columns of those 51 only (`entries` is also joined inside when a topic filter needs `entries.topics`):

```sql
SELECT x.entry_id, x.feed_id, x.published_at, x.is_read, x.is_starred,
       e.title, e.author, e.url, e.summary, e.image_url, e.topics
  FROM (SELECT k.entry_id, k.score, ue.feed_id, ue.published_at, ue.is_read, ue.is_starred
          FROM (SELECT rowid AS entry_id, bm25(entry_search, 3.0, 1.0) AS score
                  FROM entry_search WHERE entry_search MATCH ?) k
          CROSS JOIN user_entries ue INDEXED BY sqlite_autoindex_user_entries_1
            ON ue.user_id = ? AND ue.entry_id = k.entry_id
          [CROSS JOIN entries te ON te.id = k.entry_id]            -- topic only
         WHERE 1 [AND ue.feed_id = ?]                              -- feed
                 [AND ue.feed_id IN (SELECT feed_id FROM subscriptions WHERE user_id = ? AND folder_id = ?)]  -- folder
                 [AND (topic in any of the 3 packed slots, on te.topics)]  -- topic, as §8.6
         ORDER BY k.score, ue.published_at DESC, k.entry_id DESC
         LIMIT 51) x                                               -- 50 returned; more = a 51st exists
  CROSS JOIN entries e ON e.id = x.entry_id
 ORDER BY x.score, x.published_at DESC, x.entry_id DESC;
```

Order is relevance (`bm25`, title weight 3, summary 1), then newest, then ID. There is no paging and no cursor in v1. **Rows read ≈ 3 per entry matching in the whole index (the index row, the `user_entries` key probe and the sorter's row, which D1 meters) + about 4 per returned row**, whatever the scope (measured at build, 4,000 entries: a rare word with 4 matches 16 rows, a word in a third of the articles, 1,333 matches, 4,050 rows, no match 1). ADR 0022 had expected about 1 per match; the difference is in §9.5. The ceiling is therefore about 3 × the index size: about 45,000 rows for a word in every one of 15,000 entries. FTS work runs in D1, not in the Worker.

**Related** (TID-081, ADR 0022 §7):

- One `@cf/baai/bge-small-en-v1.5` call embeds the normalised query, counted in the embed budget `ai:tokens` (about 0.06 neurons).
- The newest `RELATED_CANDIDATES` = 1,000 embedded entries in scope are read with their vectors (index order joined to `entry_embeddings`, 2,000 rows read measured) and scored in the Worker (2 ms median measured).
- `exclude` IDs are dropped (IDs that aren't the caller's are ignored), and so is any entry below `RELATED_MIN_COSINE` (0.60 to start, calibrated in TID-081). The top 10 are returned by cosine.
- `status` is `unavailable` with no `AI` binding or when the embed budget can't cover the call (no AI call, no candidate read). It is `failed` when the AI call throws, times out (5 s) or returns a malformed vector.
- Entries without an embedding (linked only as read, or stored before migration 0008) are never Related.

**Daily read cap.**

- Both routes read `rate_limits` key `search:reads` (UTC day) first (1 read). At or over `SEARCH_DAILY_READS` = **400,000** (8% of the free 5 million), they answer `429 rate_limited` with `Retry-After` set to the seconds until 00:00 UTC.
- Otherwise, after running, they add the statements' `meta.rows_read` to it (1 to 2 rows written).
- The cap is global while there is one user (per user with TID-042).
- `API_RL` (§10.7) applies as to every route.

**Hidden articles (TID-079).** Matches and Related include the caller's hidden and held articles, with `hidden: true` and `hiddenBy` (§8.10); the row is already read, so this costs nothing.

**Isolation.** `id` is resolved with the caller's `user_id` (`404 not_found` otherwise), and results are joined through the caller's `user_entries`, so another user's entries never appear. Both routes are in the route table and the isolation suite (ADR 0012). The index is shared, so `bm25` statistics include other users' entries (§10.8).

### 8.10 Hide rules (TID-079, ADR 0023)

| Method & path | Request | Response |
|---|---|---|
| `GET /api/hide-rules` | – | `200 { items: HideRule[] }`, oldest first (at most 100) |
| `POST /api/hide-rules` | `{ scope, match }` (strict; shapes as `HideRule`) | `201 { rule: HideRule, changed: { hidden: number, shown: number } }`; `400 validation_failed`; `404 not_found` (folder or subscription not the caller's); `409 conflict` (the same rule exists); `422 limit_reached` (100 rules); `429 rate_limited` (daily cap, `Retry-After` to 00:00 UTC, `details.wouldChange`) |
| `PATCH /api/hide-rules/:id` | `{ scope?, match? }` (strict, at least one) | `200 { rule, changed }`; the same errors; `404` for a rule that is missing or another user's. A save that leaves the rule's scope, kind, topic or keyword (ignoring letter case) and field as they were re-evaluates nothing: `changed` is `{ hidden: 0, shown: 0 }` and it counts against no cap |
| `DELETE /api/hide-rules/:id` | – | `200 { changed }`; `404` as for PATCH. Never refused by either daily cap; it is counted (see Saves cap) |
| `POST /api/hide-rules/preview` | `{ scope, match }` (as POST) | `200 { matches: number, unread: number }`: the caller's articles the rule would hide now, over the same rows as the apply (§7.10). Writes nothing |
| `GET /api/counts/hidden` | Query: `view`, `id` | `200 { count, capped }`: hidden and held articles in the view, scanning at most `HIDDEN_COUNT_LIMIT` (1,000) rows of `ue_hidden`; `capped` when it stopped there |

- **Validation.** `scope.kind` is `all`, `folder` or `feed`; `id` is required for `folder` (a folder ID) and `feed` (a subscription ID) and resolved with the caller's `user_id` (`404` otherwise). `match.topic` is an active topic slug (`400` for unknown or retired). `match.text` is trimmed, 2 to 100 characters, no control characters; `in` is `title` or `title_summary`. Two rules are the same when scope, kind, topic or keyword (compared after lower-casing A to Z) and `in` are equal. Unknown keys are `400`.
- **Matching.** Keywords are literal (`instr`), so `[`, `]`, `%`, `_` and `*` match only themselves, and case-insensitive for A to Z only (other letters match as typed). The keyword is never logged.
- **Effects.** Create, edit and delete re-evaluate the caller's articles in the affected feeds before answering (§7.10); `changed` counts rows that became hidden or held (`hidden`) and rows that became visible (`shown`). `PATCH /api/subscriptions/:id` with a new `folderId` and `DELETE /api/folders/:id` do the same for the feeds they move (their responses are unchanged), and `DELETE /api/folders/:id` also deletes the folder's rules. `DELETE /api/subscriptions/:id` deletes the feed's rules with its rows.
- **Daily cap.** Per user per UTC day, `HIDE_DAILY_WRITES` = 10,000 rows written by these effects, counted in `rate_limits` key `hide:writes:<userId>` from `meta.rows_written` (1 to 2 rows written per save). A create or edit estimates its writes first (5 per unread and 2 per read row that would change) and is refused with `429 rate_limited` if it would pass the cap. Delete, folder moves and folder deletes are never refused by this cap and are counted.
- **Saves cap.** Per user per UTC day, `HIDE_DAILY_SAVES` = 30 re-evaluating saves (create, an edit that changes the match; a delete is counted but never refused), counted in `rate_limits` key `hide:saves:<userId>` in the same batch as the writes counter (no KV writes), and read together with it in one query. The 31st create or edit is refused before any reads with the same `429 rate_limited`, `Retry-After` to 00:00 UTC and message, and `details: { wouldChange: 0, limit: 'saves' }` (the writes cap sends `limit: 'writes'`). A create with `restore: true` after a delete (Undo) is exempt and not counted. At up to about 43,000 reads a save this bounds filter reads to about 1.3 million (26%) a day per user.
- **`hidden=only` on `GET /api/entries`.** Lists the view's hidden and held articles (`hidden` 1 or 2), newest first, read and unread, with `hidden: true` and `hiddenBy` (computed in the Worker from the caller's rules for the page's rows). `state` is ignored; `sort=recommended` and `topic` with it are `400`. Same cursor form (§8.6). Not accepted on mark all as read.
- **`GET /api/entries/:id`** returns `hidden` and `hiddenBy` for that article. Ordinary list items have `hidden: false` and `hiddenBy: null`.
- **Isolation.** Rule IDs, `scope.id` and the `id` of `counts/hidden` and `hidden=only` lists are resolved with the caller's `user_id`; all four routes and both new query inputs are in the route table and the isolation suite (ADR 0012). Rules are evaluated only against their owner's `user_entries`; the shared `entries` rows are never changed.

---

## 9. Free-tier budget

### 9.1 Limits (checked 2026-11-16)

Sources: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) (updated 2026-11-13), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) (updated 2026-10-30), [KV limits](https://developers.cloudflare.com/kv/platform/limits/), [Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/) and [limits](https://developers.cloudflare.com/queues/platform/limits/), [Service bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/), [Static assets SPA routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/), [`_headers`](https://developers.cloudflare.com/workers/static-assets/headers/), [Rate limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/), [`ctx.exports` changelog](https://developers.cloudflare.com/changelog/2025-09-26-ctx-exports/).

| Limit (Workers Free) | Value | Status |
|---|---|---|
| Worker requests | 100,000 / day (resets 00:00 UTC) | Verified |
| CPU time per invocation (HTTP and Cron) | **10 ms** (I/O wait not counted); docs allow "some built-in flexibility" per isolate for infrequent overruns | Verified. Observed 2026-11-16 (TID-002/003): enforcement is soft, `ok` outcomes up to ≈ 76 ms on typical work and kills from ≈ 100 ms. **We design to 10 ms regardless.** |
| Wall time, Cron / Queue consumer | 15 min | Verified |
| Subrequests per invocation | **50 external**, 1,000 to Cloudflare services; each redirect hop counts | Verified |
| Simultaneous outbound connections | 6 per invocation | Verified |
| Memory | 128 MB per isolate | Verified |
| Cron Triggers | 5 per account | Verified |
| Service-binding invocations per request | 32 (older docs; not on the limits page as of 2026-11-16) | Not observed 2026-11-16: 33 calls succeeded in both modes, 100 via `ctx.exports`. Design doesn't depend on it. |
| Does a service-binding/`ctx.exports` callee get its own CPU and subrequest budget? | Yes, both mechanisms | **Verified 2026-11-16** (TID-003). Service-binding RPC calls count toward the caller's 50 subrequests; `ctx.exports` calls don't. |
| Do `ctx.exports` callee invocations count toward the 100k requests/day? | Yes, one request each | **Verified 2026-11-16** (TID-003 AC3: GraphQL `sum.requests`, 21 per tick = 1 cron + 20 callees). Service-binding case not measured (not used). |
| Do static-asset requests count toward 100k/day? | "Requests are only billable if a Worker script is invoked" | Assumed no (budget doesn't need it) |
| Static assets | 20,000 files / version, 25 MiB / file | Verified |
| D1 rows read | **5,000,000 / day** | Verified |
| D1 rows written | **100,000 / day** (each index updated adds one row written) | Verified |
| D1 storage | **500 MB per database**, 5 GB per account, 10 databases | Verified |
| D1 queries per invocation | 50 | Verified (assume each statement in a `batch()` counts: unverified) |
| D1 bound parameters per statement | 100 | Verified |
| D1 max row / string size | 2 MB | Verified |
| D1 on exceeding daily limit | Queries fail until 00:00 UTC | Verified |
| KV | 100,000 reads, 1,000 writes / day, 1 GB | Verified (not used) |
| Queues | 10,000 operations / day; ≈ 3 ops per message; 24 h retention | Verified (not used) |
| Rate Limiting binding on Free | Available; `period` 10 or 60 s | **Verified 2026-11-16** (TID-003): deploys and enforces; approximate (can allow about one over within a burst; per location) |
| `_headers` | 100 rules, 2,000 chars/line; not applied to Worker responses | Verified |
| Resend HTTP API (`POST https://api.resend.com/emails`, from a Worker) | Free tier 3,000 emails/month and 100/day (our own cap is 10/day); one `fetch` subrequest per sign-in email, inside `ctx.waitUntil`, with a 5 s timeout; counts against the Worker's 50 subrequests, negligible | Delivery **verified in production 2026-11-28** (TID-053 AC15); quota numbers are the vendor's. Replaces the `send_email` binding (ADR 0016 amendment) |
| Workers AI (`env.AI`, `@cf/baai/bge-small-en-v1.5`, TID-067) | Free: **10,000 neurons / day** (resets 00:00 UTC); the owner measured 1,841 neurons per million input tokens (ADR 0018). The binding is remote-only: local dev and E2E run `wrangler dev --local` (no AI), tests use `remoteBindings: false`. Our own cap is 3,000 neurons and 3,000 entries a day (§7.7) | Price **measured by the owner** (ADR 0018); the cap is enforced in code and tested; the deployed call is first exercised after TID-024's deploy of this story |
| Workers AI, `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (topic tagging, TID-077, ADR 0021) | Same 10,000 neurons a day, shared with the embed step. Price **26,668 neurons per million input tokens, 204,805 per million output tokens** ($0.293 and $2.253 per million). Consistent with the owner's measurement on 2026-11-26: 1,270 input and about 100 output tokens = 53.5 neurons. Our own cap is 2,500 neurons a day (§7.9). Embed cap 3,000 + tag cap 2,500 = at most **5,500 a day (55%)** | Price **checked 2026-11-26** against the Workers AI pricing page via search results. A direct fetch of developers.cloudflare.com was blocked in that session, so re-read the page at TID-077 build. The cap is enforced in code from the response's `usage` |
| D1 FTS5 (search, TID-080, ADR 0022) | Supported for virtual tables; **`wrangler d1 export` does not work on a database with a virtual table**. Local workerd accepts `unicode61 remove_diacritics 2`, `trigram`, `contentless_delete=1` and `fts5vocab`. Free-plan D1 figures (5 million rows read, 100,000 rows written a day) re-confirmed | **Checked 2026-11-30** through search results on Cloudflare's D1 SQL statements, import/export and pricing pages (a direct fetch of developers.cloudflare.com was blocked in that session). `contentless_delete` in production is confirmed by TID-080 AC1; whether production meters FTS5 shadow-table writes is recorded by TID-080 AC13 |
| Re-check for TID-079 (ADR 0023) | Workers Free: 100,000 requests a day, 10 ms CPU per HTTP and Cron invocation, 50 external and 1,000 internal subrequests, 5 Cron Triggers, 128 MB. D1 Free: 5,000,000 rows read and 100,000 rows written a day, 500 MB per database, 50 queries per invocation, 100 bound parameters, 100 KB per statement, 30 s per query. D1 pricing: "Indexes will add an additional written row when writes include the indexed column"; creating indexes counts as reads and writes | **Checked 2026-12-09** by fetching developers.cloudflare.com (Workers limits, D1 limits, D1 pricing). Unchanged |
| Re-check for TID-086 (ADR 0024) | Workers Free: 100,000 requests a day, 10 ms CPU per HTTP request and per Cron Trigger, 50 external and 1,000 internal subrequests, 128 MB, 5 Cron Triggers. D1 Free: 5,000,000 rows read and 100,000 rows written a day, 500 MB per database, 50 queries per invocation, 100 bound parameters, 100 KB per statement. D1 pricing: "Indexes will add an additional written row when writes include the indexed column". Story grouping uses no Workers AI | **Checked 2026-12-10** by fetching developers.cloudflare.com (Workers limits, D1 limits, D1 pricing). Unchanged |
| Re-check for TID-087 (ADR 0025) | Workers Free: 100,000 requests a day, 10 ms CPU per HTTP request and per Cron Trigger, 50 subrequests per invocation and 1,000 to internal services, 6 open connections, 128 MB, 5 Cron Triggers, 15 min Cron wall time. D1 Free: 5,000,000 rows read and 100,000 rows written a day, 500 MB per database, 50 queries per invocation, 100 bound parameters, 100 KB per statement, 30 s per query; an index adds a written row. Workers AI: 10,000 neurons a day free, calls fail past it until 00:00 UTC; `llama-3.3-70b-instruct-fp8-fast` 26,668 / 204,805 neurons per million input / output tokens, no cached-input rate; `bge-small-en-v1.5` 1,841 per million | **Checked 2026-12-10** by fetching developers.cloudflare.com (Workers limits modified 2026-11-25, D1 limits 2026-11-30, D1 pricing 2026-10-30, Workers AI pricing 2026-12-09). Unchanged |
| Re-check for TID-089 (ADR 0026) | Workers Free: 100,000 requests a day, 10 ms CPU per HTTP request and per Cron Trigger, 50 external and 1,000 internal subrequests, 128 MB, 5 Cron Triggers. D1 Free: 5,000,000 rows read and 100,000 rows written a day, 500 MB per database, 100 bound parameters, 100 KB per statement; **queries per Worker invocation are now 1,000 on Free** (was 50; a `batch()` counts as one). Workers AI: 10,000 neurons a day free, calls fail past it on Free; `llama-3.3-70b-instruct-fp8-fast` 26,668 / 204,805 neurons per million input / output tokens, `llama-3.1-8b-instruct-fp8-fast` 4,119 / 34,868, `bge-small-en-v1.5` 1,841 | **Checked 2026-12-28** by fetching developers.cloudflare.com (Workers limits modified 2026-12-22, D1 limits 2026-12-23, D1 pricing 2026-10-30, Workers AI pricing 2026-12-23). Only the D1 queries-per-invocation limit changed, upwards; designs keep to 50 |
| PBKDF2 iterations in Workers | 100,000 max (workerd issue #1346, 2023) | Unverified for 2026 production; relevant only to the rejected password option |

### 9.2 Assumed load

| | Baseline (A) | Heavy (B) |
|---|---|---|
| Users | 1 | 3 (all subscribed to the same feeds: worst case for per-user writes) |
| Feeds | 250 | 300 |
| Refresh interval | 5 min set; about 12.5 min effective (dispatcher full, TID-090) | 5 min set; 15 min effective (dispatcher full, TID-090) |
| New articles / day | 400 | 800 |
| Fetches returning changed content (parse needed) | 15% | 15% |
| Fetches failing | 5% | 5% |
| Articles marked read individually / user / day | 300 | 300 |
| Articles marked read in bulk / user / day | 1,000 | 1,000 |
| API calls / user / day | 2,500 | 2,500 |
| Unread backlog per user | 1,000 | 1,000 |

### 9.3 Requests per day

| Source | A | B |
|---|---|---|
| Dispatcher cron (1/min) + maintenance (1/h) | 1,464 | 1,464 |
| Refresh invocations (one per fetch: the dispatcher's ceiling of 20 × 1,440, since TID-090; A was 24,000 and B 28,800 at 15 minutes) | 28,800 | 28,800 |
| SPA API calls | 2,500 | 7,500 |
| Static assets | 0 (no Worker) | 0 |
| **Total** | **≈ 32,800 (33%)** (28% at 15 minutes) | **≈ 37,800 (38%)** (unchanged) |

**TID-067** adds the `Recommender` invocations (§7.7): the embed step runs at most once a minute and only when entries are queued, the profile step once an hour. Typically about 100 + 24 a day (0.1%), at most 1,440 + 24 (1.5%).

**TID-077** adds one `Recommender` invocation an hour (`tagPending`, minute 41), plus one a minute only while a backlog is flagged (import day, an outage of the model): about 24 a day (0.02%), at most 1,440. The embed step is unchanged.

**TID-087 (ADR 0025)** doubles refresh invocations (production: 960 to 1,920 a day for 20 feeds) and adds about 92 prompt tag runs a day; embed, group and image runs rise by about 120 to 180 because arrivals spread over more minutes. Production goes from 3,000 to 3,600 measured to about 4,600 to 5,000 a day (5%). No new Cron Trigger (still 2 of 5). B now uses a full dispatcher (300 feeds × 96 = 28,800 = its capacity).

**TID-090 (ADR 0027)** triples refresh invocations for a feed list under capacity. Production (19 active feeds, estimate): about 5,100 to 8,700 a day (9%). Embed, group and image runs may rise a little as arrivals spread over more minutes. A is now above the dispatcher's capacity, so A and B both sit at its ceiling. No new Cron Trigger.

**TID-071** adds the `ImageEnricher` invocations (§7.8): at most one a minute and only while the queue has a row, about 50 to 150 a day typically (0.1%), at most 1,440 (1.4%).

**TID-086** adds one `Recommender.groupEntries` invocation per chunk of 8 newly embedded entries, only after an embed run that stored something: about 100 to 130 a day (0.13%). The embed step's 3,000-entry daily cap bounds it at about 1,800 (1.8%); an OPML import day adds about 300 once.

Ceiling: one dispatcher leasing a full batch every minute is 1,440 × (1 + 20) = **30,240 requests/day** for refresh alone (≈ 37,800 with heavy API use, 38%). Each additional dispatcher cron can add up to 30,240 more, so four full dispatchers (≈ 121,000) would exceed the quota. Extra crons need an ADR (ADR 0004).

### 9.4 D1 rows written per day

| Source | Rows per event | A | B |
|---|---|---|---|
| Dispatcher lease (1 per fetch; `next_fetch_at` not indexed, so no index write; capped at 28,800 a day by the dispatcher, TID-090) | 1 | 28,800 | 28,800 |
| Refresh state write (changed content or error; none on unchanged 304; changed fetches rise about 1.25× from 30 to 15 minutes, TID-087, and by a few percent more in A, TID-090) | 1 | 3,000 | 4,800 |
| New `entries` (row + unique + `entries_published` + `entries_url_key` + `entries_headline_key`; the key rows only for linked entries, TID-061) | 5 | 2,000 | 4,000 |
| New `user_entries` per subscriber (row + 4 indexes + `ue_entry`; `ue_read_old` only when it starts read, TID-021). A story the user already has from another feed is not linked (TID-061): 0 rows, no saving counted below | 6 | 2,400 | 14,400 |
| Individual mark read (row + 2 partial-index removals + `ue_read_old` insert) | 4 | 1,200 | 3,600 |
| Bulk mark read (same, 4) | 4 | 4,000 | 12,000 |
| Cleanup (user_entries delete ×6 incl. `ue_entry` and `ue_read_old`, entry purge ×3 incl. index move, tombstone delete ×5 incl. the two key indexes since TID-061) | – | 5,800 | 19,600 |
| Engagement signals (TID-066, ADR 0018): one row per signal, 1 row written for a first open, 1 for a later click, 0 for a repeat; since TID-067 each write also moves its `engagement_user_last` index row, so 2 (see the TID-067 paragraph below). Assumed 60 opens and 15 clicks per user per day, and the same number of rows deleted 180 days later | 1 | 150 | 450 |
| Sessions, settings, auth | – | 50 | 150 |
| Email sign-in (TID-053): ≈ 10 rows per sign-in, ≤ 10 emails/day cap; abuse bounded at 100 requests/hour ≈ 7,200 rows/day worst case (ADR 0016) | ≈ 10 | 10 to 100 | 10 to 100 |
| **Total** | | **≈ 47,000 (47%)** (42% at 15 minutes) | **≈ 86,000 (86%)** (unchanged) |

**TID-066 (ADR 0018) adds about 150 rows a day in A (0.15%) and 450 in B (0.45%)**, and the totals above are not restated (they are inside rounding). The 1 row per signal is measured in `apps/worker/test/engagement.test.ts` (`meta.rows_written`: 1, then 0 for a repeat). The 15 clicks a day are the same row as their open, so the real figure is lower. The 75 and 225 assumed signals are an estimate to be checked against real use in TID-047.

**TID-067 (ADR 0018) adds about 1,850 rows a day in A (1.8%) and 3,850 in B (3.9%)**, one-time 7,500 for an OPML import of 250 feeds (7.5%). Per new linked unread entry: 1 row for the `embed_queue` insert (in the refresh batch), 1 for the `entry_embeddings` insert and 1 for the queue delete (embed step), and 1 when the embedding is deleted at purge: **4 rows**, at 400 and 800 entries a day (1,600 and 3,200). Entries are embedded once however many users link them, and an entry linked only as already read is not embedded. The rest: 4 rows a run for the two `rate_limits` counters (about 16 runs a day, 64), 1 row an hour per user for the profile (24, 72), and per signal 1 more row for the `engagement_user_last` index plus at most 1 to copy the embedding onto it (A 150, B 450). The embed step stops at 3,000 entries a day, which caps this at about 12,000 rows. Measured in `apps/worker/test/refresh-feed.test.ts` (+1 per linked entry), `test/recommended.test.ts` (embed run: 2 per entry + 4) and `test/engagement.test.ts` (2 per signal). Below the 10% line, so no owner decision is needed for writes.

**TID-077 (ADR 0021) adds about 450 rows a day in A (0.45%) and 850 in B (0.85%)**, plus about 400 once for the first tagging of the entries already stored (no backfill queue). Per tagged entry: **1 row**, the `UPDATE entries SET topics` (the column is not indexed, so no index row; measured in `apps/worker/test/topic-tagging.test.ts`: a 20-entry run writes 20 rows, plus 2 for the `ai:tag` counter the first time it is written that day and 1 afterwards). The counter costs about 30 to 45 rows a day. A fallback-only run writes the 20 and nothing else; refreshing the 28 topic vectors writes 28 + 4 (the embed counters), once per topic-list version. `ai:tagmore` flips are 2 rows each and rare. Nothing at purge: the value goes with the row. Why a packed column and not an `entry_topics` table: a table costs about 4.4 rows per article (2.2 tags, inserted and later deleted) and about 8.8 with the index a filter needs, so 1,800 to 3,500 a day in A instead of 400 (ADR 0021 section 5). Why no tag queue (and no flag on `embed_queue`): a queue costs 2 more rows per article, so the step finds its work by reading instead (§9.5). **Import day:** about 2,500 linked entries, but the work list covers the newest 1,000 IDs, so about +1,000 rows (not 2,500) and the day's peak in A stays near **92%** at most. Still the tightest day, and still bounded by the 250 first fetches a day (§9.8).

**TID-079 (ADR 0023) adds about 750 rows a day in A (0.75%) and 4,500 in B (4.5%) in steady state, at most about 20,000 (20%) on a day of heavy rule editing, and about 5,000 to 10,000 once for the migration's index rebuild.** Assumed: 160 new articles a day in feeds under a topic rule (held, then released: +5 rows each when shown, +3 when hidden) and 24 hidden by keyword at link time (no extra rows: a hidden link writes the same 6 rows as a visible one). Rule changes write 5 rows per unread and 2 per read article whose visibility changes; first setup of the owner's two use cases is about 4,000. They are capped per user at `HIDE_DAILY_WRITES` (10,000) for creates and edits; deletes are never refused, so cap plus undo is the 20% worst case. Per-event figures: ADR 0023 §6, measured in TID-079 AC14. Not on an import day.

**TID-071 (ADR 0019) adds about 700 rows a day in A (0.7%) and 1,300 in B (1.3%); at most 2,300 (2.3%)**, one-time 900 for the migration's backfill. Per new unread entry with a link and no feed image: 1 row for the `image_queue` insert (in the refresh batch), 1 for the `entries.image_url` UPDATE (`image_url` is not indexed, so no index row) and 1 for the queue delete: **3 rows**, 2 when the page gives no image or fails, 2 when the entry is skipped unfetched (read or too old). The daily counter costs 2 rows a run (measured, table plus index) at 12 pages a run. Assumed: half of new entries have no feed image (the owner's four feeds are all of them), so 200 and 400 entries a day. Why a queue and not a `image_tried_at` column: a column needs a partial index to find work, which costs the same 3 rows (insert, index removal, update) and writes into the big `entries` table; the queue is a small table that stays near empty. Ceiling: the 600-page cap bounds fetches, so 600 × 3 + 200 × 2 + 100 counter rows = 2,300 in B. Measured in `apps/worker/test/image-enrich.test.ts` (rows per run) and `test/refresh-feed.test.ts` (+1 per linked entry).

**TID-061 (ADR 0017) adds +1,600 rows a day in A (5.7%) and +3,200 in B (4.3%)**: two key-index rows when an entry is inserted and two when it is deleted, at 400 and 800 new entries a day. That is under the 10% target. The rows a hidden duplicate does not write (6 per subscriber) are not subtracted. An OPML import adds 20 rows per feed (10 linked entries × 2), 5,000 for 250 feeds, one time.

**TID-080 (ADR 0022) adds about 900 to 2,400 rows a day in A (0.9% to 2.4%) and 1,800 to 5,000 in B (1.8% to 5.0%)**, plus a one-time backfill in the migration of about 1 row per held entry (4,000 today, at most about 16,500 at the ceiling: Q21). Per linked entry: 1 metered row to index it and 1 to remove it at purge (measured locally, `docs/testing/search-2026-11-30/`). The local meter doesn't count FTS5's shadow-table writes. Counted physically, they come to 3.2 rows per entry indexed in refresh-sized commits and 2.5 per entry removed, so the range runs from the metered figure up to that physical bound until TID-080 AC13 measures production. The search read cap's counter adds 1 to 2 rows a request (60 to 120 a day in A). Trigram was rejected partly on writes (5.7 and 5.7).

**TID-086 (ADR 0024) adds about 360 rows a day in A (0.4%) and 720 in B (0.7%)**, at most about 1,200 in A if every entry were grouped. Labels are on the shared `entries` row, so the figure does not grow with users. Per entry labelled (a joined entry, or a match that becomes a story's root): **2 rows**, the `UPDATE entries SET story_id` and the `entries_story` index row; an entry left alone writes nothing; deleting a labelled entry later removes its index row (1). Assumed: 20% of new embedded entries join a story (80 a day) in about 40 new stories a day, so (80 + 40) × 2 = 240 now and about 120 at deletion. The refresh, the embed step and the tag step write nothing more. The migration writes nothing (no backfill). An OPML import day adds up to about 1,500 once. **Measured in TID-086 AC16: 2 rows per entry labelled (16 rows for a chunk of 8 labelled); the migration writes only its 2 schema rows.**

**TID-087 (ADR 0025) adds about 12,850 rows a day in A (+13 points: leases +12,000, state writes +450, tag marker and counter about +400) and about 8,000 in B (+8 points), and about 1,700 in production (20 feeds, peak about 15%).** The migration writes 1 row per feed once (21). Tag rows per article are unchanged (1). Changed fetches: 2026-12-09 had 250 fetches that found new items out of about 960; modelled per feed with Poisson arrivals, 15-minute checks find new items in about 310, plus up to 192 more full parses from the 4 feeds without validators. **Import day:** with the steady state at 42%, 250 first fetches (about 229 rows each) would take a modelled A import day to about 100%, so `IMPORT_FIRST_FETCH_DAILY_CAP` drops to **200** (about 89%). B at 86% is past the 70% monitoring line: B is three users, and the lever is TID-029 (adaptive intervals).

**TID-090 (ADR 0027).** Production (19 active feeds, about 315 new articles a day; estimate): leases +3,600 and about 1,000 to 2,000 for extra changed fetches, so about **17,000 to 18,000 rows a day (18%)**. A: +4,800 leases and about 150 state writes (47%). B: no change. **Import day in A:** about 47,000 steady plus 200 first fetches × 229 is about **93%** (89% at 15 minutes). `IMPORT_FIRST_FETCH_DAILY_CAP` stays 200; lowering it to 150 is the lever if A ever becomes real.

**Why `feeds.next_fetch_at` has no index.** An index would add one write per lease (+28,800/day in A, +29% of the write quota). Without it the dispatcher scans the feeds table each minute: 250 rows × 1,440 = 360,000 reads/day (7% of the read quota), whatever the interval. Writes are the scarcer resource, so we scan. Revisit above ~1,000 feeds.

### 9.5 D1 rows read per day

| Source | A | B |
|---|---|---|
| Dispatcher scan (feeds × 1,440) | 360,000 | 432,000 |
| Refresh feed-row check (1 per fetch: parked or not) | 28,800 | 28,800 |
| Refresh dedup and subscriber lookups (**≈ 121 per changed fetch, measured in TID-012**: D1 counts every key in the `IN` list plus every hit; about 2,400 / 3,700 changed fetches, TID-090; 2,250 / 3,700 at 15 minutes) | 290,000 | 448,000 |
| Cross-feed duplicate probes (TID-061: ≈ 4 per new entry and subscriber, measured; 400 × 1 and 800 × 3) | 1,600 | 9,600 |
| Unread counts (200 calls × 1,000 unread rows per user) | 200,000 | 600,000 |
| List pages (150 × ~150 rows) + folder pages (50 × ~3,000 rows) per user (folder ceiling and worst case 12,100 rows/page: ADR 0008) | 172,500 | 517,500 |
| Session lookups, misc | 5,000 | 15,000 |
| Engagement (TID-066): per signal one join of `user_entries` and `entries` (about 3 rows read) plus 1 for a repeat or a 404 check; the daily retention sweep scans the whole table (≤ 75 signals × 180 days ≈ 13,500 rows in A, ≈ 40,500 in B, a heavier reader proportionally more) | 14,000 | 42,000 |
| Cleanup (TID-021: hourly window scan ≈ 1,000 × 24, dead-feed probe ≈ 250 × 24, ≈ 11 per released row) | 35,000 | 60,000 |
| **Total** | **≈ 1,096,000 (22%)** (21% at 15 minutes) | **≈ 2,113,000 (42%)** (unchanged) |

**TID-090 (ADR 0027).** Production (estimate): +about 4,000 feed-row checks and +60,000 to 100,000 dedup reads on changed fetches, so about **1,150,000 a day (23%)**. Not in that figure: each extra group run reads about 1,064 rows, so reads rise further if arrivals spread over many more minutes (bounded by one run per new article, about 315 a day). A: +about 23,000. B: no change.

**TID-071 (ADR 0019) adds about 4 reads per new entry in the refresh (the `image_queue` insert's probe, measured) and, per image step run, about 60 queue rows + 60 entries + their unread check ≈ 190 reads.** Runs happen only while the queue is non-empty, typically a few dozen a day (under 10,000 reads), at most 1,440 a day (≈ 270,000, 5.4%, only if the queue never empties). The idle check is 1 read a minute (1,440).

**TID-077 and TID-078 (ADR 0021) add about 100,000 to 150,000 reads a day in A (2% to 3%) and 250,000 to 300,000 in B (5% to 6%).** The parts:

- **The tag step's work list** (TID-077): **corrected 2026-12-10 (ADR 0025): production measures 5,004 rows read for the work list and 5,002 for the upgrade list per hourly sweep, about 10,000 a run and 240,000 a day (4.8%), not the 1,000 to 3,000 estimated below.** It is one primary-key range over the newest 5,000 entry IDs an hour (amendment 5), reading each entry row (1 read) and, for an untagged one, its `user_entries` rows to check it is unread (about 2 more). Measured (`topic-tagging.test.ts`, 500 entries, all untagged and read, the worst case): 1,503 rows read, 3 per entry. So **about 1,000 a run when the range is tagged, at most 3,000**: 24,000 to 72,000 a day. When nothing is waiting a run writes nothing. This replaces a per-minute gate probe of up to 20 rows.
- **The backlog flag:** one read a minute, 1,440 a day.
- **Fallback runs:** the 28 topic vectors and the entries' embeddings, a few hundred rows, only in runs that need it.
- **Topic list pages** (TID-078): at most about 2,000 rows each (1,000 index rows and their entries, plus the page). Assumed 30 a day per user: 60,000 in A, 180,000 in B.
- **Mark all as read with a topic** (TID-078): about 2 × unread, so 2,000. Assumed 5 a day per user: 10,000 in A, 30,000 in B.
- **Per-topic unread counts** (TID-078 amendment, `GET /api/counts/topics`): at most about 2,000 rows a call (1,000 unread index rows and their entries; measured at the bound in `topic-counts.test.ts`, fewer with fewer unread). Asked only while the chip row is wanted, on the counts' cadence. Assumed 60 a day per user: 120,000 in A (+2.4%), 360,000 in B (+7.2%), no writes. If it matters, `TOPIC_SCAN_LIMIT` is one constant, and the call can be dropped from the 5-minute poll.

**TID-087 (ADR 0025) adds about 80,000 reads a day in A (+1.6%), about 75,000 in B, and about 110,000 in production (peak about 11%).** The parts: the feed-row check (1 per fetch: +960 in production, +12,000 in A), dedup on changed fetches (121 each: about +30,000 in production, +54,000 in A), the group step (one 1,064-row candidate read per embed run; arrivals spread over about 310 minutes a day instead of 250 in production: +64,000; in A arrivals already fall in most minutes), the tag gate (about 4 to 10 rows a minute: about +12,000) and prompt runs (about 12 + 4 per entry: about +3,000). The dispatcher scan does not change. The hourly sweep's reads (about 240,000 a day, above) do not change either; running it every 3 hours is the lever if reads ever matter (about −160,000).

**TID-080 and TID-081 (ADR 0022) add about 160,000 reads a day in A (3.2%) and about 480,000 in B (9.6%), and a global cap holds search at 400,000 (8%)**:

- **Matches:** a request reads about **3 rows per entry matching in the whole index** (the index row, the `user_entries` key probe and the sorter's row) plus 4 per returned row. ADR 0022 had measured about 1 per match; the build's own measure (`apps/worker/test/search.test.ts`, 4,000 entries) is 3: 16 rows for a word with 4 matches, 4,050 for 1,333 matches, 1 for no match, the same in All and in a folder. A typical search (a name or topic word, a few hundred to a thousand matches) reads about 1,500 to 3,500. Assumed: 40 requests a day at about 3,000 rows. The worst case is now about 3 × the index: about 45,000 rows at 15,000 entries, so the cap below is reached after about 9 such searches (it was about 27), and after about 130 typical ones.
- **Related:** 2,000 rows a request (the newest 1,000 embedded entries in scope and their vectors). Assumed: 20 a day.
- **Link-time duplicate guard:** 1 read per indexed entry (400 a day in A).
- **The cap:** `SEARCH_DAILY_READS` (400,000) answers `429` past it (§8.9). In B, three heavy searchers would reach it, which is intended. Rejected: a `LIKE` scan reads 2 rows per scoped entry for a miss (30,000 in All at 15,000 entries).

Ordinary list pages and `topics` on entries add nothing: the column is in the row already read. If topic pages turn out heavier than assumed, `TOPIC_SCAN_LIMIT` is one constant.

**TID-079 (ADR 0023) adds about 50,000 reads a day in A (1%) and about 170,000 in B (3.4%)**, about 100,000 on a day of rule setup. Unread counts, unread lists, per-topic counts and Recommended add **nothing** (the unread partial indexes leave hidden rows out). The parts: the link-time rule probe (about 1 row per rule per linked row: 4,000 at 10 rules), the tag-time re-evaluation (about 5,000), the held release (under 1,000), folder pages with Unread only off (+ the folder's hidden rows, about 17,500), Show hidden and its count (up to about 2,000 each, about 20,000), and rule saves and previews (a few thousand rows each). Rejected: filtering at list time, which needs no writes but adds about 465,000 reads a day in A (9.3%) and 1.4 million in B (28%), mostly from unread counts losing their covering index (ADR 0023, option a).

**TID-086 (ADR 0024) adds about 150,000 reads a day in A (3%), at most about 285,000 (5.7%) if every list page is a grouped Recommended page, and about 335,000 to 665,000 in B (6.7% to 13.3%).** The parts:

- **The group step:** one candidate read per invocation, 500 embeddings and their entries plus the chunk, about 1,010 rows. About 100 to 130 invocations a day in A: **100,000 to 130,000 (2% to 2.6%)**; about 200 in B. An OPML import day adds about 316,000 (6.3%) once.
- **Grouped newest-first pages:** the scan reads up to `2 × limit + 1` rows with their `entries` rows, and the member lookup about 3 rows per member: about +220 a page. At 150 All and 50 folder pages a day: about +45,000 (0.9%) in A, +135,000 in B.
- **Grouped Recommended pages:** `story_id` for the 500 ranked candidates plus the members, about +720 a page: from 0 (owner reads newest first) to about +110,000 (2.2%) in A if every page is Recommended, +330,000 in B.
- **Nothing else:** unread counts, per-topic counts, search, mark all as read, Show hidden and the refresh read what they read today.

The first quota this feature would move is rows read, through the group step's candidate read. Levers, each one constant (ADR 0024): run the step every 15 minutes instead of after every embed run (about a third fewer reads on busy days, cards up to 15 minutes later), halve `STORY_CANDIDATES`, or don't group Recommended pages. B's worst case is above the 10% line (three users who always read in Recommended); the owner is one user.

**TID-067 (ADR 0018) adds about 200,000 reads a day in A (+3.9%) and about 590,000 in B (+11.8%, the worst case: three users who always read in Recommended)**, so B is above the 10% line and is raised with the owner (the owner is one user: A). Where it comes from: the biggest item is the **recommended list**, which reads 500 candidates and their embeddings to rank them: **1,202 rows for a 50-item page** (measured, `apps/worker/test/recommend-cpu.test.ts`), against about 150 for a newest-first page. At 150 pages a day that is +157,500 (A) and +472,500 (B) over the newest-first figure above. Then the hourly profile: 500 signals × 3 rows × 24 = 36,000 a user a day (108,000 in B). Then the refresh queue insert (+4 reads per new linked entry, measured: 1,600 and 3,200), the embed step (about 2 per entry plus one idle probe a minute, 2,400 and 4,000). Mitigation if it matters: the candidate cap is one constant (`CANDIDATE_LIMIT`, 500) and halving it halves the biggest item; ADR 0018 lists a precomputed-score alternative that was not chosen because its writes are scarcer than these reads.

Updated 2026-11-17 from TID-012's measurements (ADR 0013). A 304 or an identical body reads 1 row and writes none.

### 9.6 Storage

Average stored article ≈ 6 KB (content cap = 102,400 UTF-16 code units: ≈ 100 KB for Latin text, ≈ 300 KB worst case of UTF-8 for CJK text, well under D1's 2 MB row limit; it affects only the tail, not the average; many feeds are summary-only at 1–2 KB; full-content feeds are 10–30 KB; content capped at 100 KB). A: 400 × 6 KB × 30 days ≈ 72 MB content + ~20% indexes + 180 days of tombstones (≈ 7 MB) ≈ **95 MB (19% of 500 MB)**. A full-content-heavy mix at 25 KB average ≈ 360 MB (72%). B with 800/day at 6 KB ≈ 180 MB (36%). Mitigations: 100 KB content cap, 30-day content retention, hourly cleanup, daily size log, warning in Settings above 70% (M2).

**TID-067 storage.** An embedding is 388 bytes, stored as 520 base64 characters in a `WITHOUT ROWID` row: about 0.55 KB with its key. They are deleted with the entry's content (about 33 days), so A holds about 13,000 (7 MB, 1.4%) and B about 26,000 (14 MB, 2.8%). Each signal keeps its own copy (so the profile survives the purge) for 180 days: 75 signals a day is 13,500 rows, 7 MB (A), up to 21 MB (B). `user_profiles` is 2 KB a user. Together about 14 MB (2.8%) in A and 35 MB (7%) in B.

**TID-080 storage.** `entry_search` (contentless `unicode61`): 208 to 237 bytes per indexed entry measured, so about 1 MB today, 3.3 MB at the 15,000-entry ceiling (0.7%) and about 6 MB in B (1.2%). Trigram would have been 1.1 KB per entry, and a prefix index or a stored copy of the text about 2.5 times.

**TID-086 storage.** `story_id` is free when NULL and 1 to 4 bytes when set; each labelled entry also has an `entries_story` index row of about 20 bytes. Labels live as long as the entry and its tombstone (about 210 days): about 25,000 rows, **about 0.5 MB (0.1%)** in A, about 1 MB in B.

**TID-077 storage.** `entries.topics` is about 9 bytes per entry (13,000 to 26,000 live entries plus tombstones: under 1 MB). `topic_vectors` is 28 × about 0.55 KB = 15 KB. Negligible.

### 9.7 CPU per invocation

| Invocation | Expected work | Target |
|---|---|---|
| API request | Hono routing, 1 session lookup, 1–3 queries, JSON of ≤ 50 items | p95 ≤ 5 ms |
| WebAuthn verify | CBOR decode + ECDSA verify (native), library loaded lazily | **Measured 2026-11-16 (TID-003): warm p99 3 ms, cold up to 10 ms** (median 5). Mitigation trigger in ADR 0002. |
| Dispatcher | 1 query + 20 RPC calls (I/O wait isn't CPU) | p95 ≤ 3 ms (spike: 1-3 ms) |
| Refresh, 304/unchanged | header handling, native hash | p95 ≤ 2 ms |
| Refresh, changed, feed ≤ 1 MiB (≤ 50 items parsed) | body read + hash, streaming parse with early stop, dedup, 2–3 queries | **Zero `exceededCpu`, p95 ≤ 8 ms** (whole invocation); parse alone p95 ≤ 6 ms (spike: 4.4–6.9). p99 ≈ 10–13 and cold ≈ 13–23 recorded, not gated. Proven in TID-012. |
| Refresh, feed > 1 MiB | rejected as `too_large` while streaming, never parsed | p95 ≤ 2 ms |
| Maintenance | ≤ 10 bounded statements | p95 ≤ 3 ms |
| Recommended list page (TID-067) | session + profile lookup, one query for 501 candidates with embeddings, scoring and sort in the Worker, one page lookup | Measured in workerd (`apps/worker/test/recommend-cpu.test.ts`, timer resolution 1 ms): **scoring and sorting 500 candidates about 1 ms; 1,000 about 2 ms median, 4 to 8 ms worst of 15**; parsing the 1,000 rows from D1 as text under 1 ms (as BLOB integer arrays 4 ms, which is why embeddings are text). The cap is 500 so a worst-case tail still leaves room for the rest of the request. Whole call locally about 4 ms including the simulator's I/O |
| Embed step (TID-067) | encode 25 vectors (normalise, quantise, base64) + 3 statements; the AI call is I/O | 25 vectors encode in under 1 ms (own `Recommender` invocation) |
| Image step (TID-071) | per run: 3 D1 calls, up to 12 page fetches (I/O), decode and scan up to 128 KB each, one batch | Measured in workerd (`apps/worker/test/image-cpu.test.ts`, 1 ms timer): **one 128 KB page about 0 to 1 ms (max 2); twelve pages about 4 ms median, 6 ms max**, under the 10 ms Free limit; subrequests at most 12 × 3 (page plus 2 redirects) + 4 = 40, under 50. Own `ImageEnricher` invocation |
| Tag step (TID-077) | per run: one range query, up to 10 prompts (about 6 KB each) and parses of about 20 short lines, per batch one fallback read and one write batch, and on fallback 20 × 28 cosines of 384 dimensions (about 215,000 multiply-adds); the model call is I/O (up to 30 s wall, not CPU) | Measured in workerd (`topic-tagging.test.ts`, 40 runs per sample): **prompt, parse, decoding 48 vectors and 20 × 28 cosines for one 20-entry batch, about 0.75 ms median (max 0.82)**, under the 2 ms target; own `Recommender` invocation; at most about 37 subrequests in a full run (10 model calls, 1 embed for stale topic vectors, about 26 D1 calls), under 50 |
| Topic list page (TID-078) | as a newest-first page; the scan and topic match run in D1, not in the Worker | p95 ≤ 5 ms, as any API request |
| Search, Matches (TID-080) | session, the cap counter, one FTS query run in D1 (not Worker CPU), JSON of up to 50 items, the expression builder | p95 ≤ 5 ms, as any API request |
| Search, Related (TID-081) | as above plus one AI call (I/O) and scoring the newest 1,000 vectors in scope | Measured in workerd (`docs/testing/search-2026-11-30/`): **1,000 vectors scored and sorted in 2 ms median, 4 max**. The whole scope at 15,000 would take 32 ms median, which is why Related is capped at 1,000 |
| Profile step (TID-067) | 500 signals: decode about 1 ms + weighted mean about 2 ms, own invocation | ≈ 3 ms |
| Hide rule routes (TID-079) | session, a strict body, the cap counter, 2 to 4 statements whose evaluation runs in D1 (not Worker CPU) | p95 ≤ 5 ms, as any API request (measured, TID-079 AC14) |
| Group step (TID-086) | per call: one candidate read (up to 508 vectors), decode, up to 8 × 500 dot products of 384 dimensions (about 1.5 million multiply-adds), one write statement; no AI call | Estimated 3 to 5 ms from the Related measurement; **measured in workerd (TID-086 AC17): p95 2.9 ms, median 2.2 ms for decoding 508 vectors and 2,963 cosines of a full chunk**, so the p95 ≤ 5 ms target is met and `GROUP_CHUNK` stays 8. Own `Recommender` invocation. If over, `GROUP_CHUNK` drops |
| Grouped list page (TID-086) | as a list page, plus placing at most 101 scanned rows and their members in the Worker | under 1 ms extra; p95 ≤ 5 ms as any API request |
| `hiddenBy` on a hidden list or search page (TID-079) | up to 100 rules against 50 titles and summaries in the Worker | under 1 ms |

All rows: the gate is **zero `exceededCpu`** plus the p95 shown; p99 is recorded for information. The spikes showed a GC/JIT tail of ≈ 10–13 ms even on tiny workloads, so a p99 ≤ 8 ms target can't be met by capping work (ADR 0006).

### 9.8 Headline: first limit we'll hit

1. **First limit overall: 10 ms CPU per invocation, on large or verbose feeds.** It's per invocation, not daily, so a few big feeds will fail individually long before any daily quota is stressed. Mitigations, in order: per-feed fan-out (one feed per invocation); conditional GET and body-hash skip (most fetches never parse); streaming parse that stops after 50 items and ignores unused elements; 1 MiB body cap; recording `cpu_limit` and backing off so a pathological feed costs one failed invocation per backoff period; showing the error in Manage. TID-002 measured it (2026-11-16): typical feeds parse at p95 4.4–6.9 ms with a GC/JIT tail at p99 of 10–13 ms and cold first parses of 13–23 ms. These finished `ok` because enforcement tolerates infrequent overruns. If Cloudflare enforced 10 ms strictly, roughly 1–2% of changed-feed refreshes would fail and retry after backoff. TID-012 re-measures the full refresh.
2. **First daily quota: D1 rows written.** 47% at baseline since TID-090's 5-minute refresh (42% at 15 minutes), 86% in the heavy multi-user case (unchanged by TID-090; TID-061 added 4 to 6 points). Production (19 active feeds) is about 18% (estimate). **As feeds grow, the first limit is dispatcher capacity: 100 active feeds at 5 minutes** (300 at 15; §7.1); past it feeds are fetched late, not dropped (TID-090, ADR 0027). Scenarios A and B are already past it. Mitigations: no index on `next_fetch_at`; no write on unchanged fetches; first-fetch cap of 10 items per new subscription; adaptive refresh intervals for quiet feeds (M2; halves lease writes for typical feed mixes); denormalisation only where it saves reads without adding writes. **An OPML import of 250 feeds costs about 57,250 extra writes** (52,250 plus 5,000 for TID-061's key-index rows on the 10 linked entries per feed) (corrected 2026-11-17, DEF-015): a first fetch stores up to 50 entries so that items 11-50 don't arrive as unread later, and links 10 (50 × 3 + 10 × 5 + 1 = 201 rows), plus about 8 rows for the feed, subscription and lease: about 209 per feed. Import day in scenario A peaks near **82%**. To keep larger files from exhausting the quota, imports schedule at most **250 first fetches per UTC day** and defer the rest to the next day (TID-016, ADR 0013). A feed with churning GUIDs is bounded at 200 new entries a day (≈ 1,600 rows, §6.3).
3. **Requests/day** (callee invocations count, verified 2026-11-16): 33% at baseline, 38% heavy since TID-090; capped at ≈ 38% per dispatcher cron. Production about 9% (estimate). Only adding dispatcher crons could exhaust it (§9.3).
4. **Workers AI neurons** (TID-067 and TID-077): about 35% a day since TID-087's prompt tagging (about 3,450 tag + 30 embed at about 470 articles a day; at most about 5,100 tag on a steady 800-article day; ADR 0025); before it about 20% a day typically (measured 2026-11-26 in Cloudflare's analytics: embeddings 30 to 60 neurons a day, tagging about 2,000), at most 95% by our two caps (embed 1,500 + tag 8,000, ADR 0021 amendment 5). The two caps together stay under the free 10,000, so a call never fails for lack of allowance; past the tag cap, tags come from the embedding fallback. On the Free plan, going past 10,000 is not charged: calls fail with a 429 until 00:00 UTC.
Hide rules (TID-079, ADR 0023) move no headline in steady state (writes up about 0.75 points, reads about 1 point in A). The first limit they would hit is their own daily write cap (10% per user) on a day of heavy rule editing; with an import day on top that could pass the write quota, so the runbook says not to rework filters on an import day.

Measured at build (TID-079, ADR 0023 Amendment 1): a link writes 6 rows whether the row is visible, hidden or held; a release writes 3; an apply writes 3 rows per hidden or shown article (2 for showing a read one); a rule save over 1,000 unread and 1,000 read rows with 10 rules reads 43,009 and writes 6,000; migration 0015 over 5,000 `user_entries` rows writes 7,503 and reads 22,748 (once; deploy early in the UTC day). A folder page with Unread only off reads 2 extra rows per hidden row. Repeated saves are bounded by the 30-a-day saves cap and no-op saves are skipped (ADR 0023 Amendment 1b).
Story grouping (TID-086, ADR 0024) moves no headline in A: reads up about 3 points (at most about 6), writes up about 0.4, no neurons. The first limit it would hit is rows read, through its own candidate read; the levers are in §9.5. Its CPU risk is the group invocation (§9.7).
Developing stories and Breaking News (TID-089, ADR 0026; measured figures in its amendment 1) move no headline: writes up about 0.75 points, reads up about 2.3 (mostly deciding the breaking set on first pages), neurons under 1% (one heading per story, about 70 a day; ADR 0026 amendment 2) under a 500 cap (embed 1,500 + tag 8,000 + heading 500 = exactly the free 10,000). The first limit it would hit is **CPU in the group invocation**, which now runs both rules (target p95 7 ms); the lever is `GROUP_CHUNK` 8 to 4.
Search (TID-080, TID-081, ADR 0022) moves no headline: writes up 0.9 to 2.4 points, reads up about 3 points under a hard search cap of 8%, neurons about 1 a day. The first limit search would hit is its own read cap.
5. Everything else is at or under 40% in both scenarios (D1 reads are 20% / 40% after TID-012's measurements). KV and Queues are unused.

**Monitoring:** the maintenance job logs daily counts; the deployment guide, `docs/DEPLOYMENT.md` (TID-021), documents where to see D1 and Workers usage in the dashboard. If writes exceed 70% on 3 days in a week, the PM opens an ADR (options: longer interval, adaptive scheduling, Workers Paid at $5/month: Q6).

### 9.9 Measured in production (TID-047, 2026-11-28)

From Cloudflare's GraphQL analytics (`workersInvocationsAdaptive`, `d1AnalyticsAdaptiveGroups`, `d1StorageAdaptiveGroups`, `aiInferenceAdaptiveGroups`) for 2026-11-21 to 2026-11-28 (the 28th is a part day). One user, the owner's real feeds imported, about 20 feeds active.

| Measure | Daily range | Peak, share of free limit | Estimate (§9.3 to §9.6, A) |
|---|---|---|---|
| Worker requests | 3,018 to 3,587 | **3.6%** | 16% |
| `exceededCpu` outcomes | 0 every day | **0%** of invocations | under 1% |
| Other failures | 0 to 12 `clientDisconnected`; 3 `scriptThrewException` on the 24th | under 0.4% | – |
| CPU per invocation (successful) | p50 2.5 to 3.4 ms, p99 31 to 49 ms, p99.9 40 to 79 ms | – | design target 10 ms |
| D1 rows read | 139,000 to 451,000 | **9.0%** | 20% |
| D1 rows written | 5,700 to 12,900 | **12.9%** | 30% |
| D1 storage | 4.7 MB to 11.8 MB, about +1.1 MB a day | **2.4%** of 500 MB | – |
| Workers AI neurons | 43 to 62 a day before tagging; 9,047 on the 26th, 7,905 on the 27th (the catch-up) | **90%** on the 26th | 20% typical, 95% ceiling |

**Reading it**

- **Every budget is under 70% except Workers AI on the two catch-up days.** That is by design: the tag cap (8,000) and embed cap (1,500) let a backlog clear quickly, and the 26th also carried about 1,000 neurons of one-off accuracy tests run outside the Worker. Once the backlog is gone, tagging should cost about 2,000 a day (20%). Going over 10,000 on the Free plan is not charged; calls fail until 00:00 UTC and tagging falls back to embeddings. No action needed, but re-check after a week of steady state.
- **CPU: no kills, but the p99 is well above 10 ms.** Enforcement stays soft (§9.1): nothing was stopped with `exceededCpu` in 8 days. The tail matches TID-002's cold first parses and is the same risk as R1. No TID-039 needed (the trigger is 1% `exceededCpu`).
- **Storage** grows by about 1.1 MB a day while the backlog and embeddings fill in. Retention (TID-021) purges after 30 days, so it should flatten near 35 to 40 MB, under 10%.
- **Not measured here:** TID-024 AC6 (auth CPU on 10 cold sign-ins) needs the owner to sign in; Cloudflare's analytics don't split CPU by route. AC7 (gzip size cap in real workerd) needs a hosted test fixture. Both stay open on TID-047.

---

## 10. Security model

### 10.1 Authentication choice

Options evaluated (full record in ADR 0002):

| Option | For | Against | Verdict |
|---|---|---|---|
| **Passkeys (WebAuthn)** + recovery codes | Phishing-resistant; no shared secret stored; verification is native ECDSA (cheap CPU); synced passkeys work across iPhone/Android/desktop; no email dependency | Needs a recovery path; RP ID ties credentials to the hostname | **Chosen** |
| Cloudflare Access (Zero Trust, free < 50 users) | Zero auth code; strong | SPA `fetch` calls get redirected to Access login on expiry (opaque CORS failures); installed-PWA flows are awkward; config lives outside the repo; harder to test locally and in E2E | Rejected (user may override: Q3) |
| Email + password | Familiar | Workers caps PBKDF2 at 100,000 iterations (below OWASP's 600,000) and that cost alone likely exceeds the 10 ms CPU budget; Argon2/bcrypt in WASM are slower still; needs reset-by-email | Rejected |
| Magic links | No password; works on a computer with no phone or password safe | Needs email sending; slow on a phone (switch apps); mailbox access = Tidings access | Rejected as the primary method; **added as a secondary method** for the owner's work computer via the free `send_email` binding (ADR 0016, 2026-11-17) |

Parameters: `rpID = RP_ID` (the production hostname), expected origin `APP_ORIGIN`; `residentKey: 'required'`, `userVerification: 'required'`, `attestationType: 'none'`; algorithms ES256 (−7), EdDSA (−8), RS256 (−257). Challenges are single-use, stored in `webauthn_challenges`, bound to a `__Host-tid_chal` cookie (HttpOnly, Secure, SameSite=Strict, Max-Age 300) and deleted on verify. The signature counter is stored and checked when non-zero.

**Bootstrap:** `SETUP_TOKEN` (≥ 32 random characters, set with `wrangler secret put`) is required for setup and compared in constant time. Setup endpoints return `setup_unavailable` once a user exists (checked first, so the secret can be removed after setup). Before then, a missing or shorter token returns `500 config_error` and is logged; it never accepts any token (ADR 0011). `setup/options` generates the new user's ID as the WebAuthn user handle and keeps it in the challenge row; it deletes expired setup challenges and refuses with `429 rate_limited` when 5 unexpired ones exist.

**Recovery codes:** 10 codes, each 80 random bits rendered as `XXXX-XXXX-XXXX-XXXX` (Crockford base32). Stored as SHA-256 of the normalised code. Normalisation: trim, remove spaces and dashes, upper-case, then map the Crockford confusables `O→0`, `I→1`, `L→1` (ADR 0010). A fast hash is acceptable because the codes are high-entropy random values, not user-chosen passwords; this avoids needing a KDF in a 10 ms budget. Single use.

**Email sign-in links (ADR 0016):** 32-byte random token (256 bits), base64url, stored only as SHA-256 in `magic_links`. Expires in 15 minutes, single use (atomic conditional `UPDATE`), and at most one live link per user. The link is `APP_ORIGIN/login/email#token=…`. The token sits in the fragment, so a GET (including corporate mail scanners) never sends it to the server or consumes it. The landing page strips the fragment and consumes the token only on a POST from the "Sign in" button. The request endpoint answers `202 {}` whatever the address, and it sends after the response so the timing doesn't reveal a match. Recipient: the `MAGIC_LINK_EMAIL` secret only. Sent with one `fetch` to Resend's API (`Authorization: Bearer RESEND_API_KEY`, a Workers secret; plain text, fixed subject, one link). Resend sees the owner's address and the link. The sending domain `tidings.mcn.am` is verified in Resend with DNS records under that subdomain only; nothing is added to the `mcn.am` apex (Google Workspace MX), and Cloudflare Email Routing is not used.

**Break-glass:** if the owner loses every passkey and code, they run a documented `wrangler d1 execute` command (`docs/DEPLOYMENT.md`) that deletes their passkeys; setup is then *not* re-opened (a user exists), so the runbook instead inserts a one-time recovery code hash generated locally. Documented in `docs/DEPLOYMENT.md` (TID-024 AC2). The sign-in screens don't link to it (ADR 0010).

### 10.2 Sessions

- Token: 32 random bytes, base64url, in cookie `__Host-tid_session`; `HttpOnly; Secure; SameSite=Lax; Path=/`; `Max-Age` = sliding expiry. DB stores only `SHA-256(token)`.
- Sliding: `expires_at = now + 30 d`, refreshed only when fewer than 23 days remain (≈ 1 write per session per week). Absolute cap 180 days.
- New session on every sign-in (no fixation). Logout deletes the row. Removing a passkey doesn't end sessions; "sign out everywhere" does.
- Step-up: regenerating recovery codes requires `authenticated_at` within 15 minutes (FR-AU-7). Other actions don't in MVP.
- Email sessions (`auth_method = 'email'`) can't add or remove passkeys or regenerate recovery codes (`403 reauth_required`; the UI offers a passkey sign-in). Otherwise they behave like passkey sessions (ADR 0016).

### 10.3 CSRF

The SPA and API share one origin, so no CORS headers are sent at all (cross-origin reads are blocked by default). For every mutating request, including the Public auth routes (setup, login, recover), the Worker requires **both**:
1. `Origin` header equal to `APP_ORIGIN` (if `Origin` is absent, `Sec-Fetch-Site: same-origin` is accepted instead; if both are absent, reject), and
2. `Content-Type: application/json` (forces a CORS preflight for any cross-site attempt, which we never approve). This applies to bodyless requests too: a `DELETE` with no body must still send it, and the SPA's API client always does (ADR 0012).

Plus `SameSite=Lax` on the session cookie. Failing requests get `403 csrf_failed`.

### 10.4 Security headers

- SPA (via `apps/web/public/_headers` on `/*`):
  - `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: data:; media-src https:; font-src 'self'; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests`
  - `Referrer-Policy: no-referrer` (feed image hosts don't learn what you're reading)
  - `X-Content-Type-Options: nosniff`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Cross-Origin-Opener-Policy: same-origin`
  - `Strict-Transport-Security: max-age=31536000` (custom domain only)
- The flash-free theme script is an external file (`/theme-init.js`, loaded blocking in `<head>`) so no `'unsafe-inline'` is needed. If Tailwind/React need inline styles, the engineer raises it with the PM rather than loosening CSP.
- The recovery-codes "Download .txt" uses a `Blob` and `<a download>`. CSP fetch directives don't govern it, so no CSP change is needed. If a browser blocks it, use Copy only on that browser, never a weaker CSP (ADR 0010).
- API responses (set in Worker middleware, since `_headers` doesn't apply to them): `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: same-origin`.

### 10.5 Untrusted feed content (XSS)

- Feed titles, authors and summaries are rendered as **text** (React escaping). Never as HTML. A summary or title can legitimately contain `<script>` as text after decoding, and it must show as those characters.
- `content_html` is stored raw and sanitised **only in the browser**, in one module (`apps/web/src/lib/sanitize.ts`) using DOMPurify, then inserted with `dangerouslySetInnerHTML` in exactly one component (`ArticleContent`). An ESLint `no-restricted-syntax` rule bans `dangerouslySetInnerHTML` everywhere else.
- DOMPurify config: allowlist of text/structure/media tags (`p, br, a, strong, em, b, i, u, s, blockquote, q, cite, code, pre, kbd, ul, ol, li, dl, dt, dd, h1–h6, hr, img, picture, source, figure, figcaption, table, thead, tbody, tfoot, tr, th, td, caption, sup, sub, small, abbr, time, mark, del, ins, details, summary, video, audio`); forbid `style`, `class`, `id`, all `on*` attributes, `iframe`, `form`, `input`, `svg`, `math`, `object`, `embed`; only `http:`, `https:`, `mailto:` URLs (relative URLs are resolved against the entry URL first). Hook: every `<a>` gets `target="_blank" rel="noopener noreferrer nofollow"`; every `<img>` gets `loading="lazy" decoding="async" referrerpolicy="no-referrer"`; `<video>`/`<audio>` get `controls` and `preload="none"`. Iframes are replaced by a link "Open embedded content".
- Entry `url` and `image_url` are accepted only if `http(s)`; anything else is stored as NULL, so a `javascript:` link can't reach an `href`.
- TID-071: the preview image of an article page is attacker-controlled text. The page is read as bytes, cut at 128 KB and scanned by a bounded tag scanner (never parsed as a DOM, never executed); the value is decoded, resolved, validated as a public http(s) URL (§7.8) and stored as `image_url`, which the SPA renders only as `<img src>` with `referrerpolicy="no-referrer"` and lazy loading.
- CSP (§10.4) is the second line of defence: even a sanitiser bypass can't run inline or third-party script.

### 10.6 SSRF protection (`safeFetch`)

All server-side fetches of user-supplied URLs (subscribe, discovery, refresh, redirects) go through `safeFetch`:

1. Scheme must be `http` or `https`; port must be default or 80/443/8080/8443.
2. Reject credentials in URL (`user:pass@`).
3. Reject hosts that are: `localhost`, single-label names, `*.local`, `*.localhost`, `*.internal`, `*.home.arpa`, the reserved and private-use names `*.test`, `*.invalid`, `*.example`, `*.lan`, `*.localdomain`, `*.home`, `*.corp`, `*.intranet`, `*.private` (TID-036), the app's own hostname, and IP literals (v4, v6, decimal/octal/hex forms after `new URL()` normalisation) in loopback, private (10/8, 172.16/12, 192.168/16), CGNAT (100.64/10), link-local (169.254/16, fe80::/10), unique-local (fc00::/7), multicast, `0.0.0.0/8`, `::`, `::1`, IPv4-mapped IPv6 of any of these, cloud metadata (`169.254.169.254`, `fd00:ec2::254`), and **every range in the IANA IPv4 and IPv6 Special-Purpose Address Registries that isn't globally reachable**, including all of `2001::/23` and `3fff::/20` (TID-036). 6to4 and NAT64 addresses are judged by their embedded IPv4 address.
4. `redirect: 'manual'`; follow at most 3 redirects, re-applying 1–3 to each `Location`. Never forward cookies or auth headers.
5. 10 s total timeout (`AbortSignal.timeout`), 1 MiB body cap on decoded bytes (`MAX_BODY_BYTES`; stream and abort; §7.3 step 4). The image step (§7.8) uses the same function with a 6 s timeout, 2 redirects, `Accept: text/html`, and `truncate`, which reads the first 128 KB of decoded bytes and cancels the stream instead of failing with `too_large`.
6. Only `GET`. No user-controlled headers.
7. `safeFetch` covers server-side fetches only. The `ALLOW_FETCH_HOSTS` guard runs on `/api/*`, on `scheduled`, and on the `FeedRefresher` and `ImageEnricher` entrypoints, which are every code path that can fetch. Static assets are served without the Worker (`run_worker_first` is `/api/*` only) and never fetch, so they don't need the guard (confirmed 2026-11-17).
8. **No oracle.** `safeFetch` returns raw status, headers, body and `err.message` to its callers. Those are for the refresher and discovery only. Users see only the error code and the fixed plain-language message (FR-FH-1). Subscribe, refresh-now and Manage responses never include upstream bodies, headers, `statusText`, redirect targets or exception text (TID-012 AC15, TID-013 AC10, TID-015 AC5).

Residual risk: DNS names that resolve to private addresses (rebinding). Workers run on Cloudflare's edge with no access to a private network of ours, which limits impact; we accept this for MVP and record it in risks (R5). Tests: the tester's SSRF suite (`127.0.0.1`, `[::1]`, `169.254.169.254`, `0x7f000001`, `2130706433`, `localhost.`, redirects to these).

For automated tests only, an `ALLOW_FETCH_HOSTS` var can allow the local fixture server. If that var is **present** (even empty, from TID-036) and `APP_ORIGIN` is not exactly `http://localhost[:port]` with no path, query or fragment, the Worker refuses: every `/api/*` request returns `500 config_error`, the error is logged, and `scheduled` and the `FeedRefresher` and `ImageEnricher` entrypoints return without fetching. So it can't be enabled in production by accident. Unit tests cover the guard.

### 10.7 Rate limiting

- **Auth routes** (setup, login, recover): D1 fixed-window counter in `rate_limits` keyed by route family and `CF-Connecting-IP`, plus a global counter for setup and recover (§8.3). Authoritative. A slot is claimed on arrival and handed back on success, so the limits count failures. The exception is `login/options`, which is never refunded: each call uses a slot, and a successful `login/verify` refunds only its own slot. They are two counters (`login:options:ip:…` and `login:verify:ip:…`, 10 each per 10 minutes) so that ten full sign-ins fit in a window. This bounds the challenge rows one IP can create (ADR 0011). The global setup limit can be used to lock setup for up to an hour before the owner exists. That's accepted (risk R12), and the runbook covers clearing it.
- **Email sign-in** (ADR 0016): `email/request` 5 / 10 min per IP and 100 / hour global, never refunded; emails sent 10 / UTC day global, claimed only when the address matches, and when it's full the endpoint still returns `202` without sending. `email/verify` 10 / 10 min per IP and 30 / hour global, refunded on success. Every slot is claimed before the address comparison or token lookup.
- **Authenticated API:** 600 requests/minute per user via the Workers Rate Limiting binding `API_RL` (verified on Free 2026-11-16; approximate, so it is a backstop only), keyed by user ID, returning `429 rate_limited`. Built in TID-008.
- **Manual feed refresh:** once per 5 minutes per feed per user (checked against `feeds.last_attempt_at`).

### 10.8 Per-user isolation

- Every function in `apps/worker/src/db` that touches user data takes `userId` as its first parameter and includes `user_id = ?` in SQL; IDs from the URL are always resolved *with* the user ID (`WHERE id = ? AND user_id = ?`). Cross-user access returns 404.
- `entries` are only reachable by joining through `user_entries` (or, for new subscriptions, through `subscriptions`).
- The tester's isolation suite creates two users directly in D1 and calls every route as user B against user A's IDs.
- Hide rules (TID-079, ADR 0023): rules and `user_entries.hidden` are per user. Every evaluation joins a row to its own user's rules (`r.user_id = ue.user_id`), every apply is scoped to the caller, and the shared `entries` row is never changed, so one user's rules can't hide anything from another.
- Story grouping (TID-086, ADR 0024): `entries.story_id` is shared like `entries`, describes only article text, and is never returned by the API. A grouped list reads a story's members only through the caller's own `user_entries` rows, in the caller's view, visible and unread, so another user's feeds, rules or read state can never add, remove or reveal a panel.
- Search (TID-080, ADR 0022): `entry_search` is shared like `entries` and is only ever joined through the caller's `user_entries`. Its `bm25` statistics are corpus-wide, so another user's articles can shift the ranking slightly but can never appear, be counted or be named. This is accepted.

### 10.9 Other

- Parameterised SQL only (lint rule bans template literals in `prepare()`).
- Never log cookies, tokens, setup token, recovery codes, WebAuthn payloads, email sign-in tokens or links, email addresses, or **search queries or their embeddings** (TID-080, TID-081). Search uses `POST` so the query is never in a URL (§8.9). Recent searches live only in the browser's `localStorage` and are cleared on sign-out.
- `npm audit --audit-level=high` runs in CI.

---

## 11. Frontend structure

### 11.1 Routes

| Path | Screen |
|---|---|
| `/setup` | First-run setup (only when `setupRequired`) |
| `/login`, `/recover` | Sign in; recovery code |
| `/login/email` | Email sign-in landing page: reads `#token=`, shows a "Sign in" button that POSTs (TID-053) |
| `/` | Redirect to the last list route viewed on this device (`localStorage['tidings.lastList']`, one of the three list patterns below), falling back to `/all` if none is stored, it's malformed, or the folder/feed no longer exists |
| `/all`, `/folders/:folderId`, `/feeds/:subscriptionId` | Article lists |
| `/all/a/:entryId`, `/folders/:folderId/a/:entryId`, `/feeds/:subscriptionId/a/:entryId` | Article view, keeping list context for next/previous and back |
| `/all/d/:eventId`, `/folders/:folderId/d/:eventId` (and `…/a/:entryId` under each) | A developing story above its list, and an article opened from it (TID-089) |
| `/all/search`, `/folders/:folderId/search`, `/feeds/:subscriptionId/search` | Search layer above its list (TID-080). `?q=` the query (the path never changes, so Back returns to the list it was opened from; a stale `?scope=all` from before TID-082 is ignored), `?topic=` a topic carried from All articles, `?state=` the list's own |
| `/all/search/a/:entryId`, `/folders/:folderId/search/a/:entryId`, `/feeds/:subscriptionId/search/a/:entryId` | An article opened from a search result (keeps `q` and `topic`); Previous and Next walk the results |
| `/manage` | Subscriptions and folders (with health) |
| `/manage/add` | Add a feed |
| `/manage/import` | OPML import and progress |
| `/settings` | Theme, reading, account, data |
| `/settings/topics` | Topics: choose and order the chips on All articles (TID-078) |
| `/settings/filters` | Filters: every hide rule, grouped by scope, with add, edit and delete (TID-079) |

List routes accept `?hidden=1` (TID-079): the list shows the view's hidden articles (Show hidden, FR-HR-5). It is kept on the article routes opened from it, so Back returns to it.

Unauthenticated users are redirected to `/login` (or `/setup`). The UX engineer owns layout, gestures and copy in `docs/ux/`.

"Default view" (FR-AU-3, after sign-in) means the same target as `/`. After first-run setup the user lands on `/all`.

**Navigation rules (ratified 2026-11-16, details in `docs/ux/FLOWS.md`):**

- **Header Back on an article:** one history entry back if the app has history, otherwise the list in the article's own route (`/all`, `/folders/:id` or `/feeds/:id`). Next/previous inside an article use `replace`, so history stays `[list, article]`.
- **Header Back on Add a feed and Import:** one history entry back if the app has history, otherwise `/manage`.
- **Drawer:** pushes one history entry while open, so system Back closes it. No edge-swipe to open (it collides with iOS Safari's back gesture). No swipe-to-close in MVP (TID-035, Later).
- **Header:** sticky, never hides on scroll in MVP.
- **Bottom bar:** in normal page flow, `position: sticky; bottom: 0` (not fixed).
- **No split view** at any width in MVP. Lists and the article are separate screens; ≥ 1024 px adds only the sidebar.
- **Header titles while loading:** folder, feed and article routes show a skeleton in the header until the name loads, never the word "Folder" or "Feed". Those words are used only as the `document.title` fallback while loading. Auth titles: "Set up Tidings", "Sign in", "Use a recovery code".

### 11.2 Theme

`<html data-theme="light|dark">` and `<html data-text-size="s|m|l">` are set before first paint by `/theme-init.js`. Text size comes from `localStorage['tidings.textSize']` (default `m`). Theme comes from `localStorage['tidings.theme']` (default `system` → `matchMedia('(prefers-color-scheme: dark)')`), and updated live on system change while the setting is `system`. Tailwind's dark variant keys on `[data-theme=dark]`. `<meta name="theme-color">` is set by the script to the resolved theme's header surface colour.

Typography (ratified 2026-11-16): UI and titles are sans; the article body is serif (system serif stacks only, no web fonts). No favicons in MVP (TID-030, M2).

### 11.3 Query keys and caching

Device-local keys (UI hints only, never auth signals, no tokens or user data; ADR 0012): `localStorage['tidings.hasSession']` is `'1'` from sign-in until Sign out and decides whether a `401` shows the "Your session ended" banner. The persisted query cache (TID-023) uses the IndexedDB database **`tidings-cache`**, version 1; Sign out deletes it by that name.

`['session']`, `['me']`, `['folders']`, `['subscriptions']`, `['counts']`, `['counts', 'topics']` (TID-078 amendment, same cadence; refetched with `['counts']`), `['entries', view, id, state, sort, topic, hidden, group]` (infinite; `topic` is `null` when no chip is chosen, TID-078; `sort` was added by TID-067; `hidden` is `true` for Show hidden, TID-079; `group` is `true` when `group=stories` was sent, TID-086, so a cached ungrouped page is never shown as grouped or the reverse; "Mark story read" updates the lead and its members in every cached list), `['hideRules']` (TID-079; invalidates `['entries']` and `['counts']` after a rule change, a feed move or a folder delete), `['counts', 'hidden', view, id]` (TID-079; fetched when the Filters panel opens, not polled), `['topics']` (`staleTime` 24 h), `['entry', id]`. `staleTime`: 30 s for entries and counts, 5 min for folders and subscriptions. Mark-read mutations update the `entry` cache, every cached list containing the entry, and `counts` optimistically.

---

## 12. Non-functional requirements

| ID | Requirement | Target | How it's measured |
|---|---|---|---|
| NFR-1 | Cached start | With a populated cache, the article list for the last view renders within **1.0 s** of navigation start, offline or online | Playwright on Chromium with Moto G Power emulation (4× CPU throttle, Slow 4G), median of 5 runs |
| NFR-2 | Cold start | LCP ≤ **2.5 s**, INP ≤ 200 ms, CLS ≤ 0.1 on the article list | Lighthouse mobile preset in CI against a seeded preview, median of 3 |
| NFR-3 | Bundle size | Initial JS ≤ **170 KB** gzipped; CSS ≤ 30 KB gzipped | Build-time size check in CI |
| NFR-4 | API latency | p95 server time ≤ **200 ms** for `GET /api/entries` and `GET /api/counts` at baseline data size | Integration test timing on seeded local D1; Workers analytics in production |
| NFR-5 | Optimistic UI | Read-state change visible ≤ **100 ms** after tap | Playwright |
| NFR-6 | Worker CPU | Zero `exceededCpu` outcomes in deployed benchmarks and p95 within the §9.7 target for every handler; p99 recorded, not gated. In production, `exceededCpu` < 1% of refresh invocations and zero on API routes | Cloudflare GraphQL Analytics / `wrangler tail` (never `performance.now()`); weekly check |
| NFR-7 | Query cost | All/Feed views: rows_read ≤ (limit + 1) × 2 + T, where T = rows in the view sharing the cursor's `published_at` (0 on page 1; ≥ 1 on later pages). Folder view: rows_read ≤ M + 3 × (limit + 1) + S + 20 (M = matching rows in the folder at or below the cursor, S = subscriptions in the folder; keys-then-join query, ADR 0008 amendment 2026-11-17). Counts read ≤ unread rows + subscriptions. Since TID-079, with Unread only off a page may also read the hidden rows it passes over (All, feed) or the folder's hidden rows (folder, H); unread lists and counts are unchanged. Grouped unread pages (TID-086): rows_read ≤ 2 × (2 × limit + 1) + T + 3 × (story members of the stories scanned) for All, the folder bound plus the same terms for a folder, and the Recommended figure + 500 + 3 × members. ADR 0008, ADR 0023, ADR 0024 | Integration tests assert D1 `meta.rows_read` |
| NFR-8 | Freshness | ≥ 95% of `ok` feeds have `last_attempt_at` within 35 min | Maintenance log |
| NFR-9 | Accessibility | WCAG 2.2 AA; **zero serious/critical** axe-core violations on every screen in both themes; tap targets ≥ 44 × 44 px; full keyboard use on desktop; respects `prefers-reduced-motion` and text zoom to 200% without horizontal scroll at 375 px | Playwright + `@axe-core/playwright`; UX review |
| NFR-10 | Dark mode | Every screen in light and dark; follows system by default; no flash of the wrong theme on load | E2E screenshot pairs; FOUC test checks `data-theme` before first paint |
| NFR-11 | Mobile first | All screens designed and tested at **375 × 812** first, then 768 and 1280 widths | Playwright projects |
| NFR-12 | Browser support | iOS/iPadOS Safari 17+, Chrome/Edge 120+ (Android and desktop), Firefox 121+, Samsung Internet 24+. Passkeys required (no fallback auth) | Playwright WebKit, Chromium, Firefox; manual check on a real iPhone before M1 sign-off |
| NFR-13 | Privacy | No third-party scripts, analytics or fonts; `Referrer-Policy: no-referrer` | CSP + review |
| NFR-14 | Cost | $0/month at baseline load | Cloudflare billing |

---

## 13. Test strategy (outline; the tester owns `docs/testing/TEST_STRATEGY.md`)

| Layer | Tool | Covers |
|---|---|---|
| Unit | Vitest (Node) | `feed-parser` against a fixture corpus (RSS 2.0, RSS 1.0/RDF, Atom, malformed, CDATA, entities, huge, no dates, duplicate GUIDs, hostile HTML), URL canonicalisation, dedup keys, SSRF guard, backoff maths, cursor encoding, OPML mapping, sanitiser config (XSS payload corpus run through DOMPurify in jsdom), and design tokens (TID-037: the shipped `--c-*` tokens equal `docs/ux/DESIGN_SYSTEM.md`, and every pair in `docs/ux/check-contrast.mjs` meets WCAG 2.2 AA in both themes; `lint-tests/design-tokens.test.ts`, part of `npm test` and so of CI). |
| Integration (Worker) | Vitest + `@cloudflare/vitest-pool-workers` (workerd, local D1 with migrations applied) | Every API route: happy path, validation, unauthenticated, CSRF, cross-user isolation; dispatcher lease and fan-out with injected `fetch`; conditional GET; backoff; retention; `meta.rows_read`/`rows_written` budgets for key queries. |
| Component | Vitest + Testing Library + jsdom | Hooks and components with mock API (optimistic updates, rollback). |
| E2E | Playwright: projects `mobile-light`, `mobile-dark` (375 × 812), `desktop-light`, `desktop-dark` (1280 × 800); Chromium virtual WebAuthn authenticator via CDP | Golden paths: setup → import OPML → read → mark all read; sign-in; recovery; add feed; folders; theme; axe checks per screen. Feeds served from a local fixture server (allowed via `ALLOW_FETCH_HOSTS` in test only). |
| Deployed budget checks | Manual/scripted in spikes and before M1 sign-off | Real CPU per invocation on the Free plan (local workerd does not enforce CPU limits, and `performance.now()` doesn't advance during execution in Workers, so CPU must be read from Cloudflare's metrics/logs). |

No test touches the real network. Clocks are injected.

---

## 14. Local development, CI and deployment

### 14.1 Local

- Prereqs: Node 22 LTS+, npm 10+. `npm install` at the root.
- `npm run dev`: runs `wrangler dev --infer-origin-from-routes=false` (Worker, local D1, cron testable via `/cdn-cgi/local/scheduled`) on :8787 and `vite` on :5173 with `/api` proxied to :8787. The flag keeps the browser's real `Origin`, so the CSRF check (§10.3) runs locally as in production (ADR 0012). The E2E server uses it too.
- Long local E2E runs on macOS: `npm run test:e2e:full` wraps the run in `caffeinate -ims`, because a Mac that sleeps mid-run fails whichever test is in flight (DEF-019, TID-038).
- `npm run db:migrate:local` applies migrations; `npm run db:seed:local` loads sample folders, feeds and entries for a seed user. To sign in locally, run first-run setup against the local DB with the `SETUP_TOKEN` from `.dev.vars` (passkeys work on `localhost`). There is **no** auth bypass, in any environment.
- `.dev.vars` (gitignored) holds `SETUP_TOKEN` and dev flags.

### 14.2 CI (GitHub Actions, `.github/workflows/ci.yml`)

On every push and PR: `npm ci` → `npm run typecheck` → `npm run lint` → `npm test` (unit + integration) → `npm run build` (+ bundle size check) → `npm run test:e2e` (Playwright, 4 projects) → `npm audit --audit-level=high`. Artifacts: Playwright report on failure.

### 14.3 Deploy

On push to `main` after CI passes: `wrangler d1 migrations apply tidings --remote` then `wrangler deploy` (builds `apps/web` first). Secrets in GitHub: `CLOUDFLARE_API_TOKEN` (scoped to Workers + D1 edit for the one account), `CLOUDFLARE_ACCOUNT_ID`. Runtime secret `SETUP_TOKEN` set once with `wrangler secret put`. Migrations must be backward compatible with the previous Worker version (add columns, then use them in a later deploy).

---

## 15. Risks

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R1 | Feed parsing exceeds 10 ms CPU for typical feeds, not just large ones | Medium (p99 already ≈ 10–13 ms; tolerated today) | Medium | Measured in TID-002: p95 within budget, tail tolerated. htmlparser2 with early stop at 50; 1 MiB body cap; `cpu_limit` backoff; TID-012 gate; ladder in ADR 0006 (25 items, 50 KB content, Q6). If Cloudflare enforces 10 ms strictly, ≈ 1–2% of changed refreshes fail and retry. |
| R2 | `ctx.exports`/service-binding callees share the caller's CPU or subrequest budget | Retired 2026-11-16 | – | TID-003 verified isolation. Remaining cost: callees count as requests (§9.3). |
| R3 | D1 write quota exhausted (e.g. multiple users, aggressive intervals, import day) | Low (A) / Medium (B) | High (DB read-only until 00:00 UTC) | Budget in §9; no unchanged-fetch writes; first-fetch cap; import first fetches capped at 250 per UTC day (TID-016); GUID churn guard and 200 new entries per feed per day (TID-046); adaptive intervals (M2); daily usage log. |
| R4 | Some origins block Cloudflare Worker fetches (bot protection, `CF-Worker` header, 403/429) | Medium | Medium | Clear error in Manage; honest User-Agent; backoff. No proxying in MVP. |
| R5 | DNS-rebinding SSRF (hostname resolving to a private IP) | Low | Low–Medium | Workers have no private-network access; host/IP guards; documented residual risk. |
| R6 | Passkey lock-out (lost device, changed domain) | Low | High | Recovery codes; multiple passkeys; break-glass runbook; decide the domain before setup (Q2). |
| R7 | D1 storage grows past 500 MB with full-content feeds | Low | Medium | 100 KB cap, 30-day content retention, tombstones only, daily size log, Settings warning (M2). |
| R8 | Free-plan limits change | Low | Medium | Limits table dated; re-check each milestone; ADR if they change. |
| R9 | `@simplewebauthn/server` cold start / CPU too heavy for 10 ms | Low | Low | Measured in TID-003: warm p99 3 ms, cold ≤ 10 ms. Lazy import; trigger in ADR 0002 moves verify behind `ctx.exports`, then a lighter ES256/EdDSA verifier. |
| R10 | Malformed or hostile feeds (billion-laughs entity expansion, huge attributes) | Medium | Low | htmlparser2 doesn't expand custom DTD entities; body cap; item cap; fuzz fixtures. |
| R11 | Oldest-first feeds with more than 50 items never show new items (we parse the first 50 in document order) | Low | Low | Accepted for MVP (ADR 0006). Possible later fix: detect ascending dates and parse the tail instead. |
| R12 | Before the owner exists, 30 failed setup attempts an hour from any IPs lock setup for everyone (griefing) | Low | Low | Exposed only between deploy and setup; the lock lasts ≤ 1 h; the runbook clears `rate_limits` (TID-024 AC8). Accepted (ADR 0011). |
| R14 | Workers AI retires or reprices the tagging model, or its quality drifts | Low | Low | The cap is enforced from each response's `usage`, so a price rise only means more fallback tags. A failed call falls back to the embedding top-1. The gold-set test (`docs/testing/topic-tagging-2026-11-26/`) is rerun before any model change (ADR 0021). |
| R15 | Story grouping puts different events on the same topic in one card (small embedding models group by topic), so the owner misses a story behind a panel | Medium | Medium | Cross-feed matches only; a best-match threshold plus a mean-similarity guard against chaining; at most 10 articles a story; stories never merge. Thresholds are set from a labelled calibration run on the owner's data (pair precision ≥ 95%, story precision ≥ 90%) before merge, with a stop rule. Opening a panel marks only that article read. Follow-up if needed: LLM confirmation of joins (ADR 0024). |
| R13 | Someone who gets into the owner's mailbox can sign in by email link | Low | Medium | Accepted for a personal reader (ADR 0016). Email sessions can't change passkeys or recovery codes; every link is an email the owner sees; 15-min single-use links; kill switch: `wrangler secret delete MAGIC_LINK_EMAIL`. |

---

## 16. Decisions on open questions

The user accepted every recommended default on 2026-11-16 and chose the hostname `tidings.mcn.am`.

| # | Question | Decision |
|---|---|---|
| Q1 | Single user, or will others use your deployment? | **Single owner in MVP**; invite-only multi-user in M3. Data model already supports it. |
| Q2 | Which hostname? Passkeys are bound to it, so changing it later means re-registering passkeys. | **`tidings.mcn.am`** (user, 2026-11-16; the zone is already on Cloudflare). |
| Q3 | Auth: passkeys in the app, or Cloudflare Access in front of it? | **Passkeys + recovery codes** (ADR 0002). |
| Q4 | Retention: how long to keep articles? | **Read: 30 days. Unread: 90 days. Starred (M2): forever.** |
| Q5 | Refresh interval? | **5 minutes** for every feed, up to 100 active feeds (owner approval 2026-12-28, TID-090, ADR 0027; was 15, and 30 before 2026-12-10). Adaptive per-feed intervals in M2 (TID-029, range 5 min to 4 h). |
| Q6 | If spikes show the Free plan can't parse your feeds within 10 ms CPU, would you pay **$5/month for Workers Paid**? | **Stay free and degrade** (skip or cap oversized feeds, show them as "too large") unless more than 5% of your feeds are affected; then ask again with numbers. |
| Q7 | Migrate Inoreader starred/saved items? (Not in OPML.) | **No.** Export them from Inoreader for safekeeping; Tidings starts fresh. |
| Q8 | Where is the repo hosted? CI assumes GitHub Actions. | **GitHub `mcnamee/tidings` + GitHub Actions.** |
| Q9 | Article images load directly from publishers' servers (they see your IP, not what you read, thanks to `no-referrer`). Proxy them instead? | **Load directly.** Proxying would cost a Worker request per image and blow the request budget. |
| Q10 | Inoreader lets a feed sit in several folders. OK to allow only one folder per feed in MVP? | **Yes, one folder**; on import the first folder wins. Multi-folder (tags) in M3. |
| Q11 | First fetch of a new feed: OK to bring in the 10 newest items, with items older than 7 days pre-marked read? | **Yes.** |
| Q12 | TID-039 deployed CPU gate before production? | **Deferred** (user, 2026-11-17). Production deploys without it; CPU and budgets are checked against real use in TID-047 (R2). TID-039 runs only if that check shows trouble (ADR 0014). |
| Q16 | Reverse "Won't do: AI features" for a recommended sort built from my own engagement signals? | **Yes, for this one feature** (owner, 2026-11-19, ADR 0018). Stage 1 (TID-066) records signals; stage 2 (TID-067) adds the sort. Other AI features (summaries, translation, chat) stay Won't do. |
| Q17 | Tag articles by topic with Workers AI, and filter All articles by topic chips? | **Yes** (owner, 2026-11-26, ADR 0021). Model `@cf/meta/llama-3.3-70b-instruct-fp8-fast` in batches (93% of first tags right in the accuracy test), at about 15% to 25% of the daily free neurons with a cap in code. Past the cap, or when the call fails, the embedding top-1 is used. A fixed system list of 28 topics (the test's 27 plus UK politics). A Topics setting chooses and orders the chips. Hide rules by topic or keyword (TID-079) were deferred: "don't do the hidden articles filter yet"; un-deferred by the owner on 2026-12-09 (ADR 0023). TID-077, TID-078. |
| Q15 | Email sign-in for the work computer (no phone or password safe there)? | **Yes, as an extra method** (owner's request, 2026-11-17). Passkeys stay primary; recovery codes stay. Sent from `signin@tidings.mcn.am` through Resend's free tier (owner's decision 2026-11-17, replacing the `send_email` binding: Workers Free would have needed Email Routing on the apex, replacing Google Workspace MX). DNS records go on subdomains of `tidings.mcn.am` only. The recipient is the `MAGIC_LINK_EMAIL` secret and the key is the `RESEND_API_KEY` secret, both kept out of the repo. TID-053, ADR 0016. |
| Q21 | Search (TID-080): index every article currently held, in one go in the migration (about 4,000 rows written today, at most about 16,500 at the 30-day ceiling, once). | **Yes** (owner, 2026-11-30). The backfill is in `0014_search.sql`. Deploy early in the UTC day. |
| Q22 | Search (TID-081): a "Related" section below the keyword matches, found by meaning with the embeddings. | **Yes** (owner, 2026-11-30), as a later story (TID-081). TID-080 draws no Related section and leaves a seam for it (§8.9). |
| Q23 | Search: cap the rows search may read at 400,000 a day (8% of the free allowance). | **Yes** (owner, 2026-11-30). One constant, `SEARCH_DAILY_READS` in `packages/shared/src/index.ts`. At the measured 3 rows per matching entry the cap is about 130 typical searches or about 9 that match almost everything. |
| Q28 | Article sheet (TID-088): the sheet scrolls inside itself, so iOS's status-bar tap to scroll to the top no longer works on an article. | **Accepted** (owner, 2026-12-13): the status-bar tap is lost inside the sheet. If it is missed, a follow-up can scroll to the top on a tap of the title pill. |
| Q29 | Article sheet (TID-088): scale the list back like iOS when the sheet rises? | **No, dim only** (owner, 2026-12-13). A contained follow-up if the owner wants it after seeing it on the phone (`docs/ux/screens/article-sheet.md` section 2). |
| Q30 | Article sheet (TID-088): keep the installed app's swipe-right-back on the article beside the new swipe down? | **No, removed on mobile** (owner, 2026-12-13): swipe down replaces it, with the X and Escape. It can return later as an edge-only swipe without touching this design. |
| Q31 | Article sheet (TID-088), after the owner's iPhone test: title pill, Open original button and the dimming scrim. | **Owner decisions 2026-12-14:** no title pill; the top-right button is Share (`navigator.share` with the article's own URL, copy-and-toast fallback) instead of Open original, below 1024 px only; no scrim, so the list is not dimmed, and a faint upward shadow on the sheet's top edge separates them. Supersedes the "dim" in Q29. |

### 16.1 Open questions (pending the user)

| # | Question | Recommended default (work proceeds on it unless you say otherwise) |
|---|---|---|
| Q13 | The folder view reads more D1 rows than NFR-7 promised (DEF-050). It is far inside the free quota either way (worst measured about 300 rows per page; fixed by TID-049, measured 244 to 300 rows per page on the seed folders, ADR 0008 amendment; 50 pages a day is about 15,000 of the 5,000,000 daily rows). Options: (a) rewrite the query and restate the bound, no migration; (b) add a denormalised folder index, a migration and extra writes on every new article; (c) keep today's query and raise the ceiling. | **(a)**, as TID-049 in R2. It does not block the MVP release (ADR 0015). |
| Q14 | Approve the first production deploy (TID-024) to `tidings.mcn.am`, and do the one-time setup it needs: create the production D1 database, set `SETUP_TOKEN` with `wrangler secret`, add the custom domain route, and give CI a deploy token. | **Approve** when you are ready to set it up; nothing deploys until you say so. |
| Q19 | Which topics show as chips before you choose any in Settings? | **None.** There is no chip row until you pick topics in Settings → Topics. |
| Q24 | Hide rules by topic (TID-079): topic tags arrive up to about an hour after an article. Should an article in a topic-filtered feed or folder **wait until it's tagged** (so a sport story never shows in World news, but news there can appear up to an hour late, and an article in a feed under an "All feeds" topic rule always waits), or **show at once and disappear when tagged** (nothing is late, but sport stories show at the top of World news for up to an hour)? Keyword rules (OzBargain) are immediate either way. | **Owner answered 2026-12-09: wait until tagged** (ADR 0023 §4), with a safety release after about 90 minutes. Switching later is a one-line change, no migration. **Wait shortened 2026-12-10 (owner request, TID-087, ADR 0025):** tags now arrive within about 12 minutes (the UI says "usually within 15 minutes") and the safety release is at 30 minutes, for about 1,350 more neurons a day (inside the existing cap). |
| Q25 | Story grouping (TID-086): should unread counts and badges count a story of 3 articles as **3** (articles) or **1** (stories)? | **Owner answered 2026-12-10: 3, articles.** Counting stories would add about 200,000 rows read a day (4%) and slow every count; Inoreader counts articles too. "Mark all as read" and its confirm step count articles either way. (ADR 0024 §6) |
| Q26 | Story grouping (TID-086): with mark-as-read-on-scroll on, should scrolling past a story card mark **all** its articles read, or only the one showing? | **Owner answered 2026-12-10: all of them.** You've passed the event, and otherwise the same card comes back next time with one panel fewer. Opening a panel still marks only that article. One constant, `STORY_SCROLL_MARKS` (ADR 0024 §5) |
| Q27 | Faster tagging (TID-087): you asked for tagging 2 minutes after each feed check. Each model call has a fixed cost of about 22 neurons for the topic list, so tagging after every check would mean about 300 calls and about **7,900 neurons a day, 99% of the tag cap**, and any busy day would fall back to the weaker embedding tags. Options: (a) **tag once the oldest waiting article is 2 minutes old and either 20 are waiting or it has waited 10 minutes**: about 3,450 neurons a day (43% of the cap), tagged within about 12 minutes; (b) the same with a 5-minute wait: about 4,300 a day, within about 7 minutes, but up to about 7,500 (94%) on a busy day; (c) every 15 minutes: about the same cost as (a), but up to about 16 minutes; (d) as (a), but articles held by a topic rule go after 2 minutes: about 5,700 a day (71%). | **(a), 10 minutes.** It is the lowest wait that keeps a busy day well under the cap. Changing it later is one constant (`TAG_MAX_WAIT_S`), no migration. **Owner answered 2026-12-10: (a), the 10-minute maximum wait.** |
| Q20 | Show an article's topics anywhere else (on list rows, in the article view), or offer topic chips on folder and feed views? | **Not now.** The `topics` field is in the API, so either is a small UI story later. |
| Q32 | Breaking news (TID-089): write each developing story's heading ("US strikes on Cuba") with Workers AI? This is one more AI feature beyond the recommended sort and topic tagging (§2 "Won't do"). One call of about 14 neurons when a developing story reaches 5 articles, again at 10, 20, 40 and 80: about 150 to 300 neurons a day (2% to 3% of the free 10,000), with a hard cap of 500 so the three caps together are exactly the free allowance. Without it, the heading is the title of the story's newest main report ("Trump: Cuba was 'a direct threat to our homeland'"). | **Yes**, with `llama-3.3-70b-instruct-fp8-fast` (already used for tags) and the title fallback. The heading call doesn't merge until you say yes; everything else can ship with the fallback. (ADR 0026 §3) **Owner, 2026-12-28:** yes, with the title fallback and the 500-neuron daily cap. **Owner, 2027-01-02:** the first AI heading is kept, with no rewrites, so about 70 neurons a day (ADR 0026 amendment 2). |
| Q33 | Breaking news (TID-089): when a story is in the Breaking News section, should its articles **also** stay in the All articles list below? | **No, only in the section.** Otherwise every Cuba article shows twice and mark-read-on-scroll would clear them before you open the story. The drawer's unread count still includes them, and Mark all as read still marks them. (ADR 0026 §5) **Owner, 2026-12-28:** yes, only in the section. |
| Q34 | Breaking news (TID-089): in a folder or topic list, a breaking story is one card showing its 3 newest headlines and "See all N". With mark-as-read-on-scroll on, what should scrolling past it mark read: the **3 headlines shown**, **nothing**, or **all N** (as story cards do, Q26)? | **The 3 shown.** You've seen those headlines; marking all 50 read on a scroll would lose articles you never saw. Scrolling past the Breaking News section at the top marks nothing. One constant, `EVENT_SCROLL_MARKS`. **Owner, 2026-12-28:** changed from the recommendation: "There will be times that I'm just not interested in the breaking story - so scrolling past should mark all as read." All of the story's unread articles, on the inline card and on a section row (`EVENT_SCROLL_MARKS = 'all'`). |
| Q35 | Breaking news (TID-089): what makes a story "breaking"? | **At least 8 of your articles on it in the last 24 hours, from at least 3 of your feeds, the newest within 12 hours, and at least one unread; at most 3 at once, biggest first.** In the last 2 days this would have shown 0 to 2 stories in any hour (Cuba from the hour of the strike, plus the Bangladesh unrest); 6 articles would show up to 4. The numbers are finalised by the calibration replay (TID-089 AC4) and are constants. **Owner, 2026-12-28:** at least **5 articles from at least 2 feeds** in 24 hours (replaces 8 and 3, and the calibration's 7 and 4), the newest within 12 hours, one unread, at most 3 shown. |
| Q36 | Breaking news (TID-089): show the Breaking News section only on All articles, or also at the top of folders? | **All articles only.** In a folder or topic list a breaking story appears as one card where its newest article would be, so you still see it grouped. **Owner, 2026-12-28:** yes, the section on All articles only. |
