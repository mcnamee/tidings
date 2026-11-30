# Screen spec: Search (a list's search layer)

Story: TID-080 (owner request 2026-11-30). Designed before build and before the backend approach is settled, 2026-11-30. The PM is writing the story and the ADR in parallel, so this spec depends only on what the owner asked for and on one assumption: **results arrive ranked by relevance, as one or two groups, "Matches" (words found, fuzzy allowed) and optionally "Related" (found by meaning, AI embeddings)**. If the backend returns one blended list, drop the two headings and keep everything else (see "If the backend returns one blended list").

Owner's words (verbatim): "Can you please add a search - title, summary, fuzzy search or perhaps even use the AI embeddings for search? Make it per folder - I.e I might search within my formula 1 folder for Hamilton - which only returns Lewis Hamilton results. But search Hamilton in 'all articles' might return articles from world news about Hamilton the musical."

So **search is scoped to the list you are in** (All articles, a folder, a feed) and can be widened to All articles in one tap.

Read with `../DESIGN_SYSTEM.md` (tokens, no new colours), `../FLOWS.md` (header 1.3 to 1.5b, Filters panel 1.5a, back behaviour 1.6, no history in the installed app TID-070), `topics.md` (the chip row this sits above) and `../reviews/r3-2026-11-28.md` (header space). Everything here is CSS classes and CSSOM only (no `style` attributes, CSP).

Mock-ups (light and dark, 375 x 812, six states): `../reviews/tid-080-design/375-{light,dark}-sheet{1,2}.png`. They are drawn from `mock.html` in the same folder with the real tokens; they show layout and colour, not final pixels.

---

## Decisions in one place

| Decision | Choice | Why |
|---|---|---|
| Where is the search control? | **A search row at the top of the list's content** (a 44 px field-shaped button, "Search Formula 1"), above the topic chips on All articles. It scrolls away with the list, like the chips. **Not** a fourth header icon. A "/" key opens it on a keyboard. | The header already carries Menu, a title that may take two lines, the tick and Filters, and r3 found it tight (title 31 px wide at 200% text before the icons were fixed to 44 CSS px). A fourth 44 px button takes the title from about 200 px to about 155 px at 375 (estimate; measure on build), so "Climate and environment" and every long feed title would clip. The row costs no header width, is discoverable (it looks like what it is), and names the scope in its own label. Search is a deliberate detour, not a many-times-a-day action like the tick, so one status-bar tap (native scroll to top) to reach it is fair. See "Entry point options" for what was rejected. |
| Search mode | A **layer above the list**, in the same family as the article view: slides in from the right, has its own header (Back and the field), the list stays mounted and frozen underneath, and the installed app's edge swipe-back works exactly like the article's (TID-070). | The owner's brief asks how Back and swipe-back exit search with no history. Treating search as an article-like layer reuses the machinery that already solves it (freeze, exact scroll restore, replace-not-push, slide and parallax), and leaves the list where it was. |
| Scope display and change | A **one-line scope strip** fixed under the search header: "Searching **Formula 1**" on the left, one text button on the right that flips scope: "Search all articles" (or, once widened, "Search Formula 1 only"). Repeated as a big button at the end of results and in the no-results state. | Always visible (it is in the fixed header stack), one tap, and the owner's exact scenario (F1 then All) is one tap. A two-pill control was rejected: it needs a second row and a three-way choice for a feed inside a folder that nobody asked for. |
| Typing | Debounce **300 ms**, minimum **2 characters** (after trim), Enter or the keyboard's Search key runs at once and, on touch, closes the keyboard so results are visible. Max 100 characters. | 2 characters lets "F1" and "AI" work. 300 ms is the usual balance of feel against requests; fewer requests also protect the free tier. |
| Result rows | The **normal list row**, single column at every width, no hero layout, read rows dimmed as they are everywhere, plus matched-word highlight in the title and, only when the match is in the summary, a two-line summary snippet. | Reuse. Hero images and the desktop grid are for browsing; ranked results are for scanning top to bottom. |
| Highlight | `<mark>` elements with token classes (`bg-accent-subtle text-accent-subtle-fg`), split client-side from the query words. No `dangerouslySetInnerHTML`, no inline style. | Meets CSP and the rule that feed text is only ever rendered as text. Colour pair is 8.26:1 light and 9.46:1 dark. |
| Read and unread | Both shown. Search ignores the Unread only switch. No unread filter, no tick, no Filters button inside search. | You search to find something you may already have read. Marking search results read in bulk is a footgun. |
| Recent searches | **Yes**, last 8 per device, shown when the field is empty, each with a remove button and a Clear button. Stored in `localStorage`, cleared on sign-out. | The owner will repeat "Hamilton" on a phone; typing is the slowest thing here. Cost is small, no server. |
| Related (AI) section | Its own section below Matches, loaded separately, and it can fail or be unavailable **without ever blocking or hiding Matches**. | AI is the least reliable dependency (daily neuron cap, ADR 0021 and spec 9.4). |
| Offline | Search needs the network. Offline shows a clear state; queries already run this session still show from cache. | No local index. |

---

## Entry point options considered

| Option | Verdict | Reason |
|---|---|---|
| **A. Search row at the top of the list (recommended)** | Chosen | No header cost, discoverable, shows scope in its label, works on All, folders and feeds. Weakness: mid-list it is a status-bar tap or "Scroll to top" away. |
| B. Fourth header icon (`Search`, 44 px) | Rejected for now | Always one tap, but crowds the title (above) and the header is the most contested space in the app. Revisit if the owner finds the top-of-list row too far away; if so put the icon in the header **instead of** the row, same search layer. |
| C. Entry inside the Filters panel | Rejected | Filters change how the list is filtered; search needs the full page for results, so it would close the panel and open a second thing. Two taps and hidden. |
| D. Pull down to reveal a search field (iOS Mail style) | Rejected | Pull down is already pull to refresh (TID-064/069). Two meanings for one gesture. |
| E. A tab or a destination in the drawer ("Search") | Rejected | The owner wants search scoped to where they are. A global destination would need its own scope picker. (A drawer "Search" row can be added later as a shortcut to All-articles search; not needed now.) |

On keyboards (physical keyboard attached, any width): **"/"** opens search for the current list when no text field has focus and no panel is open, like most readers. Not announced anywhere in the UI except by the row's `aria-keyshortcuts="/"`.

---

## Routes and history

URL shape (recommended; the engineer may change the spelling as long as the three rules below hold):

| Where | URL |
|---|---|
| Search over All articles | `/all/search?q=hamilton` |
| Over a folder | `/folders/12/search?q=hamilton` |
| Over a feed | `/feeds/7/search?q=hamilton` |
| Widened to everything | the same URL plus `&scope=all` |
| A topic chosen on All (TID-078) | `/all/search?topic=formula-1&q=hamilton` (the topic is part of the scope, see below) |
| An article opened from a result | `<list path>/search/a/:entryId?q=hamilton&scope=all` |

Rules:

1. **The path says where Back goes.** Widening the scope changes only `scope`, never the path, so after "F1 folder, Hamilton, widen to All" Back still returns to the F1 folder list, not to All articles.
2. **`q`, `scope` and `topic` survive the article round trip**, so Back from an article returns to the same results (cached query, same scroll position).
3. **Typing updates the URL with `replace`**, every time, in every mode.

History:

| Mode | Opening search | Typing, scope change | Leaving search |
|---|---|---|---|
| Browser tab | pushes one entry, like opening an article | `replace` | Back (header, browser, Android) pops it. Escape on an empty field is the same as header Back. |
| Installed app (`isStandalone()`, TID-070) | **replaces** the list's entry (no entry left behind) | `replace` | Header Back, edge swipe-back and Escape **replace** the search with its list path (the path without `/search`, same `?topic=` and `?state=`) after the slide-out, and the list's freeze/restore returns its exact scroll. |

An article opened from a result follows the existing article rules (push in a tab, replace in the installed app; Back replaces it with its parent, which is now the search layer, with `q` kept). Previous and Next inside that article walk the current results in order (Matches, then Related) and use `replace` as they do today.

### Back, swipe-back and Escape in the installed app

- **No history exists** (TID-070), so iOS's own edge swipe has nothing to go back to. The app supplies the gesture.
- The search layer takes part in the **same edge swipe-back as an article**: a rightward drag starting at x = 5 px (horizontal-locked; 35% of the width or a flick commits) drags the search layer right, the list underneath moves in from 30% to the left with the dim fading, release past the threshold finishes the slide and replaces the URL with the list path; short of it, the layer springs back. The keyboard closes as the drag begins. Ignored when the touch starts inside a `pre` or `table` (there are none here) and while an article layer is above.
- **The drawer edge swipe is off while search is open** (Back replaces Menu in the header, FLOWS 1.3: a screen never shows both). The edge belongs to swipe-back.
- **Header Back** (top left, 44 px) does the same as the swipe. **Escape** with a keyboard: first press clears a non-empty field, second leaves search.
- With reduced motion the slides are removed; the list simply appears.
- **Fallback if the layer build is too big for this story:** make search a plain sub-page like Add feed (header Back only, no swipe-back, no slide, list scroll restored by the shell on exit). Everything else in this spec still holds. Recommended build is the layer.

---

## Part 1. The search row on the list

### 1.1 Phone 375 x 812, a folder list

```
+---------------------------------------+
| (status bar, safe area)               |
| [=]  Formula 1             [v/]  [=]  |  glass header, unchanged
+---------------------------------------+  <- --header-h ends here
|  [ (o) Search Formula 1             ] |  search row: 44 px, 8 px above, 4 px below
|                                       |
| [img]  Autosport . 2 h                |  first article row
|        Hamilton and Ferrari find ...  |
```

All articles with topic chips (TID-078): the search row is **above** the chip row.

```
+---------------------------------------+
| [=]  All articles          [v/]  [=]  |
+---------------------------------------+
|  [ (o) Search all articles          ] |  search row
|  ( All ) ( AI ) ( Formula 1 ) ( UK po |  chip row (topics.md)
|  ...                                  |
```

With a topic chosen the row reads "Search Formula 1" (the scope is the list as filtered, see Scope).

| Aspect | Spec |
|---|---|
| Element | A `button type="button"` that looks like a field, not an input. Inside the list's stretch region, first child (above the chip row), after the pull-to-refresh indicator. Full column width (`max-w-2xl` centred; from `lg` it spans all grid columns, `lg:col-span-full`, and is limited to `max-w-xl`). |
| Box | `min-h-11` (44 px), `rounded-md`, `border border-line-strong bg-sunken`, `px-3`, `gap-2`, `my-2` top and `mb-1` bottom (so with the chip row the gap is 4 px plus the chips' own padding). Text `text-base text-fg-muted`, single line, truncated with an ellipsis (a long folder name never wraps the row). |
| Icon | lucide `Search` 20 px, `text-fg-muted`, `aria-hidden`. |
| Label | **Search {list name}**: "Search all articles", "Search Formula 1" (folder), "Search The Verge" (feed), "Search Formula 1" (topic chosen on All). |
| Accessible name | The same text. `aria-keyshortcuts="/"`. Role is button (it opens something), not `searchbox`. |
| Colour | Placeholder-grade text `fg-muted` on `sunken`: 6.02 light, 7.44 dark. Border `border-strong` on the page: 3.6 / 4.6 (needs 3.0). Focus ring: the global ring, offset 2 px, never negative. |
| Press | The `active:` overlay from DS 7. The layer starts to open within 100 ms. |
| Tap | Opens the search layer (below) with an empty query. **iOS rule for the engineer:** the keyboard only opens if the field is focused inside the tap's own event; render the layer synchronously (`flushSync`) and call `focus()` on the search field in the same handler. Otherwise the layer opens with no keyboard. |
| Hidden when | The list has no subscriptions at all (the "No feeds yet" state), or the list is still loading its very first page with no cache (the skeleton shows, then the row appears with no shift because the row's height is reserved in the skeleton). It is shown on an empty list (nothing unread): searching is how you find read articles. |
| Offline | Shown. Tapping opens search, which handles being offline (Part 2). |
| Folder, feed, All | Same row everywhere. |
| Returning from search | Focus goes back to this row (it is at the top, the list is restored at its old scroll, so focus uses `preventScroll`). |

### 1.2 Scope (what the row and the layer search)

| List you are in | Scope shown | "Widen" target |
|---|---|---|
| All articles, no topic | All articles | none (nothing wider) |
| All articles with a topic chosen | the topic name, for example **Formula 1** | All articles (drops the topic) |
| A folder | the folder name | All articles |
| A feed | the feed title (custom title if set) | All articles |

- The topic carries into search because it is a view of the list (spec FR-RD-13): searching Hamilton with the Formula 1 chip chosen is the owner's folder scenario on All articles. **Needs the backend to accept a topic with a query; if it cannot, drop the topic from scope and show "All articles"** (question 2 below).
- A feed inside a folder searches the feed, and widens to All articles, not to its folder. Two choices, never three.

---

## Part 2. The search layer

### 2.1 Phone 375 x 812, empty query, keyboard open (recent searches)

```
+---------------------------------------+
| (status bar, safe area)               |
| [<] [ Search Formula 1            ]   |  glass header 56 px: Back 44, field 44 (flex)
+---------------------------------------+
| Searching Formula 1  Search all arti..|  scope strip, min 44 px, fixed under header
+---------------------------------------+  <- --header-h ends here
| Recent                          Clear |  text-sm semibold muted; Clear is a 44 px text button
| (o) hamilton                       [x]|  48 px rows, tap = run it
| (o) ferrari                        [x]|
| (o) regulations                    [x]|
|                                       |
|  (keyboard)                           |
+---------------------------------------+
```

With no recent searches the area shows the hint instead:

```
| Searches titles and summaries of      |
| articles from the last 30 days.       |
| Related articles are found by         |
| meaning.                              |
```

(`text-base text-fg-muted`, 16 px gutters, 16 px from the strip. The "30 days" figure is the retention window, TID-021; confirm in question 7.)

### 2.2 Phone, results

```
+---------------------------------------+
| [<] [ hamilton                    (x)]|
+---------------------------------------+
| Searching Formula 1  Search all arti..|
+---------------------------------------+
| Matches                               |  h2, text-sm font-semibold text-fg-muted
| [img]  [Hamilton] and Ferrari find    |  <mark> on matched words (title)
|        pace in Qatar sprint           |
|        . Autosport . 2 h              |  unread: dot + accent feed name
| ------------------------------------- |
| [img]  Sprint report: Russell takes   |  read: normal weight, fg-muted title
|        the win                        |
|        ...Lewis [Hamilton] finished   |  snippet only because the match is in the summary
|        fourth after a late safety...  |
|        The Race . 1 d                 |
|                                       |
| Related            Similar in meaning |  h2 + hint (text-sm, fg-muted)
| [img]  Leclerc: Ferrari must fix ...  |  no highlight (no words matched)
|        Motorsport.com . 5 h           |
+---------------------------------------+
```

#### Header

| Element | Spec |
|---|---|
| Back | Left, 44 x 44, lucide `ArrowLeft`, `aria-label="Back"`. Behaviour above. |
| Field | `<form role="search" aria-label="Search Formula 1">` wrapping one `input type="search"`; fills the width between Back and the right gutter. 44 px high (`min-h-11`), `rounded-md border border-line-strong bg-sunken`, `pl-3`, text `text-base` (16 px minimum so iOS does not zoom), placeholder **Search Formula 1** in `fg-muted`. Attributes: `enterkeyhint="search"`, `inputmode="search"`, `autocomplete="off"`, `autocapitalize="off"`, `autocorrect="off"`, `spellcheck="false"`, `maxlength="100"`, `aria-label="Search Formula 1"` (the placeholder is not a name). Focus ring: the field always shows its ring (text fields always do, FLOWS TID-069). |
| Clear | Inside the field at the right, 44 x 44 hit area, lucide `X` 20 px, `aria-label="Clear search"`; only when the field has text. Clears, keeps focus in the field, keeps the scope, and returns to the empty-query state. |
| Right-hand actions | None. No Filters, no tick (search ignores Unread only; no bulk read). |
| `h1` | Exactly one `h1`, visually hidden: **Search Formula 1**. Document title `Search Formula 1 - Tidings`; with a query `"hamilton" in Formula 1 - Tidings`. |
| Glass | The same `glass-bar` header as the shell (FLOWS 1.5b); the strip is in the same fixed stack. |
| Focus on open | The field (not the `h1`): the person asked for it. This is the one exception to FLOWS 1.7. |
| Theme | Both themes use existing tokens only. |

#### Scope strip

| Element | Spec |
|---|---|
| Strip | Directly under the header, in the same fixed glass stack (so `--header-h` includes it and is re-measured, as it is for the offline banner). `min-h-11`, `px` gutter, `text-sm`, hairline `border-line` below. |
| Left text | **Searching Formula 1** ("Searching" in `fg-muted`, the scope name in `text-fg font-semibold`), one line, the name truncates. |
| Right button | Text button, `text-accent font-medium`, 44 px high hit area, no border: **Search all articles** while the scope is narrower than All; **Search Formula 1 only** once widened (it flips back). Absent when the scope is already All articles and there was never a narrower one. |
| Behaviour | Tap flips scope with `replace` (the path stays), keeps the query, re-runs it, keeps focus where it was and announces **Searching all articles** (polite). Results are replaced, not the layer. |
| 200% text | The strip wraps: the scope text on the first line, the button on its own line below, left aligned. Nothing clips. |

#### Results region

| Aspect | Spec |
|---|---|
| Container | `main`, single column `max-w-2xl`, 16 px gutters, at every width. No grid, no hero rows, no `grid-flow-dense`. Rows use the existing row component in a `search` variant (below). |
| Sections | `Matches` then `Related`, each an `h2` (`text-sm font-semibold text-fg-muted`, 16 px above, 4 px below) over a `ul`. A section with no rows has no heading, except Related while it is loading or unavailable (see states). With only one section present and no Related slot active, **no headings are drawn at all** (one ranked list needs none) but the live status still counts. |
| Matches heading | **Matches**. |
| Related heading | **Related** with, on the same line, the hint **Similar in meaning** (`text-sm font-normal`). Hint wraps under the heading at 200% text. |
| Order | Within a section, relevance as the server returns it (ties newest first). The user's Recommended order is not applied. |
| Pagination | Recommended: the server returns **the top 50 Matches and up to 10 Related**, no paging (question 3). If the API pages, use the existing end-of-list sentinel and "loading more" row for Matches; Related then loads after the last page. At the cap show **Showing the top 50. Try a more specific search.** (`text-sm text-fg-muted`, centred, 16 px padding) below Matches. There is no "You're all caught up" in search and no end-of-list spacer. |
| End of results, narrow scope | After the last row (after Related), a full-width outlined button, 44 px+, **Search all articles**, with the line **Not here? Try all your articles.** above it (`text-sm text-fg-muted`). It is the thumb-reachable twin of the strip's button, for the person who has read to the bottom. Not shown in All scope or while a section is still loading. |
| While scrolling | **Mark-read-on-scroll is off** in search (passing a result is not reading it). **Pull to refresh is off.** Dragging the results with the keyboard open closes the keyboard on touch (like a native list). Opening a result still marks it read per the setting. |
| Scroll root | The window, as lists. Scroll restored on Back from an article. |

#### Result row (search variant of the list row)

Everything about the row stays as it is (thumbnail left or text-only, title clamp 4 lines, unread dot and bold title, read title `font-normal text-fg-muted`, accent feed name, relative time, optional image, 96 px thumbnail box, `min-h-11`). The differences:

| Aspect | Spec |
|---|---|
| Layout | Never `hero`. Thumbnail or text-only only. An image that fails to load becomes text-only as today. |
| Link target | `<list path>/search/a/:entryId?q=...` so Back returns to the results. |
| Title highlight | The query is split into words of 2 or more characters, lower-cased and accent-folded, and each occurrence in the title (and in the snippet) is wrapped: `<mark class="rounded-sm bg-accent-subtle px-0.5 text-accent-subtle-fg">`. Matching is case and accent insensitive, whole text segments only (the title string is cut into plain text and mark children; it is never parsed as HTML). A word that appears many times is highlighted each time. Fuzzy hits (a typo matched by the server) have no highlight, which is accepted. Related rows get no highlight unless the words happen to appear. |
| Not colour alone | The highlight also changes the background shape (a padded chip), not only the hue; it is supplementary to the text itself, which is still readable without it. In forced-colours mode `mark` uses the system `Mark` colours. |
| Read rows | Dimmed exactly as in lists: `font-normal text-fg-muted` title. **No opacity is used** (contrast stays AA). A highlighted word in a read title still uses the mark pair, so it stays the clearest thing in the row. |
| Snippet | Shown on every width **only when no query word appears in the first 160 characters of the title** and a word appears in the summary: two lines max (`line-clamp-2`, `text-sm text-fg-muted`), the plain-text summary windowed to start about 40 characters before the first match, with a leading and trailing ellipsis where cut (`...Lewis [Hamilton] finished fourth...`). It explains why the row matched. From `lg` rows that already show a summary keep it (highlighted). |
| Feed name | Always shown (unchanged). In All scope it is what tells the Formula 1 story from the world news one. |
| Section dot | No badge per row for "Related": the section heading carries it. |

### 2.3 Typing behaviour

| Situation | Behaviour |
|---|---|
| Empty or whitespace only | Recent searches or the hint. No request. |
| 1 character | No request. Under the strip: **Type at least 2 characters.** (`text-sm text-fg-muted`). |
| 2 or more characters | After 300 ms with no keystroke, request. The previous request is cancelled if still running. The query is trimmed and runs of spaces collapse to one for the request; the field keeps exactly what was typed. |
| Enter / Search key | Runs at once (flushes the debounce). On a coarse pointer the field then blurs so the keyboard closes and results are visible. On a fine pointer focus stays. The query is saved to Recent. |
| Paste | Runs after the debounce as usual. Newlines are replaced with spaces. |
| Same query again | Served from the session cache instantly (no spinner), refreshed quietly. |
| Results already on screen, a new query typing | The old results stay until the new ones arrive (no flash, no skeleton, no layout jump). If the new request takes longer than 1.2 s the status line below appears. |
| Very slow request | After 1.2 s, **Still searching...** appears as a `text-sm text-fg-muted` line under the strip (inside the fixed stack it would move the content, so it is the first line of the results region instead). After 10 s the request fails (error state). |
| Query cleared | Back to Recent or hint; the old results are dropped. |
| Scope flipped | The same query re-runs in the new scope. |

### 2.4 States

| State | What shows |
|---|---|
| **Empty query** | Recent searches (up to 8), else the hint. Keyboard up. See 2.1. |
| **Too short** | **Type at least 2 characters.** No results region. |
| **Loading, nothing to show** | Matches skeleton: heading block (`bg-sunken animate-skeleton`, 4 rem wide) and four skeleton rows shaped like list rows (96 px thumbnail block plus three text bars), `aria-busy="true"`, `aria-label="Searching"` on the region. Related is not drawn until Matches settle, so the screen never shows two skeletons. No spinner. |
| **Loading Related** | Matches already shown. Below them the **Related** heading and two skeleton rows (`aria-busy`). Related never delays Matches. |
| **Results** | Matches, then Related (if any). Live status (below). |
| **Matches empty, Related has rows** | Above Related: a block, **No exact matches for "xyz".** (`text-base text-fg`, then `Showing related articles instead.` in `text-sm text-fg-muted`). Then the Related section with its heading. |
| **No results at all** (Matches and Related empty, Related not failed) | Centred `State` block. Title **No matches for "hamilton"** (the query in typographic quotes, `line-clamp-2 break-words` so a long query never overflows). Body, narrow scope: **Nothing in Formula 1 matches. Try different words, or search all articles.** Body, All scope: **Try fewer or different words.** Button, narrow scope only: **Search all articles** (primary, 44 px+, in the content's vertical middle, which is in the thumb zone on a short screen). |
| **Related unavailable** (AI paused for the day, no AI binding) | Matches shown normally. Where Related would be: the **Related** heading and **Related articles aren't available right now.** (`text-sm text-fg-muted`). No button. If Matches are also empty this line sits under the no-results block. |
| **Related failed** (request error or time-out) | The same place: **Couldn't load related articles.** with a text button **Try again** (44 px). Matches are unaffected. |
| **Offline** | The shared banner under the header stack (**You're offline. Showing saved articles.**), pushing content down (header stack re-measured). Queries already run this session show from cache. A query not in the cache shows the `State` block: title **Search needs a connection**, body **Reconnect to search Formula 1.** No button. The field and the scope strip stay usable (a cached query in the other scope may be there). Recent searches still show. |
| **Error** (500 or time-out on Matches) | Inline in the results region: **Something went wrong on our side.** with **Try again** (the shared state). The header and scope strip stay so the query can be edited. |
| **Rate limited** (429) | The last results stay; the shared toast **Too many requests. Try again in a minute.** |
| **Long titles** | Clamp at 4 lines as in lists. A match beyond the visible lines is explained by the snippet rule (160 characters). |
| **No images** | The text-only row layout, as in lists. |
| **Long query** | The field scrolls its text horizontally (native). The `State` title clamps to 2 lines. The document title truncates in the browser. |
| **Unknown list** (folder or feed deleted, bad ID) | The same as the list route: the existing not-found state; no search layer. |
| **Reduced motion** | No slide in or out, no drag parallax (the swipe still works as a jump), nothing else animates anyway. |
| **200% text** | Back stays 44 CSS px; the field takes the rest and grows in height with its text (`min-h-11`, rem padding); the strip wraps (above); rows reflow as in lists; no horizontal page scroll. |

If the backend returns **one blended list**: render it as one `ul` under no heading, keep the scope strip, the highlight and all states; the "Related" copy and its loading, unavailable and failed rows go away.

### 2.5 Recent searches

- **Yes.** Stored in `localStorage['tidings.recentSearches']` as a JSON array of strings, newest first, at most 8, case-insensitive de-duplication (a repeat moves to the top, keeping the newest casing). Every read and write is in try/catch (DS 9.4); the feature simply does not show if storage fails. Removed on sign-out (it is personal content, unlike theme). Never sent to the server.
- **Added** when the person presses Enter or Search, or opens a result from that query. Not on every debounced keystroke (that would record "ham", "hami", "hamil").
- **Query only, not scope.** Tapping a recent search runs it in the current scope.
- Row: `min-h-12` (48 px), `Clock` icon (20 px, `fg-muted`, `aria-hidden`) then the text (`text-base`, one line, truncated), and a **Remove** button at the right, 44 x 44, `X` icon, `aria-label="Remove hamilton from recent searches"`. The row's main area is a button: name **hamilton**, tap runs it and puts the text in the field. Rows are in a `ul` under an `h2` **Recent** with a text button **Clear** (44 px) right aligned: removes all, announces **Recent searches cleared.**, and focus moves to the field.
- Shown only while the field is empty. Hidden while offline? No: still shown, because tapping one may hit the session cache.

### 2.6 Wireframes: no results and Related unavailable

```
+---------------------------------------+
| [<] [ musical                     (x)]|
+---------------------------------------+
| Searching Formula 1  Search all arti..|
+---------------------------------------+
|                                       |
|       No matches for "musical"        |
|                                       |
|   Nothing in Formula 1 matches. Try   |
|   different words, or search all      |
|   articles.                           |
|                                       |
|        [ Search all articles ]        |
+---------------------------------------+
```

```
+---------------------------------------+
| [<] [ hamilton                    (x)]|
+---------------------------------------+
| Searching All articles  Search Form.. |   button now flips back: "Search Formula 1 only"
+---------------------------------------+
| Matches                               |
| [img] [Hamilton] the musical returns  |
|       to the West End                 |
|       . Guardian World . 3 h          |
| ...                                   |
| Related                               |
| Related articles aren't available     |
| right now.                            |
+---------------------------------------+
```

### 2.7 Desktop and tablet

- The layer covers only the content column from `lg` (the sidebar stays, no swipe), exactly as the article layer does; the header is the column's own header with Back, the field and the strip.
- The search row on the list is the same row at the top of the first column group (`lg:col-span-full`, `max-w-xl`). "/" opens search.
- Field, strip, rows and states are the same single column (`max-w-2xl`), centred. No hover-only behaviour; rows get `hover:bg-sunken` as lists do.
- Down arrow in the field moves focus to the first result link. Up arrow from the first result returns to the field.
- Tablet (768): the same, with wider gutters.

---

## Keyboard and screen reader

| Topic | Behaviour |
|---|---|
| Landmarks | `header` (banner) with a `form role="search"` labelled "Search Formula 1"; `main` for the results. One `h1` (visually hidden). Sections are `h2`. |
| Tab order | Back, field, Clear (when shown), scope button, then results top to bottom (each row is one link), then the Related retry or the widen button at the end. Skip link first as always. |
| Opening search | Focus lands in the field; the title announcement is the `h1` text via the document title change. |
| Live region | One polite `role="status"`, always in the DOM. Messages: **12 matches for hamilton in Formula 1** (when Matches settle with the whole list known) or **Matches for hamilton in Formula 1** (when the count is not known); **No matches for hamilton in Formula 1**; **3 related articles**; **Searching all articles** (on scope change); **Recent searches cleared.** Debounced: nothing is announced per keystroke. |
| Results | `aria-busy="true"` on the results region while loading, false after. Each section's `ul` is labelled by its `h2`. Each row's accessible name is what it is in lists (unread prefix, title, feed, time). `mark` is left as is; do not add `aria-label`s that would drop the surrounding text. |
| Keys | **/** opens search from a list. **Enter** runs now. **Escape** clears a non-empty field, then leaves search. **Down** from the field to the first result. **Home/End** inside the field behave as text. |
| Focus visible | The global ring; the field and the scope button show theirs always for keyboard users (`data-input="keyboard"`), the field also for touch (text fields always do). Ring offset 2 px, never negative on the row or the scope button. |
| Focus on exit | To the search row on the list (Back, swipe, Escape). After Back from an article, focus returns to the result row that was opened, as article Back does today. |
| Tap targets | Back 44, field 44, Clear 44, scope button 44 high, recent rows 48, Remove 44, Clear all 44, result rows at least 44 (they are 96 px thumbnails or text rows with 16 px padding). All in `rem` so they grow with text zoom. |
| Reduced motion | Section above. |
| Forced colours | `mark` uses `Mark` / `MarkText`; the field and the scope strip have real borders; the row button has a real border. |

---

## Colour and contrast (computed from DESIGN_SYSTEM section 3; no new tokens)

| Pair | Light | Dark | Needs |
|---|---|---|---|
| Highlight text (`on-accent-subtle`) on `accent-subtle` | 8.26 | 9.46 | 4.5 |
| Field and row placeholder (`text-muted`) on `sunken` | 6.02 | 7.44 | 4.5 |
| Typed text (`text`) on `sunken` | 14.26 | 13.86 | 4.5 |
| Field and search-row border (`border-strong`) on `bg` | 3.60 | 4.60 | 3.0 |
| Scope strip text (`text-muted`) on `bg` | 6.59 | 7.20 | 4.5 |
| Scope button and Clear / Try again (`accent`) on `bg` | 6.35 | 8.46 | 4.5 |
| Section heading and hints (`text-muted`) on `bg` | 6.59 | 7.20 | 4.5 |
| Clear (x) and recent icons (`text-muted`) on `sunken` or `bg` | 6.02 / 6.59 | 7.44 / 7.20 | 3.0 |
| Primary button label (`accent-fg` on `accent`) | 6.93 | 8.21 | 4.5 |
| Focus ring on `sunken` / on `bg` | 6.50 / 7.11 | 9.73 / 9.41 | 3.0 |

The header and strip sit on the glass over the page canvas; the worst blended case in FLOWS 1.5b still leaves the text pairs at 4.5:1 or better.

---

## Copy (every string)

| Where | Text |
|---|---|
| List search row | **Search all articles** / **Search Formula 1** / **Search {feed title}** |
| Field label and placeholder | **Search Formula 1** (the same words; label is not only the placeholder) |
| Back | **Back** |
| Clear button | **Clear search** |
| `h1` (hidden) | **Search Formula 1** |
| Document title | **Search Formula 1 - Tidings**; with a query **"hamilton" in Formula 1 - Tidings** |
| Scope strip | **Searching Formula 1** |
| Widen button | **Search all articles** |
| Narrow button (after widening) | **Search Formula 1 only** |
| Scope live status | **Searching all articles** / **Searching Formula 1** |
| Recent heading | **Recent** |
| Recent clear | **Clear** |
| Recent remove (label) | **Remove hamilton from recent searches** |
| Recent cleared (status) | **Recent searches cleared.** |
| Hint, empty query, no recent | **Searches titles and summaries of articles from the last 30 days. Related articles are found by meaning.** |
| Too short | **Type at least 2 characters.** |
| Still searching | **Still searching...** |
| Loading (label) | **Searching** |
| Matches heading | **Matches** |
| Related heading | **Related** |
| Related hint | **Similar in meaning** |
| Cap note | **Showing the top 50. Try a more specific search.** |
| End of results, narrow scope | **Not here? Try all your articles.** with button **Search all articles** |
| Matches empty, Related present | **No exact matches for "xyz".** and **Showing related articles instead.** |
| No results title | **No matches for "hamilton"** |
| No results body, narrow | **Nothing in Formula 1 matches. Try different words, or search all articles.** |
| No results body, All | **Try fewer or different words.** |
| No results button | **Search all articles** |
| Related unavailable | **Related articles aren't available right now.** |
| Related failed | **Couldn't load related articles.** with **Try again** |
| Offline banner | **You're offline. Showing saved articles.** (existing) |
| Offline state | Title **Search needs a connection**, body **Reconnect to search Formula 1.** |
| Error | **Something went wrong on our side.** with **Try again** (existing) |
| Rate limited toast | **Too many requests. Try again in a minute.** (existing) |
| Status, results | **12 matches for hamilton in Formula 1** / **Matches for hamilton in Formula 1** / **No matches for hamilton in Formula 1** / **3 related articles** |

Straight quotes are written above for the doc; the UI uses typographic quotes (" and ") around the query.

---

## Design system and build notes (no new tokens)

- Add to `DESIGN_SYSTEM.md` when built (a short section 13): the `mark` styling above, the search-row pattern (a field-shaped button), and the rule that ranked-result lists are single column with no hero rows.
- Query text can be personal: do not log `q` in Worker logs or analytics, send it as a `POST` body or with `Cache-Control: no-store`, and never put it in the session cache key beyond the SPA's own memory.
- `useSwipe`'s drawer swipe must be off on `/…/search` (Back is showing), and the article swipe-back (x = 5) should be enabled for the search layer by the same hook options as an article.
- Mark-read-on-scroll and pull to refresh are disabled for the search layer; both observe the window, so the layer should render in the same scroll root and simply not mount them.
- Tests the tester should add: scope flip keeps the path (Back returns to the original list), article round trip keeps `q` and scroll, no history entries in the installed app after enter, type, widen, open, Back, Back, the Related failure leaves Matches intact, 200% text with no horizontal scroll, and `mark` contrast in both themes.

---

## Questions for the PM or owner (recommended answers)

1. **Entry point.** The top-of-list search row (recommended) or a header icon? Recommended: the row; if the owner finds it too far from the thumb mid-list, swap it for a header icon and keep everything else.
2. **Does a chosen topic chip carry into the search scope?** Recommended: yes, because the topic is a view of All articles. Needs the backend to take `topic` with `q`. If not, search from All with a topic chosen searches All articles and the row says so.
3. **Result cap and paging.** Recommended: top 50 Matches and at most 10 Related per query, no paging in v1 (fewer reads on the free tier; people refine a search rather than scroll it). Paging is supported by the layout if the API has it.
4. **When does Related show?** Recommended: always below Matches when at least one article passes a similarity cut-off the backend sets, otherwise no section, so a precise search is not padded with weak guesses.
5. **Should searching include read articles?** Recommended: yes (this spec). Both shown, read dimmed.
6. **Highlights for fuzzy matches.** The client highlights exact words only. If the backend can return match offsets, the highlight can cover typo matches later; not needed for v1.
7. **How far back does search reach?** The hint says "the last 30 days", which is the retention window (TID-021). Confirm the number the backend actually searches (FTS or embeddings may cover less or more).
8. **Sort.** Relevance only. A "Newest first" switch for searches like "Hamilton" is plausible; recommended as a later story, not v1.
9. **Swipe-back cost.** Recommended: build search as a layer like the article (the installed app's swipe-back, no history). If that is too much for this story, use the plain sub-page fallback (header Back only) and raise the swipe as a follow-up.
10. **Privacy.** Queries and, for Related, their embedding go through Workers AI. Recommended: no query logging, as noted above, and say nothing new in the UI (same account, same Cloudflare account).
