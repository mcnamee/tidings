# Screen spec: Article view with a hero image (TID-083)

> **Superseded in part by TID-088 (2026-12-13).** Below `lg` the article is a bottom sheet (`article-sheet.md`): the hero starts at the sheet's top edge (`clamp(160px, 34dvh, 340px)`, no `safe-top +`), the Back disc is an X ("Close article") under a grabber, the haze is held through a 16 px grab strip, the swipe-right-back is replaced by swipe down, and section 8 below (slide-in, swipe-back, layering over a list that shifts left) is replaced by the sheet's open, close and drag. Card, kicker, title, meta, tags, body and the duplicate-image rules stand.

> **Superseded in part by TID-084 (2026-12-05).** The round buttons are now `glass-ctl` in every state (the Back disc, and a glass pill around Open original), the glass layer is `glass-header` (a progressive blur with no border below lg), and the focus ring is drawn inside the control instead of with the 6 px halo. `.hero-btn` and `.hero-back` no longer exist. See `DESIGN_SYSTEM.md` section 15. The rest of this page stands.

Story: TID-083 (owner request 2026-12-03: "For the news article view screen - can you stylise it a little more, with the article image, full width at the top. This one looks kind of cool."). Read with `../DESIGN_SYSTEM.md` (tokens, glass header section 7, images section 4.5), `../FLOWS.md` (2.6 Read an article, TID-055/058/069/070 slide and swipe-back, TID-075 glass header), `../../decisions/0019-preview-images-from-article-pages.md` and `0020-weak-preview-images.md` (image rules), and `topics.md` Part 3 (topic tags).

This changes how the article screen **looks**. It changes no API, no worker code and no data, and adds no requests (the hero uses the entry's existing `imageUrl`, loaded straight from the publisher exactly as list rows do, so there is no free-tier effect).

Mock-ups (real tokens, real component CSS, generated stand-in photos): `../reviews/tid-083-design/`. Source `mock.html`, render with `capture.cjs`. "Before" screenshots of the current build: `375-{light,dark}-before-current.png` in the same folder.

---

## Decisions in one place

| # | Decision | Why |
|---|---|---|
| 1 | Below `lg`, an article whose entry has a usable `imageUrl` gets a **hero**: the photo full width, from the top of the screen (under the status bar) to `safe-top + clamp(160px, 34dvh, 340px)` (323 px, 40% of the screen, on a 375 x 812 iPhone with a 47 px notch). | Matches the reference's "roughly the top 40%". Height is set by the screen, not the text size, so 200% text does not grow it. |
| 2 | **No bar over the photo.** The article header is transparent while the hero is on screen; Back and Open original float as **round glass buttons** (44 px, `--c-glass` fill, blur, hairline). | The reference look, and the glass is the same token as the header, so legibility is already audited (section 10.3). No bookmark: there is no such feature. |
| 3 | When the card reaches the header, the **normal glass header fades in** (200 ms) and the round fills fade out. Same buttons, same elements; only the backing changes. | One header, no duplicate controls for screen readers, no focus loss. |
| 4 | **Parallax = the photo stays pinned and the card slides over it** ("curtain"), pure CSS `position: sticky`, no scroll listener. Off with `prefers-reduced-motion` (the photo then scrolls away with the page). | Cheapest honest parallax: zero JS, zero per-frame work. |
| 5 | The content sits in a **card with 28 px top corners** (`1.75rem`, the same as the drawer reveal in TID-075) overlapping the photo by 28 px. Fill `bg-canvas`, 1 px `border-line` top edge, no shadow. | One colour from card to glass header to status-bar strip. 28 px rounding is already in the system. |
| 6 | **Kicker = the feed name** (small caps in accent), not the first topic. | Always present, and it is how an RSS reader's owner recognises a source. Topics can be empty and already appear as tags under the date. |
| 7 | Card order: **kicker, title, date, "By author" (if any), topic tags, body.** | Reference order, with the author as text (no avatar: feeds give none). |
| 8 | **The same text structure with or without a hero** (kicker, title, date, author, tags). Without a hero there is no card, no radius, and the glass header is solid from the start. | Stepping Previous/Next through a mixed list must not feel like two products. It also removes today's dangling "·" separator (section 6.4). |
| 9 | The hero is reserved only when `imageUrl` exists and is not already known to be small or broken. It **collapses without a trace** (no hero, no broken icon) if the image fails, or loads with natural width under 300 px, or would need more than 1.33x upscaling. | ADR 0020: a small image is never stretched. |
| 10 | If the body's **first image is the same picture** as the hero, the body copy is hidden while the hero is showing (a photo credit in a caption is kept). | Feeds often derive `imageUrl` from the body's first `<img>`, so duplicates are the common case. |
| 11 | `alt=""` on the hero. | Decorative: we only have a URL (no alt text), the title is the next heading, and list thumbnails are already `alt=""`. |
| 12 | **Desktop (`lg`, 1024 px and up): no overlap, no floating buttons.** The header is the normal glass bar; the hero is a 2:1 rounded lead image at the top of the 672 px column. | A 992 px full-bleed banner would crop a normal photo to a strip, and the desktop header is already always visible. |
| 13 | A phone in **landscape** (`(orientation: landscape) and (max-height: 32rem)`) gets no hero. | A 160 px strip across 812 px is a banner, not a photo, and the height is precious. |
| 14 | The header title stays the **list name** ("All articles", the folder or the feed) as today, not the feed name. | The title says where Back goes. The feed name is the kicker. Changing it only for hero articles would make the header differ from article to article. |

---

## 1. Anatomy at 375 x 812 (phone, below `lg`, hero showing)

```
375 px
+---------------------------------------+ y 0
| 9:41                          ull [=] |  <- status bar strip (47 px notch). Photo runs behind it.
|  (<)                           (^)    |  <- header, transparent. Round glass buttons 44 px,
|                                       |     at the same positions the header buttons have today.
|          PHOTO  object-fit: cover     |
|          object-position 50% 30%      |     hero: 47 + 276 = 323 px  (40% of 812)
|                                       |
|  .----------------------------------. |  y 295  card top, 28 px overlap
| /  THE LONG READ                      \|     kicker   text-xs semibold uppercase, accent
| |  Why the freelance life              |     title    28 / 1.2 bold (36 / 40 from md)
| |  may get easier                      |
| |  Dec 3, 2026, 10:40 AM               |     date     text-sm, text-fg-muted
| |  By Ted Milano                       |     author   text-sm medium, text-fg
| |  (AI) (Formula 1)                    |     tags     unchanged pills
| |                                      |
| |  With the number of self-employed    |     body     .article-prose, unchanged
| |  people expected to climb, more      |
+---------------------------------------+ y 722
| <        Mark as unread             >  |  <- bottom bar, unchanged (opaque surface), 56 px
|                                       |     plus the 34 px home-indicator inset
+---------------------------------------+ y 812
```

Measured in the mock-up (`375-light-sheet1.png`, phone A, a two-line title and one author): hero 323 px, card top at y 295, kicker y 320 to 336, title y 344 to 411, date y 423, author y 445, tags y 477 to 499, body from y 523. The bottom bar is 90 px (56 plus the 34 px home-indicator inset), so it starts at y 722 and the body shows 199 px above it on the first screen. In today's build the first body line is at about y 262, so the hero costs about 260 px of reading space on the first screen; that is the price of the look and the reason the hero is not kept on short landscape screens (decision 13).

### 1.1 Hero geometry

| Part | Value |
|---|---|
| Width | Full width of the layer, edge to edge. Not inset by the safe-area left/right (a landscape notch phone shows the photo under the notch; text keeps its safe-area gutter). |
| Height | `calc(env(safe-area-inset-top) + clamp(160px, 34dvh, 340px))`. 375 x 812 with notch: 47 + 276 = 323. 375 x 667 (no notch, 20 px status bar): 20 + 227 = 247. Safari tab (no safe area, about 664 px of viewport): 226. |
| Minimum | `calc(var(--header-h) + 3rem)` so the buttons never cover the whole photo at large text. At 200% text it is 255 px and does not bind. |
| Fit | `object-fit: cover; object-position: 50% 30%` (bias up: portraits keep faces, landscapes lose a little sky). |
| Placeholder | `bg-sunken`, with the skeleton pulse (`animate-skeleton`) until the image loads. No spinner. |
| Dark theme | `filter: var(--hero-img-filter)`, `brightness(0.8)` in dark and `none` in light. Stronger than `--img-filter` (0.9) because this is the largest bright area on any screen. |
| Pointer | `pointer-events: none; user-select: none; -webkit-touch-callout: none`. The photo is not a control and a long-press must not open iOS's image sheet. |
| Loading | `loading="eager"`, `decoding="async"`, `fetchpriority="high"`, `referrerpolicy="no-referrer"`, same URL as the list row, so a photo already shown in the list is in the browser cache and the hero paints at once. |

### 1.2 Top haze (the "scrim")

A gradient on the hero's top edge: `--c-glass` (canvas at 75%) held solid through the safe-area strip, then fading to transparent over the next 4rem (`linear-gradient(to bottom, var(--c-glass) env(safe-area-inset-top), transparent)` over a box `safe-top + 4rem` tall).

Why canvas-tinted and not black: iOS draws the status bar text in the **system** colour (dark text in a light system, light text in a dark system), the same colour the canvas contrasts with. A black scrim would make dark status text unreadable. The haze keeps the strip the colour the status text expects, on any photo. It uses an existing token, so there is **no new colour token**. Ratios in section 10.3.

---

## 2. When the hero shows (no layout jump)

The decision is made **before first paint where possible** and refined once the image loads.

| Input | Result |
|---|---|
| Phone landscape under 32rem high, or `lg` desktop layout | Not the mobile hero (desktop has its own block, section 9). |
| `entry.imageUrl` is null | **No hero.** Plain layout. Nothing reserved. |
| `isKnownSmall(imageUrl)` (the session set `rowLayout.ts` already keeps when a list row measured a width under 300), or the URL is in a new `isKnownBroken` set (same idea, filled when a hero or a row fails) | **No hero.** Plain layout. No flash. |
| Otherwise | **Reserve the hero box** (`pending`): sunken placeholder at the final height, text below it already readable. |
| `onLoad`, `naturalWidth >= 300` and `max(boxW / naturalWidth, boxH / naturalHeight) <= 1.33` | **Shown.** Image replaces the placeholder. No size change. |
| `onLoad`, width under 300 or the scale above 1.33 | **Collapse**, call `rememberSmall(url)`. |
| `onError` | **Collapse**, add to `isKnownBroken`. No broken-image glyph (`alt=""` renders nothing, and the box is gone). |

The 1.33 rule: a 375 px hero needs at least 300 px of picture width (the ADR 0020 floor); a 672 px desktop hero needs at least 504; a hero 290 px tall needs 218 px of picture height. One rule, no extra threshold. A wide strip such as 1200 x 100 fails it (cover would scale it 2.9x vertically) and falls back, which is right.

Where the data comes from:

- **Opened from a list or Previous/Next.** `ArticleScreen` already has the list's summary (`fromList` placeholder) on the first render, so `imageUrl` is known immediately and the hero box is there on the first paint, before the full entry arrives. Nothing moves when the entry loads.
- **Direct link or reload.** There is no list summary, so the whole screen is the skeleton until the entry arrives. The hero box then appears with everything else. That is not a jump, it is the skeleton resolving.
- **Collapse after the reader has scrolled.** If the hero collapses while `scrollY > 0` (slow image, then a failure), the engineer subtracts the removed height from the scroll position in the same layout effect (`window.scrollBy(0, -removedHeight)`, clamped at 0) so the text under the reader's eyes does not move. If the reader is at the top, the collapse is instant (no animation): the content moves up once, within about a second of opening, only on a cold open.
- **Offline.** An image that is not in the browser cache fails, and the hero collapses. That is the same fallback; the text is unaffected.

### 2.1 States

| State | Hero | Header | Card | Notes |
|---|---|---|---|---|
| Loading, `imageUrl` known | Sunken box, pulsing | Transparent, round buttons | Text visible, body is the usual skeleton | `375-light-sheet2.png` phone G |
| Loaded | Photo | Transparent | Full | phone A |
| Scrolled past the card top | Covered (curtain) or scrolled off | Glass bar fades in | Full | phone D |
| No `imageUrl`, small, junk, failed, landscape phone | None | Glass bar from the start | Plain (no radius, no overlap) | phone C |
| Full entry failed to load | None (error state as today: "We couldn't find that article." or "Something went wrong on our side." with Try again) | Glass bar | none | unchanged |
| Offline banner showing | Unchanged. The banner sits under the header buttons, over the photo, with its own warning fill | | | `OfflineBanner` is already in the header frame |
| Entry with no `url` | Hero shows; only Back floats (no Open original) | | | |
| Very long title, feed name, author | Wrap (no clamp); kicker wraps to two lines | | | phone B |
| 200% text | Hero height unchanged; buttons grow to 88 px; card radius and overlap grow with rem | | | phone F |

---

## 3. The floating controls

The same two controls the header has today: **Back** (`ArrowLeft`, in `ArticleLayer`) and **Open original** (`ExternalLink`, injected by `ArticleView` through `HeaderActions`, only when `entry.url`). They are not duplicated or moved in the DOM: only their backing changes with the header's state.

| Part | Spec |
|---|---|
| Hit area | `size-11` (44 px, `2.75rem`), circle. Unchanged from today. |
| Disc, hero expanded | The whole 44 px: `rounded-full`, class `hero-btn`: fill `--c-glass`, `backdrop-filter: blur(16px) saturate(1.6)`, 1 px `border-line`; solid `--c-bg` where `backdrop-filter` is unsupported. Icon `text-fg`, `size-6`, stroke 1.75 (as today). |
| Disc, hero collapsed | Fill and border fade to transparent over 200 ms (the glass bar now backs them). |
| Back position | Hero expanded: the disc's left edge on the 16 px gutter (the glyph is `translateX(0.5rem)` from where it sits in the bar). Collapsed: the transform fades to none, so the arrow settles into exactly where today's header puts it (an 8 px slide over 200 ms). Open original is already on the gutter, so it does not move. |
| Press | `active:` darkens as elsewhere (`color-mix` 10% overlay). No hover-only cue. |
| Focus | The global ring (`outline: 2px solid var(--c-focus); outline-offset: 2px`), **plus a 6 px canvas halo**: `.hero-btn:focus-visible { box-shadow: 0 0 0 6px var(--c-bg); border-radius: 9999px; }`. Result: disc, 2 px canvas, 2 px blue ring, 2 px canvas. The halo is needed because the ring must read against any photo, and the global rule's `border-radius: var(--radius-sm)` would otherwise square the disc. Keep the `outline` (forced-colours mode drops `box-shadow`). Focus ring on canvas: 7.11 light / 9.41 dark (DESIGN_SYSTEM section 3). |
| Names | "Back" and "Open original", unchanged. |
| Order | Back, then Open original: same as today. |

---

## 4. Scroll behaviour

### 4.1 The curtain (parallax)

In `@media (prefers-reduced-motion: no-preference)` the hero is `position: sticky; top: 0` and the card (`position: relative; z-index: 1`, opaque) slides up over it. The photo does not move, the card does: the same feel as a half-speed parallax, for free. Under `reduced` the hero is `position: relative` and scrolls away with the page at the same speed as everything else.

The hero's containing block is the `article` element (hero plus card), so it stays pinned for exactly as long as the card is scrolling over it and no longer.

If the curtain misbehaves in iOS Safari (the engineer must check on a device, installed and in a tab), drop the `sticky` rule and ship plain scrolling: nothing else in this spec depends on it.

### 4.2 The header fades in

| State | Condition | Header glass layer | Header title | Round fills |
|---|---|---|---|---|
| `expanded` | The card's top edge is **below** the header's bottom edge | opacity 0 | opacity 0 (still in the DOM and the accessibility tree) | on |
| `collapsed` | The card's top edge has reached or passed the header's bottom edge | opacity 1 | opacity 1 | off |

Mechanism, no scroll listener: an `IntersectionObserver` on a 1 px **sentinel** that is the first child of the card, `root: null`, `rootMargin: "-{headerH}px 0px 0px 0px"` where `headerH` is the measured `--header-h`. The callback sets `collapsed = entry.boundingClientRect.top < headerH`. (Do not use `isIntersecting` alone: a sentinel below the fold is also "not intersecting".) The attribute `data-hero="expanded|collapsed"` goes on the header frame; everything else is CSS.

- The glass is a **separate absolutely positioned layer** inside `<header>` (`glass-bar` classes, `aria-hidden`), not the header's own background, so fading it does not fade the buttons. Opacity transition 200 ms, `--ease-standard`.
- If a flicker shows when a `backdrop-filter` layer's opacity animates in Safari, switch the glass to an instant swap (no transition). The title and the round fills still fade.
- The glass header's content at rest is exactly today's header: Back, list name (`line-clamp-2`), Open original.
- Reduced motion: the global rule makes both fades instant. The state still changes.

### 4.3 What scrolls

Below `lg` the document is the scroller, as today (TID-069): a status-bar tap scrolls to the top. The hero and card are in the flow of the layer's `main`; `main` loses its `py-4` and side padding when a hero is shown (the card carries the gutters instead) and the layer loses `pt-[var(--header-h)]`.

Known, accepted: rubber-banding past the top on iOS shows the canvas colour above the photo for a moment (the photo does not stretch).

---

## 5. The card

| Part | Spec |
|---|---|
| Class | `hero-card` (in `index.css`, section 11). |
| Fill | `var(--c-bg)` (`bg-canvas`), the same colour as the glass header's tint and the status-bar strip. |
| Radius | top-left and top-right `1.75rem` (28 px). Bottom corners square. |
| Overlap | `margin-top: -1.75rem` (equal to the radius, so the curve sits wholly over the photo). |
| Edge | `border-top: 1px solid var(--c-border)`, so the rounded edge stays visible against a pale photo in light mode (phone B). Invisible on dark photos. |
| Shadow | None (DESIGN_SYSTEM section 6, level 1: separation by border). |
| Padding | `1.5rem` top, `2rem` bottom, `max(1rem, safe-area-inset-left/right)` sides. The content inside stays `mx-auto max-w-2xl`, with the title block `max-w-[65ch]` as today. |
| Stacking | `z-index: 1` over the hero (`z-index: 0`) and under the header frame (`z-[31]`). |
| Without a hero | The same content with **no** radius, overlap or border-top; `main` keeps today's padding. |

---

## 6. Kicker, title, meta, tags, body

All feed text is rendered as text, never HTML (spec 10.5).

### 6.1 Kicker

`entry.feedTitle`, `text-xs font-semibold uppercase tracking-[0.08em] text-accent break-words`. Transformed by CSS only, so assistive tech reads the feed name as written. May wrap to two lines (phone B); never truncated. Accent on canvas: 6.35 light / 8.46 dark (needs 4.5).

**Feed name or first topic?** Feed name. The feed name always exists; topics (ADR 0021) are absent on untagged articles and on any article no topic fits, so a topic kicker would be missing on many articles and the first line of the card would change shape from article to article. The topics are also already shown, in order, as the tags under the date. The feed is what identifies the source, and list rows already show it in the accent colour, so the kicker reads as the same thing.

### 6.2 Title

Unchanged: `<h2>`, `text-[1.75rem] font-bold leading-tight text-fg md:text-4xl break-words`, still a link to the original when `entry.url` exists (TID-054), `hover:text-accent active:text-accent`. `mt-2` under the kicker.

### 6.3 Date and author

| Row | Spec | Copy |
|---|---|---|
| Date | `mt-3 text-sm text-fg-muted`, `<time dateTime>` as today, same `Intl.DateTimeFormat` (medium date, short time) | "Dec 3, 2026, 10:40 AM" |
| Author | Only when `entry.author`. `mt-0.5 text-sm font-medium text-fg` | "By Ted Milano" |

Two stacked rows, never one flex row with a separator. Reason: today's single row wraps with the "·" stranded at the end of a line (visible in `375-light-before-current.png`: "The Long Read · Ted Milano ·" then the date on the next line). Two rows cannot do that at any width or text size. With no author there is one row.

### 6.4 Topic tags

Unchanged from `topics.md` Part 3: `<ul aria-label="Topics" data-testid="article-topics">`, pills `rounded-full border border-line px-2 py-0.5 text-xs text-fg-muted`, plain text, stored order, nothing when untagged. Only the top margin changes: `mt-3`.

### 6.5 Body

`mt-6`, `ArticleContent` (`.article-prose`) unchanged, including `data-testid="article-content"`.

---

## 7. The hero and the body's first image

Feeds commonly derive `imageUrl` from the body's first `<img>` (the parser's `firstImg`), or the page's `og:image` is the lead picture the body repeats. Showing the same picture twice in a row looks broken.

Rule: while the hero is **shown or pending**, the first `<img>` in the sanitised body is hidden if it is the same picture as the hero.

- **Same picture** (`sameImage(heroUrl, bodyUrl)`, pure function with unit tests): resolve both against the entry URL; compare **host (without a leading `www.`) plus path**, ignoring scheme (ADR 0020 upgrades some `http:` images to `https:`), ignoring the query and hash **unless the path has no file extension** (image-resizer endpoints keep the identity in the query), and ignoring a trailing size suffix on the filename (`-1200x630`, `-300x200`, `@2x`). Two different hosts are never the same picture.
- **How it hides.** After sanitising, in the same DOM pass, mark the matching image (or its outermost ancestor, below `.article-prose` or its `figure`, whose only content is that image: a wrapping `<a>` or `<picture>`) with `data-hero-dup`. CSS hides it only under the shown hero: `[data-hero='shown'] .article-prose [data-hero-dup] { display: none }`. When the hero collapses, the attribute on the article changes and the picture comes back with no re-render of the HTML. This also covers a hero that fails after the body was marked.
- **No empty links.** The wrapper rule above exists so that hiding an image never leaves a focusable empty `<a>`.
- **Photo credits are kept.** A `figcaption` stays visible (as the muted caption it already is) when its image is hidden: "Photo: Getty" must not vanish.
- Only the **first** image is considered. A different second image, or a different first image, is shown as normal.

---

## 8. Slide-in, swipe-back, history and Previous / Next

None of the layer mechanics change. What the hero must not break:

| Behaviour | Requirement |
|---|---|
| Tap-open slide (TID-058) and the Back button's reverse slide | The layer's content, the header frame and the bar frame move together as today. The hero is inside the layer's content, so it slides with it; the header frame is transparent but still moves with it. The list underneath still shifts from -30% and the scrim fades. |
| Edge swipe-back (installed app, TID-055/070) | Starts at x = 5 and is horizontal-locked as today. The hero is not interactive (`pointer-events: none`), so a swipe that starts on the photo is the layer's. `ignoreWithin: 'pre, table'` is unchanged. |
| No history in the installed app (TID-070) | Back (button and swipe) still **replaces** the article with its parent list. Previous/Next still replace. Nothing here pushes. |
| Browser tab | Back is `navigate(-1)` / the parent route as today. |
| Previous / Next (180 ms, 32 px slide with fade) | `main` slides as today, so the new hero and card slide in with the text. The new article starts at the top (`window.scrollTo(0, 0)`), so the header is `expanded` again. The layer's hero mode is set in a layout effect from the new article's state, so the first paint is right (no frame with the wrong header). |
| Bottom bar | Unchanged: Previous, Mark as read / Mark as unread, Next; `bg-surface`, `border-t`, opaque. |
| Focus on open | Still moves to the header's `h1` (`tabIndex -1`) after the slide. While `expanded` that `h1` is transparent but present, so the page still announces its title; no focus ring shows on a programmatic focus. |
| Engagement and mark-read | Unchanged (`open` signal, mark read on open). |

Implementation contract (the engineer may choose the mechanism): `ArticleScreen` decides hero mode and publishes it to `ArticleLayer` (a small context, set in `useLayoutEffect`, reset on unmount). The layer then (a) removes `pt-[var(--header-h)]` from its content box and the padding from `main`, (b) puts `data-hero` on the header frame, (c) renders the glass as its own layer. `--header-h` is still measured by `useChromeInsets` and is what the sentinel's `rootMargin` and the hero's minimum height read.

---

## 9. Tablet and desktop

| Width | Behaviour |
|---|---|
| Below 768 | The phone design. |
| 768 to 1023 (`md`) | The same design: full-bleed hero (height `clamp(160px, 34dvh, 340px)`, so 340 on a tall iPad), full-width card, content centred at `max-w-2xl`. The title goes to `md:text-4xl`. The 1.33 rule uses the box width (768), so the picture needs at least 576 px. |
| `lg` (1024 and up) | **No hero overlap, no floating buttons, no curtain.** The header is the normal glass bar with Back, list name and Open original (unchanged). The first thing in the 672 px column is a **lead image**: `aspect-[2/1]` (336 px), `rounded-lg` (16 px) on all corners, `object-cover object-[50%_30%]`, `bg-sunken` while loading, `filter: var(--hero-img-filter)`, 16 px under the header. Kicker, title (`md:text-4xl`), date, author, tags and body follow in the same column on the canvas, with no card. The 1.33 rule uses the column width (672), so the picture needs at least 504 px; a smaller one collapses and the page shows the plain layout. Same duplicate-image rule. Screenshot: `1280-{light,dark}-desktop.png`. |

On `lg` the layer is already a fixed box beside the sidebar with `main` as its own scroller, so none of the layer's structure changes there; only the lead image and the kicker/date/author rows are new.

---

## 10. Accessibility

### 10.1 Focus order

Back, Open original (header), the title link, links in the body, then the bottom bar's Previous, Mark as read/unread, Next. The hero, the kicker, the date, the author and the topic pills are not focusable. This is today's order with the kicker added as plain text.

### 10.2 Screen reader

- Hero `<img alt="">`, inside a wrapper with no role. **Why decorative, not the title as alt:** we have a URL, not a caption, so any alt would be invented; the title is the very next heading, so using it as alt would make VoiceOver read the title twice in a row; and list thumbnails are already `alt=""`.
- Reading order: header (Back, "All articles" heading level 1, Open original), then `main`: feed name, the title (heading level 2, a link), date, "By ...", Topics list, body. Unchanged apart from the feed name now coming first and the author being a separate line.
- Hiding the duplicate body image (`display: none`) removes it from the accessibility tree too.
- The kicker's `uppercase` is CSS only.

### 10.3 Contrast (computed from the tokens in DESIGN_SYSTEM section 2.2, WCAG 2.x)

Round buttons: icon `text` on the glass disc blended over the **worst photo** for each theme (pure black in light, pure white in dark, plus mid grey and a sunset orange for reference). The blur flattens real photos, so a real result is between these.

| Pair | Needs | Light | Dark |
|---|---|---|---|
| Icon on disc over black | 3:1 | 8.56 | 13.96 |
| Icon on disc over white | 3:1 | 15.96 | 5.99 |
| Icon on disc over mid grey | 3:1 | 11.91 | 9.75 |
| Icon on disc over sunset orange | 3:1 | 13.13 | 8.29 |
| System status-bar text on the haze (solid 75% strip), worst photo | 4.5:1 | 10.55 (black text, black photo) | 8.22 (white text, white photo) |
| Kicker `accent` on `bg` | 4.5:1 | 6.35 | 8.46 |
| Date `text-muted` on `bg` | 4.5:1 | 6.59 | 7.20 |
| Author and title `text` on `bg` | 4.5:1 | 15.61 | 13.41 |
| Focus ring on its canvas halo | 3:1 | 7.11 | 9.41 |

The status-bar row assumes the OS draws its text in the system colour; see the iOS note in section 12. The haze is held at full strength across the whole safe-area strip for that reason.

### 10.4 Text size, 200% and 400%

- Sizes are `rem`; the hero's height is `px`/`dvh` plus the safe area, so it does not grow with text. Its minimum (header height plus 3rem) keeps the photo visible at any zoom.
- At 200% at 375 px (`375-light-sheet2.png`, phone F): no horizontal scroll; the discs are 88 px; the card's radius and overlap are 56 px (they are `rem`, so they scale with the text); the kicker, title, date and author wrap; the bottom bar wraps "Mark as unread" as it does today.
- No fixed pixel heights on any text container.

### 10.5 Motion

| Motion | Duration | Reduced motion |
|---|---|---|
| Curtain (sticky photo) | scroll-linked | Off: `position: relative`, the photo scrolls with the page |
| Header glass, title and round fills fade; Back's 8 px settle | 200 ms, `--ease-standard` | Instant (the global rule) |
| Hero box collapse | none (instant) | Same |
| Skeleton pulse on the hero box | `animate-skeleton` | Static (existing `.skeleton` rule: `animation: none`, opacity 0.75; give the hero box the `skeleton` class too) |
| Slide-in, swipe-back, Previous/Next slide | as today | as today |

### 10.6 Forced colours and print

- The hero image is content-free decoration; in forced-colours mode it stays as drawn. The glass layer is replaced by `Canvas`, and the round buttons get a real `1px` `ButtonText` border (`border-line` is not forced, so add `forced-colors: active { border-color: ButtonText }` to `.hero-btn`).
- Keep the global `:focus-visible` outline for forced colours (the halo is a `box-shadow` and is dropped; the outline remains).

---

## 11. CSS and CSP

CSP is `style-src 'self'`: **classes and CSSOM only**, no `style=""` attribute, no `<style>`. Every rule below is a class in `index.css` (or Tailwind utilities). The only runtime writes are `data-*` attributes and the existing `style.setProperty('--header-h' ...)` that `useChromeInsets` already does. No new colour token. One new non-colour token, `--hero-img-filter`, defined next to `--img-filter` in both theme blocks (`none` in light, `brightness(0.8)` in dark); it is not a `--c-` token, so `check-contrast.mjs` and `lint-tests/design-tokens.test.ts` are unaffected.

Reference CSS (this is exactly what the mock-up renders, with `--safe-top` standing for `env(safe-area-inset-top)`):

```css
@layer components {
  /* TID-083: article hero (below lg, phone portrait). */
  .hero {
    position: relative;
    height: calc(env(safe-area-inset-top) + clamp(160px, 34dvh, 340px));
    min-height: calc(var(--header-h, 4rem) + 3rem);
    overflow: hidden;
    background-color: var(--c-sunken);
  }
  @media (prefers-reduced-motion: no-preference) {
    .hero { position: sticky; top: 0; }          /* the curtain */
  }
  .hero-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 50% 30%;
    filter: var(--hero-img-filter);
    pointer-events: none;
    user-select: none;
    -webkit-touch-callout: none;
  }
  .hero::after {                                    /* top haze, section 1.2 */
    content: '';
    position: absolute;
    inset: 0 0 auto 0;
    height: calc(env(safe-area-inset-top) + 4rem);
    background: linear-gradient(to bottom, var(--c-glass) env(safe-area-inset-top), transparent);
    pointer-events: none;
  }
  .hero-card {
    position: relative;
    z-index: 1;
    background-color: var(--c-bg);
  }
  .hero-card[data-hero='shown'] {
    margin-top: -1.75rem;
    border-top: 1px solid var(--c-border);
    border-top-left-radius: 1.75rem;
    border-top-right-radius: 1.75rem;
  }
  /* The body's first image, when it is the hero's picture (section 7). */
  .hero-card[data-hero='shown'] .article-prose [data-hero-dup] { display: none; }

  /* The header over the hero. data-hero is on the header frame. */
  .hero-glass { transition: opacity 200ms var(--ease-standard); }
  [data-hero='expanded'] .hero-glass { opacity: 0; }
  [data-hero='expanded'] .hero-title { opacity: 0; }
  .hero-title { transition: opacity 200ms var(--ease-standard); }
  .hero-btn { transition: transform 200ms var(--ease-standard), background-color 200ms, border-color 200ms; border: 1px solid transparent; border-radius: 9999px; }
  [data-hero='expanded'] .hero-btn {
    background-color: var(--c-bg);
    border-color: var(--c-border);
  }
  @supports ((-webkit-backdrop-filter: blur(1px)) or (backdrop-filter: blur(1px))) {
    [data-hero='expanded'] .hero-btn {
      background-color: var(--c-glass);
      -webkit-backdrop-filter: blur(16px) saturate(1.6);
      backdrop-filter: blur(16px) saturate(1.6);
    }
  }
  [data-hero='expanded'] .hero-back { transform: translateX(0.5rem); }
  .hero-btn:focus-visible { box-shadow: 0 0 0 6px var(--c-bg); border-radius: 9999px; }
  @media (forced-colors: active) {
    .hero-btn { border-color: ButtonText; }
  }
}
```

Notes for the engineer:

- The glass layer (`.hero-glass`) carries the existing `glass-bar` classes plus `absolute inset-0 border-b border-line`, `aria-hidden`, and is the header's first child; the header's row is `relative` so it paints above it. With no hero it has no `data-hero` and is always opaque, so non-hero articles look exactly like today.
- `lg` desktop: do not apply `.hero`, `.hero-card` or the `data-hero` attributes; render the lead image block with Tailwind utilities (`aspect-[2/1] w-full rounded-lg object-cover object-[50%_30%] bg-sunken`) and the same `--hero-img-filter`.
- Test IDs to keep: `article-layer`, `article-scroll`, `article-content`, `article-topics`, `article-skeleton`, `article-scrim`. New: `article-hero` (the hero box) and `article-hero-img`.
- `rowLayout.ts`: add `isKnownBroken` / `rememberBroken` next to `isKnownSmall`. Optionally store `{w, h}` instead of a boolean so the desktop 504 px rule can also be decided before load; not required.
- Unit tests worth having: `sameImage` (scheme, `www`, size suffix, query-vs-extension cases, different hosts), the hero decision table in section 2, the wrapper-hiding pass (no empty `<a>`, caption kept).

---

## 12. Risks and what to verify on a device

1. **Status bar on iPhone (the one real unknown).** `index.html` sets `apple-mobile-web-app-status-bar-style` to `default`. Whether the installed app's page extends *behind* the clock is what decides if the photo really bleeds under it. TID-075's glass header already assumes `env(safe-area-inset-top)` is non-zero and the header covers the strip. If it is zero on the owner's phone, the geometry above still works (the hero simply starts below the OS status bar, at `0 + clamp(...)`), and nothing breaks; the photo just does not go behind the clock. Switching to `black-translucent` would force it but changes the clock colour on every screen; **not recommended**.
2. **`position: sticky` curtain** inside the layer on iOS Safari, installed and in a tab, during the slide-in transform and a swipe-back. Fallback: drop the rule (section 4.1).
3. **Opacity transition on a `backdrop-filter` layer** in Safari (section 4.2). Fallback: instant swap.
4. **`IntersectionObserver` threshold** with the iOS address bar collapsing in a Safari tab: the callback reads `boundingClientRect.top` against `--header-h`, so it is independent of viewport height.
5. **Photo quality varies.** The 1.33 rule keeps stretched pictures out; very busy or very pale photos are handled by the haze, the glass discs and the card's border, not by the code.
6. **Mock-ups use generated stand-in photos**, not real feed images, so real crops (faces, text in the picture) are unverified. Review with five real entries once built.

---

## 13. Copy

| Where | Text |
|---|---|
| Back button | Back (`aria-label`, unchanged) |
| Open original button | Open original (`aria-label`, unchanged) |
| Kicker | the feed name |
| Date | "Dec 3, 2026, 10:40 AM" (locale-formatted, unchanged format) |
| Author row | "By {author}" |
| Topics list | `aria-label="Topics"` (unchanged) |
| Bottom bar | Previous, Mark as read / Mark as unread, Next (unchanged) |
| Errors | "We couldn't find that article." / "Something went wrong on our side." / Try again (unchanged) |

No new user-visible strings other than "By".

---

## 14. Suggested acceptance checks (for the PM to adopt or trim)

1. An unread article whose entry has a good `imageUrl` shows the hero at the top at 375 px, full width, from y 0, 34dvh tall plus the safe area, with the card overlapping by 28 px and rounded 28 px, in light and dark.
2. Back and Open original are 44 x 44 round buttons over the photo, readable on a black photo and a white photo in both themes (icon contrast at least 3:1), with a visible focus ring on both.
3. Scrolling until the card's top edge reaches the header fades the glass header (list name, Back, Open original) in; scrolling back up reverses it. With reduced motion the photo scrolls away and the fades are instant.
4. An entry with no `imageUrl`, an image that fails, an image under 300 px wide, or one a list row already measured as small shows the plain layout, with no hero box, no broken-image icon and no layout shift after load (for the first two cases decided before paint).
5. When the body's first image is the hero's picture, it appears once (its caption, if any, stays).
6. Slide-in, edge swipe-back (installed), Back and Previous/Next behave as before, including the installed app leaving no history.
7. At 1280 x 800 the header is the normal glass bar and the photo is a 2:1 rounded lead image in the column.
8. At 200% text at 375 px: no horizontal scroll, nothing overlaps the buttons.
9. No `style=` attributes in the markup, and no new network request.

---

## 15. Mock-ups

In `docs/ux/reviews/tid-083-design/`:

| File | Shows |
|---|---|
| `375-light-sheet1.png`, `375-dark-sheet1.png` | A with image; B long title, long feed name, long author, pale photo (worst case); C no image (also what a small or failed image falls back to); D after scroll |
| `375-light-sheet2.png`, `375-dark-sheet2.png` | E dark photo; F 200% text size; G image loading |
| `1280-light-desktop.png`, `1280-dark-desktop.png` | `lg`: lead image in the column, normal glass header |
| `375-light-before-current.png`, `375-dark-before-current.png` | The current build, for comparison (real app, fake feed) |
| `mock.html`, `capture.cjs`, `img/` | Source, renderer, generated stand-in photos |

---

## 16. As built (2026-12-03, SE)

Built as specified, with these differences. Screenshots of the build: `../reviews/tid-083/`.

- **Hero state lives in `ArticleScreen`; the layer gets it through `reader/heroContext.ts`** (`setActive`, `setCollapsed`, `headerHeight`, a scroll-anchor ref). The pure decisions are in `apps/web/src/lib/hero.ts` (`heroLayout`, `heroVerdict`, `sameImage`, `markHeroDuplicate`). `isKnownBroken` and `rememberBroken` sit next to `isKnownSmall` in `lists/rowLayout.ts`; a list row that fails to load also records its URL there.
- **The 1.33 rule is exactly `<= 1.33`.** A 672 px desktop column therefore needs 506 px of picture, not 504 (672 / 1.33 = 505.3).
- **A stretched (but 300 px or wider) picture is recorded as broken, not small.** Only a picture under 300 px wide is passed to `rememberSmall`, so a list row never turns a 400 px picture into a small thumbnail because the desktop column needed more.
- **Duplicate hiding applies while the hero is pending as well as shown** (`[data-hero='pending'|'shown'] .article-prose [data-hero-dup]`), so the picture does not appear in the body for a moment and then vanish. The mark is added to the sanitiser's DOM output (`sanitizeArticleHtml(html, url, heroUrl)`), serialised once; a feed's own `data-hero-dup` is stripped like any data attribute. The marked element is the outermost wrapper whose only content is the image (link, picture, paragraph, or a figure with no caption).
- **Hero text width.** The text column is `max-w-2xl` (672 px) with the title and body each limited to `65ch` of their own font size, which is how the mock-up looks on desktop (a 672 px lead image over a title wider than the body). This also applies to articles without a hero, so Previous/Next through a mixed list keeps one text width; on a phone it changes nothing.
- **Discs fade in after a direct link.** A direct link shows the skeleton first, so the header's title fades out and the discs fade in over 200 ms when the entry arrives. Opened from a list the hero is there on the first paint.
- **Focus halo only shows for keyboard use** (`html[data-input='keyboard'] .hero-btn:focus-visible`), like the global ring.
