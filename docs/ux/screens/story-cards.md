# Screen spec: Story cards in unread lists

Story: TID-086 (owner request 2026-12-10, ADR 0024, spec §3.11 FR-SG-1 to FR-SG-6, §8.5 `group=stories`, §8.6, Q25 and Q26 on their defaults). Designed 2026-12-10, before build. Branch `tid-086-story-cards-ux`.

Owner's words: articles about the same event, from different feeds, "on mobile shown as one card with a horizontally scrolling row (one panel per source). Read articles are not grouped."

Read with `../DESIGN_SYSTEM.md` (tokens; section 12.2 the scrolling row; section 15 the glass header; **section 17 is new in this story**), `../FLOWS.md` (1.6 Back, 2.x reading), `topics.md` (the other sideways row and its `data-swipe-ignore` precedent). `apps/web/src/lists/ArticleRow.tsx` is the row this sits between. CSS classes and CSSOM only (no `style` attributes, CSP). **No new colour tokens** (see "Tokens" at the end).

Mock-ups (375 x 812 and 1280 x 800, light and dark, deviceScaleFactor 2): `../reviews/tid-086-design/`. They are drawn from `mock.html` in the same folder with the real tokens, font stack and glass header, and show layout and colour, not final pixels. Photos and feed names are invented. Index at the end.

---

## Decisions in one place

| Decision | Choice | Why |
|---|---|---|
| Shape | Below `lg`: a **flat strip**, not a box: a one-line header, then a sideways row of **boxed panels**, then the row's normal bottom divider. From `lg`: a full-width **card** in the grid (`lg:col-span-full`) holding the header and the panels. | Plain rows are flat with dividers. Boxed panels make a story recognisable at a glance while scrolling, and the full-bleed strip lets the next panel peek to the screen edge. A box around the whole strip would clip the peek. |
| Panel width at 375 | `100% - 24px` of the scroller, which is **319 px** (16 px gutter, 319 px panel, 8 px gap, **32 px of the next panel**), capped at 352 px. In px, not rem. | At least 24 px of the next panel must show (AC13). px so large text does not eat the peek. |
| Snap | `scroll-snap-type: x mandatory`, panels `snap-align: start`, `scroll-padding-inline: 16px`, no `scroll-snap-stop`. | One panel per rest, and a hard flick may still pass several. |
| Panel anatomy | Image on top (5:2, flush to the panel edges), then **source and time first**, then the title (max 3 lines), then, only when the panel has no image, a summary (max 3 lines). | In a story the source is what tells panels apart, so it leads and sits at a fixed height. Panels in one card are as tall as the tallest, so the row never jumps. |
| "3 sources" | Header, left: `Layers` icon and **"3 sources"**. If the card holds more articles than distinct feeds (same feed joined through another feed's article), it reads **"3 articles"** instead. | Counts are articles (Q25) and "Mark story read" clears articles, so never claim more sources than there are. The normal case reads as the owner said. |
| Mark story read | A text button at the header's right, 44 px high, `CheckCheck` icon and **"Mark story read"**. Optimistic, Undo toast for 5 s. After all panels are read it becomes **"Mark story unread"**. | Outside the scrolling row, so it never moves and a sideways swipe cannot hit it. Same icon as the list's Mark all as read. The unread toggle gives a way back after the 5 s (TID-048 is not built). |
| Read state | Same cues as a row, plus a check: dot becomes a `Check` icon, title goes from semibold `fg` to normal `fg-muted`, image at 60%, panel fill goes from `surface` to `canvas`. The header says "1 read" or "all read". | Never colour alone (AC13). Rows do not jump: a read panel stays where it is until refresh (FR-RD-4). |
| Opening | The whole panel is one link, one 44 px+ target. Opens that article, marks only it read (`STORY_OPEN_MARKS = 'one'`). | ADR 0024 section 5. |
| Coming back | The list returns to its scroll position **and each card to the panel it was on**; if the open article is a panel of a card, that panel is aligned. | A card that snaps back to panel 1 loses your place in the story. |
| Scroll past | With mark-read-on-scroll on, a card that scrolls fully off the top marks **every** unread panel read (Q26 default). No toast, as for rows. | `STORY_SCROLL_MARKS = 'story'`. |
| Desktop | Full-width card with the panels side by side, 15 rem minimum each, chevron buttons when they overflow. | Hover and wheel-scrolling cannot be relied on. |
| No card skeleton | Loading shows ordinary row skeletons. | Whether a story exists is unknown until the page arrives. |

---

## 1. Words

| Say | Never say |
|---|---|
| story | cluster, group, thread |
| source, panel is not a word the user sees | feed (in the card; "source" matches the owner) |
| Mark story read, Mark story unread | Mark all, Dismiss |

---

## 2. Where cards appear

Unread lists of All articles (with or without a topic chip) and of a folder, in both sorts. Never in feed views, "All articles" (Unread only off), Show hidden or search (spec FR-SG-2). So the toggle that turns Unread only off also removes every card, and a card never has a read lead that was read before the list loaded. The list layout setting (thumbnail, hero, text, TID-060) does not apply inside a card: panels have one design.

---

# Part A. The card at 375 px

Mock-ups: `375-*-1-list.png` (a 3-source card between rows), `375-*-4-mixed.png` (no images, long title, same-source card).

## A1. Wireframe (card between two rows)

```
375 px
|<-16->|<------------- 343 ------------->|<-16->|
+--------------------------------------------+
| [img] Council approves river cycleway...   |  previous row, unchanged
|       . Dispatch . 4m                      |
+--------------------------------------------+  row divider (border-b border-line)
| [L] 3 sources            [vv] Mark story read |  header, min 44 px, text-sm
|                                            |
| +-------------------------+ +------------  |
| | [   image 5:2         ] | | [ image    |  <- panel 319 wide, 8 gap, next
| | . Meridian . 12m        | | . Coastl   |     panel peeks 32 px
| | Reserve Bank holds      | | Rates on   |
| | rates at 4.1% as        | | hold: wha  |
| | inflation cools for a   | | Bank's de  |
| | third month             | |            |
| +-------------------------+ +------------  |
+--------------------------------------------+  divider
| Why the humble lentil is having a moment   |  next row
```

Heights at 100% text: header 44, panel about 240 (image 127, text about 100, padding), 16 below: the card is about 300 px, about the height of two and a half rows for three articles.

## A2. Parts

| Part | Spec |
|---|---|
| Item | `<li class="story border-b border-line pt-1 pb-4">`; inside it `<div role="group" aria-label="Story, 3 sources">` (the label says "3 articles" when the header does). |
| Header | `flex flex-wrap items-center justify-between gap-x-2 min-h-11`. Left: `Layers` 16 px `aria-hidden`, then the label, `text-sm font-medium text-fg-muted`. Right: the button. Wraps (button on its own line) at large text. |
| Header label | "3 sources"; with reads "3 sources · 1 read" or "3 sources · all read". |
| Button | `min-h-11 min-w-11 -mr-3 px-3 text-sm font-medium text-accent inline-flex items-center gap-1.5`, `CheckCheck` 20 px for "Mark story read", `RotateCcw` for "Mark story unread". Accessible name: the visible text; `aria-describedby` points at an `sr-only` "3 unread articles in this story" (or "3 read articles"). |
| Scroller | `<ul class="story-row scroll-row snap-x snap-mandatory -mx-4 flex gap-2 px-4 py-1">`, `scroll-padding-inline: 16px`, `data-swipe-ignore`. Full bleed to the screen edge, content aligned to the gutter. |
| Panel | `<li class="w-[calc(100%-24px)] max-w-[352px] flex-none snap-start">` containing one `<a>` as the whole panel: `flex h-full flex-col overflow-hidden rounded-md border border-line bg-surface` (read: `bg-canvas`). Equal heights come from the flex row stretching the `li`s. |
| Image | `aspect-[5/2] w-full object-cover bg-sunken` flush to the top and sides (the panel's `overflow-hidden` rounds it), the app's dark-mode image filter applies, read: `opacity-60`. Lazy, decoding async, `referrerPolicy="no-referrer"`. A broken image, or one narrower than 300 px (TID-072 "small"), **drops the image block**; the panel then shows its summary instead. |
| Text | `p-3`. Meta line `text-sm leading-snug text-fg-muted flex items-center gap-1.5`: dot (unread, `size-2 rounded-full bg-accent` with `sr-only` "Unread.") or `Check` 14 px (read, `sr-only` "Read."), source `min-w-0 truncate font-medium text-accent`, a middot, time `shrink-0` (short text visible, long text for screen readers, as `ArticleRow`). Title `<h2 class="mt-1.5 text-base font-semibold leading-snug text-fg line-clamp-3 break-words">`; read: `font-normal text-fg-muted`. Summary (no image only): `mt-1.5 text-sm text-fg-muted line-clamp-3`. |
| Order | Lead first, then the other panels in the order the API sends them. Never reordered while the list is open; read panels do not move. |

## A3. Scrolling, snap and gestures

- At rest a panel's left edge is on the 16 px gutter. At the last panel the row can scroll no further, so the last panel sits at the right gutter and about 32 px of the one before shows on the left. That is intended: it says "there is more this way".
- **Sideways swipes never open the drawer, go Back or refresh.** The row is `data-swipe-ignore` like the topic chips (`AppShell` already ignores such touches except from the very left edge, `SWIPE_EDGE_PX` 24 px, so the drawer's edge swipe still works from the edge over a card). `overscroll-behavior-x: contain` stops a hard swipe at either end from chaining into the browser's Back. `usePullToRefresh` already ignores sideways-dominant touches. The row has no vertical overflow, so vertical drags scroll the page.
- No edge fades (section 12.2's fades would hide the peek, and rows of 3 to 10 do not need them).
- Focus ring is drawn **inside** the panel (`outline-offset: -3px`, keyboard modality only, as glass controls in section 15.3) so the scroller cannot clip it.
- No dots or "1 of 3": the peek is the cue and the list item announces its count.

## A4. Text size

At 200% text (mock `375-*-5-text-200.png`; the header is drawn at 100% there, it is not the subject) the header wraps to two lines, panel width stays 319 px (px, so the peek stays), titles still clamp at 3 lines, and panels grow taller together. No horizontal page scroll (NFR-9). Very long source names truncate with an ellipsis; the time never shrinks.

---

# Part B. Reading

## B1. Opening a panel

- Tap anywhere on a panel: opens the article (`state={openState()}`, `replace` in the installed app, exactly as `ArticleRow`). It marks that article read through the existing open path and sends one engagement `open` for it. **Nothing else in the card changes.**
- Previous and Next in the article view walk the lead, then the panels in order, then the next item (ADR 0024 section 6). They use `replace`, as today.

## B2. Coming back (read and unread per panel)

- Back returns to the list at the same scroll position. The card shows the opened panel **read** (check, normal weight, muted title, image 60%, flat fill) and every other panel as it was. The header says "3 sources · 1 read".
- Each card's sideways position is remembered with the list's restored scroll, keyed by its lead article, and restored without animation. If the article the user last read is a panel of a card (including after Previous or Next), that panel is aligned instead. Mock `375-*-2-one-read.png` shows it.
- When every panel has been read one by one, the card looks as after Mark story read: "all read" and "Mark story unread". It stays until refresh or leaving the list (FR-RD-4); then it is gone, because it is no longer unread.
- A new article that joins the story while the list is open does not appear (the list is a snapshot, ADR 0024 section 4) and there is no "new" marker.
- Pull to refresh rebuilds cards from the server; sideways positions reset to the first panel.

## B3. Mark story read

```
before:   [L] 3 sources                [vv] Mark story read
after:    [L] 3 sources . all read     [<-] Mark story unread
toast:    +---------------------------------------+
          | Story marked as read.            Undo |   5 s, bottom, above the safe area
          +---------------------------------------+
```

- Tap: every unread article in the card (lead and panels) is marked read **at once** (under 100 ms, NFR-5) in every cached list and the counts, then one `POST /api/entries/read-state` with those IDs. The panels flip to the read look together; nothing animates.
- Undo toast (existing `undo` kind, 5 s, pauses on touch or focus): **"Story marked as read."** with **Undo**. Undo marks unread **only the articles this tap changed**, not ones already read before it, so a card with one panel read earlier returns to "1 read". It uses the same endpoint with `isRead: false`.
- The card stays in place with all panels read (FR-RD-4). The unread count in the header pill drops by the number of articles (Q25: counts are articles).
- The button then reads "Mark story unread" and works the same way (toast **"Story marked as unread."**, Undo).
- Failure (or offline: the request fails and the offline banner shows, as for Mark all): roll back and show the error toast **"Couldn't mark the story as read. Try again."** (8 s, close button). Mock `375-*-6-error-toast.png`. For the unread direction: **"Couldn't mark the story as unread. Try again."**
- Mock `375-*-3-marked-toast.png` shows the done state.
- Focus stays on the button. Its name changes; the toast is announced by the existing polite status region.
- Mark all as read (header) already includes card articles (FR-SG-6) and is unchanged.

## B4. Mark read on scroll (Q26 default)

- A card counts as one list item for the TID-026 rule: when it has scrolled **fully above the top of the viewport**, every still-unread article in it (lead and all panels) is marked read, batched with the other scroll reads (2 s, one request, no toast), and the card's panels take the read look (unseen, because it is off screen). Scroll back and you see "all read".
- Swiping the row sideways is not a read signal. Opening a panel is unchanged (B1).
- A card is far taller than a row, so it passes later than a row would; that is correct, the user was looking at it.
- Setting off: nothing happens. `STORY_SCROLL_MARKS = 'lead'` would mark only the lead; the card then shows "1 read" (no UI change).

---

# Part C. Tablet and desktop

Mock: `1280-*-desktop.png`.

- **md (768 to 1023).** Same strip as the phone; the column is at most 42 rem, the panel is capped at 352 px, so about 1.7 panels show. No other change.
- **lg and up** (the grid of article cards, `LIST_GRID`): the story is **one card across the whole row** (`lg:col-span-full`), styled like an article card (`rounded-xl border border-line bg-surface p-3 shadow-sm`). Inside: the header, then the panels as `grid grid-flow-col auto-cols-[minmax(15rem,1fr)] gap-3`. Three panels or fewer fill the width with no scrolling (about 300 px each beside the sidebar); four or more scroll sideways with the peek of the next one. Panels are `rounded-lg border border-line`, unread `bg-surface`, read `bg-canvas`, with the image, then source and time, a `text-lg` title (3 lines) and **a summary of up to 3 lines for every panel** (cards at lg show summaries).
- **Header at lg.** Label on the left. On the right, only when the panels overflow: two 44 px round buttons, **Previous articles** and **Next articles** (`ChevronLeft`, `ChevronRight`, `aria-label`s as written, the dead end disabled, `aria-disabled`), a hairline, then Mark story read. The buttons scroll by one panel width, instantly under reduced motion, smoothly otherwise. Wheel, trackpad and Shift-wheel also scroll the row. Nothing depends on hover; hover only tints a panel (`@media (hover: hover)`, `hover:bg-sunken`, as rows).
- The card sits where its lead would be. `grid-flow-dense` can move later cards up beside it, as it does for hero cards.
- No keyboard shortcuts are added.

---

# Part D. Keyboard, screen reader, motion

| Topic | Spec |
|---|---|
| Structure | `ul > li.story > [role=group] > (header, ul > li > a)`. A screen reader says "Story, 3 sources, group", then "list, 3 items" for the panels, so the count and each position come for free. |
| Tab order | Mark story read first (DOM order equals visual order), then each panel in order. So a card is 1 + n tab stops. Arrow keys scroll the row natively; no roving tabindex. Focus moving to an off-screen panel scrolls it into view and snaps it. Chevrons (lg) come after the label and before Mark story read. |
| Names | Panel link: "Unread. Meridian, 12 minutes ago. Reserve Bank holds ..." (the `ArticleRow` pattern: sr-only state, feed, long time, then the `h2`). Titles stay `h2`, so heading navigation visits every article, panels included. Read panels say "Read." |
| Status | The Undo and error toasts use the existing live regions. The header label changing ("1 read") is not announced. |
| Targets | Panel, header button, chevrons: at least 44 x 44 (`min-h-11 min-w-11`). The button's 44 px area extends to the right gutter (`-mr-3`). |
| Reduced motion | No animation is added at all. Snap stays (it is not motion). Chevron scrolling and restoring a card's position are instant; the toast follows the existing rule. |
| Forced colours | Panels keep their 1 px border. Read and unread differ by the check icon, weight and the "Read." / "Unread." text, none of it colour. The dot follows the rows. |
| Contrast | In the table below. The panel edge (`border-line`, 1.3:1 against the canvas) is decorative: the text and the peeking next panel identify it. |

Pairs used (light / dark; text needs 4.5):

| Pair | Light | Dark |
|---|---|---|
| Unread title, `fg` on `surface` | 17.03 | 12.40 |
| Read title and meta, `fg-muted` on `canvas` | 6.59 | 7.20 |
| Meta and summary, `fg-muted` on `surface` | 7.19 | 6.65 |
| Source name, `accent` on `surface` | 6.93 | 7.82 |
| Source name on a read panel and Mark story read, `accent` on `canvas` | 6.35 | 8.46 |
| Header label, `fg-muted` on `canvas` | 6.59 | 7.20 |
| Toast text on toast, existing | 14.00 | 10.66 |
| Toast Undo on toast, existing | 8.77 | 6.74 |

---

# Part E. States

| State | What the person sees |
|---|---|
| Loading (no cache) | Ordinary row skeletons (`animate-skeleton`). There is no card skeleton. |
| Cached, refreshing | The cached cards show at once. The list key includes `group` (spec §11.3), so an ungrouped cached page is never shown as grouped. |
| Loading more | The usual bottom skeleton row. A grouped page may come back short or empty with a cursor, so the client keeps paging; it never shows "caught up" until the cursor is null. |
| Empty | A card is never empty: a story with one qualifying article is a plain row. An empty list is the existing "All caught up". |
| Image missing, broken or small | The panel loses its image block and shows a 3-line summary (mock 4). |
| No summary and no image | A short panel; the others stretch it to the row height. |
| Very long title or source | Title clamps at 3 lines; source truncates; the time stays. |
| Two articles from one source | Header says "2 articles" (mock 4, second card). |
| Error | List errors are the existing ones. Mark story read errors: B3. |
| Offline | The cached list and cards show. Panels open if the article is cached, else the existing offline article state. Mark story read fails as in B3 and rolls back. |
| Hidden or held article | Never a panel (ADR 0024 section 4); a story reduced to one article is a plain row. No UI. |

---

# Part F. Copy (every string)

| Where | Text |
|---|---|
| Card label | **3 sources** / **2 sources** / **3 articles** (when feeds repeat); with reads **3 sources · 1 read** / **3 sources · all read** |
| Group name | **Story, 3 sources** / **Story, 3 articles** |
| Button | **Mark story read** / **Mark story unread** |
| Button description (sr-only) | **3 unread articles in this story** / **1 unread article in this story** / **3 read articles in this story** |
| Panel state (sr-only) | **Unread.** / **Read.** |
| Toasts | **Story marked as read.** (Undo) / **Story marked as unread.** (Undo) |
| Errors | **Couldn't mark the story as read. Try again.** / **Couldn't mark the story as unread. Try again.** |
| Desktop buttons | **Previous articles** / **Next articles** (`aria-label`) |

---

# Part G. Build notes

- **Constants** (`packages/shared/src/stories.ts`, ADR 0024): `STORY_OPEN_MARKS`, `STORY_SCROLL_MARKS`, `GROUP_STORIES`. This spec needs no others. Layout constants live in CSS (design system section 17).
- **Components.** `StoryCard` renders the item; `StoryPanel` renders one panel; they reuse `ArticleRow`'s image handling (`isKnownSmall`, `rememberBroken`, `rememberSmall`), `relativeTime` and `articleNav`. `ArticleList` renders `StoryCard` when `item.story` is not null, with `lead = item` and `members = item.story.members`.
- **Read marking.** "Mark story read" computes the IDs of the unread articles in the card, applies `applyRead` to each (as `readOnScroll` does), sends one `read-state`, and keeps those IDs for Undo. Mark-read-on-scroll registers the card element once with all its IDs.
- **Position memory.** Store each card's `scrollLeft` with the list's freeze/restore state, keyed by the lead's entry ID. On return, restore it, then scroll the open article's panel into view with `inline: 'start'` and no smooth behaviour.
- **Swipe.** `data-swipe-ignore` on the scroller; no new gesture code.
- **Header "n sources".** Count distinct `subscriptionId` over lead and members; equal to the article count means "sources", else "articles".
- **Tests worth having.** The 32 px peek at 375, 320 and 200% text; a card with no images; the 3-line clamp; Undo restoring only the changed IDs; Back restoring a card's panel; scroll past marking every panel; `GROUP_STORIES = false` rendering no card; focus ring not clipped; no horizontal page scroll.

---

## Tokens

**None added.** Every colour is an existing one (`surface`, `canvas`, `sunken`, `line`, `fg`, `fg-muted`, `accent`, toast pairs), so DESIGN_SYSTEM.md section 2.2 and `index.css` are unchanged and the token lint has nothing to fail on. The card's layout constants (24 px peek allowance, 352 px cap, 5:2 image, 15 rem desktop minimum) are listed in design system section 17 and are not colour tokens.

---

## Open questions

1. **For the PM, "n sources" vs "n articles".** The design reads "3 articles" when a card holds more articles than feeds (a same-feed article joined through another feed). Is that acceptable, or should the header always say "sources"?
2. **For the PM, "Mark story unread".** Added so a card can be reversed after the 5 s Undo, because per-row read toggling (TID-048) is not built. If TID-048 is designed differently (for example a row menu), panels should get the same action and this button could return to read-only. Drop it if you want the smaller scope.
3. **For the owner, Q26 consequence.** With the default, a card scrolled past without a swipe marks sources you never saw as read. That is the answer you chose; the one-line `'lead'` setting is the fallback if it surprises you.
4. **For the PM, wrong groups.** There is no "not the same story" action; a wrong panel can only be ignored. Worth a follow-up if calibration (AC5) leaves visible misses.

---

## Mock-up index (`../reviews/tid-086-design/`)

All at 375 x 812 (light and dark): `375-{light,dark}-N-name.png`. Desktop: `1280-{light,dark}-desktop.png`. Regenerate with `NODE_PATH=/opt/node22/lib/node_modules node docs/ux/reviews/tid-086-design/capture.cjs`.

| File | Shows |
|---|---|
| `1-list` | A list with one 3-source card between plain rows, all unread, peek of panel 2 |
| `2-one-read` | The card after opening panel 2 and coming back: panel 2 read and aligned, "3 sources · 1 read" |
| `3-marked-toast` | After Mark story read: all panels read, "Mark story unread", the Undo toast, the count dropped by 3 |
| `4-mixed` | A 4-source card with an imageless lead with a long title, and a "3 articles" card with one panel read |
| `5-text-200` | 200% text: wrapped header, same panel width and peek |
| `6-error-toast` | A failed Mark story read, rolled back, with the error toast |
| `1280-*-desktop` | A 4-source full-width card (one read) with chevrons and the peek of the 4th panel, above article cards |
