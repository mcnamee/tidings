# Screen spec: Breaking news and developing stories (TID-089)

Story: TID-089 (owner request 2026-12-28, ADR 0026, spec §3.12 FR-BN-1 to FR-BN-7). Designed before build, against the PM's recommended answers to Q32 to Q36, which the owner has not yet answered (Part H says what changes if the answers differ).

Read with `../DESIGN_SYSTEM.md` (section 19 is new), `../FLOWS.md` (1.6 Back, 2.12), `story-cards.md` (TID-086, unchanged), `article-sheet.md` (TID-088, how headlines open), `search.md` (the layer-over-a-list pattern the story screen reuses). CSS classes and CSSOM only. **No new colour tokens.**

Mock-ups: `../reviews/tid-089-design/` (375 x 812, light and dark, deviceScaleFactor 2), from `mock.html`; headlines and counts are illustrative. Index at the end.

---

## Decisions in one place

| Question | Decision | Why |
|---|---|---|
| Section shape | **One surface card** on the unchanged list background, soft shadow and hairline edge, holding a "Breaking news" title and one row per story (max 3). | The owner asked for separation by shadow, not another background colour (2026-12-13). One card reads as one thing. |
| Row content | Heading (2 lines), "46 unread · 5 sources · latest 8m", **one** newest headline (1 line), chevron. The whole row is one link. | Heading says what, the middle line says how big and how fresh, one headline says what just happened. Two or three headlines per story push three stories past half the screen (AC11). Measured: 350 px with 3 stories, 372 px with long fallback headings (limit 406). |
| Freshness wording | "latest 8m" | A bare "8m" reads as the story's age. |
| Colour and motion | No red, no pulse, no badge. A small `Zap` outline icon in `fg-muted`. | Calm; read in the dark. |
| Inline card (folders, topics) | The same card surface: title block, 3 newest headlines as rows, "See all N articles" footer. | One visual language for developing stories, clearly different from the sideways story strip. |
| Story screen | A list layer: the heading as a large `h1` in the content, compact headline rows, "Already read (N)" collapsed, **Mark all as read at the bottom**. | "All headlines at once": compact rows give about 6 to 7 on screen. The one bulk action is in thumb reach. |
| TID-086 stories inside | A small "3 sources, same report" label and a 2 px left rail joining ordinary rows. | Keeps them together without a sideways row inside a vertical scan. |
| Confirm before mark all | None; Undo for 5 s. | The button states the number. AC13. |
| Heading | AI heading; fallback is an article title, treated the same, clamped to 2 lines in cards and never clamped on the screen. | Q32. |

## 1. Words

| Say | Never say |
|---|---|
| Breaking news (section and card label) | Trending, Developing, Live |
| story (screen messages, accessible names) | event, cluster, topic |
| unread, sources, articles | updates, posts |

"Developing story" is used only in the card's accessible group name (AC12).

---

# Part A. The Breaking News section (All articles)

Mock: `1-all-breaking`, `1b-one-story`, `1c-fallback-headings`, `1d-one-all-read`, `1e-text-200`.

## A1. Where and when

All articles, Unread only on, grouped, no topic chip chosen, either sort. It is the first thing after the chip row (and after the offline banner), and scrolls away with the list; not sticky. It is **absent with no gap** when `breaking` is empty, while the list loads, with a chip chosen, with Unread only off, in Show hidden, in search, in folders and feeds. There is no "no breaking news" state.

## A2. Wireframe

```
375 px
| (All) (Technology) (World) (Formula 1)        |  chips
| .-------------------------------------------. |  card, gutter 16, radius 16
| | ~ Breaking news                           | |  h2, text-sm semibold fg-muted
| |-------------------------------------------| |
| | US strikes on Cuba                      > | |  h3 17 px semibold, max 2 lines
| | 46 unread . 5 sources . latest 8m         | |  text-sm fg-muted
| | Kremlin condemns US strike on Cuba,...    | |  15 px fg, 1 line
| |-------------------------------------------| |
| | Unrest in Bangladesh as Hasina          > | |
| | returns                                   | |
| | 14 unread . 4 sources . latest 34m        | |
| | Army deployed in Dhaka after overnig...   | |
| |-------------------------------------------| |
| | (third story)                             | |
| '-------------------------------------------' |
| [img] Apple's foldable iPhone ...             |  the list, unchanged
```

## A3. Parts

| Part | Spec |
|---|---|
| Container | `<section aria-labelledby="breaking-title" class="breaking-card mt-1 mb-2">` (design system 19). `bg-surface border border-line rounded-lg` with the card shadow. |
| Title | `<h2 id="breaking-title">`, `Zap` 16 px `aria-hidden` + "Breaking news", `text-sm font-semibold text-fg-muted`, padding 10 / 16 / 6. Not a link. |
| Rows | `<ul>`; each `<li>` holds one `<a>` (whole row, `block`, `px-4 py-2.5`, `border-t border-line`, `active:bg-sunken`). |
| Heading | `<h3>`, `text-[1.0625rem] font-semibold leading-snug text-fg line-clamp-2 break-words`. |
| Meta | `text-sm text-fg-muted`, `flex flex-wrap gap-x-1.5`: "46 unread", "5 sources", "latest 8m". |
| Newest headline | `text-[0.9375rem] text-fg`, one line with ellipsis; **two lines** when the row is narrower than 16em (large text). |
| Chevron | `ChevronRight` 20 px `fg-muted`, `aria-hidden`, top right. |
| Order | As the API sends (most articles in 24 hours first). |

**Fallback heading rule.** If the newest headline's title equals the heading (a fallback heading often is that title), show the next headline; if there is none, leave the line out. Compare trimmed, case-insensitive. The same rule applies nowhere else.

## A4. Behaviour

- **Tap** anywhere on a row: opens the story screen (Part C). Nothing is marked read.
- **Scrolling past marks the story read** (owner, Q34, 2026-12-28): with mark-read-on-scroll on, a row scrolled fully above the header marks all that story's unread articles. The row then reads "All read".
- **It does not change under your thumb.** The set of stories is fixed with the list (cursor `x`). It changes only when the first page is fetched again: entering the list, pull to refresh, the list-end refresh, the panel's Refresh.
- **Counts update in place** as articles are read (in the story screen, by Mark all). A story with nothing left unread stays, with "All read" instead of the count, heading normal weight `fg-muted` (mock 1d), until the next refresh (same rule as rows, FR-RD-4).
- **Header tick** (Mark all as read) includes the section's articles (ADR 0026 §5). Its confirm number and toast are unchanged; on success the rows read "All read", and Undo restores the counts.
- **Header unread count** and drawer counts include the section's articles (Q25).
- **Nothing else unread.** If the list below is empty (all unread articles are in breaking stories), do **not** show "All caught up": show the section, then the list-end block with "End of list" (not "You're all caught up") while any story has unread. `isEmpty` and the end-note check must include `breaking`.
- **Previous / Next** from a list article skip the section (it holds no list rows).

## A5. Height

At 375 x 812 and 100% text, three stories are at most 406 px (50%, AC11): 350 px measured, 372 px with three two-line headings. Keep the heading clamp at 2 and the headline at 1 line. At 200% text the card is about 970 px; that is accepted (it scrolls, nothing is clipped beyond the stated clamps).

---

# Part B. The inline developing-story card (folders and topic chips)

Mock: `3-folder-card`.

```
| [img] Japan approves record defence budget    |  row
| .-------------------------------------------. |  card, margin 12 vertical
| | ~ Breaking news                           | |  text-sm semibold fg-muted
| | US strikes on Cuba                        | |  h2 19 px bold; link with the line below
| | 18 unread here . 4 sources                | |
| |-------------------------------------------| |
| | . The Guardian . 8m                       | |  headline row, 1 link each
| | Kremlin condemns US strike on Cuba,       | |  title max 2 lines
| | calling it 'unprovoked'                   | |
| |-------------------------------------------| |  (two more)
| |-------------------------------------------| |
| | See all 52 articles                     > | |  44 px, accent
| '-------------------------------------------' |
```

| Part | Spec |
|---|---|
| Item | `<li data-event="true" class="lg:col-span-full">` with `<div role="group" aria-label="Developing story, 18 articles" class="breaking-card">`. |
| Title block | One link to the story screen: kicker, `<h2>` heading (`text-[1.1875rem] font-bold leading-snug`, no clamp beyond 3 lines), meta "18 unread here · 4 sources". "here" because the count is this folder's or topic's. |
| Headline rows | `<ul>`, up to 3 links, `px-4 py-2.5 border-t border-line`: state dot or `Check` with sr-only "Unread." / "Read.", source `accent` medium, relative time, then `<h3>` title `text-base font-semibold line-clamp-2` (read: normal, `fg-muted`). No images: three thumbnails would double the height and add glare in the dark. |
| Footer | Link to the story screen, `min-h-11`, "See all 52 articles" and `ChevronRight`. **52 is the whole story** (what the screen shows), which needs a `total` in the `event` field (open question 1). Without it the copy is "See all headlines". |
| Height | About 410 px at 375 (measured 409). |

**Behaviour**

- A headline opens that article (route and history exactly as a row from this list) and marks only it read. Previous / Next walk the card's headlines in order, then the next list item.
- With mark-read-on-scroll on, a card that scrolls fully off the top marks **all** its unread articles in this view (`EVENT_SCROLL_MARKS = 'all'`, owner, Q34), batched with the other scroll reads, no toast. It then says "All read here". While it has unread articles and the setting is on, a hint line under the meta reads **"Scrolling past marks all N read"**.
- Rows never reorder or refill while the list is open. After a refresh the card shows the next 3 unread.
- The card has no mark button of its own; "Mark all as read" is on the story screen and in the header.
- From `lg`: a full-width card in the grid, headlines in three columns (`lg:grid lg:grid-cols-3`), dividers vertical.

---

# Part C. The story screen

> **Owner decision 2026-12-29 (below `lg` only, desktop unchanged; supersedes anything below that says otherwise).** "Update the transition/screen overlay of the breaking news screen to match the article view version: overlay, transitions from bottom up, has a close cross button, slide down to close it."
>
> - The screen is a **bottom sheet like the article's** (`article-sheet.md`, with its 2026-12-14 decisions): the list stays behind, not dimmed or scaled, `--sh-sheet` shadow on the top edge, 12 px gap under the status bar, 28 px corners, grabber, and an **X named "Close story"** at the top left. No Back arrow, no title pill and no header actions. "Breaking news", heading, meta, rows and the bottom "Mark all N as read" bar are unchanged.
> - Opens bottom up in 300 ms `--ease-ios` (no card lag: there is no hero). X, Escape and Done play it in reverse; browser Back unmounts it at once, as for the article. Swipe down closes from the grabber or header at any time and from the list only at its top; same commit (25% or a 0.5 px/ms flick), spring-back and rubber band. Reduced motion: fades. A direct link or reload shows it at rest.
> - It is a modal dialog named by the heading ("Story" until there is one).
> - A headline opens the article sheet **on top** (stacked sheets; the story sheet does not move). Closing the article returns to the story sheet at the same scroll position, focus on the headline; closing the story returns to the list at its scroll position. Escape closes only the top sheet.
> - The installed app's swipe-right-to-go-back on this screen is **removed**, as on the article (`article-sheet.md` decision 11). History rules are unchanged.

Routes `/all/d/:eventId` and `/folders/:folderId/d/:eventId` (a topic keeps `?topic=`); article: `…/d/:eventId/a/:entryId`. Mock: `2-story`, `2b-story-already-read`, `2c-story-marked`.

## C1. Navigation

- It is a **layer over the list it came from**: the list stays mounted underneath, so **Back restores its exact scroll**. Below `lg` it is a bottom sheet (note above); from `lg` it drops in like search (`search.md`). Same same history rules (pushes one entry in a browser tab; `replace` in the installed app, with the edge swipe-back), no animation with reduced motion.
- An article opens **over** this screen as the article sheet (below `lg`) or article layer. Closing it returns to this screen at the same scroll position, that row now read. Previous / Next walk this screen's visible order (unread, then the read ones only if "Already read" is open).
- Direct link or reload: Back goes to the parent list with `replace`.
- The list is mounted underneath but inert; its mark-read-on-scroll and pull to refresh stand down.

## C2. Wireframe

```
| (<)                                           |  Back disc only; a title pill fades in
|                                               |  once the h1 has scrolled under it
| ~ Breaking news                               |
| US strikes on Cuba                            |  h1 24 px bold, never clamped
| 52 articles from 5 sources . 46 unread .      |
| latest 8m                                     |
|-----------------------------------------------|
| . The Guardian . 8m                    [img]  |
| Kremlin condemns US strike on Cuba,    [56 ]  |
| calling it 'unprovoked'                       |
|-----------------------------------------------|
| = 3 sources, same report                      |
| | . Al Jazeera . 19m                   [img]  |
| | 'Treacherous attack': Cuba severs...        |
| | . BBC News . 26m                            |
| | Cuba cuts ties with Washington...           |
| | . ABC . 31m                                 |
|-----------------------------------------------|
| (more rows)                                   |
| Already read (6)                            v |  44 px disclosure, at the end
|===============================================|
| [ vv  Mark all 46 as read                  ]  |  bottom bar + safe area
```

## C3. Parts

| Part | Spec |
|---|---|
| Header | Below `lg`: grabber and X ("Close story"), see the note above. From `lg`: Back disc ("Back"). The title pill holds the heading (one line, truncated) and shows only when the `h1` is off screen (the `data-hero` fade of section 14 style: opacity, 200 ms). No header actions, no tick, no Filters. |
| Kicker | `Zap` + "Breaking news" while the story is breaking (it was opened from a section or card, or the response says so); otherwise no kicker (open question 2). |
| `h1` | The heading, `text-2xl font-bold leading-tight break-words`, `tabindex="-1"`, focus on open. |
| Meta | "52 articles from 5 sources · 46 unread · latest 8m" (all read: "all read"). Singular: "1 article", "1 source". |
| Headline row | `<li>` with one link, `py-3 border-b border-line`, `min-h-11`: meta line (dot or check, source, time), `<h2>` `text-[1.0625rem] font-semibold leading-snug line-clamp-3` (read: normal, `fg-muted`), and a 56 px thumbnail on the right, `rounded-md`, only when the person's list layout has images (never a hero) and the article has a usable one. Image at 60% when read; the dark image filter applies. No summary. |
| Same report | When 2 or more rows share a `storyKey` within a section (unread or read): `<li>` with a label "3 sources, same report" (`Layers` 16 px; "3 articles, same report" if feeds repeat, as TID-086) and a nested `<ul aria-label="Same report, 3 articles">` with `border-l-2 border-line-strong pl-3`. With one row left, a plain row. |
| Already read | `<button aria-expanded>` "Already read (6)", closed by default, `text-accent`, `min-h-11`. Rows read **during this visit** stay where they are (FR-RD-4); they move here on the next fetch. |
| Bottom bar | The shell's bottom bar slot: one full-width button, `min-h-11`, secondary style (`border-line-strong`, `text-accent`): `CheckCheck` + **"Mark all 46 as read"** ("Mark 1 as read" for one). Count = unread rows on the screen. When 0 after marking or reading: `Check` + **"Done"**, which goes Back. Hidden in loading, error, not-found, empty and offline-without-cache states. |
| Cap | When the response has 200 items, a last line "Showing the newest 200 articles." (`text-sm text-fg-muted`). |

## C4. Mark all as read

1. Tap: every unread row turns read within 100 ms, counts update everywhere (section, card, drawer, header), one `POST /api/entries/read-state`.
2. Toast (existing `undo`, 5 s, above the bar): **"Marked 46 as read"**, **Undo**. Undo restores exactly those 46.
3. Rows stay where they are; the button becomes **Done**. No auto-navigation (rows never jump away under the thumb).
4. Failure or offline: roll back, error toast **"Couldn't mark these as read. Try again."**
5. Focus stays on the button; the toast is announced by the existing status region.

Opening one headline marks only that article (FR-BN-6). Scrolling on this screen marks nothing: it is for scanning, and marking on scroll would undo the point of seeing them all.

## C5. States

| State | Screen |
|---|---|
| Loading (mock 4a) | Back disc; if the heading and counts are known from the card or section tapped, show them at once and skeleton only the rows; otherwise heading skeleton too. Five text-row skeletons, `aria-busy`, label "Loading story". |
| Cached | Cached copy at once (`['event', id]`), refreshed quietly; no reordering of rows already on screen until re-entry or pull to refresh. Pull to refresh refetches. |
| Empty: loaded with nothing unread (4b) | Heading and meta, **"You've read everything in this story"**, button **Back**, then "Already read (52)" collapsed. |
| Not found, 404 (4c) | **"This story is no longer available"** and **Go to All articles** (`replace`). No kicker or heading. Also removes any cached copy. |
| Error (4e) | **"Something went wrong on our side."** and **Try again**. With a cached copy: keep it, toast only. |
| Offline, cached | Offline banner "You're offline. Showing saved articles.", rows as cached; articles open if saved, else the existing offline article state. |
| Offline, not cached (4d) | Banner, **"This story isn't saved on this device"**, "Reconnect to see its headlines." |
| Very long heading or title, 200% text | `h1` wraps fully; row titles clamp at 3 lines; the source truncates, the time never. The bottom button's label wraps and the bar grows. No sideways scroll. |
| No images | Text takes the full width. |
| One source left | Meta "8 articles from 1 source". |

---

# Part D. Offline and persistence

`breaking` is persisted with the first page, so offline All articles shows the last section under the offline banner (no extra marker). Story screens are persisted like article lists. A section row whose story was never opened leads to 4d offline.

---

# Part E. Tablet and desktop

- **md:** as the phone, in the 42 rem column.
- **lg:** the section spans the grid (`lg:col-span-full`, above it); its rows sit side by side, `lg:grid-cols-3` with vertical dividers, two stories in two columns, one story full width with its headline allowed 2 lines. The story screen is a single column, max 42 rem; no bottom bar: the Mark all button sits right-aligned under the meta line. The sidebar stays. Hover tints rows (`hover:bg-sunken`, hover devices only); nothing depends on hover.

---

# Part F. Accessibility

| Topic | Spec |
|---|---|
| Landmarks and headings | Section: labelled region, `h2` "Breaking news", stories `h3`. Card: `h2` heading, headlines `h3`. Screen: `h1` heading, headlines `h2`. |
| Names | Section row link (`aria-label` not needed): DOM text reads "US strikes on Cuba, 46 unread, 5 sources, latest 8 minutes ago, Kremlin condemns..." (middots `aria-hidden`; short times `aria-hidden` with sr-only long times, as `ArticleRow`). Card: group "Developing story, 18 articles"; footer "See all 52 articles". |
| Order | DOM order is visual order. Screen: Back, rows, "Already read", bottom button. The skip link reaches main. |
| Announcements | No announcement when the section appears. Undo and error toasts use the live regions. |
| Targets | Every link and button at least 44 x 44 (section rows about 100 px). Adjacent rows are separated by dividers, no nested links. |
| Focus | Keyboard ring drawn inside rows (`outline-offset: -3px`) so the card's rounded edge never clips it. Back from the screen returns focus to the row or footer that opened it (no scroll). |
| Not colour alone | Read: check icon, weight, "Read." text. Breaking: icon plus words. Same report: label plus rail. |
| Motion | None added beyond the existing layer slide and sheet, both off with reduced motion. |
| Forced colours | Card border 1 px `CanvasText`; rail stays; icons use `currentColor`. |

**Contrast** (light / dark, all existing tokens): heading `fg` on `surface` 17.03 / 12.40; meta `fg-muted` on `surface` 7.19 / 6.65; source and footer `accent` on `surface` 6.93 / 7.82; on the screen `fg` on `canvas` as list rows, `fg-muted` on `canvas` 6.59 / 7.20. The card edge and shadow are decorative: the title identifies the section.

**Dark mode.** The card is `surface` (#1b1c20) on `canvas` (#131417) with `border-line`; the shadow barely shows, the edge and fill do the work. No white blocks, images dimmed by the existing filter.

---

# Part G. Copy (every string)

| Where | Text |
|---|---|
| Section and card label | **Breaking news** |
| Section meta | **46 unread** / **All read**; **5 sources**; **latest 8m** (sr: "latest 8 minutes ago") |
| Card meta | **18 unread here · 4 sources** / **All read here · 4 sources** |
| Card footer | **See all 52 articles** (fallback **See all headlines**) |
| Card group name | **Developing story, 18 articles** |
| Screen meta | **52 articles from 5 sources · 46 unread · latest 8m** / **… · all read · …** |
| Same report | **3 sources, same report** / **3 articles, same report** |
| Read group | **Already read (6)** |
| Button | **Mark all 46 as read** / **Mark 1 as read** / **Done** |
| Toasts | **Marked 46 as read** (Undo); **Couldn't mark these as read. Try again.** |
| Cap | **Showing the newest 200 articles.** |
| Empty | **You've read everything in this story** / **Back** |
| Not found | **This story is no longer available** / **Go to All articles** |
| Error | **Something went wrong on our side.** / **Try again** |
| Offline | **This story isn't saved on this device** / **Reconnect to see its headlines.** |
| Loading (sr) | **Loading story** |

---

# Part H. If the owner answers differently

| Q | Different answer | Design change |
|---|---|---|
| Q32 (AI heading) | No | Headings are article titles. The 2-line clamp, the duplicate-headline rule and mock 1c already cover it; no layout change. Headings will read as one outlet's angle, and the screen's `h1` will be long. |
| Q33 (only in section) | Also in the list | Section unchanged. Cuba rows repeat below; mark-read-on-scroll can clear them unseen, so the section would often read "All read" early. Recommend the default. |
| Q34 (scroll marks the 3) | Nothing | Card counts never drop by scrolling. No UI change. |
| Q34 | All N | The card needs a line "Scrolling past marks all 18 read" or people lose articles unseen; recommend against. |
| Q35 (thresholds) | Lower | Still capped at 3, so the section's height holds. More than 3 would need a "N more" row and breaks the 50% budget. |
| Q36 (All only) | Also in folders | Reuse the section at the top of the folder with folder counts ("18 unread here"); the inline card goes. |

---

**Owner answers (2026-12-28):** Q34 is "All N" and Q35 is lower (5 articles, 2 feeds; still capped at 3). Parts A4 and B above are updated; the mock-ups don't show the hint line.

## Open questions

1. **For the PM, "See all N".** The `event` list field has the view's unread count and the story screen shows every article. Add `total` to `event` (the members are already read to decide breaking, so no extra rows). **Recommend yes**; otherwise the footer says "See all headlines".
2. **For the PM, kicker on the screen.** `GET /api/events/:id` has no "breaking" flag. **Recommend** the client shows the kicker when it arrived from the section or a card, and no kicker on a cold direct link. No API change.
3. **For the PM, section `sources` and "latest".** "latest" uses `newestAt` (already in the response). The card's `sources` should be the story's sources in this view; confirm that is what `event.sources` means.
4. **For the PM, no confirm** on Mark all (lists confirm above 20). **Recommend** none here: the button shows the number and Undo restores it.
5. **For the owner (later), muting a story** you don't care about. Out of scope; if asked, a "Hide this story" row on the screen is where it goes.

---

## Mock-up index (`../reviews/tid-089-design/`, `375-{light,dark}-…png`)

| File | Shows |
|---|---|
| `1-all-breaking` | All articles with three breaking stories |
| `1b-one-story`, `1d-one-all-read` | One story; a story with nothing unread |
| `1c-fallback-headings` | Worst case: article titles as headings |
| `1e-text-200` | 200% text |
| `2-story`, `2b-story-already-read`, `2c-story-marked` | The story screen; scrolled with "Already read" open; after Mark all |
| `3-folder-card` | The inline card in a folder |
| `4a` to `4e` | Loading, all read, not found, offline, error |

Regenerate: `CHROME=/usr/bin/google-chrome NODE_PATH=/opt/node22/lib/node_modules node docs/ux/reviews/tid-089-design/capture.cjs`.
