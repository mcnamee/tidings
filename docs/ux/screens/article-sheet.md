# Screen spec: The article as a bottom sheet (TID-088)

Story: TID-088 (owner request 2026-12-13: on a phone the article should open as an iOS-style sheet that slides up from the bottom, with a close (X) button at the top left, swipe down to close, and a thin grabber bar at the top; a later addition the same day asks for a subtle layered motion between the lead image and the text). Read with `../DESIGN_SYSTEM.md` (section 7 motion, section 15 glass, new section 18), `article-hero.md` (the hero and the card, which this page adjusts), `../FLOWS.md` (2.6 Read an article, TID-055/058/069/070 for the layer, slide and history rules) and the code it changes: `apps/web/src/reader/ArticleLayer.tsx`, `ArticleView.tsx`, `lib/useSwipe.ts`, `shell/reveal.ts`.

This changes how the article **opens, closes and is framed** below `lg` (1024 px). It changes no API, no worker code and no data, adds no request, and the free-tier budget is untouched. Desktop (`lg` and up) is unchanged (decision 12).

> **Owner decisions 2026-12-14 (after testing the installed app on an iPhone; these supersede anything below that says otherwise; below `lg` only, desktop unchanged).**
>
> 1. **No title pill.** The header is the grabber, the X at the top left and one button at the top right. The list's name is no longer drawn below `lg` (before scrolling it showed "All articles" over the hero image, which was wrong too). The `h1` stays in the page as screen-reader-only text and remains the focus target after the open, so focus order and announcements are unchanged.
> 2. **Share replaces Open original** at the top right: a 44 px button named "Share article" with the Lucide `Share` icon (box with an up arrow, the iOS shape), shown only when the entry has a URL. It calls `navigator.share({ title, url })` with the article's **original URL** (never a Tidings URL). A cancel (`AbortError`) is silent. Without `navigator.share` it copies the URL and shows the toast "Link copied"; if copying fails too it opens the original in a new tab. The article title is still a link to the original (TID-054), so the original stays one tap away; the empty-content message now says "Tap the title to read it on the website."
> 3. **No scrim, no dimming.** The list behind keeps its normal background (the owner disliked three bands at the top: light status bar, grey list, light sheet). The `article-scrim` element is gone. The sheet is separated from the list by a **soft, faint shadow along its top edge** (`--sh-sheet`, upward only, in the spirit of the drawer's `revealShadow`) over the existing 1 px `--c-border` edge. In dark, where shadows barely show, the shadow starts with a faint lighter line (10% white, 1 px) just above the edge. Nothing fades while opening, closing or dragging except the sheet itself (reduced motion fades the sheet only).

Mock-ups (real tokens and the real glass CSS, 375 x 812, light and dark, deviceScaleFactor 2): `../reviews/tid-088-design/`. Source `mock.html`, render with `capture.cjs`, measured positions in `measurements.json`.

| File (`375-{light,dark}-...png`) | Shows |
|---|---|
| `1-list` | The list as it is before the article opens |
| `2-open` | The sheet at rest over the list, with a hero image (the mock-up predates 2026-12-14: it shows the scrim and the title pill; see the decisions above) |
| `3-mid-open` | 90 ms into the open: sheet 85% up, image 14 px behind it, text 18% in and 13 px low |
| `4-mid-drag` | A finger 240 px down the grabber: scrim fading, list showing through, image 19 px behind (up) |
| `5-no-image` | At rest with no image: grabber and header on canvas |
| `6-scrolled` | Scrolled: the header glass has faded in under the grabber |

---

## Decisions in one place

| # | Decision | Why |
|---|---|---|
| 1 | Below `lg` the article is a **sheet**: a rounded panel whose top is `safe-top + 12 px` from the top of the screen, full width, reaching the bottom edge. The list stays visible in the 12 px gap above it (and beside it from `md`). | The iOS page-sheet look the owner asked for, and the strip shows the user where they will land. |
| 2 | **Top corners 28 px** (`1.75rem`), no bottom radius. | Same value as the hero card and the drawer reveal (TID-075, TID-083). Nothing new in the radius scale. |
| 3 | **The list behind dims; it does not scale back.** The scrim is the existing `--c-scrim`, 0.45 light, 0.6 dark. | Section "The list behind", below. In short: scaling a frozen, glass-headed, image-heavy list costs frames and brings back the Safari backdrop-filter smear that TID-075 had to work around, for a flourish a 12 px strip barely shows. |
| 4 | **Grabber: 36 x 5 px, `rounded-full`, fill `--c-border-strong`** with a 2 px `--c-bg` halo, centred, 5 px below the sheet's top edge. No new colour token. | 3.60:1 light and 4.60:1 dark on canvas (3:1 needed for a graphic). The halo keeps it legible when it sits on a photo, as the focus halo does (section 14). |
| 5 | **Close is an X at the top left**, a 44 px `glass-ctl` disc named "Close article". It replaces the Back arrow below `lg`. The title pill (the list's name) and **Open original** keep their places and glass, as section 15 says. | One header, three shapes, as TID-085. The X says "dismiss", which is what a sheet needs; the pill still says where you will land. |
| 6 | **The header sits under a 16 px grab strip.** Header height 68 px (16 + 44 + 8), no safe-area padding: the sheet starts below the status bar. | The grabber must not touch the controls (they start 11 px below its bottom edge). |
| 7 | **Open: 300 ms, `--ease-ios`**, the sheet rising from the bottom edge while the scrim fades in with it. The image and the text trail the sheet by a few tens of ms (section 8). Whole effect 340 ms. | The existing slide time and curve (`SLIDE_MS`, `REVEAL_MS`). The layering rides on top of the same two tokens plus `--ease-standard`. |
| 8 | **Close by X, Back or Escape plays the open in reverse in 300 ms.** Swipe down closes too, from the grabber or header at any time and from the body only when the article is at the top. | The brief. |
| 9 | **Commit at 25% of the sheet's height, or a downward flick of 0.5 px/ms (the existing `FLICK_SPEED`).** Below that it springs back. | A short, one-handed pull is enough; a flick always works. |
| 10 | **Rubber-banding.** Down: 1:1 with the finger. Up from rest: resistance with a 12 px ceiling. | Section 7.3. |
| 11 | **The swipe-right-to-go-back on the article is removed**, not kept beside the new gesture. Previous and Next are unchanged. | Two gestures on two axes on one screen invites accidental closes and doubles the conflict with sideways-scrolling code and tables. Swipe down is the sheet's gesture. |
| 12 | **From `lg` (desktop) nothing changes**: the layer beside the sidebar, the Back arrow, no grabber, no swipe, no sheet motion. | A column beside a sidebar is not a sheet; a grabber on a mouse screen is noise. |
| 13 | **Reduced motion: a fade only.** 200 ms opacity in, 150 ms out; no translation, no stagger. | Section 9. |
| 14 | **The sheet is a modal dialog with its own scroller.** Focus is trapped, everything else is inert, Escape closes. | Section 12. The own scroller costs the status-bar tap to scroll to the top (open question 1). |

---

## 1. Anatomy at 375 x 812 (phone, hero showing)

Notch phone: 47 px status bar, 34 px home indicator. Measured in the mock-up (`measurements.json`, rest frame).

```
375 px
+---------------------------------------+ y 0
| 9:41                          ull [=] |  status bar strip: the list, dimmed by the scrim
|  (list header, dimmed, just visible)  |  y 47-59: the 12 px gap
|  .-----------------------------------.|  y 59  SHEET top edge, 28 px radius, 1 px border-line
| /             ======                   \  y 65-70  grabber 36 x 5, centred (x 170)
| |  (X)                          (^)    |  y 76-120  header row: X disc left, Open original right
| |         (title pill: fades out        |            with the hero; shown when no hero)
| |          PHOTO  object-fit: cover     |
| |                                       |  hero y 60-336 (276 = clamp(160, 34dvh, 340))
| |  .----------------------------------. |  y 308  card, 28 px overlap, as article-hero.md
| | /  THE LONG READ                      \|  kicker y 333
| | |  Why the freelance life              |
| | |  may get easier                      |
| | |  Dec 13, 2026, 10:40 AM              |
| | |  By Ted Milano                       |
| | |  (Work) (Economy)                    |
| | |  With the number of self-employed    |
+---------------------------------------+ y 722
| <        Mark as unread             >  |  bottom bar, opaque surface, 90 px (56 + 34 inset)
|                 ======                |  home indicator (system)
+---------------------------------------+ y 812
```

No image: the same frame with the title pill showing under the grabber and the card with no overlap or radius; the first kicker line is at y 144 (`5-no-image`). Against today's build, where the header ends at y 107 and the text starts about 16 px below it (y 123), that is about 20 px lower: the 12 px gap and the 16 px grab strip, less what the shorter, safe-area-free header gives back.

### 1.1 Constants

| Constant | Value | Notes |
|---|---|---|
| Sheet top | `calc(env(safe-area-inset-top) + 12px)` | px, not rem: text zoom does not change it. 12 px in a Safari tab (no safe area) too. |
| Sheet radius | `1.75rem` top left and right | |
| Sheet edge | `border-top: 1px solid var(--c-border)`, shadow `--sh-3` (section 6 level 3) | In dark the border is what separates it from the dimmed list (they are 1.07:1 apart as tones). |
| Sheet width | full width; from `md` (768 px) `min(100%, 44rem)` centred | The list shows either side from 768 px (iPad portrait, phone landscape). |
| Grab strip | 16 px high, the full width of the sheet | Part of the drag zone. Not a tap target (it does nothing on tap). |
| Grabber | 36 x 5, `rounded-full`, `bg-line-strong`, `box-shadow: 0 0 0 2px var(--c-bg)`, 5 px from the top | `aria-hidden`. |
| Header | 16 px strip + 44 px controls + 8 px under = 68 px, 16 px gutters (`max(1rem, safe-area-inset-left/right)`) | `--header-h` is this height plus any offline banner. At 200% text the controls grow to 88 px and so does the header; the strip stays 16 px. |
| Bottom bar | unchanged: `bg-surface`, `border-t`, 56 px + `safe-area-inset-bottom` | Inside the sheet, at its bottom. |
| Bottom overscan | the sheet's box reaches 16 px below the screen; the bar sits 16 px above the box's bottom | So the up-pull rubber band (7.3) never shows the list under the bar. |
| Hero | height `clamp(160px, 34dvh, 340px)` (276 px at 812), starts at the sheet's top edge | No longer `safe-top +`: the hero is clipped by the sheet's rounded top. `min-height: calc(var(--header-h) + 3rem)` as before. |
| Short landscape phone | gap 8 px, grab strip 12 px (grabber 3 px from the top), no hero as today | Height is precious; the header is 64 px. |

---

## 2. The list behind: dim, do not scale (recommended)

iOS page sheets shrink the presenting screen to about 92% and round its corners. **Recommendation: dim only.** The scrim is the existing `--c-scrim` (0.45 light, 0.6 dark), full screen, fading with the sheet's progress.

Why not scale:

- The list underneath is frozen (`position: fixed`, TID-069) and carries two `backdrop-filter` layers (the header's glass and its three controls). TID-075 already had to turn those off while the page slides (`.reveal-card .glass-header { visibility: hidden }`) because Safari leaves a backdrop-filter behind at the untransformed spot. Scaling the whole page would need the same workaround and would show the header with its glass missing in the strip above the sheet.
- A full-screen scale re-rasterises a screen of image thumbnails every frame. The owner has already seen iOS stutter on image-heavy rows (TID-086).
- With a 12 px gap the scale is nearly invisible, and the list would need its own rounded corners to look right. The dim and the sheet's shadow carry the layering on their own (`2-open`).
- The scrim is a single opacity animation on one element: the cheapest thing this effect can be.

If the owner wants the full iOS look after seeing it on the phone: scale `0.94` from the top centre with a 12 px radius, only below `lg`, `transform` only, the list header's glass switched off while moving (`[data-sheet-moving]`, same as `.reveal-card`). It is a contained follow-up; nothing in this spec has to change for it.

**Status bar.** The strip above the sheet is the list under the scrim, so the status text (system colour) reads on it in both themes: dark text on the dimmed light canvas is 6.5:1 (5.3:1 for a `--c-text` colour), light text on the dimmed dark canvas 14.6:1 or better. While the sheet is moving the strip is lighter than at rest (scrim opacity follows the sheet), and never lighter than the canvas it is today. `theme-color` stays the canvas; in a Safari tab the browser's own bar keeps that tint above the dimmed page, accepted.

---

## 3. The header: X, title, actions

Three shapes in one row, as section 15.1: **disc, title pill, action pill**. Only the disc changes.

| Part | Below `lg` | From `lg` |
|---|---|---|
| Left disc | `X` (lucide `X`, `size-6`, `strokeWidth 1.75`), `glass-ctl`, 44 x 44, name **"Close article"**, closes the sheet (section 5) | `ArrowLeft`, name "Back", as today |
| Title pill | The list's name (`h1`, the focus target after opening), `hero-title`: fades out with an expanded hero | as today |
| Action pill | **Open original** only when the entry has a URL, as today | as today |

- The X is at the **top left**, outside the thumb's easy reach on a tall phone. That is why swipe down exists and why Escape and the system Back also close; the X is the visible, non-gesture route, not the main one.
- Over a hero the three shapes float on the photo with the glass and the haze as as `article-hero.md` section 3, except that the haze is `--c-glass` held through the 16 px grab strip and then fading over 3 rem (it used to be held through the safe area).
- The header's glass layer (`glass-header`, solid canvas to the grab strip, then the wash fading out over 2 rem) now starts at the sheet's top: its "safe-area" term is `--hdr-top`, which is `env(safe-area-inset-top)` on screens with a header frame and `16px` inside the sheet (section 15).
- Focus order, top to bottom: X, Open original, the article title link, links in the body, Previous, Mark as read / unread, Next. Then back to X.

### 3.1 The grabber

- Decorative: `aria-hidden="true"`, not focusable, no tap action. The gesture it hints at has two non-gesture equivalents (X, Escape).
- Always visible, also over a photo (halo), also in forced colours (`background: ButtonText` there). It is a shape, not a colour cue.
- It does not animate, and it does not change when pressed. The drag is the feedback.
- At rest it is `--c-border-strong` on `--c-bg`: 3.60:1 light, 4.60:1 dark. Over a photo the halo (canvas) is what it is judged against, and the 75% canvas haze under it makes the whole strip canvas-toned.

---

## 4. Opening

Triggered when the layer first mounts on a **tap from a list** (`isListOpen`: PUSH, or REPLACE in the installed app). Not for a direct link, a reload or history Back/Forward (POP): then the sheet is simply there, at rest, with no motion. Below `lg` only; reduced motion is section 9.

| Step | What | Duration | Easing |
|---|---|---|---|
| 1 | The sheet (header, scroller and bottom bar are inside it, so they move as one) translates from `translateY(100% + 12px)` (just off the bottom) to 0. | 300 ms | `--ease-ios` |
| 2 | The scrim fades 0 to 1 with the sheet's own progress (one transition, same time and curve). | 300 ms | `--ease-ios` |
| 3 | The lead image and the text arrive a little behind it (section 8). | to 340 ms | `--ease-standard` |
| 4 | When it ends, every inline transform, transition and `will-change` is cleared (the layer is at rest in the CSS), then focus goes to the `h1`. | | |

- The first frame is committed before the transition starts (as `slide()` does today), so there is no flash at the final position.
- The scroller is at the top. Nothing scrolls during the open.
- Focus waits for the end of the open (as today). Screen readers hear "dialog" then the article's name.
- X or Escape pressed during the 300 ms closes at once with no reverse animation (as today's `goBack` does while the layer is sliding in). A drag cannot start before the open has finished.

---

## 5. Closing: all the ways

| Way | Behaviour |
|---|---|
| **X** (below `lg`) | Plays the close (5.1), then goes back (section 11). |
| **Back arrow** (from `lg`) | As today. |
| **Escape** | Same as X. Works with focus anywhere in the sheet; ignored while an IME is composing. |
| **Browser or system Back** (popstate, Android Back, iOS Safari's edge swipe in a tab) | The route is already gone, so the sheet unmounts with no animation, as Back does today. History is unchanged (section 11). |
| **Swipe down** | Section 7. Follows the finger, commits at 25% or on a flick. |
| **A flick down** | Commits at once at 0.5 px/ms or faster, if the finger has moved at least 20 px. Slides the rest at the release speed (7.4). |
| **Previous / Next / a link to another article** | Not a close. The sheet stays (section 10). |

There is no tap-outside-to-close: from `md` the list beside the sheet is dimmed and inert, and a stray tap there must not lose the reader's place. (From phone widths there is no outside to tap.)

### 5.1 The closing animation (X, Back arrow, Escape)

The open in reverse, a little quicker for the text (it has less to say on the way out):

| Part | Motion | Duration | Easing |
|---|---|---|---|
| Sheet | `translateY(0)` to `translateY(100% + 12px)` | 300 ms | `--ease-ios` |
| Scrim | opacity 1 to 0 | 300 ms | `--ease-ios` |
| Text | opacity 1 to 0 and `translateY(0)` to `8px` | 120 ms | `--ease-exit` |
| Image | `translateY(0)` to `-16px` (the image trails the falling sheet) | 300 ms | `--ease-ios` |

Ends at 300 ms; then `navigateBack()` (history, 11). A repeat press while closing is ignored.

---

## 7. The swipe-down gesture

### 7.1 Where it can start

```
+--------------------------------+
|           ======               |  grab strip      always
|  (X)   [ title pill ]   (^)    |  header          always (also on the buttons)
|--------------------------------|
|  photo / title / meta / body   |  scroller        only if scrollTop was 0 at touch start
|                                |
|--------------------------------|
|  <      Mark as read       >   |  bottom bar      never
+--------------------------------+
```

- **Grab strip and header: at any time.** The whole header frame is one drag zone, including its buttons: a touch that starts on the X or Open original and moves 10 px down is a drag (the tap is dropped); one that does not move is the tap it always was.
- **Body: only when the scroller is at the top** (`scrollTop <= 0`) **when the finger goes down**. The decision is made at touch start and not revisited: a reader who scrolls back to the top mid-gesture keeps scrolling; the next touch can drag. (Converting mid-touch, as UIKit does, makes an overshoot at the top close the article by accident.)
- **Bottom bar: never.** Three buttons in a row, one-handed; a slipped thumb must not close the article.
- A touch that starts inside `pre, table` (code and tables scroll sideways) is the code's for sideways moves; a vertical drag there still counts as the body's.
- The gesture locks after 10 px (`SWIPE_LOCK_PX`) and only when it is mostly vertical and downward; anything else drops it and the page scrolls as usual. The 10 px is a dead zone, not a jump: the sheet's offset is measured from the lock point.
- Two fingers, or a second finger down, drops it.

### 7.2 While the finger is down

Each frame, with `d` the finger's travel in px since the lock and `H` the sheet's height (753 px at 375 x 812):

| Part | Rule |
|---|---|
| Sheet | `translateY(d)` for `d >= 0`: 1:1 with the finger, no resistance going down |
| Scrim | `opacity = 1 - min(1, d / H)` |
| Image | `translateY(-min(20, 0.08 * d))`: trails the sheet, higher than it, by 8% of the travel up to 20 px. The card's 28 px overlap hides the gap this leaves under the photo (`4-mid-drag`) |
| Text, header, bar | Rigid with the sheet. Nothing else moves |
| Scroller | Does not scroll (the move is `preventDefault`ed once locked) |

### 7.3 Rubber-banding

- **Down:** none, until the sheet is off the screen.
- **Up** (the finger moves above where the drag started, `d < 0`): `offset = -R * (1 - 1 / (1 + |d| / R))` with `R = 12` px. The slope at rest is 1 (it feels attached) and the sheet never rises more than 12 px however far the finger goes. The 16 px of overscan under the sheet (section 1.1) keeps the bottom edge covered. Scrim stays at 1, the image does not lag.
- Release from a rubber-banded position: it settles back to 0 in 200 ms (`--ease-standard`), no commit.

### 7.4 Release

Speed `v` is the average downward speed over the last 100 ms (the existing `SAMPLE_WINDOW_MS`), in px/ms.

| Condition on release | Result |
|---|---|
| `v <= -0.3` (a flick back up) | **Cancel**, even if past the threshold. The reader changed their mind |
| `d >= 0.25 * H` (188 px at 812) | **Commit** |
| `v >= 0.5` and `d >= 20` (`FLICK_SPEED`, `FLICK_MIN_PX`) | **Commit** |
| Otherwise | **Cancel** |

- **Commit:** the sheet finishes sliding to `H + 12` from where it is, scrim to 0, image keeps its lag, then `navigateBack()`. Duration `= clamp(remaining / max(v, 1.0), 160, 300)` ms, `--ease-ios`. A slow pull that passes 25% takes the full 300 ms scaled by the distance left (never under 160 ms). The text does not fade: the user's finger is the motion.
- **Cancel:** sheet to 0, scrim to 1, image lag to 0, all together, 300 ms, `--ease-ios` (this curve's tail is the closest we have to the settle of a spring). `transform` and `opacity` are cleared at the end.
- If the browser cancels the touch (`touchcancel`), treat it as a cancel.
- With **reduced motion nothing follows the finger** (9): the commit is reported at release and the sheet fades out.

---

## 8. Layered motion: image and text move at different paces

> **Owner decision 2026-12-14 (layered motion, after the iPhone test): the image is locked to the sheet and the body card lags.** This replaces sections 5.1 (image and text rows), 7.2 (image row), 7.4 (commit and cancel image rules) and all of section 8 where they differ; the table in 8.1 below is historical. Below `lg` only; reduced-motion fades unchanged.
>
> - **Image:** no motion of its own in any phase (open, X/Escape close, drag, commit, cancel). It is drawn 48 px taller than its box at the bottom (under the card; the hero no longer clips it), so the strip the card uncovers while it is low is always picture. The 24 px top overscan is gone.
> - **Card** (`.hero-card`, the rounded page-background panel over the hero's bottom, moved as a whole, no fade; only when a hero is showing, otherwise everything just moves with the sheet): **open** starts 40 px lower than the sheet and settles to 0 in 300 ms `--ease-ios` after a 70 ms delay (done by 370 ms); **drag** sits `min(40, 0.15 d)` px higher than the sheet, each frame's write easing in over 90 ms (`ease-out`) so it follows a beat late; **commit and X/Escape close** the sheet and image leave as before and the card goes to 40 px higher over the same duration, starting 60 ms late; **cancel** the sheet and image return, the card returns after 60 ms.
> - The content wrapper's lift and fade (open 16 px, close 8 px) are removed.

Owner addition 2026-12-13: the lead image and the content should move at slightly different paces as the sheet opens and closes, a subtle layered feel. Rules: `transform` and `opacity` only, the existing motion tokens only, under 400 ms in total.

**Layers.** (a) The sheet, with the header and the bar as rigid parts of it. (b) The **image layer**: the hero photo only (`.hero-img`). (c) The **content layer**: a wrapper (`data-sheet-content`) around the card's inner block, kicker to body. The card's own background, radius and border stay with the sheet, so the rounded card edge over the photo never fades.

### 8.1 Opening (tap from a list)

| Layer | From | To | Delay | Duration | Easing | Ends at |
|---|---|---|---|---|---|---|
| Sheet and scrim | below the screen / 0 | rest / 1 | 0 | 300 ms | `--ease-ios` | 300 ms |
| Image | `translateY(24px)` (trailing the rising sheet) | 0 | 40 ms | 300 ms | `--ease-standard` | **340 ms** |
| Content | `translateY(16px)`, opacity 0 | 0, opacity 1 | 60 ms | 280 ms | `--ease-standard` | **340 ms** |

- Total 340 ms, 60 ms inside the 400 ms ceiling. Everything ends together a beat after the sheet, so it reads as one settling motion and not three.
- The image holds at +24 px for its first 40 ms (it rides the sheet), then catches up. At 90 ms (`3-mid-open`) it is 14 px behind the sheet while the sheet is 85% up; at 150 ms about 7 px.
- **The image is drawn 24 px taller than its box, overscanned at the top** (`top: -24px; height: calc(100% + 24px)`, the hero clips it), so trailing downward never exposes the placeholder colour.
- Without an image there is no image layer; the content layer still lifts and fades. A skeleton (entry still loading) is content and takes the same lift once; when the text arrives it does not animate again.
- The header, the grabber and the bottom bar do **not** have their own motion: they are the sheet.

### 8.2 Closing by X, Back arrow or Escape

The table in 5.1: the text goes first (120 ms, `--ease-exit`, 8 px), the image trails the falling sheet by up to 16 px over 300 ms. Total 300 ms.

### 8.3 Closing by drag

7.2 and 7.4: the image trails the finger by `min(20, 0.08 d)` px; nothing else is layered. On commit the image keeps its lag to the end; on cancel it returns with the sheet.

### 8.4 Rules

- Offsets are signed in the sheet's own frame: positive is lower than the sheet, negative is higher. The trailing direction flips with the sheet's direction (lower while it rises, higher while it falls); that is why the open uses +24 and the closes use minus.
- Maximum image offset is 24 px at the top (overscan) and 20 px at the bottom (the card's 28 px overlap hides it). Never raise either without changing the overscan or the overlap.
- Only `transform` and `opacity`, on three elements. No `filter`, `clip-path`, `box-shadow` or `backdrop-filter` is animated.
- `will-change: transform` is set on the sheet and the image only for the length of a gesture or animation, and removed at the end (iOS keeps layers it is told to keep).
- While anything moves, `[data-sheet-moving]` is on the sheet and switches the `backdrop-filter` of `.glass-ctl` and `.glass-header` off (an opaque `--c-bg` instead, as `prefers-reduced-transparency` does). Safari blanks or smears a backdrop blur inside a clipped, rounded, transformed box. The glass returns when the motion ends. This is the same trade TID-075 made for the reveal card.
- The stagger is not replayed on Previous / Next (section 10).

---

## 9. Reduced motion

`prefers-reduced-motion: reduce`, below `lg`:

- **Open:** the sheet is at rest from the first frame and **fades in**: sheet and scrim opacity 0 to 1 over 200 ms (the Base duration), `--ease-standard`. No translation, no image or text offset, no stagger.
- **Close** (X, Back, Escape, a committed swipe): opacity 1 to 0 over 150 ms, `--ease-exit`, then `navigateBack()`.
- **No drag following.** The swipe-down is still recognised (nothing follows the finger, as `useSwipe` does for reduced motion today); a release past the threshold or with a flick closes with the fade. No rubber band.
- `[data-sheet-moving]` is never set (nothing moves).
- **Engineer's note.** The global reduced-motion rule (`transition-duration: 0.01ms !important`, section 7.1) would turn this fade into a jump, and `settleTo` already uses 0 ms. The fade needs its own class declared after the global rule with higher specificity and `!important` on its `transition-duration`, or Web Animations. Never wait on `transitionend`: use the timer, as the rest of the layer does.

---

## 10. Article to article

Previous, Next, and any link that opens another article **from inside an open article** (a story panel, a related link) replace the route while the sheet stays mounted. The route element is the same (`ArticleLayer` keeps its place; only `contentKey` changes), so this is mostly "do not break it":

- **The sheet does not move, the scrim does not change, the grabber, header and bar stay.** No open animation, no image or text stagger, no focus loss to the page behind.
- The incoming article's content slides in as today: `main` from 32 px to the side Previous or Next came from, with a fade, 180 ms (`STEP_PX`, `STEP_MS`, `--ease-ios`). The hero comes in with it, as part of `main`.
- A replace with **no direction** (a story panel, a link) does a **cross-fade only**: opacity 0 to 1 over 120 ms (Fast), no slide.
- The scroller goes back to the top (`scrollTop = 0`, not `window.scrollTo`: the sheet, not the document, scrolls), and the header's hero state is recomputed in the same layout effect, so there is no frame with the wrong glass.
- The layered open motion (section 8.1) runs **only when the layer mounts** from a list tap. Never on a replace.
- Focus goes to the `h1` as today for Previous / Next. The dialog stays the dialog.
- Swipe down closes whichever article is showing, and returns to the list the **first** article was opened from, as today.

---

## 11. What it replaces, and history

### 11.1 The swipe-right-to-go-back is replaced

Today `ArticleLayer` runs `useSwipe({ direction: 'right', extent: width, commitAt: 0.35 })` in the installed app only, from the very edge (x = 5), with the list moving in from -30% (TID-055/070). **That gesture is removed.** In its place: swipe down (section 7), the X, and Escape. The list no longer parallaxes in from the left; the list is simply under the scrim, still.

- The installed app's edge swipe on the **article** therefore does nothing now. (iOS's own edge swipe-back stays impossible in the installed app, which is why TID-070 left no history.)
- The **drawer's** edge swipe from a list is not touched.
- `UNDERLAY_SHIFT` (the 30% parallax) and the `translateX` paths in `slide()` go with it. Tap-open and Back no longer slide sideways below `lg`.
- **Previous and Next are unchanged** in behaviour and position (bottom bar, history `replace`, the 32 px slide of the text).

### 11.2 History is unchanged

Closing the sheet is going back to the list, exactly as Back is today:

| Where | Close does |
|---|---|
| Browser tab, opened by a tap | `navigate(-1)`: one step back to the list (Previous / Next used `replace`, so it is always one step) |
| Browser tab, direct link or reload (`location.key === 'default'`) | `navigate(parent list path)`, as today |
| Installed app (TID-070) | `navigate(parent list, { replace: true })`, keeping `?state=`; no history entries are left behind |
| Browser Back, Android Back | The route pops by itself. The sheet unmounts with no animation |

- **The list keeps its scroll position.** The list stays mounted and frozen under the sheet (TID-069); it is never re-rendered or refetched on close, and the freeze/restore logic in `AppShell` is not touched. Nothing here may scroll the document.
- The URL (`/all/a/:id`), the `Escape` key and the X all end in the same `navigateBack()`.
- Engagement, mark-as-read-on-open and `noteOpened` behave as today.

---

## 12. Accessibility

- **A modal dialog.** The sheet root is `role="dialog"` `aria-modal="true"`, named by the article's title (`aria-labelledby` the title `h2`; `aria-label="Article"` while only the skeleton is showing).
- **Focus trap.** While it is open, everything outside the sheet is `inert` (the list underlay already is, with `aria-hidden`; the skip link and the sidebar come with it). Tab and Shift+Tab cycle inside it: X, Open original, the title link, body links, Previous, Mark as read, Next, then X again. The toast region is outside the trap and stays live and reachable (an Undo toast must not be lost).
- **Focus in and out.** On open, focus goes to the `h1` after the animation, as today. On close, focus returns to the list row that opened it if it is still there, otherwise to the list's `h1`. Back or reload does not move focus (as today).
- **"Close article".** The X's accessible name. It is a real `button`, 44 x 44, visible focus ring drawn inside the disc (section 15.3), at the first position in the tab order.
- **Escape closes**, with focus anywhere in the sheet.
- **The grabber is decorative** (`aria-hidden`). Swipe down is an extra, not the only way: X, Escape and the system Back all do the same job. Nothing needs a drag.
- **VoiceOver.** The two-finger "scrub" (escape) gesture should close the dialog on iOS Safari; check on the phone (open question 4).
- **No colour-only cues.** The grabber is a shape; X is an icon with a name; unread/read keeps its label text on the bar button. The dim is reinforcement, not the signal.
- **Contrast** (all existing tokens): grabber `--c-border-strong` on `--c-bg` 3.60:1 light, 4.60:1 dark (3:1); X and Open original icons on `glass-ctl` as section 15.3 (at least 3.5:1 on the worst photo); status text over the scrim 6.5:1 light, 14.6:1 dark.
- **Forced colours:** the grabber is `ButtonText`; the glass discs keep their 1 px `ButtonText` border.
- **Text zoom.** 200% at 375 px: the header grows to 100 px (16 + 88 + 8 for the 88 px controls, section 1.1), the sheet's gap and the grab strip stay in px; no horizontal scroll; the X remains a full disc.
- **Reduced motion and transparency** as sections 8.4 and 9.

---

## 13. States

| State | Sheet |
|---|---|
| Loading, list summary known | Opens with header, hero (pending, sunken, pulsing) and the card with the title; body is the usual skeleton. The skeleton takes the content lift once |
| Loading, direct link (no summary) | The sheet is at rest, full skeleton, no open motion (POP) |
| Loaded | As the mock-up |
| Error ("We couldn't find that article." / "Something went wrong on our side." + Try again) | Header with X, no hero, the message centred in the scroller; swipe down and X work as normal |
| Offline | The offline banner sits under the header row, inside the sheet's header frame, over the photo with its own fill (as `article-hero.md` 2.1); `--header-h` includes it |
| No image / small / broken / failed | Plain: no hero, no overlap; the header glass is solid from the start (`5-no-image`) |
| Entry with no URL | No Open original; the X and the title pill remain |
| Very long title, feed or author | Wraps in the card as today; the pill truncates the list's name |
| Short landscape phone | Section 1.1, no hero |
| Tablet and phone landscape from 768 px | Width `min(100%, 44rem)`, centred; the list dimmed either side |
| `lg` and up | Unchanged (decision 12) |

---

## 14. Desktop (`lg`, 1024 px and up): unchanged

The layer is a fixed box beside the sidebar with `main` as its own scroller, a glass bar with the Back arrow (title as plain text), no grabber, no scrim, no swipe and no sheet motion. Reasons: it already works; a sheet over a persistent sidebar would cover or dim the navigation the layout is built around; and a drag handle is a touch affordance. No change to desktop tests.

---

## 15. Engineer's contract (mechanism is the engineer's to choose)

- **One transformed box.** Header, scroller and bar all live inside the sheet element. Because the sheet has its own scroller (not the document), a single transform moves them together, so the TID-069 rule "do not put a transform on a shared parent" no longer applies below `lg`. The list underneath stays frozen as it is.
- **The sheet is the scroller** below `lg` (`overflow-y: auto; overscroll-behavior-y: contain`). Consequences to carry over: the hero's `IntersectionObserver` takes the scroller as `root`; `window.scrollTo(0, 0)` on a new article becomes `scroller.scrollTop = 0`; the hero anchor adjustment (`window.scrollBy`) becomes `scroller.scrollBy`; the curtain's `position: sticky` works inside any scroller; `useChromeInsets` reads the sheet's header and bar.
- **`useSwipe` gains a vertical axis** (`direction: 'down'`), a `shouldStart(target)` guard (grab strip and header: true; body: `scrollTop <= 0`; bar: false), a signed progress (so the up pull can feed the rubber band) and release speed in its `onCommit` / `onCancel` arguments. The non-passive `touchmove` listener is still bound only while a touch is tracked (TID-086). `touch-action` on `html` must not narrow below `pan-x pan-y`. The horizontal `direction: 'right'` use on the article is deleted.
- **Header safe area.** Add `--hdr-top` (default `env(safe-area-inset-top)`) and use it where `.glass-header` and `.hero::after` use the safe area today; the sheet sets it to `16px` and drops the header's `pt-[env(safe-area-inset-top)]`.
- **CSP.** All motion by CSSOM (`el.style`), classes and `settleTo`; no `style` attributes. The reference CSS is in `DESIGN_SYSTEM.md` section 18.3.
- **Test IDs kept:** `article-layer`, `article-scroll`, `article-scrim`, `article-skeleton`, `article-content`, `article-topics`. New: `article-sheet`, `article-grabber`.
- **Real-device checks** before the story is called done (the mock-up cannot show them): backdrop-filter inside the rounded, moving sheet; the layered motion at 60 fps on an iPhone; a drag from the body at the top against iOS's own scroll bounce; the status-bar strip over the scrim in the installed app and in a Safari tab; VoiceOver's escape gesture.

---

## 16. Open questions, with recommendations

1. **Status-bar tap to scroll to the top is lost.** The sheet scrolls inside itself, so iOS's status-bar tap (which scrolls the document, TID-069) no longer works on an article. *Recommend:* accept it; the sheet's top is below the status bar and the article is short-session reading. If the owner misses it, a follow-up: a tap on the title pill scrolls to the top.
2. **Scale the list back like iOS?** *Recommend:* no (section 2). Revisit after the owner has seen it on the phone.
3. **Close with a tap on the dimmed list beside the sheet at 768 px and wider?** *Recommend:* no (section 5): a stray tap would lose the reader's place.
4. **Does VoiceOver's two-finger scrub close the dialog in iOS Safari?** *Recommend:* check on the device; if not, the X (named "Close article") is the route and no more work is needed.
5. **Swipe-right-back was an installed-app feature the owner may use daily.** It is removed by the brief. *Recommend:* say so in the release notes and watch for the owner missing it; the swipe-down is its replacement. It can come back as an edge-only swipe later without touching this design.

### 16.1 Owner decisions (2026-12-13)

The owner accepted the recommended option for every question above that the build depended on. Recorded here and in `docs/PRODUCT_SPEC.md` section 16 (Q28 to Q30).

| # | Question | Decision |
|---|---|---|
| 1 | Status-bar tap to scroll to the top is lost inside the sheet. | **Accepted.** No follow-up unless the owner misses it (then: a tap on the title pill scrolls to the top). |
| 2 | Scale the list back like iOS? | **No, dim only.** The list is not transformed (its transform stays `none`). |
| 3 | Swipe-right-back on mobile (question 5). | **Removed.** Swipe down replaces it. |

Questions 3 and 4 stay as recommended: no tap-outside-to-close from 768 px, and VoiceOver's scrub gesture is checked on the real phone.

### 16.2 Build notes (TID-088)

Where the build chose a mechanism, or read the spec one way where two readings were possible.

- **Gesture hook.** `lib/useSheetDrag.ts` (new) rather than a vertical axis on `useSwipe`: the drawer still uses `useSwipe` unchanged, and the sheet needs the signed travel, the release speed and a `shouldStart` guard that a horizontal edge swipe does not. It follows the same rules (touch events, a non-passive `touchmove` bound only while a candidate touch is tracked, `preventDefault` only after the lock, frames coalesced with `requestAnimationFrame`, no React state per frame).
- **Pure rules** (commit, cancel, rubber band, offsets, timings) are in `lib/sheetMotion.ts` as constants and functions, unit-tested with the spec's numbers.
- **Moving marker.** `[data-moving]` on the sheet (as the reference CSS in `DESIGN_SYSTEM.md` section 18.3), where section 8.4 of this page says `[data-sheet-moving]`: the CSS is the concrete one.
- **Dialog name.** The sheet carries both `aria-labelledby="article-title"` (the card's title `h2`) and `aria-label="Article"`; while only the skeleton is showing there is no `#article-title`, and the name falls back to "Article".
- **Release speed** counts the time since the last move: a finger that stops before it lifts has no speed, so a slow pull that rests past 25% commits and one that rests short does not become a flick.
- **After a drag** the next click is swallowed for up to 400 ms, so a drag that began on the X or Open original does not also press it.
- **Toast offset.** The bar sits 16 px above the screen's bottom inside the sheet, so `BottomBar` adds that lift to `--bottom-offset` and an Undo toast still clears it.


> **Owner decision 2027-01-01:** no frosted fade (`.glass-header`) under the header inside a sheet (article and story sheets, below lg). Text scrolls cleanly up to the sheet's top edge; the X and Share discs keep their own glass.
