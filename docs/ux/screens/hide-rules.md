# Screen spec: Hide rules ("Filters") and Show hidden

Story: TID-079 (owner request 2026-12-09, ADR 0023, spec §3.10 FR-HR-1 to FR-HR-8, §7.10, §8.10, §8.5, §11.1). Designed 2026-12-09, before build. Branch `tid-079-hide-rules-ux`.

**Updated 2026-12-10 (TID-087, ADR 0025):** topics are now tagged within about 12 minutes, so every wait note says 15 minutes, not 60 (the four strings listed in ADR 0025 section 3, and the matching alternative copy). Layout and states are unchanged.

Owner's words (2026-12-09, the two cases this design is checked against): in World news and Australian news "I don't care about any sport", and in the deals feed OzBargain puts state tags such as **[QLD]** in the title and "I'd like to auto hide" those. "Any filter placed on feeds (be it a single feed or a folder of feeds) should automatically be inherited by the 'all articles' feed."

Read with `../DESIGN_SYSTEM.md` (tokens; section 15 the glass header; **section 16 is new in this story**), `../FLOWS.md` (1.3 route map, 1.5a Filters panel, 2.11 this journey), `manage.md`, `topics.md` (the Settings sub-page pattern), `search.md` (result rows). Everything is CSS classes and CSSOM only (no `style` attributes, CSP). **No new colour tokens.**

Mock-ups (light and dark, 375 x 812, 18 screens in six sheets of three): `../reviews/tid-079-design/375-{light,dark}-sheet{1..6}.png`, drawn from `mock.html` in the same folder with the real tokens and the glass header. They show layout and colour, not final pixels. The index is at the end.

---

## Decisions in one place

| Decision | Choice | Why |
|---|---|---|
| Name in the UI | **Filter** everywhere a person sees it ("Add filter", "Filters for World news", "Filter deleted"). The verb is **hide** ("Hide articles by"). The list's own panel is also called "Filters"; it is the same word on purpose (the panel is where you turn Show hidden on, and its **Manage filters** link goes to the rules). The code and API keep "hide rule". | The spec and the story already call the screens "Filters" (AC11). A second word ("Rules") would give the owner two names for one thing. The panel and the rules page are one tap apart, so the shared word helps. |
| Add and edit | **One modal sheet**, `Sheet.tsx`, with the form scrolling inside it and the **preview line and the buttons fixed at its foot** (a `footer` slot on `Sheet`, design system section 16). Same sheet from Settings and from Manage. | The form is about 640 px tall at its fullest. A sheet's 85 dvh is 690 px on a tall phone and about 570 px on an iPhone SE, so Save and the preview would scroll out of sight. The preview is the feedback that matters and must stay visible. |
| The controls | **Segmented choices** (the Settings `Choice` pattern, extracted so both screens share it) for the two decisions that have 2 or 3 fixed options (Topic or Keyword; Title or Title or summary; All feeds, A folder or A feed). **Native `select`** for the long lists (28 topics, folders, feeds). | Segments are one tap and show every option; a native select gets the iOS wheel and Android list, is 100% accessible and handles 28 topics. No custom listbox to build. |
| Scope default | From Settings: **nothing chosen**, Save asks for one. From a feed or folder in Manage: that feed or folder, still changeable. | "All feeds" as a default is the one scope with a cost (a topic rule holds every article, see below). Making the owner choose it costs no taps and removes the accident. Manage already knows where you are. |
| Keyword vs "title or summary" | The two options are **Title** and **Title or summary**. | The summary is the article's first 300 characters (§6.5), and the rule matches in either field, so "or" is the true word. Backlog and spec use "title or summary". |
| Preview | Runs on its own **800 ms after the last change** once the rule is complete, in the fixed foot above the buttons. It never blocks saving. Capped per editor session (see Preview). | The owner asked to see the effect before saving. A preview reads many rows (ADR 0023 cost table), so it is debounced, cached by definition and capped. |
| Save | **Not optimistic.** The sheet waits for the server (it can refuse: duplicate, limit, daily cap) and shows errors inside the sheet. | A refused rule that had already "appeared" would have to be taken back. Toasts sit under a modal sheet, so errors belong in the sheet's banner. |
| Delete | **No confirmation. Optimistic row removal, then a toast with Undo** ("Filter deleted. 12 articles are back."). | AC11. It is cheap to undo and the toast says what changed. |
| Held articles (Q24 default) | Said in three places, in plain words: the editor note when a topic is chosen (a stronger warning for All feeds), the "Waiting for topics" reason on a row in Show hidden or search, and one line on the Filters page. | The owner will notice a quiet list or a late article. Saying it where the rule is made and where the article is parked turns it from a bug into a known cost. |
| Show hidden | A third switch in the list's Filters panel, with the view's count under its label. On, the list becomes the **hidden list** (own mode in the URL, `?hidden=1`), with a mode card at its top, a "Hidden articles" second line in the header and a dot on the Filters button. | One place, one switch, and the same panel the owner already uses for Unread only. A mode card plus the header line makes the mode impossible to miss and gives a one-tap way out. |
| Why each article is hidden | A line under the article's meta row: eye-off icon + "Hidden by Sport · World news folder" (or a clock + "Waiting for topics"). The same line marks a hidden result in search. | AC9 and AC10. One component, so the hidden list and search read alike. |
| Inherited filters are visible | A feed's or folder's Filters list has an "Also applies here" section (read-only) for the filters that reach it from its folder or from All feeds. | Otherwise "why is this feed empty?" has no answer in the place you would look. |
| Toasts above sheets | The toast layer moves **above** the sheet layer. | Undo for a delete made inside a Manage sheet would otherwise be hidden behind the sheet. A one-line change in `Toasts.tsx` (section 16). |

---

## 1. Words (use these, nowhere else)

| Say | Never say | Where |
|---|---|---|
| filter, filters | rule, hide rule | everything a person reads |
| hide, hidden | blocked, muted, removed | "Hide articles by", "Hidden articles", "Hidden by Sport" |
| Topic, Keyword | tag, term | the two kinds. (Topics are "tagged" only in the held copy: "until Tidings has tagged them".) |
| Waiting for topics | pending, queued, held (held is the spec's word, not the owner's) | the parked state |
| Show hidden | Hidden view | the switch |
| All feeds | Everywhere, global | the widest scope |

Keywords are always shown in typographic quotes, as text: &ldquo;[QLD]&rdquo;, so the exact characters and any spaces are visible.

---

## 2. Where everything is

| Surface | Route or opener | What is there |
|---|---|---|
| Settings row | `/settings`, Reading list, after Topics | "Filters" with a one-line summary, opens the page |
| **Settings, Filters** | `/settings/filters` (sub-page: Back, `h1` "Filters", no actions in the pill) | Every filter grouped by scope, Add, Edit, Delete |
| Manage folder row | `/manage`, a third icon button (eye-off) between Rename and Delete | Opens "Filters for {folder}" (sheet) |
| Manage feed sheet | the feed's options sheet, a "Filters" button after Move to folder | Opens "Filters for {feed}" (sheet) |
| Editor | a sheet opened from either place above | Add and Edit |
| List Filters panel | the Filters button on All, folder and feed lists | the **Show hidden** switch and a **Manage filters** link |
| Hidden list | the same list route with `?hidden=1` | hidden and held articles, each with its reason |
| Search | the existing search layer | hidden results marked |

Back behaviour for `/settings/filters` is `FLOWS.md` 1.6 (history first; opened directly it goes to `/settings` with `replace`). The drawer's edge swipe is off there, as on every sub-page.

---

# Part A. The rule editor (add and edit)

Mock-ups: sheet 1 (screens 1 to 3) and sheet 2 (screens 4 to 6).

## A1. Phone 375 x 812, adding a keyword filter in a folder (the OzBargain case)

```
+---------------------------------------+
|  (the page behind, under the scrim)   |
+---------------------------------------+  top of sheet, rounded 16
| Add filter                            |  h2 (text-lg semibold)
|                                       |
| Hide articles by                      |  legend, text-base medium
| [    Topic    ] [ *Keyword*  ]        |  segmented, 2 columns, 44 px
|                                       |
| Keyword                               |  label
| [ [QLD]|                         ]    |  text field, 48 px, 16 px text
| Matches this exact text anywhere,     |  helper, text-sm muted
| even inside a word. Capitals don't    |
| matter.                               |
|                                       |
| Look in                               |  legend (Keyword only)
| [ *Title*  ] [ Title or summary ]     |
|                                       |
| Where                                 |  legend
| [All feeds] [*A folder*] [ A feed ]   |  segmented, 3 columns
| Folder                                |  label (select)
| [ Deals                        v ]    |  select, 48 px
|                                       |  <- the body scrolls to here
+---------------------------------------+  hairline, fixed foot
| Would hide 24 articles now (9 unread).|  preview, role=status
| [ Cancel ] [   Save filter       ]    |  48 px, primary 1.5x wider
+---------------------------------------+  safe-area inset below
```

With a topic chosen the middle changes (screen 2):

```
| Hide articles by                      |
| [ *Topic*  ] [   Keyword    ]         |
| Topic                                 |
| [ Sport                        v ]    |  select of the 28 topics, A to Z
| Where                                 |
| [All feeds] [*A folder*] [ A feed ]   |
| Folder                                |
| [ World news                   v ]    |
| (i) New articles in World news show   |  info banner (the wait note)
|     up to 15 minutes late, while      |
|     Tidings works out their topic.    |
```

### A2. Controls

| # | Control | Spec |
|---|---|---|
| 1 | Title | `Sheet` title. **Add filter** or **Edit filter**. |
| 2 | **Hide articles by** (what kind) | `fieldset` with a `legend`; two radios styled as segments: **Topic**, **Keyword**. Default Topic. `min-h-11`, `rounded-md`, `border-line-strong`; chosen: `border-2 border-accent bg-accent-subtle font-semibold text-accent-subtle-fg` (shape, weight and colour, never colour alone). Switching keeps what was typed or picked in the other kind, so switching back loses nothing. |
| 3a | **Topic** (when Topic) | Label "Topic" and a native `select`, `min-h-12`, `text-base` (16 px stops the iOS zoom), `rounded-md border border-line-strong bg-sunken px-3`, with a `ChevronDown` (`appearance-none`, icon `pointer-events-none`). First option "Choose a topic" (empty, selected). Then the active topics from `GET /api/topics`, **A to Z by name** (so Sport is easy to find; the chip order is the owner's, this is a picker). |
| 3b | **Keyword** (when Keyword) | Label "Keyword", `text` input (`TextField` from `auth/ui`), `autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}`, no placeholder. Helper (always shown, `text-sm text-fg-muted`): **Matches this exact text anywhere, even inside a word. Capitals don't matter.** The longer caveat (A to Z only; accents and symbols match as typed) is on the Filters page's "About filters" list, where there is room. Trimmed on save, 2 to 100 characters. Pasted line breaks are stripped by the input. |
| 4 | **Look in** (Keyword only) | Radios as segments: **Title** (default), **Title or summary**. Helper under it: **The summary is the start of the article, about 300 characters.** |
| 5 | **Where** (the scope) | Radios as segments: **All feeds**, **A folder**, **A feed**. No default from Settings (see Decisions). "A folder" is `aria-disabled` and dimmed when the owner has no folders, with the helper **You have no folders yet.** under the group; likewise "A feed" with **You aren't following any feeds yet.** |
| 6 | **Folder** or **Feed** (when chosen) | Label "Folder" or "Feed" and a native `select` as in 3a. First option "Choose a folder" / "Choose a feed". Folders A to Z. Feeds are grouped with `optgroup` by folder name ("No folder" last), each A to Z by display title. Each kind remembers its own pick. |
| 7 | Notices | In the body, below the scope: the wait note (A4). Errors go at the **top** of the body (A6). All use the existing `BannerSlot` tones: info, warning, error. |
| 8 | **Foot (fixed)** | A hairline above it. **Preview line** (A3), then **Cancel** and **Save filter** side by side, each `min-h-12`; Save is the primary (accent) and takes more width (the right thumb). This is the one sheet where the buttons sit side by side instead of stacked (the other sheets have short bodies); it keeps the foot to about 110 px. The foot sits above `env(safe-area-inset-bottom)`. |

Defaults by where the editor was opened:

| Opened from | Hide articles by | Where |
|---|---|---|
| Settings, Add filter | Topic | nothing chosen |
| Manage folder "Filters for X", Add filter | Topic | **A folder**, X |
| Manage feed "Filters for X", Add filter | Topic | **A feed**, X |
| Edit (anywhere) | the filter's kind | the filter's scope; Title or Title or summary as saved |

### A3. The preview ("how many it would hide now")

`POST /api/hide-rules/preview` returns `{ matches, unread }`: the articles you already have that the filter would hide now.

| State | Foot line (`text-sm`, `role="status"`, `aria-live="polite"`, `aria-atomic`, `min-h-10` so nothing jumps) |
|---|---|
| Incomplete (no topic, keyword under 2 characters, no scope) | **Fill this in to see how many articles it would hide.** (`text-fg-muted`) |
| Counting | a 14 px skeleton bar (`bg-sunken animate-skeleton`, 60% wide) and the sr-only text **Counting your articles** |
| Result | **Would hide 24 articles now (9 unread).** The two numbers are `font-semibold`. 1 is "1 article", "(1 unread)"; none unread is "(none unread)". Numbers use `toLocaleString`. |
| Zero | **No current articles match. New ones that do will be hidden.** |
| Failed | **Couldn't count your articles. You can still save.** (`text-fg-muted`) |
| Offline | **You're offline. Filters can't be saved.** (Save is `aria-disabled`.) |
| Paused (the session cap) | **Preview paused.** with a text button **Check again** (44 px). Save is unaffected. |

Rules for when it runs:

1. It runs **800 ms after the last change** to the kind, topic, keyword, "look in" or scope, and only when the filter is complete. Never per keystroke. An earlier request still in flight is aborted.
2. The result is cached by the filter's definition for the life of the sheet, so switching back and forth is free.
3. **At most 6 requests a sheet session.** After the sixth, the line says "Preview paused. Check again" and a press of Check again runs one more. (Cost: ADR 0023 puts a preview at up to about 78,000 rows read on a very large scope, and "a few a day" in its budget. The cap is a UX-side limit pending the PM's answer, see Open questions.)
4. It is the same number the Save will act on, but it is an estimate: articles arriving meanwhile are not in it. The toast after saving gives the real figure.
5. In **edit** mode the line describes the filter as edited, not the difference from the saved one.

### A4. The wait note (held articles, Q24 default)

A topic filter needs the article's topic, and topics usually arrive within 15 minutes of the article (§7.9, ADR 0025). Under the default (ADR 0023 §4, wait until tagged), articles in a topic filter's scope are held until tagged. Keyword filters are never delayed. The editor says so as soon as it is true. The live region means a screen reader hears it appear.

| Kind | Where | Note |
|---|---|---|
| Keyword | any | none |
| Topic | not chosen yet | info: **New articles show up to 15 minutes late, while Tidings works out their topic.** |
| Topic | A folder or A feed (chosen) | info, naming it: **New articles in World news show up to 15 minutes late, while Tidings works out their topic.** (the folder's or feed's name; a very long name is truncated to 40 characters with an ellipsis here) |
| Topic | **All feeds** | **warning** (`TriangleAlert`, `bg-warning-subtle`): **Every new article will wait.** Tidings works out each article's topic before this filter can apply, usually within 15 minutes. Everything you follow will arrive up to 15 minutes late. A keyword filter has no delay. |

The "All feeds" warning is not a confirmation step: Save is not blocked. It is bold at the first words and uses a different colour and icon from the info note so it cannot be read as the same thing. The same warning appears as one line on the filter's row afterwards (B2). If the owner answers Q24 "show then hide", see the table at the end.

### A5. Validation (on Save, client side first)

Validation runs when Save is pressed, as in `NameSheet`, and clears a field's error when that field changes. On failure focus moves to the first invalid control and the sheet scrolls it into view; every error is also in a `role="alert"` sr-only region. Error text sits under the field with the `CircleAlert` icon, the field gets `border-2 border-danger` and `aria-invalid`, and the helper becomes sr-only (the `TextField` behaviour).

| Field | Error |
|---|---|
| Topic not chosen | **Choose a topic to continue.** |
| Keyword empty | **Enter a keyword to continue.** |
| Keyword under 2 characters (trimmed) | **Use at least 2 characters.** |
| Keyword over 100 | **Use 100 characters or fewer.** |
| Keyword has control characters | **Use plain text, with no line breaks.** |
| Scope not chosen | **Choose where this applies.** (under the Where group) |
| Folder not chosen | **Choose a folder to continue.** |
| Feed not chosen | **Choose a feed to continue.** |

### A6. Saving and errors from the server

Saving: Save reads **Saving...**, both footer buttons are `aria-disabled`, the body is `inert`. It waits up to 20 seconds, then fails as a network error.

Server answers show as a **banner at the top of the sheet body** (`role="alert"`; the body scrolls to the top). The sheet stays open and everything typed stays.

| Answer | Banner (error tone unless noted) |
|---|---|
| `201` / `200` | The sheet closes, focus returns to what opened it, a toast says what changed: **Filter added. 38 articles hidden.** / **Filter added.** (none changed) / **Filter saved. 12 articles hidden, 3 back.** (zero parts left out; 1 is "1 article hidden") |
| `400 validation_failed` (a case the client missed) | **That filter isn't valid. Check it and try again.** |
| `404 not_found` (the folder or feed was deleted meanwhile) | **That folder or feed no longer exists. Choose another.** The lists refetch; the stale pick is cleared. |
| `409 conflict` | **You already have this filter.** |
| `422 limit_reached` | **You have 100 filters, which is the limit. Delete one to add another.** |
| `429 rate_limited` **with `details.wouldChange`** (the daily cap, FR-HR-8) | **Too many changes today.** This filter would change about 4,200 articles, more than Tidings can update in one day. Try again after 11:00 am, or choose a single feed or folder. You can still delete filters. (screen 5) |
| `429 rate_limited` without `details` (the ordinary request limit) | the shared toast **Too many requests. Try again in a minute.** (no banner) |
| Network error, `5xx`, 20 s timeout | **Couldn't save the filter. Check your connection and try again.** |
| Offline | no request is made. The foot says **You're offline. Filters can't be saved.** and Save is `aria-disabled`. |
| `401` | the shared "Your session ended. Sign in again." flow |

The daily-cap banner details:

- **The time** is the `Retry-After` seconds turned into the owner's local time with `Intl.DateTimeFormat` (hour and minute). It is today's time when it is on today's date, otherwise **Try again tomorrow after 10:00 am**. With no `Retry-After`, **Try again tomorrow.** (00:00 UTC is 10:00 or 11:00 in the owner's Australian time, which is why the clock time matters: "midnight" would be wrong.)
- **The number** is shown only when `details.wouldChange` is a number, as "about 4,200 articles". See Open questions on its unit.
- Nothing was written. **Save becomes `aria-disabled` until any control changes** (a narrower scope may be allowed). The preview still works.
- "You can still delete filters" is true (delete is never refused, ADR 0023 §5). It is there so the owner knows how to make room.

### A7. Keyboard and screen reader

- The sheet is a dialog labelled by its title; focus starts on the **checked "Hide articles by" radio** (`data-autofocus`, so no keyboard opens on touch), Tab stays inside, Escape closes (back to the Filters list sheet when it came from one), the scrim closes, focus returns to the opener.
- Radios are native, so the arrow keys move within a group and Space or Enter selects. Selects are native.
- Enter in the Keyword field submits.
- Each group is a `fieldset` with a visible `legend`. The selects and the field have visible labels. Helper and error text are tied with `aria-describedby`.
- Changing "Hide articles by" or "Where" reveals fields without moving focus (no context change on input).
- The preview and the wait note are live regions (polite); errors are alerts.

---

# Part B. Where the filters live

## B1. The Settings row

Mock-up: sheet 3, screen 7. In `/settings`, the Reading list, **after Topics** (the same link-row pattern as `TopicsLink`: 56 px, label, a `text-sm text-fg-muted` summary line, `ChevronRight`, one `Link`, `replace` in the installed app).

| State | Summary line | Accessible name |
|---|---|---|
| none | **None yet** | Filters, none yet |
| some | **3 filters** (**1 filter**) | Filters, 3 filters |
| loading, nothing cached | no summary line until it loads (no placeholder, so nothing shifts when it arrives; the row is 56 px either way) | Filters |

## B2. Settings, Filters (`/settings/filters`)

Mock-ups: sheet 3, screens 8 and 9; sheet 6, screens 17 and 18. Chrome: Back disc, `h1` **Filters**, no actions in the pill. Document title `Filters - Tidings`.

```
+---------------------------------------+
| (<)  [        Filters          ]      |  glass header
+---------------------------------------+
| [+            Add filter            +]|  primary, 48 px (as Manage's Add feed)
|                                       |
| Hide a topic or a word from your      |  text-base muted
| lists. Hidden articles stay out of    |
| All articles and your unread counts.  |
|                                       |
| +-----------------------------------+ |
| | (@) All feeds                     | |  scope heading row, an h2
| |-----------------------------------| |
| | "sponsored"                [e] [t]| |  rule row, 56 px+
| | Keyword in title or summary       | |
| +-----------------------------------+ |
| +-----------------------------------+ |
| | [] Deals                  Folder  | |
| |-----------------------------------| |
| | "[QLD]"                    [e] [t]| |
| | Keyword in title                  | |
| +-----------------------------------+ |
| +-----------------------------------+ |
| | [] News / Aus             Folder  | |
| | Sport                      [e] [t]| |
| | Topic                             | |
| +-----------------------------------+ |
| (... World news, then any Feeds ...)  |
|                                       |
| About filters                         |  h2
|  . Keywords match the exact text ...  |
|  . Topic filters wait for each new .. |
|  . Hidden articles aren't deleted ... |
+---------------------------------------+
```

| Element | Spec |
|---|---|
| Add filter | `min-h-12 w-full rounded-md bg-accent text-accent-fg`, `Plus`, opens the editor with no scope chosen. It is at the top, like Manage's Add feed; the page is short (a handful of filters), so it is within reach. `aria-disabled` offline. |
| Intro | `text-base text-fg-muted`: **Hide a topic or a word from your lists. Hidden articles stay out of All articles and your unread counts.** |
| Groups | One card per scope that has at least one filter: **All feeds** first, then **folders A to Z**, then **feeds A to Z** (case-insensitive, as Manage). A scope with none is not listed. Each card is a `section` labelled by its heading. Card: `rounded-md border border-line bg-surface`; heading row `min-h-11 px-3`, an `h2` (`text-base font-semibold`, truncates), a decorative icon (`Globe`, `Folder`, `Rss`, `size-5 text-fg-muted`) and a `text-sm text-fg-muted` word at the right: nothing for All feeds, **Folder**, **Feed**. Rows are `divide-y divide-line`. |
| Rule row | `min-h-14`, a text column and **Edit** and **Delete** icon buttons, each `size-11` (the Manage folder row pattern). Line 1 `text-base font-medium`, `break-words`: the topic name (**Sport**) or the keyword in quotes (**&ldquo;[QLD]&rdquo;**). Line 2 `text-sm text-fg-muted`: **Topic**, **Keyword in title**, or **Keyword in title or summary**. A keyword is text (React escapes it) and `break-all` if it has no break. Within a scope, oldest first (the API order). |
| All-feeds topic warning | A topic filter on All feeds has a third line: `TriangleAlert` + **Delays all new articles by up to 15 minutes.** (`text-sm text-warning-subtle-fg`, icon plus words). |
| Edit, Delete names | `aria-label` **Edit filter: hide Sport in World news** / **Delete filter: hide &ldquo;[QLD]&rdquo; in Deals**. For All feeds, "in All feeds". |
| About filters | An `h2` and four bullets (`text-sm text-fg-muted`): (1) **Keywords match the exact text anywhere, even inside a word. A to Z ignore capitals; accents and symbols match as typed.** (2) **Topic filters wait for each new article to be tagged, usually within 15 minutes. Keyword filters apply at once.** (3) **Hidden articles aren't deleted. In any list, open Filters and turn on Show hidden.** (4) **Deleting a filter brings its articles back.** |

Empty (screen 17): the Add filter button, and below it a centred block: **No filters yet** (title, `text-lg font-semibold`) with the body **Hide Sport from a news folder, or a [QLD] tag from a deals feed. A filter applies to new articles too.** No "About filters" list when there is nothing to explain.

### States (Settings, Filters)

| State | What shows |
|---|---|
| Loading, nothing cached | Add filter stays, two skeleton cards (a heading bar and two 56 px row blocks, `bg-sunken animate-skeleton`), `aria-busy="true"`, label **Loading filters** |
| Loading, cached | The list at once from cache, refreshed quietly |
| Error | `role="alert"` card, `bg-danger-subtle text-danger-subtle-fg`: **Couldn't load your filters. Check your connection.** with **Try again** (44 px). Add filter stays but is `aria-disabled` (adding to a list that did not load would hide a conflict) |
| Offline, cached | The list shows. The shell banner reads **You're offline. Changes can't be saved.** Add, Edit and Delete are `aria-disabled` and dimmed (the Add button 55%). A press shows the toast **You're offline. That change wasn't saved.** (screen 18) |
| Offline, nothing cached | The error card with **Filters aren't available offline.** and no button |
| Saving | In the sheet (A6). The page is unchanged until it closes |
| Long names | A heading truncates to one line; a keyword wraps (`break-words`, up to about 3 lines at 100 characters); the buttons keep 44 px |
| 100 filters | Add filter stays enabled; saving a 101st shows the `limit_reached` banner (A6) |
| Large text (200%) | Rows grow; the two icon buttons stay 44 px at the right, the text column wraps; the heading row wraps its kind word under the name |

## B3. Manage

Mock-ups: sheet 4, screens 10 to 12.

**Folder row.** The row gains a third icon button, **between Rename and Delete**: lucide `EyeOff`, `size-11`, name **Filters for World news, 1 filter** (**none** when there are none). The count line becomes **5 feeds · 1 filter** (only when there is at least one; `plural`). At 375 px the name column keeps about 163 px; at larger text the actions wrap under the name as the row already does. Opens "Filters for {folder}".

**Feed row.** The folder line becomes **World news · 1 filter** when the feed has filters of its own (inherited ones are not counted here). The row's `aria-describedby` already points at that line.

**Feed options sheet.** One new button, **after Move to folder**: **Filters**, `justify-between`, `EyeOff` icon and the word at the left, and at the right `text-sm text-fg-muted` **None** or **2**. Opens "Filters for {feed}". (Order: Rename, Move to folder, Filters, Change feed address, Unsubscribe, Cancel.)

**"Filters for {name}" sheet** (`Sheet`, title **Filters for World news**; a long name wraps). Screen 12.

```
| Filters for World news                |
| These hide articles from World news.  |  text-sm muted
| They also leave All articles and your |
| unread counts.                        |
| +-----------------------------------+ |
| | Sport                      [e] [t]| |  this scope's filters
| | Topic                             | |
| +-----------------------------------+ |
| Also applies here                     |  h3, text-sm semibold muted
| +-----------------------------------+ |
| | "sponsored"                       | |  read-only
| | Keyword in title or summary .     | |
| |   from All feeds                  | |
| +-----------------------------------+ |
| Edit these in Settings                |  link, 44 px
| [+          Add filter             +] |  primary, data-autofocus
| [             Done                  ] |
```

- Intro: **These hide articles from World news. They also leave All articles and your unread counts.** (for a feed: "from The Verge").
- **No filters here yet:** the card is replaced by **No filters on this folder yet.** (`text-base text-fg-muted`); for a feed, "on this feed".
- **Also applies here** is shown only when something reaches this scope from above: for a folder, the All feeds filters; for a feed, its folder's filters and the All feeds ones. Each row is read-only, `text-sm text-fg-muted` second line **Keyword in title or summary · from All feeds** or **Topic · from the Deals folder**. **Edit these in Settings** is a `Link` to `/settings/filters` (closes the sheet, `replace` in the installed app).
- Edit and Delete work as in Settings. Edit opens the editor in place of this sheet; Cancel or Save returns to this sheet with the list refreshed and focus on the row's Edit button (Add: on Add filter). **Done** and the scrim close the whole stack. Escape closes the top sheet only.
- Focus on open goes to **Add filter** (`data-autofocus`), the thing most people open it for.
- States: loading is two skeleton rows (**Loading filters**); an error is the banner **Couldn't load your filters. Check your connection.** with **Try again**; offline is as B2 with the banner already shown by the shell.

## B4. Delete, with Undo

Mock-up: sheet 3, screen 9.

1. Tap the bin. **The row disappears at once** (optimistic) and the request is sent. No confirmation.
2. When the server answers, the shared Undo toast appears (5 seconds, pauses on touch and focus): **Filter deleted. 14 articles are back.** with **Undo**. One article: **1 article is back.** None changed: **Filter deleted.**
3. **Undo** creates the same filter again (same scope, kind, text and "look in") and the toast becomes **Filter restored.** The articles it hid are hidden again.
4. Failure of the delete: the row comes back and an error toast says **Couldn't delete the filter. Try again.**
5. Failure of Undo: **Couldn't restore the filter. Add it again.** If the daily cap refuses it: **Can't restore it today: too many changes. Add it again after 11:00 am.** (See Open questions: the PM may exempt Undo.)
6. Focus after a delete moves to the next row's Delete button, else the previous row's, else **Add filter**. An emptied scope's card disappears (focus goes to the previous card's last Delete, else Add filter).
7. The toast layer must sit **above sheets**, so the same toast works from inside a Manage sheet (section 16).

---

# Part C. Show hidden

Mock-ups: sheet 5 (screens 13 to 15) and sheet 6 (screen 16).

## C1. The switch in the Filters panel

The panel (`FilterPanel`, `min(86vw, 20rem)`, revealed under the page below `lg`, an overlay from `lg`) gains, after Recommended order and before Refresh:

```
| Filters                          [X]  |
| Unread only                    (=o)   |
| Recommended order              (o=)   |
| Show hidden                    (o=)   |  label
| 14 articles                           |  count line, text-sm muted
| Manage filters                     >  |  link row, 44 px
| [       Refresh          ]            |
```

| Part | Spec |
|---|---|
| Switch | Same `Switch` row as its neighbours (`min-h-12`, `role="switch"`, 24 px control). A two-line label: **Show hidden** then the count line. The input is named by the label and described by the count line (`aria-describedby`), so a screen reader says "Show hidden, switch, off, 14 articles". |
| Count line | The count of this list's hidden and held articles from `GET /api/counts/hidden?view=&id=`. Requested **when the panel opens** (cached count shown at once while it refetches), never polled. |
| Manage filters | A link row (`ChevronRight`, `text-base font-medium text-accent`, `min-h-11`) to `/settings/filters`. Closes the panel, `replace` in the installed app. Shown always. |
| Unread only while Show hidden is on | Stays visible, **keeps its value**, but its label and switch are dimmed to 55% and `aria-disabled`, with the hint **Not used while showing hidden articles** under it (the hint is not dimmed: full `text-fg-muted`). The hidden list ignores Unread only (§8.10). |
| Recommended order while Show hidden is on | Not shown (the hidden list is newest first, and `sort=recommended` is refused). It returns when Show hidden is switched off, if Unread only is on. |
| Toggling | Applies at once, panel stays open, `replace` in history (like Unread only). It sets or removes `?hidden=1`. Turning it on **drops `?topic=`** (the chip row is hidden in this mode and the API refuses both); turning it off returns to the list without the topic. A polite status says **Showing hidden articles in World news.** / **Showing World news.** |
| Filters button | The accent dot on the header's Filters button shows while Show hidden is on (it is not the state the owner starts lists in). |

Count line states:

| State | Line | Switch |
|---|---|---|
| 14 | **14 articles** (`toLocaleString`) | usable |
| 1 | **1 article** | usable |
| capped | **1,000+ articles** | usable |
| 0, switch off | **Nothing hidden here** | `aria-disabled`, dimmed (nothing to show) |
| 0, switch on (the last rule was just deleted) | **Nothing hidden here** | **usable**, so the owner can turn it off |
| Counting, nothing cached | **Counting...** | usable |
| Failed | **Couldn't count** | usable |
| Offline, nothing cached | **Not available offline** | `aria-disabled` |

## C2. The hidden list (`?hidden=1`)

Screen 14. The route is the list's own (`/all`, `/folders/:id`, `/feeds/:id`) with `?hidden=1`; Back from an article opened from it returns here at the same scroll.

```
+---------------------------------------+
| [=]  [  World news        ] [Q] [=*]  |  header: second line "Hidden
|      [  Hidden articles   ]           |  articles"; no tick; dot on Filters
+---------------------------------------+
| +-----------------------------------+ |
| | (/) Hidden articles               | |  mode card (not a heading)
| | Your filters keep these out of    | |
| | your lists and unread counts.     | |
| | Articles marked Waiting for       | |
| | topics are held until Tidings has | |
| | tagged them, usually within 15    | |
| | minutes.                          | |
| | [      Back to normal list      ] | |
| +-----------------------------------+ |
| [img] Lewis Hamilton wins the sprint  |
|       . BBC News . 40 m               |
|       (clock) Waiting for topics      |
| [img] Premier League: title race ...  |
|       . Guardian World . 3 h          |
|       (/) Hidden by Sport . World ... |
| [img] Wallabies name unchanged side   |  read row: normal read styling
|       ABC News . 5 h                  |
|       (/) Hidden by Sport . World ... |
```

| Part | Spec |
|---|---|
| Header | Title is the list's name. The **second line** (the slot that shows "31 unread" in the normal list) reads **Hidden articles**. The tick (Mark all as read) is not shown. The Search and Filters buttons stay; Filters has the accent dot. Document title **Hidden - World news - Tidings**. The h1 is unchanged; the second line is the usual sibling `<p>`. |
| Topic chips | Not shown (All articles). |
| Mode card | The first thing in the list's content, scrolls away with it. `rounded-md border border-line bg-surface p-3`. A `section` with `aria-label="Hidden articles"`; its title line is a `<p>` (an `h2` would join the article titles in the heading list). `EyeOff` icon + **Hidden articles** (`text-base font-semibold`), then `text-sm text-fg-muted`: **Your filters keep these out of your lists and unread counts. Articles marked Waiting for topics are held until Tidings has tagged them, usually within 15 minutes.** Then **Back to normal list** (full width, `min-h-11`, `border border-line-strong bg-surface`). It spans the whole grid from `lg` (`lg:col-span-full`). |
| Rows | The normal `ArticleRow` (same layouts, grid from `lg`), read and unread both, **read rows keep the read styling** (muted, normal weight) and unread keep the dot and bold. Hidden is **not** shown by dimming (dimming already means read). Newest first. |
| Reason line | A third line in the row's text column, after the title (and summary) and the meta line: a 16 px `EyeOff` (or `Clock` for held), `text-sm leading-snug text-fg-muted`, up to 2 lines. Icon plus words, never colour. It is inside the row's link, so it is part of the row's accessible name. |
| Mark read on scroll | **Off** in this mode (as in search: this is a place to look, not a reading queue; hidden articles are not in your counts). Opening an article follows the setting "Mark as read when opened". Pull to refresh stays as everywhere. |
| Article from here | Opens as any article. Previous and Next walk the hidden list; Back returns to it. |

**The reason text** (`hiddenBy` is the ID of the oldest matching filter; the client finds it in the cached filters, `['hideRules']`, which it fetches when this list or search first shows a hidden row):

| Row is | Reason line |
|---|---|
| A topic filter on a folder | **Hidden by Sport · World news folder** |
| A topic filter on a feed | **Hidden by Sport · this feed** |
| A topic filter on All feeds | **Hidden by Sport · All feeds** |
| A keyword filter on a folder | **Hidden by &ldquo;[QLD]&rdquo; · Deals folder** |
| A keyword filter on a feed or All feeds | **Hidden by &ldquo;[QLD]&rdquo; · this feed** / **· All feeds** |
| Held: `hidden` with no `hiddenBy` | **Waiting for topics** (`Clock` icon) |
| The filter is not in the cache (just deleted, or filters not loaded yet) | **Hidden by a filter** |

A keyword's quoted text is text and truncates to 30 characters with an ellipsis in this line. A folder name wraps.

### States (hidden list)

| State | What shows |
|---|---|
| Loading | The list's existing skeleton rows (**Loading articles**). The mode card shows at once. |
| Empty | Title **Nothing hidden here**, body **Articles your filters hide in World news will show here.** Buttons: **Back to normal list** and **Manage filters**. (No "All caught up" art.) |
| Error | The list's existing **Something went wrong on our side.** with **Try again**; the mode card stays |
| Offline, this list was opened before | Cached rows, with the shared banner |
| Offline, never opened | Title **Hidden articles aren't saved on this device**, body **Reconnect to see them.**, button **Back to normal list** |
| Held rows | Their reason is **Waiting for topics**; they leave this list on their own when tagged (to the normal list, or to a Hidden by reason) |
| Very long titles, no images | As every list (`line-clamp-4`, `break-words`; a text-only row has no image box) |

## C3. Getting back to the normal view

Any one of these, and the URL loses `?hidden=1` (`replace`):

1. **Back to normal list** in the mode card, or in the empty state (the nearest one: top of the list).
2. The **Show hidden** switch in the Filters panel (the Filters button, which wears the dot, is always in the fixed header).
3. Opening the same list from the drawer starts it in the normal view (the drawer's links carry no `hidden` parameter).
4. In a browser tab, Back leaves the list (the mode changes with `replace`, so it is not a history step); this is the same as Unread only.
5. The mode is **not remembered** across launches (it is only in the URL).

Why not a fixed bar or a floating button: the header already carries the state (second line and dot), the panel is one tap from the header, and a fixed layer would cost reading space and a new z-index. See Open questions only if the owner finds it hard to leave.

## C4. Held articles

"Waiting for topics" is the owner-visible side of the Q24 default. Where it appears: the editor's wait note (A4), the one-line warning on an All-feeds topic filter (B2), the hidden list's reason line and mode card (C2), the Show hidden count (held articles count as hidden), and search results. It is never a toast or a banner on the normal list: a held article simply isn't there yet.

## C5. Search results

Mock-up: sheet 6, screen 16. A hidden or held article that matches a search is still returned (`hidden: true`, `hiddenBy`) and its result row carries the **same reason line** as the hidden list (C2), under the meta line: **Hidden by Sport · World news folder**, **Waiting for topics**. Everything else is as `search.md`: matched words marked, the snippet rule, read dimming, one column. Hidden results are not grouped, dimmed or ranked down. The search layer ignores `?hidden=1` (it searches the list's scope). Reduced to one line in `search.md`.

---

# Part D. Cross-cutting states

| Surface | Loading | Error | Offline | Empty |
|---|---|---|---|---|
| Settings, Filters | skeleton cards, **Loading filters** | alert card, **Try again** (B2) | cached list, controls `aria-disabled`, shell banner | **No filters yet** |
| "Filters for X" sheet | two skeleton rows | banner with **Try again** | cached list, controls `aria-disabled` | **No filters on this folder yet.** |
| Editor | topics list loading: the Topic select is disabled with the option **Loading topics...**; the preview line has its own states (A3) | topics failed: the select is disabled with **Couldn't load topics** and a **Try again** text button under it; Keyword still works | the preview line and Save say so (A3); typing and choosing still work | n/a |
| Show hidden count | **Counting...** | **Couldn't count** | cached, else **Not available offline** | **Nothing hidden here** |
| Hidden list | list skeleton | list error with the card kept | cached, else the not-saved state | **Nothing hidden here** |
| Search | as `search.md` | as `search.md` | as `search.md` | as `search.md` |

---

# Part E. Wide screens and large text

| Width | Change |
|---|---|
| 768 | Everything as at 375 on a wider column. Sheets are centred (`sm:`) `max-w-md`, `rounded-lg`, with the same fixed foot. |
| 1024 and up, 1280 | Settings, Filters is the `max-w-2xl` column beside the sidebar; scope cards are the column's width. Sheets are centred dialogs, 28 rem wide. The Filters panel is the TID-074 overlay. The hidden list uses the list grid (2 columns at 1024, 3 at 1280), the mode card spanning all columns, rows as cards with the reason line inside the card's text column. `hover:bg-sunken` on rows and buttons is a bonus; nothing depends on it. |
| 200% text at 375 | The editor body scrolls (the foot stays); segmented cells wrap their labels and grow; the foot's two buttons stay side by side (each at least 44 px high, and the row wraps to stacked if "Save filter" no longer fits). Rows in Settings wrap. No horizontal scroll. |

---

# Part F. Accessibility

| Check | Design |
|---|---|
| Tap targets | Every control is at least 44 x 44: segmented cells `min-h-11`, selects and field `min-h-12`, foot buttons `min-h-12`, row Edit and Delete `size-11`, the panel link row and "Check again" `min-h-11`, the toast's Undo `min-h-11 min-w-11`. Adjacent icon buttons touch or are 8 px apart. |
| Focus | The global ring (DESIGN_SYSTEM section 10). Segments show it through the hidden radio (`peer-focus-visible:outline`, offset 2). Focus in on open, back to the opener on close (the `Sheet` rules). After delete, see B4. |
| Names | Rows: **Edit filter: hide Sport in World news**, **Delete filter: hide &ldquo;[QLD]&rdquo; in Deals**. Manage: **Filters for World news, 1 filter**. Panel switch: **Show hidden**, described by its count. Header Filters button: unchanged. The toast Undo button is "Undo". |
| Landmarks and headings | Settings, Filters: `h1` in the header, an `h2` per scope card, an `h2` "About filters". The sheets are labelled dialogs. The mode card is a labelled `section` with no heading, so the list's headings stay the article titles. |
| Live regions | Preview and wait note (polite); editor errors (alert); "Showing hidden articles in World news." (polite); toasts (existing two regions). |
| Not colour alone | Hidden uses the eye-off icon and the word "Hidden"; held uses the clock and "Waiting for topics"; chosen segments use a thicker border and weight; errors use an icon and text; the All-feeds warning uses an icon, bold text and a different surface. |
| Reduced motion | Nothing new animates (the skeleton uses the existing `animate-skeleton`, static under reduced motion). The panel and sheets follow their existing rules. |
| Forced colours | A chosen segment keeps `border-2` and `forced-color-adjust: none` with `Highlight` / `HighlightText` (as the chips). Banners keep their text. |
| Dark mode | No new colours: sheets are `raised`, fields `sunken`, banners the existing `*-subtle` pairs (below). Hidden-row text is `fg-muted` on the page, not dimmed. |
| Text as text | Keywords and topic and folder names render as text; nothing is HTML. |

Computed contrast for the pairs this screen uses (from the tokens in DESIGN_SYSTEM section 2.2; light / dark; text needs 4.5, a control edge or icon 3.0):

| Pair | Light | Dark |
|---|---|---|
| Reason line and helper text, `fg-muted` on the page | 6.59 | 7.20 |
| `fg-muted` on `surface` (card rows, hidden-row text on a card) | 7.19 | 6.65 |
| `fg-muted` on `raised` (sheet helper text, preview line) | 7.19 | 5.90 |
| Wait warning text `on-warning-subtle` on `warning-subtle` | 7.95 | 9.75 |
| Error banner text `on-danger-subtle` on `danger-subtle` | 7.78 | 9.23 |
| Chosen segment label `on-accent-subtle` on `accent-subtle` | 8.26 | 9.46 |
| Chosen segment border `accent` against the sheet (`raised`) | 6.93 | 6.94 |
| Select and field edge `border-strong` against the sheet (`raised`) | 3.92 | 3.77 |
| Invalid field edge `danger` against the sheet | 6.57 | 5.45 |

---

# Part G. Copy (every string)

| Where | Text |
|---|---|
| Settings row | **Filters** / **None yet** / **3 filters** / **1 filter** |
| Page | **Filters**; **Add filter**; **Hide a topic or a word from your lists. Hidden articles stay out of All articles and your unread counts.**; kinds **Folder**, **Feed** |
| Row | **Topic**; **Keyword in title**; **Keyword in title or summary**; **Delays all new articles by up to 15 minutes.** |
| About filters | **About filters**; the four bullets in B2 |
| Empty | **No filters yet**; **Hide Sport from a news folder, or a [QLD] tag from a deals feed. A filter applies to new articles too.** |
| Editor | **Add filter**; **Edit filter**; **Hide articles by**; **Topic**; **Keyword**; **Choose a topic**; **Look in**; **Title**; **Title or summary**; **The summary is the start of the article, about 300 characters.**; **Where**; **All feeds**; **A folder**; **A feed**; **Folder**; **Feed**; **Choose a folder**; **Choose a feed**; **You have no folders yet.**; **You aren't following any feeds yet.**; **Loading topics...**; **Couldn't load topics**; **Try again**; **Save filter**; **Saving...**; **Cancel** |
| Keyword helper | **Matches this exact text anywhere, even inside a word. Capitals don't matter.** |
| Wait notes | A4 |
| Preview | A3 |
| Errors | A5 and A6 |
| Toasts | **Filter added. 38 articles hidden.**; **Filter added.**; **Filter saved. 12 articles hidden, 3 back.**; **Filter deleted. 14 articles are back.**; **Filter deleted.**; **Filter restored.**; **Couldn't delete the filter. Try again.**; **Couldn't restore the filter. Add it again.**; **Can't restore it today: too many changes. Add it again after 11:00 am.**; **You're offline. That change wasn't saved.** (existing); **Too many requests. Try again in a minute.** (existing) |
| Manage | **Filters** (feed sheet button, with **None** or **2**); **Filters for World news**; **These hide articles from World news. They also leave All articles and your unread counts.**; **No filters on this folder yet.** / **No filters on this feed yet.**; **Also applies here**; **Edit these in Settings**; **Add filter**; **Done**; **from All feeds**; **from the Deals folder**; count line **5 feeds · 1 filter** |
| Panel | **Show hidden**; **14 articles** / **1 article** / **1,000+ articles** / **Nothing hidden here** / **Counting...** / **Couldn't count** / **Not available offline**; **Manage filters**; **Not used while showing hidden articles** |
| Hidden list | **Hidden articles** (header second line and card title); the card body in C2; **Back to normal list**; **Nothing hidden here**; **Articles your filters hide in World news will show here.**; **Manage filters**; **Hidden articles aren't saved on this device**; **Reconnect to see them.**; reasons in C2; status **Showing hidden articles in World news.** / **Showing World news.** |

---

# Part H. Build notes (for the engineer)

- **Sheet footer.** `Sheet` gets an optional `footer` prop: the panel becomes a flex column, the body scrolls (`overflow-y-auto overscroll-contain`), the footer is `flex-none border-t border-line bg-raised px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]`. The existing sheets pass no footer and are unchanged.
- **Toasts above sheets.** In `Toasts.tsx` raise the layer from `z-40` to `z-[60]` (the sheet is `z-50`). It overlaps the foot of a sheet for the 5 seconds an Undo toast shows, by design.
- **Shared pieces.** Extract Settings' `Choice` into a shared component (it is a `fieldset` of radios as segments, `grid-cols-2` or `3`); use `TextField` and `BannerSlot` from `auth/ui`; the one editor component serves Settings and Manage and takes `{ initialScope?, rule? }`; one list component serves the Settings page (all rules, grouped) and the Manage sheets (one scope plus "Also applies here").
- **Row component.** `ArticleRow` takes an optional `hidden` prop (the reason text) and renders the reason line; the hidden list and search both pass it. Resolve reasons with one helper that takes the entry, the cached filters, folders, subscriptions and topics.
- **Query keys** are in spec §11: `['hideRules']`, `['counts','hidden',view,id]`, and `hidden` in the entries key. A rule change invalidates `['hideRules']`, `['entries']`, `['counts']` and `['counts','topics']`.
- **CSS.** Classes and tokens only; the skeleton is `animate-skeleton`; no `style` attributes.
- **Tests worth having** (for QA): the daily-cap banner with and without `wouldChange`; the 800 ms preview debounce and the 6-request cap; a keyword with `[`, `%`, `_` and 100 characters rendering as text; delete, Undo and Undo refused; Show hidden count states including 0 with the switch on; `?hidden=1` dropping `topic`; focus after delete; the editor at 200% text.

---

## If the owner answers Q24 "show at once, hide when tagged"

Held articles no longer exist, so these strings and states go:

| Remove | Replace with |
|---|---|
| The A4 wait notes, including the All feeds warning | One info note under a topic choice: **New articles may show for up to 15 minutes before this filter hides them.** |
| The row warning **Delays all new articles by up to 15 minutes.** | nothing |
| **Waiting for topics** and the clock reason | nothing (every hidden row is "Hidden by ...") |
| The mode card's second sentence | nothing |
| About filters, bullet 2 | **Topic filters apply once Tidings has tagged an article, usually within 15 minutes. Keyword filters apply at once.** |
| Show hidden count includes held | counts hidden only |

Nothing else in this spec changes.

---

## Open questions

1. **For the PM (FR-HR-8):** what unit is `details.wouldChange` in: articles or rows written? The daily-cap banner says "about N articles". If it is rows written, the banner will drop the number (it reads fine without it).
2. **For the PM (FR-HR-8):** should **Undo** (re-creating a filter within 5 seconds of deleting it) be exempt from the daily cap? Today a big delete followed by Undo can be refused, and the owner would have lost a filter by tapping Undo. The copy for that case is in B4, but exempting it is better.
3. **For the PM (ADR 0023 cost):** the preview can read up to about 78,000 rows on a very large scope, and the budget assumes "a few a day". The design limits it to one request per settled change and 6 per editor session. Is that acceptable, or should the preview be on a button, or read fewer rows?

---

## Mock-up index (`../reviews/tid-079-design/`)

| Sheet | Screens |
|---|---|
| 1 | 1 add keyword in a folder (Deals, `[QLD]`, Title); 2 add topic Sport in World news with the wait note; 3 add topic on All feeds with the strong warning |
| 2 | 4 validation on Save; 5 the daily-cap refusal (429); 6 edit with "You already have this filter" (409) |
| 3 | 7 the Settings row; 8 Settings, Filters populated with the owner's filters and "About filters"; 9 a delete with the Undo toast |
| 4 | 10 Manage folders with the Filters button and counts; 11 the feed options sheet with Filters; 12 "Filters for World news" with an inherited filter |
| 5 | 13 the Filters panel with Show hidden off and its count; 14 the hidden list with its mode card, a waiting row and two hidden rows; 15 the panel with Show hidden on |
| 6 | 16 search with hidden results marked; 17 Settings, Filters empty; 18 Settings, Filters offline |

Regenerate with `NODE_PATH=/opt/node22/lib/node_modules node docs/ux/reviews/tid-079-design/capture.cjs` (or `NODE_PATH=node_modules` in a checkout with dependencies).
