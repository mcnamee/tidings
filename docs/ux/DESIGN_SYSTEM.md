# Tidings design system

Status: designed for TID-006. Owner: UX. Consumers: software engineer (tokens, shell), tester (contrast and tap-target checks).

Principles in one line: calm, content first, thumb friendly, dark mode as its own theme, nothing that needs hover, nothing that needs a third-party request.

Contents

1. Constraints that shape the system
2. Colour tokens (light and dark) and the `index.css` drop-in
3. Contrast ratios (computed)
4. Typography and article reading
5. Spacing, layout constants, tap targets
6. Radii and elevation
7. Motion and `prefers-reduced-motion`
8. Icons
9. Theme behaviour and `theme-init.js`
10. Focus, forced colours and other accessibility rules
11. What the engineer must not do
12. Topic chips and reorderable rows (TID-078)
13. Search (TID-080)
14. Article hero (TID-083)
15. Glass header and controls (TID-084, TID-085)
16. Hide rules (TID-079)
17. Story cards (TID-086)
18. Article sheet (TID-088)

---

## 1. Constraints that shape the system

| Constraint | Source | Consequence |
|---|---|---|
| `style-src 'self'`, no `'unsafe-inline'` | Spec 10.4 | No `<style>` blocks and no `style="..."` in `index.html` or in server markup. All styling is in the built CSS file. React's `style` prop is allowed because React sets properties through the CSSOM (`el.style.x = ...`), which CSP does not block, but prefer classes. `theme-init.js` must not call `setAttribute('style', ...)`. |
| `font-src 'self'`, no third-party fonts | Spec 10.4, NFR-13 | System font stacks only. No web fonts in MVP (also saves bytes against the 170 KB JS and 30 KB CSS budgets, NFR-3). |
| `img-src 'self' https: data:` | Spec 10.4 | Feed images load directly. Icons are inline SVG components, not images. |
| `script-src 'self'` | Spec 10.4 | `/theme-init.js` is an external, blocking file. No inline scripts. |
| Dark variant keyed on `data-theme` | TID-001 `index.css` | Tokens are CSS variables switched by `[data-theme='dark']`. Keep the existing `@custom-variant dark` line. |
| Initial CSS <= 30 KB gzipped | NFR-3 | Reset the default Tailwind colour palette (below) so unused colours never ship, and keep the token set small. |

---

## 2. Colour tokens

### 2.1 Model

Surfaces form a short ladder. In light mode the page is a warm off-white and cards are white. In dark mode the page is a dark grey (not black) and each step up the ladder is slightly lighter, so depth comes from lightness, not shadows.

| Token | Role |
|---|---|
| `bg` | Page background behind lists and article text |
| `surface` | Header, drawer, sidebar, list rows, cards |
| `raised` | Things floating above a surface: menus, dialogs, bottom sheets |
| `sunken` | Inputs, skeleton blocks, code blocks |
| `border` | Decorative dividers (not relied on to identify a control) |
| `border-strong` | Borders of controls and inputs (3:1 or better) |
| `text`, `text-muted` | Primary and secondary text |
| `accent`, `accent-fg` | Links, unread counts, primary button (`accent` as background, `accent-fg` as label) |
| `accent-subtle`, `on-accent-subtle` | Current navigation item, selected states |
| `danger*`, `warning*`, `success` | Errors and destructive actions; failing feeds and offline; positive confirmation |
| `focus` | Focus ring |
| `toast-*` | Toast surface, text and action |

The dark theme is not an inversion. Notable differences: text is `#dddcd7`, not white (13.4:1 on the page, avoiding glare); accent and status colours are lighter tints with dark label colours on solid buttons; toasts use a lifted grey instead of an inverted light card; shadows are weaker and replaced by a 1px `border`.

### 2.2 The CSS (drop-in)

These two blocks are the single source of truth. `docs/ux/check-contrast.mjs` reads them, so keep the `--c-name: value;` format (one declaration per line). `npm test` (`lint-tests/design-tokens.test.ts`) fails if `apps/web/src/index.css` differs from them, so change both together.

```css
:root,
[data-theme='light'] {
  color-scheme: light;
  --c-bg: #f6f5f1;
  --c-surface: #ffffff;
  --c-raised: #ffffff;
  --c-sunken: #ecebe5;
  --c-border: #dad7cf;
  --c-border-strong: #858077;
  --c-text: #1d1c1a;
  --c-text-muted: #5b574f;
  --c-accent: #2750c4;
  --c-accent-fg: #ffffff;
  --c-accent-subtle: #e4eafa;
  --c-on-accent-subtle: #1b3a99;
  --c-danger: #b42318;
  --c-danger-fg: #ffffff;
  --c-danger-subtle: #fce9e7;
  --c-on-danger-subtle: #8e1a11;
  --c-warning: #8a5100;
  --c-warning-subtle: #fbefd5;
  --c-on-warning-subtle: #6b3e00;
  --c-success: #1b6b3a;
  --c-focus: #1a47c0;
  --c-toast-bg: #25241f;
  --c-toast-fg: #f4f3ef;
  --c-toast-action: #a9c2ff;
  --c-scrim: rgb(20 19 17 / 0.45);
  --c-reveal-shade: rgb(246 245 241 / 0.75);
  --c-glass: rgb(246 245 241 / 0.75);
  --c-glass-ctl: rgb(246 245 241 / 0.5);
  --c-glass-wash: rgb(246 245 241 / 0.45);
  --c-glass-rim: rgb(255 255 255 / 0.7);
  --c-glass-hi: rgb(255 255 255 / 0.75);
  --sh-glass: 0 0 0 0.5px rgb(29 28 26 / 0.08), 0 4px 12px rgb(29 28 26 / 0.06), 0 1px 2px rgb(29 28 26 / 0.05);
  --sh-2: 0 8px 24px rgb(29 28 26 / 0.14), 0 2px 6px rgb(29 28 26 / 0.08);
  --sh-3: 0 16px 40px rgb(29 28 26 / 0.2), 0 4px 10px rgb(29 28 26 / 0.1);
  --img-filter: none;
}
[data-theme='dark'] {
  color-scheme: dark;
  --c-bg: #131417;
  --c-surface: #1b1c20;
  --c-raised: #25262b;
  --c-sunken: #0f1012;
  --c-border: #2e3036;
  --c-border-strong: #7c7f88;
  --c-text: #dddcd7;
  --c-text-muted: #a3a29c;
  --c-accent: #8eaeff;
  --c-accent-fg: #0d1630;
  --c-accent-subtle: #1f2a4a;
  --c-on-accent-subtle: #c3d3ff;
  --c-danger: #f2766b;
  --c-danger-fg: #2a0805;
  --c-danger-subtle: #3a1a18;
  --c-on-danger-subtle: #ffb4ac;
  --c-warning: #e8b04a;
  --c-warning-subtle: #33270f;
  --c-on-warning-subtle: #f5ce80;
  --c-success: #6fcb92;
  --c-focus: #9db8ff;
  --c-toast-bg: #2e3036;
  --c-toast-fg: #e8e7e3;
  --c-toast-action: #9db8ff;
  --c-scrim: rgb(0 0 0 / 0.6);
  --c-reveal-shade: rgb(0 0 0 / 0.6);
  --c-glass: rgb(19 20 23 / 0.75);
  --c-glass-ctl: rgb(19 20 23 / 0.6);
  --c-glass-wash: rgb(19 20 23 / 0.45);
  --c-glass-rim: rgb(255 255 255 / 0.2);
  --c-glass-hi: rgb(255 255 255 / 0.16);
  --sh-glass: 0 0 0 0.5px rgb(0 0 0 / 0.4), 0 4px 12px rgb(0 0 0 / 0.3), 0 1px 2px rgb(0 0 0 / 0.25);
  --sh-2: 0 8px 24px rgb(0 0 0 / 0.5);
  --sh-3: 0 16px 40px rgb(0 0 0 / 0.6);
  --img-filter: brightness(0.9);
}
```

Notes for the engineer:

- `color-scheme` makes native scrollbars, form controls and the pre-CSS canvas match the theme.
- The scrim is a plain overlay. It is not a text pair, so it has no ratio.
- `--img-filter` dims feed images in dark mode so they don't glare (section 4.5).

### 2.3 Tailwind 4 mapping

Replace the contents of `apps/web/src/index.css` with the following (keeping the `@custom-variant` line as it is). `@theme inline` makes each utility point at the CSS variable, so one class (`bg-surface`) works in both themes with no `dark:` prefix. `dark:` stays available for the rare case that needs it.

```css
@import 'tailwindcss';

@custom-variant dark (&:where([data-theme=dark], [data-theme=dark] *));

/* Colours: reset Tailwind's palette so only tokens can be used. */
@theme inline {
  --color-*: initial;
  --color-canvas: var(--c-bg);
  --color-surface: var(--c-surface);
  --color-raised: var(--c-raised);
  --color-sunken: var(--c-sunken);
  --color-line: var(--c-border);
  --color-line-strong: var(--c-border-strong);
  --color-fg: var(--c-text);
  --color-fg-muted: var(--c-text-muted);
  --color-accent: var(--c-accent);
  --color-accent-fg: var(--c-accent-fg);
  --color-accent-subtle: var(--c-accent-subtle);
  --color-accent-subtle-fg: var(--c-on-accent-subtle);
  --color-danger: var(--c-danger);
  --color-danger-fg: var(--c-danger-fg);
  --color-danger-subtle: var(--c-danger-subtle);
  --color-danger-subtle-fg: var(--c-on-danger-subtle);
  --color-warning: var(--c-warning);
  --color-warning-subtle: var(--c-warning-subtle);
  --color-warning-subtle-fg: var(--c-on-warning-subtle);
  --color-success: var(--c-success);
  --color-focus: var(--c-focus);
  --color-toast: var(--c-toast-bg);
  --color-toast-fg: var(--c-toast-fg);
  --color-toast-action: var(--c-toast-action);
  --color-scrim: var(--c-scrim);
  --color-reveal-shade: var(--c-reveal-shade);
  --shadow-raised: var(--sh-2);
  --shadow-overlay: var(--sh-3);
}

/* Everything else. */
@theme {
  --font-sans: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial,
    'Noto Sans', sans-serif;
  --font-serif: ui-serif, 'Iowan Old Style', 'Charter', 'Noto Serif', Georgia, serif;
  --font-mono: ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace;

  --radius-sm: 0.375rem;
  --radius-md: 0.625rem;
  --radius-lg: 1rem;

  --ease-standard: cubic-bezier(0.2, 0, 0, 1);
  --ease-exit: cubic-bezier(0.4, 0, 1, 1);
  --animate-skeleton: skeleton 1.4s ease-in-out infinite;
  @keyframes skeleton {
    50% {
      opacity: 0.5;
    }
  }
}
```

Token to class cheat sheet:

| Use | Classes |
|---|---|
| Page, header, row, floating | `bg-canvas`, `bg-surface`, `bg-raised`, `bg-sunken` |
| Divider, control border | `border-line`, `border-line-strong` |
| Text | `text-fg`, `text-fg-muted` |
| Link, count | `text-accent` |
| Primary button | `bg-accent text-accent-fg` |
| Current nav item | `bg-accent-subtle text-accent-subtle-fg` |
| Destructive button | `bg-danger text-danger-fg` |
| Error / offline banners | `bg-danger-subtle text-danger-subtle-fg`, `bg-warning-subtle text-warning-subtle-fg` |
| Toast | `bg-toast text-toast-fg`, action `text-toast-action` |
| Backdrop | `bg-scrim` |

Because the Tailwind palette is reset, `bg-white`, `text-gray-500` and the like produce nothing. That is intended: it keeps every colour inside the audited set.

---

## 3. Contrast ratios

Computed with `docs/ux/check-contrast.mjs` (WCAG 2.x relative luminance formula, sRGB, no rounding up). Run `node docs/ux/check-contrast.mjs` from the repo root: it exits 1 if any pair fails. `--write` refreshes the table below after a token change. Targets: 4.5:1 for text, 3:1 for UI components, graphics and focus indicators.

Disabled controls are exempt under WCAG, so a disabled style may use `text-fg-muted` at reduced opacity, but "dimmed" navigation rows (zero unread) are active links and use plain `text-fg-muted`, which passes.

<!-- contrast:begin -->
| Foreground on background | Used for | Needs | Light | Dark |
|---|---|---|---|---|
| `text` on `bg` | Body text on the page | 4.5:1 | 15.61 | 13.41 |
| `text` on `surface` | Body text on cards, header, drawer | 4.5:1 | 17.03 | 12.40 |
| `text` on `raised` | Text in menus and dialogs | 4.5:1 | 17.03 | 11.00 |
| `text` on `sunken` | Text in inputs | 4.5:1 | 14.26 | 13.86 |
| `text-muted` on `bg` | Secondary text, titles of read articles | 4.5:1 | 6.59 | 7.20 |
| `text-muted` on `surface` | Timestamps, dimmed zero-unread rows | 4.5:1 | 7.19 | 6.65 |
| `text-muted` on `raised` | Secondary text in menus and dialogs | 4.5:1 | 7.19 | 5.90 |
| `text-muted` on `sunken` | Placeholder and hint text in inputs | 4.5:1 | 6.02 | 7.44 |
| `accent` on `bg` | Links and text buttons on the page | 4.5:1 | 6.35 | 8.46 |
| `accent` on `surface` | Links, unread counts, text buttons on surfaces | 4.5:1 | 6.93 | 7.82 |
| `accent` on `raised` | Links in menus and dialogs | 4.5:1 | 6.93 | 6.94 |
| `accent-fg` on `accent` | Label on a solid primary button | 4.5:1 | 6.93 | 8.21 |
| `on-accent-subtle` on `accent-subtle` | Current nav item label and count | 4.5:1 | 8.26 | 9.46 |
| `danger` on `bg` | Error text on the page | 4.5:1 | 6.03 | 6.65 |
| `danger` on `surface` | Error text on surfaces | 4.5:1 | 6.57 | 6.14 |
| `danger-fg` on `danger` | Label on a solid destructive button | 4.5:1 | 6.57 | 6.68 |
| `on-danger-subtle` on `danger-subtle` | Error banner text | 4.5:1 | 7.78 | 9.23 |
| `warning` on `bg` | Warning text on the page | 4.5:1 | 5.91 | 9.42 |
| `warning` on `surface` | Failing-feed text on surfaces | 4.5:1 | 6.45 | 8.71 |
| `on-warning-subtle` on `warning-subtle` | Offline and warning banner text | 4.5:1 | 7.95 | 9.75 |
| `success` on `surface` | Success text on surfaces | 4.5:1 | 6.54 | 8.62 |
| `toast-fg` on `toast-bg` | Toast message | 4.5:1 | 14.00 | 10.66 |
| `toast-action` on `toast-bg` | Toast action ("Undo") | 4.5:1 | 8.77 | 6.74 |
| `border-strong` on `bg` | Control and input borders on the page | 3:1 | 3.60 | 4.60 |
| `border-strong` on `surface` | Control and input borders on surfaces | 3:1 | 3.92 | 4.25 |
| `border-strong` on `raised` | Control borders in menus and dialogs | 3:1 | 3.92 | 3.77 |
| `border-strong` on `sunken` | Control borders on sunken fields | 3:1 | 3.29 | 4.76 |
| `accent` on `accent-subtle` | Current-item indicator bar and icon | 3:1 | 5.76 | 6.48 |
| `accent` on `surface` | Unread dot, switch "on" track, progress | 3:1 | 6.93 | 7.82 |
| `focus` on `bg` | Focus ring on the page | 3:1 | 7.11 | 9.41 |
| `focus` on `surface` | Focus ring on surfaces | 3:1 | 7.76 | 8.70 |
| `focus` on `raised` | Focus ring in menus and dialogs | 3:1 | 7.76 | 7.72 |
| `focus` on `sunken` | Focus ring on sunken fields | 3:1 | 6.50 | 9.73 |
| `focus` on `accent-subtle` | Focus ring on the current nav item | 3:1 | 6.45 | 7.21 |
| `danger` on `surface` | Error and destructive icons | 3:1 | 6.57 | 6.14 |
| `warning` on `surface` | Failing-feed warning icon | 3:1 | 6.45 | 8.71 |
| `text-muted` on `surface` | Inactive icons | 3:1 | 7.19 | 6.65 |
<!-- contrast:end -->

Rules that follow from the table:

- Use `text-fg-muted` for secondary text, never a lighter grey. There is no third text level on purpose.
- Never use `accent` for text on `accent-subtle`. Use `accent-subtle-fg`.
- Status is never colour alone: warnings have an icon and words, unread has weight and a dot, current nav item has an indicator bar and `aria-current`.

---

## 4. Typography

### 4.1 Families

System stacks only (CSP, privacy, bundle). UI is sans. Article body is sans (owner request, TID-060), same stack as the UI; `--font-serif` stays defined but unused.

### 4.2 Respecting the user's size

- `html` keeps the browser default (`font-size: 100%`). All sizes are `rem`, so the OS and browser font-size settings and text zoom just work.
- Never use `px` for text, and never set `maximum-scale` or `user-scalable=no` (iOS ignores them and axe flags them).
- No pinch or double-tap zoom (owner request 2026-11-23, like a native app): `touch-action: pan-x pan-y` on `html` and `lib/noPinchZoom.ts` for iOS. Text still scales with the OS setting and the in-app S / M / L setting.
- The in-app setting (FR-ST-2, S / M / L) scales article text only, on top of the browser setting.
- Interactive minimum sizes are in `rem` too (`size-11` = 2.75rem = 44px at the default), so they grow with text zoom.
- At 200% text zoom at 375 px there must be no horizontal scroll (NFR-9). Headers and rows wrap or truncate; they never have fixed pixel heights.

### 4.3 UI scale

Uses Tailwind's default scale, which already matches. Roles:

| Role | Class | Size / line height | Weight |
|---|---|---|---|
| Counts, captions | `text-xs` | 12 / 16 | 500 |
| Meta (feed name, time), summary, banners, helper text | `text-sm` | 14 / 20 | 400 |
| Body UI, nav rows, buttons, inputs, toasts | `text-base` | 16 / 24 | 400, 500 for buttons and nav |
| Header title (page `h1`) | `text-lg` | 18 / 28 | 600 |
| Section headings in screens | `text-xl` | 20 / 28 | 600 |
| Article title, mobile | `text-[1.75rem] leading-tight` | 28 / 1.2 | 700 |
| Article title, from 768 px | `md:text-4xl` | 36 / 40 | 700 |

Form inputs are at least 16px, which stops iOS Safari zooming the page on focus.

List row typography (for the article-list screen spec): unread title `text-base font-semibold text-fg`; read title `text-base font-normal text-fg-muted`; both pass AA. Titles clamp to 3 lines, summary to 2.

### 4.4 Article reading typography

Apply to the single component that renders sanitised HTML (`ArticleContent`, spec 10.5). DOMPurify strips `class` and `style`, so all styling is by descendant selectors on a wrapper class. Put this in `index.css`:

```css
:root { --article-size: 1.125rem; }               /* M, the default */
[data-text-size='s'] { --article-size: 1rem; }
[data-text-size='l'] { --article-size: 1.25rem; }

@layer components {
  .article-prose {
    font-family: var(--font-sans);
    font-size: var(--article-size);
    line-height: 1.65;
    max-inline-size: 65ch;            /* ch follows the font size, so the measure holds at S, M, L */
    margin-inline: auto;
    color: var(--c-text);
    overflow-wrap: anywhere;          /* long URLs never push the page sideways */
    hyphens: auto;
    text-wrap: pretty;
  }
  .article-prose > * + * { margin-block-start: 1em; }
  .article-prose h1, .article-prose h2, .article-prose h3,
  .article-prose h4, .article-prose h5, .article-prose h6 {
    font-family: var(--font-sans);
    line-height: 1.25;
    font-weight: 700;
    margin-block-start: 1.75em;
    text-wrap: balance;
  }
  .article-prose h1, .article-prose h2 { font-size: 1.375em; }
  .article-prose h3 { font-size: 1.2em; }
  .article-prose h4, .article-prose h5, .article-prose h6 { font-size: 1em; }
  .article-prose a {
    color: var(--c-accent);
    text-decoration: underline;
    text-underline-offset: 0.2em;
    text-decoration-thickness: 0.08em;
  }
  .article-prose ul, .article-prose ol { padding-inline-start: 1.5em; }
  .article-prose ul { list-style: disc; }
  .article-prose ol { list-style: decimal; }
  .article-prose li + li { margin-block-start: 0.4em; }
  .article-prose blockquote {
    border-inline-start: 3px solid var(--c-border-strong);
    padding-inline-start: 1em;
    color: var(--c-text-muted);
  }
  .article-prose hr { border: 0; border-block-start: 1px solid var(--c-border); margin-block: 2em; }
  .article-prose code, .article-prose kbd, .article-prose pre {
    font-family: var(--font-mono);
    font-size: 0.875em;
    background: var(--c-sunken);
    border-radius: var(--radius-sm);
  }
  .article-prose code, .article-prose kbd { padding: 0.15em 0.35em; }
  .article-prose pre { padding: 0.9em 1em; overflow-x: auto; line-height: 1.5; }
  .article-prose pre code { padding: 0; background: none; }
  .article-prose table {
    display: block;                   /* scroll inside the table, not the page */
    overflow-x: auto;
    border-collapse: collapse;
    font-size: 0.9em;
  }
  .article-prose th, .article-prose td { border: 1px solid var(--c-border-strong); padding: 0.4em 0.6em; }
  .article-prose figure { margin: 0; }
  .article-prose figcaption { font-family: var(--font-sans); font-size: 0.8125em; color: var(--c-text-muted); margin-block-start: 0.5em; }
  .article-prose img, .article-prose video, .article-prose picture {
    display: block;
    max-inline-size: 100%;
    block-size: auto;                 /* images never overflow or distort */
    border-radius: var(--radius-md);
    filter: var(--img-filter);
  }
  .article-prose audio { inline-size: 100%; }
  .article-prose details { border: 1px solid var(--c-border); border-radius: var(--radius-md); padding: 0.5em 0.9em; }
  .article-prose summary { cursor: pointer; font-family: var(--font-sans); min-block-size: 2.75rem; display: flex; align-items: center; }
}
```

Rules behind the numbers:

- Size: S 16, M 18 (default), L 20 px at the default browser size. Line height 1.65. Measure 65 characters, which at 375 px lands near 40 characters per line: acceptable on a phone, and the 16px gutter stays.
- Paragraph spacing is 1em, headings have more space above than below so they attach to what follows.
- Links are underlined as well as coloured (not colour alone).
- Images, video and picture are capped to the column and keep their ratio. Images with no `width`/`height` attributes will shift layout as they load: reserve nothing, but keep `loading="lazy"` (set by the sanitiser hook), and accept this for MVP.
- Tables and `pre` scroll inside themselves.
- Embedded content (iframes) is removed by the sanitiser and replaced by a link, so nothing can glare or overflow.

### 4.5 Dark-mode content rules

- Article text is `#dddcd7` on `#131417`: soft, not pure white on pure black.
- Feed images are dimmed with `filter: brightness(0.9)` in dark mode (the `--img-filter` token). Transparent PNGs with dark ink on a transparent background can vanish on a dark page; rare, accepted in MVP. If it becomes a problem, add a light plate behind images that have transparency (later story).
- `<video>` and `<audio>` use native controls with `color-scheme: dark` inherited, so they match.
- Never put pure `#000` or `#fff` behind long text. The surface ladder starts at `#0f1012`.

---

## 5. Spacing, layout constants, tap targets

Base unit 4px (Tailwind default `--spacing`). Use only these steps for layout: 1 (4), 2 (8), 3 (12), 4 (16), 6 (24), 8 (32), 12 (48).

| Constant | Value | Notes |
|---|---|---|
| Page gutter | `max(1rem, env(safe-area-inset-left))` / right | 16px, grows in landscape with a notch |
| Header height | min 3.5rem (56px) plus `safe-area-inset-top` | `min-h`, never fixed, so it grows with text zoom |
| Bottom bar height | min 3.5rem (56px) plus `safe-area-inset-bottom` | Only rendered when a screen supplies actions |
| Drawer width | `min(86vw, 20rem)` | 320px max; leaves a visible strip of page to tap |
| Sidebar width (>= 1024) | 18rem (288px) | |
| Content column | `max-w-2xl` (42rem, 672px), centred | List and article column on tablet and desktop |
| Row padding | `py-3 px-4` | Article list rows |
| Gap between related controls | 8px | Gap between unrelated groups 16px or more |
| Breakpoints | `md` 768, `lg` 1024 | `lg` is where the sidebar replaces the drawer; nothing else changes at `lg` |

Tap targets:

- Every interactive element has a hit area of at least 44 x 44 px (`min-h-11 min-w-11`). A 24px icon sits inside a 44px button; the padding is part of the button, not a margin.
- Adjacent targets touch or have at least 8px between them. Text links inside article body are exempt (inline), but "Open original" and all chrome are not.
- Primary actions live in the lower half of the screen where the screen allows it (bottom bar, drawer footer).
- Respect safe-area insets (`viewport-fit=cover` in the viewport meta; see app-shell spec).

---

## 6. Radii and elevation

| Token | Value | Use |
|---|---|---|
| `rounded-sm` | 6px | Badges, code, small chips |
| `rounded-md` | 10px | Buttons, inputs, list cards, images, toasts |
| `rounded-lg` | 16px | Bottom sheets and dialogs (top corners on mobile) |
| `1.75rem` (arbitrary) | 28px | The article sheet's top corners (TID-088), with the hero card and the drawer reveal. Not a `--radius-*` step |
| `rounded-full` | 9999px | Unread dot, pills, avatar-like icon buttons |

Drawer and sidebar edges are square (flush with the screen edge).

Elevation has four levels:

| Level | Light | Dark | Use |
|---|---|---|---|
| 0 | `bg-canvas`, no border | same | Page |
| 1 | `bg-surface`, 1px `border-line` | same, one step lighter | Header, rows, cards, sidebar (separation by border, not shadow) |
| 2 | `bg-raised shadow-raised` | `bg-raised`, 1px `border-line`, weak shadow | Drawer, toasts, menus |
| 3 | `bg-raised shadow-overlay` | same, plus `border-line` | Dialogs, bottom sheets |

In dark mode always add `border border-line` to levels 2 and 3, because shadows barely show on dark grey. Scrim: `bg-scrim`.

---

## 7. Motion

Motion explains where something came from; it is never decoration. Nothing animates on scroll, on load or on theme change.

| Token | Value | Use |
|---|---|---|
| Fast | 120 ms | Press feedback, switch thumb, chevron rotate |
| Base | 200 ms | Drawer slide, backdrop fade, toast in and out, folder expand |
| Easing in | `ease-standard` `cubic-bezier(.2,0,0,1)` | Things appearing |
| Easing out | `ease-exit` `cubic-bezier(.4,0,1,1)` | Things leaving (use 150 ms) |
| Easing slide | `ease-ios` `cubic-bezier(.32,.72,0,1)` | Large surfaces that slide: the article sheet, the drawer reveal (300 ms). Defined in `index.css`; strongly front-loaded, so most of the travel happens in the first third |

Specific behaviours:

- Article sheet (TID-088, below lg): the sheet rises from the bottom edge over 300 ms with `--ease-ios` while the scrim fades in with it; the lead image rides with it and the body card settles a beat later (40 px low, 70 ms delay, 300 ms `--ease-ios`), done by 370 ms; transform only. Closing by button reverses it in 300 ms (the card trails 60 ms late); a swipe down follows the finger. Reduced motion is a fade (200 ms in, 150 ms out). Full table in section 18.2.
- Drawer and Filters panel (TID-075, reveal style, below lg): the page card translates by the panel's width (right for the drawer, left for Filters) over 300 ms with `--ease-ios`, rounding its revealing corners to 28 px, a shade fading to 0.7 and the fixed panel underneath parallaxing from 30% of its width; close is the reverse, same time and ease. From lg the Filters overlay keeps `translateX(100%)` to `0`, 200 ms, with the scrim fading 0 to 1, and its close is the reverse.
- Glass (TID-075): `--c-glass` is the canvas (`--c-bg`) at 75% alpha, so the header, the status bar strip (theme-color) and the list read as one colour; headers use the `glass-header` layer (restyled in TID-084, section 15; the earlier `glass-bar` class is gone): from lg a gradient from solid canvas at the top edge (so it runs on from the status bar without a seam) to `--c-glass` at the bottom, with `backdrop-filter: blur(24px) saturate(1.6)`, and a solid `--c-bg` where it is unsupported. Revealed page card (owner request, 2026-12-04/05): it casts a faint soft shadow onto the panel at 40% of `--reveal-shadow-a` (0.28 light, 0.7 dark; 2px across, 16px down, 16px blur, so none of it shows above the page's top edge), with no hard edge line, like the Claude app's drawer (owner request 2026-12-12), scaled by openness. Its shade is `--c-reveal-shade`, the canvas at 75% in light (the page washes out lighter) and black at 60% in dark (it darkens), at up to 0.7 opacity. Modal sheets keep `--c-scrim`. TID-085 note: the header layer now washes with `--c-glass-wash` (0.45) and controls fill with `--c-glass-ctl`; see section 15.
- Reveal panels (TID-075 follow-up): the drawer and the Filters panel use `bg-canvas`, matching the status bar strip and the page, so an open sidebar reads as one colour.
- Toast: slides up 12px and fades in over 200 ms; fades out over 150 ms.
- Skeletons: opacity pulse (`animate-skeleton`), not a travelling shimmer. They are `bg-sunken`.
- Optimistic mark-as-read: the unread dot and title weight change immediately (under 100 ms, NFR-5); no animation is needed or allowed to delay it.
- Colour never transitions when the theme changes (no `transition-colors` on `body`, surfaces or text), so a theme switch is instant and `theme-init` cannot cause a visible fade on load.
- Press state: `active:` darkens the row with `color-mix(in oklab, currentColor 10%, transparent)` overlay. Hover styles are wrapped in `@media (hover: hover)` and are never the only cue.

### 7.1 `prefers-reduced-motion`

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  .skeleton { animation: none; opacity: 0.75; }
}
```

- With reduced motion the drawer and toasts appear and disappear instantly (state still changes; only the movement is removed).
- Code must never wait for `transitionend` or `animationend` to unmount a drawer or toast. Use state plus a timer no longer than the duration, so reduced-motion users (and tests) are not stuck.
- Pull-to-refresh uses the same rule: the indicator appears without bounce.

---

## 8. Icons

**Choice: `lucide-react`** (already named in spec 4.5, and I confirm it).

Why:

- **Bundle.** It is ESM with one module per icon, so importing `{ Menu, X }` ships only those icons. Each icon is a few hundred bytes gzipped (my estimate; the engineer should measure). The set below is about 25 icons; budget **10 KB gzipped for all icons** inside the 170 KB initial JS cap. If the measured cost exceeds that, replace the import with local SVG components of the same names rather than dropping icons.
- **CSP.** Icons render as inline `<svg>` elements built by React with presentation attributes (`stroke`, `fill`, `viewBox`), not `style` attributes. There is no icon font (it would need `font-src` and bytes), no external sprite file and no network request. Nothing in the policy needs to change.
- **Consistency.** One 24px grid, 2px rounded stroke, a large catalogue, ISC licence. Stroke icons suit the calm, text-first look.
- **Dark mode.** Icons use `currentColor`, so they follow the text token they sit in, and the contrast pairs for `text-fg-muted`, `accent`, `danger` and `warning` on `surface` already cover them (UI rows in section 3).

Rules:

- Default size 20px inside lists and rows, 24px in the header and bottom bar (`size-5`, `size-6`). Stroke width 1.75 on 20px, 2 on 24px (`strokeWidth` prop).
- Always import by name. Never `import * as` or the dynamic icon component (defeats tree shaking).
- An icon next to a visible label is `aria-hidden="true"`. An icon-only button gets an `aria-label` and the icon is `aria-hidden`. A standalone meaningful icon (the warning marker) gets `role="img"` and an `aria-label`.
- Do not use an icon as the only signal of state. Pair it with text or an accessible name.

Icon inventory for TID-006 and the stories that follow:

| Purpose | lucide name |
|---|---|
| Open navigation | `Menu` |
| Close (drawer, toast, dialogs) | `X` |
| Back | `ArrowLeft` |
| Expand / collapse folder | `ChevronRight` (rotates 90 degrees when open) |
| All articles | `Inbox` |
| Folder | `Folder`, `FolderOpen` |
| Feed | `Rss` |
| Failing feed marker | `TriangleAlert` |
| Add feed | `Plus` |
| Manage | `ListChecks` |
| Settings | `Settings` |
| Mark all as read | `CheckCheck` |
| Refresh | `RefreshCw` |
| Offline | `WifiOff` |
| Open original | `ExternalLink` |
| Undo | `Undo2` |
| Previous / next article | `ChevronLeft`, `ChevronRight` |
| Theme choices (settings) | `Sun`, `Moon`, `Monitor` |
| Info, error banner | `Info`, `CircleAlert` |
| All caught up | `CircleCheck` |
| Mark read / unread | `Circle` (unread) and `CircleCheck` (read) |
| Overflow menu | `Ellipsis` |
| Sign in with a passkey (auth screens) | `KeyRound` |
| Show / hide the setup token | `Eye`, `EyeOff` |
| Copy recovery codes, download recovery codes | `Copy`, `Download` |
| Copied confirmation | `Check` |
| Button in progress (auth screens) | `Loader` (static under reduced motion) |

---

## 9. Theme behaviour

### 9.1 Contract

| Item | Value |
|---|---|
| Choices | `system` (default), `light`, `dark` |
| Storage key | `localStorage['tidings.theme']`: `'light'` or `'dark'`. For `system` the key is **absent** (removed). Any other value is treated as `system`. |
| Attribute | `<html data-theme="light|dark">` always holds the **resolved** theme. `<html data-theme-pref="system|light|dark">` holds the choice (for the settings control and for tests). |
| When | Set by `/theme-init.js` before first paint. |
| Live system changes | While the choice is `system`, an OS change flips `data-theme` immediately, with no reload (AC3). While the choice is `light` or `dark`, OS changes are ignored. |
| Cross-tab | A `storage` event on the key re-applies the theme in other tabs. |
| Server mirror | Spec FR-ST-1: the server value wins after sign-in. When `['me']` loads, the app writes the server value to `localStorage` (remove for `system`) and dispatches `window.dispatchEvent(new Event('tidings:theme'))`. When the user changes the theme in Settings, the app does the same, then saves to the server. Sign-out keeps the stored value (it is a device preference). |
| `meta theme-color` | One `<meta name="theme-color">` whose `content` the script sets to the page canvas: `#f6f5f1` (light) or `#131417` (dark), so the phone status bar, the header (glass over the canvas, section 7) and the page read as one colour. Keep these two values equal to `--c-bg`; `lint-tests/design-tokens.test.ts` fails if they drift. |
| Text size | `<html data-text-size="s|m|l">`, set by the same script from `localStorage['tidings.textSize']` (`m` is the default and the key is absent for it). Same mirror rule as theme. This avoids an article re-flowing when settings load. |

### 9.2 `public/theme-init.js`

Plain ES5-safe JavaScript, no dependencies, under 1 KB. Loaded as a blocking script (no `defer`, no `async`, not `type=module`).

```js
(function () {
  var KEY = 'tidings.theme';
  var SIZE_KEY = 'tidings.textSize';
  var BAR = { light: '#f6f5f1', dark: '#131417' }; // keep equal to --c-bg in both themes
  var root = document.documentElement;
  var mq = window.matchMedia('(prefers-color-scheme: dark)');

  function read(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function apply() {
    var stored = read(KEY);
    var pref = stored === 'light' || stored === 'dark' ? stored : 'system';
    var theme = pref === 'system' ? (mq.matches ? 'dark' : 'light') : pref;
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-theme-pref', pref);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', BAR[theme]);
    var size = read(SIZE_KEY);
    root.setAttribute('data-text-size', size === 's' || size === 'l' ? size : 'm');
  }

  apply();
  if (mq.addEventListener) mq.addEventListener('change', apply);
  else mq.addListener(apply); // old Safari
  window.addEventListener('storage', function (e) {
    if (e.key === KEY || e.key === SIZE_KEY || e.key === null) apply();
  });
  window.addEventListener('tidings:theme', apply);
})();
```

### 9.3 `index.html` order (matters)

```html
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="light dark" />
<meta name="theme-color" content="#f6f5f1" />
<script src="/theme-init.js"></script>   <!-- blocking, before any stylesheet -->
<!-- Vite injects the stylesheet link and module script after this -->
```

Why this order: the script must run before the stylesheet is applied, so tokens resolve under the right `data-theme` on first paint. `color-scheme` makes the canvas dark before CSS when the OS is dark, which prevents a white flash on slow loads. The stylesheet is render-blocking, so nothing paints until it arrives. No inline `<style>` is needed.

### 9.4 Checks (maps to TID-006 acceptance criteria)

1. OS dark, no key: `data-theme="dark"` and `data-theme-pref="system"` on `DOMContentLoaded`, and no light frame in a screenshot.
2. Key `light`, OS dark: `data-theme="light"`.
3. Pref `system`, OS flips: `data-theme` follows with no navigation. Pref `dark`, OS flips to light: stays dark.
4. `localStorage` throws (private mode, blocked): falls back to `system`; the app still renders.
5. `meta[name=theme-color]` content equals the canvas colour (`--c-bg`) of the resolved theme.

The manifest can carry only one `theme_color` and `background_color`; use the light canvas for both (`#f6f5f1`, which is `--c-bg` light; `lint-tests/design-tokens.test.ts` keeps them equal). The live meta tag handles the in-app status bar. Dark-mode launch splash on Android may therefore show light for a moment. This is the accepted single-`theme_color` limitation: TID-023 AC4 and FR-PW-1 (accepted by the PM, 2026-11-16). Do not try to work around it (no second manifest, no `media` variants); the icon set and wordmark are designed under TID-023.

---

## 10. Focus, forced colours and other accessibility rules

```css
:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}
:focus:not(:focus-visible) { outline: none; }
@media (forced-colors: active) {
  :focus-visible { outline-color: Highlight; }
}
```

- Focus ring is `outline`, not `box-shadow`, so it survives Windows high-contrast mode. Ratios are in section 3 for every surface it appears on.
- A ring on an element at the edge of its scroll container must not be clipped: use `outline-offset: -2px` for full-width rows and inside clipped containers.
- Skip link is the first focusable element and becomes visible on focus.
- Every screen has exactly one `h1` (the header title), landmarks `header`, `nav`, `main`, and the toast region.
- Hit areas: section 5. Motion: section 7. Text zoom: section 4.2.
- Respect `forced-colors`: borders on buttons and inputs use `border-line-strong` (a real border, not just a background difference).

---

## 11. What the engineer must not do

- No hex values in components. Only token classes. Add a token here first.
- No `dark:` variants for colours that a token already switches.
- No `style="..."` attributes in static HTML and no `<style>` blocks; no inline event handlers.
- No web fonts, no icon fonts, no CDN assets.
- No `transition-colors` on global surfaces.
- No `px` font sizes.
- No `user-scalable=no` or `maximum-scale`.
- Do not use `hover:` as the only way to reveal or trigger anything.

---

## 12. Topic chips and reorderable rows (TID-078)

Screen detail is in `screens/topics.md`. This section lists only what the system gains. **No new colour tokens.**

### 12.1 Chip

| Part | Classes |
|---|---|
| Hit area (button) | `min-h-11 min-w-11 inline-flex items-center justify-center` (44 px) |
| Pill, default | `min-h-9 rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-fg whitespace-nowrap` |
| Pill, pressed (`aria-pressed="true"`) | `border-accent bg-accent text-accent-fg` |
| Spacing | `mx-1` on the pill: 8 px between pills, hit areas touch |
| Focus | the global `:focus-visible` ring, offset 2 px (never negative; the ring against the accent fill is only 1.1:1, so it must sit on the page) |
| Forced colours | pressed pill `border-2`, `forced-color-adjust: none`, `Highlight` / `HighlightText` |

Computed pairs (light / dark): default text on surface 17.0 / 12.4; default border against page 3.6 / 4.6; pressed label on accent 6.9 / 8.2; pressed fill against page 6.4 / 8.5.

### 12.2 Scrolling row utilities (add to `index.css`)

```css
/* A row that scrolls sideways with no visible scrollbar (touch). */
.scroll-row {
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
}
.scroll-row::-webkit-scrollbar { display: none; }

/* Edge fades, toggled by data attributes the row sets on scroll (classes only, no style attributes). */
.scroll-row[data-fade-end='true'] {
  -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 1.5rem), transparent);
  mask-image: linear-gradient(to right, #000 calc(100% - 1.5rem), transparent);
}
.scroll-row[data-fade-start='true'] {
  -webkit-mask-image: linear-gradient(to left, #000 calc(100% - 1.5rem), transparent);
  mask-image: linear-gradient(to left, #000 calc(100% - 1.5rem), transparent);
}
.scroll-row[data-fade-start='true'][data-fade-end='true'] {
  -webkit-mask-image: linear-gradient(to right, transparent, #000 1.5rem, #000 calc(100% - 1.5rem), transparent);
  mask-image: linear-gradient(to right, transparent, #000 1.5rem, #000 calc(100% - 1.5rem), transparent);
}
```

The mask is a luminance-free alpha mask, so it works in both themes with no colour. Fades show only while the row can scroll that way, and only from 12 chips up at 375 px (shorter rows fit and need none).

### 12.3 Reorder rows

- Row: `min-h-14` (56 px), controls 44 x 44, `divide-y divide-line` inside a `rounded-lg border border-line bg-surface` card.
- Lifted (dragging) row: `bg-raised shadow-raised border border-line-strong`, no scale, no tilt. Neighbours move with `transition-transform duration-150 ease-standard motion-reduce:transition-none`.
- Grip: `touch-action: none` on the grip only. Never on the row, so the page still scrolls under a finger that starts elsewhere on it.
- Motion tokens used: 150 ms (the DS "exit" step) for slot moves, instant under `prefers-reduced-motion`.

---

## 13. Search (TID-080)

Screen detail is in `screens/search.md`. This section lists only what the system gains. **No new colour tokens.**

### 13.1 Matched words: `mark`

Matched words in a result's title and snippet are `<mark>` elements, cut from the text by the client (`lib/search.ts` `splitHighlight`), never parsed from HTML and never `dangerouslySetInnerHTML`.

| Part | Classes |
|---|---|
| Mark | `rounded-sm bg-accent-subtle px-0.5 text-accent-subtle-fg` |
| Forced colours | `forced-color-adjust: none`, `Mark` / `MarkText` (a global `mark` rule in `index.css`) |

The pair is 8.26 light / 9.46 dark. The padded chip shape means the highlight is not colour alone. A read row's title stays `font-normal text-fg-muted` (no opacity), and a mark inside it keeps the mark pair.

### 13.2 The header search button

A header icon button like Mark all as read and Filters: `HEADER_ICON` (`size-[44px] rounded-md text-fg active:bg-sunken`), lucide `Search` `size-6` `strokeWidth` 1.75. It sits **between** the tick and Filters. The name is "Search {list name}" and `aria-keyshortcuts="/"`. Measured at 375 px: the title keeps 151 px at 100% text and 103 px at 200%.

### 13.3 The search bar drop

The search layer's header (Back and the field) drops from the top edge on open and lifts away on close. Classes in `index.css`, no inline style:

| Class | Effect |
|---|---|
| `.search-drop` | `translateY(-100%)` to 0, 220 ms, `--ease-standard` |
| `.search-lift` | to `translateY(-100%)`, 220 ms, `--ease-exit`, `forwards` |
| `.search-reveal`, `.search-fade` | the results fade in or out with the bar |

Reduced motion shortens every animation to nothing (section 7.1), and the layer then opens and closes at once. The installed app's edge swipe moves the layer with CSSOM transforms, as the article's does.

### 13.4 Ranked results are single column

A list of ranked results (search) is **one column at every width, `max-w-2xl`, with no hero rows and no `LIST_GRID`**: it is for scanning top to bottom, in relevance order, not for browsing. Rows are the normal `ArticleRow` in its `search` variant (a hero is shown as a thumbnail row; the matched words are marked; a two-line snippet, `text-sm text-fg-muted line-clamp-2`, shows only when no word is in the first 160 characters of the title).

### 13.5 The search field

| Part | Classes |
|---|---|
| Field | `min-h-11 w-full rounded-md border border-line-strong bg-sunken pl-3 pr-11 text-base text-fg placeholder:text-fg-muted`, `type="search"`, the browser's own cancel button hidden (ours is a 44 px `X`) |

---

## 14. Article hero (TID-083, built)

Screen detail is in `screens/article-hero.md`. This section lists only what the system gains. **No new colour tokens.**

- **One new non-colour token**, `--hero-img-filter`, beside `--img-filter` in both theme blocks: `none` in light, `brightness(0.8)` in dark. It dims the hero photo, the largest bright area on any screen, more than the 0.9 used for inline images. It is not a `--c-` token, so the contrast script and `lint-tests/design-tokens.test.ts` do not read it.
- **Radius.** The article card's top corners are `1.75rem` (28 px), the same value as the TID-075 drawer reveal corner. Used as an arbitrary value, not a new `--radius-*` step.
- **TID-088 note (2026-12-13).** Below `lg` the article is a sheet that starts `safe-top + 12px` from the top, so the hero starts at the sheet's top edge (not under the status bar) and is `clamp(160px, 34dvh, 340px)` tall with no `safe-top +`; the top haze is `--c-glass` held through the 16 px grab strip, then fading over 3 rem. See section 18.
- **Glass on a photo.** The existing `--c-glass` is reused for the round Back and Open original buttons and for the haze over the status-bar strip. TID-084 supersedes the button details: the buttons are `glass-ctl` at all times (no longer transparent when the header is collapsed), the Back disc no longer shifts 8 px, and the 6 px focus halo is replaced by the inset ring in section 15. Their contrast on the worst photo in each theme is computed in `screens/article-hero.md` section 10.3.
- **Focus on a photo.** A control over an arbitrary image gets the global ring plus a 6 px canvas halo (`box-shadow: 0 0 0 6px var(--c-bg)`), so the ring has a known background on both sides. The `outline` stays for forced-colours mode.
- **Motion.** The photo pinned while the card slides over it (a sticky "curtain") is the only scroll-linked effect in the app; it is CSS only and off under `prefers-reduced-motion`. The header glass, title and button fills fade over 200 ms (`--ease-standard`).

---

## 15. Glass header and controls (TID-084, reworked in TID-085)

Owner request 2026-12-05: the header should look like an iOS "liquid glass" header (reference: `reviews/header-glass/reference.png`): no bar, a soft blur that fades out downward, round glass controls floating on it. One pattern serves every screen with a header: the shell (lists, settings, manage), the article and search.

TID-085 (owner, after seeing TID-084 on an iPhone: "needs to be glassier", "a layout similar to the Claude one", "menu icon like Claude's"; references `reviews/header-glass/reference-claude.png` and `owner-iphone-v1.png`) changes the layout to three floating glass shapes in one row, makes the glass more see-through and the backdrop frostier, and replaces the Menu icon. Screenshots: `reviews/tid-085/`.

**Tokens** (all in section 2.2; the first three are new in TID-085):

| Token | Light | Dark | Use |
|---|---|---|---|
| `--c-glass-ctl` | canvas at 0.5 alpha | canvas at 0.6 alpha | The fill of a glass control (disc, title pill, action pill, search field). Dark is higher so the icon keeps 3:1 over a white backdrop (3.5:1). |
| `--c-glass-wash` | canvas at 0.45 alpha | canvas at 0.45 alpha | The header layer's wash over the blur (halved from 0.82 at the owner's request, 2026-12-05, closer to Claude's lighter frost). |
| `--c-glass-hi` | `rgb(255 255 255 / 0.75)` | `rgb(255 255 255 / 0.16)` | The inner top highlight of a control (`inset 0 1px 1px`). Not a text colour, so no contrast pair. |
| `--c-glass-rim` | `rgb(255 255 255 / 0.7)` | `rgb(255 255 255 / 0.2)` | The bright 1 px rim of a control (inset, so it adds no size). No contrast pair. |
| `--sh-glass` | 0.5 px edge, 12 px blur at 0.06, 2 px at 0.05 | edge, 12 px at 0.3, 2 px at 0.25 | The lift under a control, kept faint (owner, 2026-12-05: the larger shadows merged into a grey band behind the row on iPhone). Not a `--c-` token. The 0.5 px edge keeps a pale control readable on pale canvas. |
| `--c-glass` | unchanged (canvas at 0.75) | unchanged | Only the hero's status-bar haze now. |

### 15.1 Layout (below lg)

TID-088 (2026-12-13): on the article below `lg` the left disc is **X, "Close article"** (not Back), and the header sits under a 16 px grab strip with the grabber (section 18). Nothing else in this section changes.

One row, `min-h-14` with 8 px above and below, 8 px between the shapes, on the 16 px gutters (so the frame is 60 px with no safe area, as before):

1. **Disc** (left): 44 x 44, `glass-ctl`. Menu on lists, Back on the sub-pages, the article and search.
2. **Title pill** (centre): `glass-ctl glass-title`, `min-h-11`, `flex-1 min-w-0`, `px-[14px]` (px, so it does not grow with the text size), the text centred, `text-base font-bold`, one line with an ellipsis (`truncate`). Exception for large text: the pill is a size container (`@container/title`), and when it is narrower than 5.5rem inside its padding (rem grows with the text size, the pill does not: 7.7rem at 100%, 3.8rem at 200%) the title may take two lines (`line-clamp-2`), as TID-006 M1 required of every header title and TID-078 M2 of the topic name. The header then grows with it. It takes the width between the disc and the action pill. At 375 px with three actions that is 151 px (the title pill must stay at least about 120 px; Manage's "New folder" leaves 143 px).
   - **Second line**, optional, `text-xs text-fg-muted`, centred, one line: (a) the context line the header already had: with a topic chosen on All articles, the topic's name is the title and "All articles" is the second line (both stay inside the one h1, in that DOM order, so the heading still reads "All articles Formula 1"; `flex-col-reverse` puts the kicker beneath); (b) otherwise on a list route, the unread count "8 unread" from `/api/counts` that the shell already keeps (`useRouteUnread`; no request is added; nothing is shown at 0); (c) otherwise nothing and the title is centred vertically. The home list shows the Tidings lockup alone (it would not fit a second line in 44 px). In the narrow case (large text) the second line is visually hidden but still read (`sr-only`), so the title gets the room.
   - The folder or feed emoji is part of the name and stays with the title.
   - Two lines are 20 px (title) and 16 px (second line) plus 4 px above and below: 44 px, so the header does not grow.
   - The h1 is inside the pill; the second line is a sibling `<p>` (not in the heading), except the topic kicker above.
3. **Action pill** (right): as TID-084 (`HeaderActions` portals into it; plain `size-11` buttons; `:empty` is hidden). With no actions the title pill extends to the right gutter.

Other screens: **article** is Back disc, a title pill with the list's name (`hero-title`: it fades out with the hero, as the title did in TID-083, so an expanded hero shows only the two round buttons over the photo), and Open original in the action pill. **Search** is the Back disc and the search field as the centre pill: the form is the `glass-ctl`, the input inside is transparent with `rounded-full pl-4 pr-11`, and the clear button is a round 44 px target inside it. **Settings and Manage** are the shell pattern; Manage's "New folder" is a text button in the action pill.

From `lg` the title is plain text on the bar, as TID-084 (no pill: `glass-title` removes the glass at 64 rem, the text is left-aligned and `lg:text-lg lg:font-semibold`). The disc, the action pill and the search field keep the glass at every width so the controls match.

### 15.2 `glass-header`: the frosted backdrop

- A layer inside the `<header>` (`position: absolute; z-index: -1; pointer-events: none; aria-hidden`), never the header's own background. The header and its controls keep catching taps; the layer's fade zone below the header does not, so the list under it stays tappable.
- Below `lg` (owner, 2026-12-06) it is only a short fade under the status bar: `height: safe-area-inset-top + 2rem`, solid `--c-bg` through the safe area (so the `theme-color` strip runs on with no seam), then `--c-glass-wash` with `blur(28px) saturate(1.5)`, masked to transparent by its bottom (about the middle of the controls). Nothing sits behind or below the controls; each carries its own glass. No border. `--header-h` is the header's height as before.
- From `lg` the layer is the TID-075 bar: it fills the header, has the canvas-to-wash gradient, the blur and a hairline `--c-border` underneath, with no mask. Why: on desktop the header is an in-flow sticky row of the content column, beside a sidebar, over a list that is not full-bleed. A fading veil there would smear the column's top edge and give the sidebar and the column no shared line.
- The article's `hero-glass` is this layer; the hero fades it with `opacity` (section 14).
- Fallbacks, in the CSS source order that makes them win: the base rule is an opaque `--c-bg` with the hairline; the blur, wash and mask are inside `@supports (backdrop-filter or -webkit-backdrop-filter)`; `@media (prefers-reduced-transparency: reduce)` puts the opaque rule back (no blur, no mask, hairline). Do not wrap the glass in `prefers-reduced-transparency: no-preference`: browsers that do not know the feature (Safari) would lose the glass.

### 15.3 `glass-ctl`: the controls

- **Surface.** `background-color: var(--c-glass-ctl)`, `backdrop-filter: blur(28px) saturate(1.8)`, `box-shadow: inset 0 0 0 1px var(--c-glass-rim), inset 0 1px 1px var(--c-glass-hi), var(--sh-glass)`, `border-radius: 9999px`. A control sits on top of the wash layer and blurs it again, which is what frosts it; over a photo (the hero) it is see-through. Opaque `--c-bg` under no support or reduced transparency (the rim, highlight and shadow stay).
- **Disc.** 44 x 44 round button on the 16 px gutter. The icon is `size-6`, `text-fg`.
- **Pill.** The shell's header-actions slot is itself a `glass-ctl`, a flex row with no gap and no padding. Its buttons are plain `size-11 rounded-full` with `active:bg-sunken` and no glass of their own (a backdrop filter inside another one would blur nothing). `:empty { display: none }`. With one action it is a disc; Manage's "New folder" is a text pill with `px-4`.
- **Contrast.** Icons (`--c-text`) on the control over a worst-case black and white backdrop, `--c-glass-ctl` composited over each: light 4.0:1 over black and 16.3:1 over white; dark 14.2:1 over black and 3.5:1 over white (at least the 3:1 a graphic needs; the e2e spec recomputes it from the rendered colours). Text (the title and the second line) always has the wash layer behind the control, so it is judged through both: the wash over a black or white backdrop, then the control over that. Title `--c-text`: 12.8:1 and 15.7:1 light, 13.6:1 and 11.2:1 dark. Second line `--c-text-muted`: 5.4:1 and 6.6:1 light, 7.3:1 and 6.0:1 dark (4.5:1 needed, asserted in the e2e spec). The disabled "Mark all as read" icon uses `--c-text-muted`, which is a disabled control and exempt.
- **Focus.** The global ring (section 10) is drawn inside the control (`outline-offset: -4px`, keyboard modality only, TID-069) and forced round, so a pill's edge cannot clip it. Forced colours: the control gets a 1 px `ButtonText` border.
- **Touch.** Disc 44 x 44. Title pill, search field and action pill at least 44 high; 44 per action.

### 15.4 The Menu icon

A custom inline SVG (`shell/MenuIcon.tsx`, no `style` attribute): two horizontal lines in a 24 x 24 box, `stroke: currentColor`, `stroke-width: 1.75` (the weight of the lucide icons in the app), round caps. The top line runs x 4 to 20 at y 8.5; the bottom line x 4 to 14.4 at y 15.5, 65% of the top, both starting on the left like the Claude app's. The button keeps its accessible name "Open navigation" (and "Show sidebar" / "Hide sidebar" from lg).

### 15.5 Rules

- A header control is a disc (left), the title pill (centre) or an action inside the pill (right). Do not build a fourth kind.
- Text in the title pill is on a wash, never on raw content. Keep the second line to one short phrase.
- Motion: no new motion. The layer and controls move with the page card (TID-075 reveal) and the article layer (slide, swipe) because they are inside the header frame that moves.
- Real-device check pending (owner's iPhone): the blur and fade in Safari, the status-bar seam in the installed app, scroll smoothness on image-heavy lists, the glass over the article photo and while the menu slides.

---

## 16. Hide rules (TID-079)

Screen detail is in `screens/hide-rules.md`. This section lists only what the system gains. **No new colour tokens**: every pair is an existing one, and the contrast values are in the screen spec, Part F.

### 16.1 Sheet with a fixed foot

`Sheet.tsx` gains an optional `footer`. Use it for a **tall form whose primary action and live feedback must stay visible** (the filter editor). Short sheets keep their stacked buttons and pass no footer.

| Part | Classes |
|---|---|
| Panel | the existing sheet panel, as a flex column with `max-h-[85dvh]` and no padding of its own on the bottom |
| Body | `min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-4`, holding the title and the content |
| Foot | `flex-none border-t border-line bg-raised px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]`: an optional status line, then the buttons |
| Foot buttons | Two side by side, `min-h-12`, Cancel left (outlined), the primary right and wider (`flex-[1.5]`). Wraps to stacked at large text if they no longer fit |

### 16.2 Hidden-article reason line

A row variant for any list that can show an article the owner has hidden (the hidden list, search results). A third line in the row's text column, after the meta line: `mt-1.5 flex items-start gap-1.5 text-sm leading-snug text-fg-muted line-clamp-2`, a 16 px `EyeOff` (`aria-hidden`, `mt-0.5 shrink-0`) and the reason, or a `Clock` and "Waiting for topics". It is text and an icon, never colour. Hidden is **not** shown by dimming: dimmed titles already mean read.

### 16.3 Toasts above sheets

The toast layer is `z-[60]`, above `Sheet` (`z-50`), so an Undo toast raised from inside a sheet is visible and reachable. It overlaps the sheet's foot for the toast's 5 seconds.

### 16.4 Reused patterns

The segmented choice (the Settings `Choice`: radios as 44 px cells, chosen cell `border-2 border-accent bg-accent-subtle`) is extracted so Settings and the filter editor share one component. The editor's notices use `BannerSlot` (info, warning, error). The native `select` is `min-h-12 rounded-md border border-line-strong bg-sunken px-3 text-base text-fg` with a decorative `ChevronDown`, the same box as the text field.

---

## 17. Story cards (TID-086)

Screen detail is in `screens/story-cards.md`. This section lists only what the system gains. **No new colour tokens**: section 2.2 and `index.css` are unchanged; every pair is an existing one, with the computed ratios in the screen spec, Part D.

### 17.1 Layout constants (not colour tokens)

| Constant | Value | Notes |
|---|---|---|
| Panel width, below lg | `calc(100% - 24px)` of the scroller, max 352 px | 319 px at 375: 16 gutter + 319 + 8 gap + 32 px of the next panel. In px so text zoom cannot remove the peek. |
| Panel gap | 8 px (`gap-2`) below lg, 12 px (`gap-3`) from lg | |
| Panel image | `aspect-[5/2]`, flush to the panel's top and sides | Dropped when missing, broken or narrower than 300 px. |
| Panel box | `rounded-md border border-line`; unread `bg-surface`, read `bg-canvas` (from lg `rounded-lg`) | Elevation level 1 (border, no shadow). |
| Desktop panel minimum | 15 rem (`auto-cols-[minmax(15rem,1fr)]`) | Three or fewer fill the card; more scroll. |
| Header | `min-h-11`, `text-sm` | Label `fg-muted`, button `accent`, 44 px target. |

### 17.2 Reference CSS (add to `index.css` after the `scroll-row` rules in section 12.2)

```css
/* A story card's row of panels: sideways, one panel per rest, the next one peeking. */
.story-row {
  scroll-snap-type: x mandatory;
  scroll-padding-inline: 16px; /* px: the gutter does not grow with text size */
}
.story-row > li {
  scroll-snap-align: start;
}
```

The `.scroll-row` utilities (hidden scrollbar, `overscroll-behavior-x: contain`) apply. Do not use the edge-fade attributes on it: the fade would cover the peek.

### 17.3 Rules

- Read state is shown by icon, weight and fill as well as colour. Never dim a read panel's text below `fg-muted`.
- The focus ring on a panel is drawn inside it (`outline-offset: -3px`) so the scroller cannot clip it.
- No motion is added. Snap is not animation.

---

## 18. Article sheet (TID-088)

Screen detail is in `screens/article-sheet.md`; mock-ups in `reviews/tid-088-design/`. This section lists only what the system gains. **No new colour tokens** (section 2.2 and `index.css` are unchanged): the grabber is `--c-border-strong`, the scrim is `--c-scrim`, the edge is `--c-border`, the lift is `--sh-3`.

> **Owner decision 2026-12-14 (layered motion; supersedes the image and text rows of 18.2 and the hero rule of 18.3 where they differ).** The hero image is locked to the sheet; the body card (`.hero-card`) lags it instead: 40 px low on open, 70 ms late, 300 ms `--ease-ios`; `min(40, 0.15 d)` higher while dragging; 40 px higher and 60 ms late on close and commit; 60 ms late on cancel. No fades. See `screens/article-sheet.md` section 8.
>
> **Owner decisions 2026-12-14 (below `lg` only).** No title pill in the sheet header (the `h1` is screen-reader-only); the top-right button is **Share** (`Share` icon, "Share article", `navigator.share` with the original URL, copy-and-toast fallback) instead of Open original; **no scrim** (the list is not dimmed, `article-scrim` is removed, nothing but the sheet fades); the sheet is lifted by a faint upward shadow instead. Where 18.1 to 18.4 below mention the scrim, `--sh-3` or the sheet's `--c-border` edge, the following wins.

New shadow token (`index.css`, a shadow, not a colour token, so the colour tables in section 2 are unchanged): `--sh-sheet`, light `0 -8px 28px rgb(29 28 26 / 0.12), 0 -1px 4px rgb(29 28 26 / 0.06)`; dark `0 -1px 0 rgb(255 255 255 / 0.1), 0 -8px 28px rgb(0 0 0 / 0.55), 0 -1px 4px rgb(0 0 0 / 0.4)` (the first layer is the faint lighter line, because a shadow barely shows on a dark list). Every layer has a negative y offset, so none of it shows below the top edge. The sheet's rule is `border-top: 1px solid var(--c-border); box-shadow: var(--sh-sheet)`.

### 18.1 Layout constants (not colour tokens)

| Constant | Value | Notes |
|---|---|---|
| Sheet top | `calc(env(safe-area-inset-top) + 12px)` | px, so text zoom cannot change it. 8 px on a short landscape phone |
| Sheet radius | `1.75rem`, top corners only | Same as the hero card |
| Sheet width | full; from `md` `min(100%, 44rem)` centred | |
| Sheet edge and lift | `border-top: 1px solid var(--c-border)`, `box-shadow: var(--sh-sheet)` | Faint, upward only; replaces level 3 and the scrim (2026-12-14) |
| Grab strip | 16 px (12 px short landscape) | The top of the header frame; part of the drag zone, not a tap target |
| Grabber | 36 x 5 px, `rounded-full`, `bg-line-strong`, `0 0 0 2px var(--c-bg)` halo, 5 px from the top | `aria-hidden`. 3.60:1 light, 4.60:1 dark on `--c-bg` |
| Header | 16 px strip + 44 px controls + 8 px = 68 px | No safe-area padding inside the sheet |
| Bottom overscan | the sheet's box reaches 16 px below the screen; the bar sits 16 px above its bottom | Covers the up-pull rubber band |
| `--hdr-top` | `env(safe-area-inset-top)` by default; `16px` inside the sheet | What `.glass-header` and the hero haze use for "solid through the top strip" |

### 18.2 Motion constants

| Constant | Value |
|---|---|
| Open, sheet | 300 ms, `--ease-ios` (`SLIDE_MS`) |
| Open, image | none: locked to the sheet (owner decision 2026-12-14) |
| Open, card | `translateY(40px)` to 0, 70 ms delay, 300 ms, `--ease-ios`; no fade |
| Open, total | 370 ms (ceiling 400 ms) |
| Close by button, sheet | 300 ms, `--ease-ios` |
| Close by button, card | `translateY(-40px)` relative to the sheet, 300 ms, 60 ms delay, `--ease-ios`; image locked to the sheet |
| Drag, card lag | `-min(40px, 0.15 * d)`, each write eased over 90 ms `ease-out`; image locked |
| Commit, card | to `-40px`, same duration as the sheet, 60 ms delay |
| Cancel, card | to 0, same duration as the sheet, 60 ms delay |
| Drag, scrim | none (removed 2026-12-14) |
| Commit | `d >= 0.25 * H`, or `v >= 0.5 px/ms` with `d >= 20px`; a release with `v <= -0.3 px/ms` cancels |
| Commit settle | `clamp(remaining / max(v, 1 px/ms), 160, 300)` ms, `--ease-ios` |
| Cancel settle | 300 ms, `--ease-ios` |
| Rubber band up | `offset = -R * (1 - 1 / (1 + |d| / R))`, `R = 12px`; settle back 200 ms `--ease-standard` |
| Article to article | content slides 32 px and fades, 180 ms; with no direction a cross-fade, 120 ms; the sheet does not move |
| Reduced motion | opacity only: 200 ms in, 150 ms out; no translation, stagger or drag following |

### 18.3 Reference CSS (add to `index.css` after the hero rules)

```css
/* TID-088: the article as a bottom sheet below lg. docs/ux/screens/article-sheet.md. */
:root {
  --hdr-top: env(safe-area-inset-top);
}
@layer components {
  .sheet {
    --hdr-top: 16px;
    position: fixed;
    z-index: 31;
    inset: calc(env(safe-area-inset-top) + 12px) 0 -16px 0; /* 16px overscan under the screen */
    margin-inline: auto;
    max-width: 44rem;
    overflow: hidden;
    background-color: var(--c-bg);
    border-top: 1px solid var(--c-border);
    border-radius: 1.75rem 1.75rem 0 0;
    box-shadow: var(--sh-sheet);
  }
  .sheet-grabber {
    width: 36px;
    height: 5px;
    margin: 5px auto 0;
    border-radius: 9999px;
    background: var(--c-border-strong);
    box-shadow: 0 0 0 2px var(--c-bg);
    pointer-events: none;
  }
  .sheet-scroller {
    position: absolute;
    inset: 0 0 calc(var(--bar-h, 0px) + 16px) 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
  }
  .sheet-bar {
    bottom: 16px;
  }
  /* The hero starts at the sheet's top edge. The picture is locked to the sheet and overscanned 48px
     at the bottom (under the card), so the strip uncovered while the card is low is picture. */
  .sheet .hero {
    height: clamp(160px, 34dvh, 340px);
    overflow: visible;
  }
  .sheet .hero-img {
    position: absolute;
    top: 0;
    height: calc(100% + 48px);
  }
  .sheet .hero::after {
    height: 4rem;
    background: linear-gradient(to bottom, var(--c-glass) var(--hdr-top), transparent);
  }
  /* While anything moves, drop the backdrop blurs (Safari smears them inside a moving, clipped box). */
  .sheet[data-moving] .glass-ctl {
    background-color: var(--c-bg);
  }
  .sheet[data-moving] .glass-ctl,
  .sheet[data-moving] .glass-header {
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
  /* Reduced motion: a fade, which the global 0.01ms rule would otherwise cancel (section 7.1). */
  .sheet-fade {
    transition: opacity 200ms var(--ease-standard);
  }
  @media (prefers-reduced-motion: reduce) {
    .sheet-fade {
      transition-duration: 200ms !important;
    }
    .sheet-fade[data-leaving] {
      transition-duration: 150ms !important;
    }
  }
}
@media (forced-colors: active) {
  .sheet-grabber {
    background: ButtonText;
  }
}
```

The `.hero*` rules in section 14 are unchanged outside the sheet; inside `.sheet` the rules above win.

### 18.4 Rules

- Offsets and fades are on three elements only: the sheet, the hero image, the content wrapper. `transform` and `opacity` only; never animate `filter`, `clip-path`, `box-shadow` or a backdrop filter.
- `will-change: transform` only while moving, then removed. Clear every inline transform and transition when a motion ends.
- Below `lg` the header has no title pill and its right button is Share, not Open original; there is no scrim (2026-12-14).
- Below `lg` the article's left disc is X ("Close article"); from `lg` it stays Back (section 15.1).
- A sheet is modal: `role="dialog"`, `aria-modal`, everything else inert, focus trapped, Escape closes.
- Never wait on `transitionend`: use a timer no longer than the duration (section 7.1).

---

## 19. Breaking news (TID-089)

Screen detail is in `screens/breaking-news.md`; mock-ups in `reviews/tid-089-design/`. **No new colour tokens**: section 2.2 is unchanged.

### 19.1 The developing-story card surface

Used by the Breaking News section and the inline card, so both read as the same kind of thing. It is separated from the list by edge and depth; the list background does not change.

```css
/* TID-089: the one card surface for developing stories. */
@layer components {
  .breaking-card {
    background-color: var(--c-surface);
    border: 1px solid var(--c-border);
    border-radius: var(--radius-lg);
    box-shadow:
      0 1px 3px rgb(0 0 0 / 0.08),
      0 4px 12px rgb(0 0 0 / 0.05);
  }
  [data-theme='dark'] .breaking-card {
    box-shadow:
      0 1px 3px rgb(0 0 0 / 0.4),
      0 4px 12px rgb(0 0 0 / 0.3);
  }
  /* The newest headline gets a second line when text is large for the row. */
  .breaking-row {
    container-type: inline-size;
  }
  @container (max-width: 16em) {
    .breaking-headline {
      white-space: normal;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
  }
}
@media (forced-colors: active) {
  .breaking-card {
    border-color: CanvasText;
  }
}
```

The card does not clip its rows with `overflow: hidden` unless the rows' focus ring is inset (`outline-offset: -3px`).

### 19.2 Rules

- Icon: lucide `Zap` (outline, 16 px, `fg-muted`) marks "Breaking news". No red, pulse or badge.
- A group of same-report rows is joined by a 2 px `border-line-strong` left rail and a text label.
- One bulk action per story screen, in the bottom bar below `lg`.

