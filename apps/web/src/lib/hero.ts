import { MIN_FEATURE_WIDTH } from '../lists/rowLayout';

/**
 * TID-083: the decisions behind the article hero, kept pure so they can be unit-tested
 * (docs/ux/screens/article-hero.md sections 2 and 7).
 */

/** A picture is never stretched more than this (a 375 px hero needs about 282 px of picture). */
export const MAX_UPSCALE = 1.33;

export type HeroLayout = 'phone' | 'desktop' | 'none';

/**
 * Whether the article reserves a hero box before the image has loaded, and which kind. `none` for an
 * entry with no image, an image already known to be small or broken, and (below lg) a short
 * landscape phone.
 */
export function heroLayout(input: {
  imageUrl: string | null;
  isDesktop: boolean;
  shortLandscape: boolean;
  knownSmall: boolean;
  knownBroken: boolean;
}): HeroLayout {
  if (!input.imageUrl || input.knownSmall || input.knownBroken) return 'none';
  if (input.isDesktop) return 'desktop';
  return input.shortLandscape ? 'none' : 'phone';
}

export type HeroVerdict = 'show' | 'small' | 'upscaled';

/**
 * What to do once the image has loaded: show it, or collapse the hero. Natural width under 300 px is
 * `small` (ADR 0020); needing more than 1.33x upscaling to cover the box is `upscaled`. A box that
 * could not be measured (0) only gets the width check.
 */
export function heroVerdict(
  natural: { w: number; h: number },
  box: { w: number; h: number },
): HeroVerdict {
  if (natural.w < MIN_FEATURE_WIDTH) return 'small';
  const sx = box.w > 0 ? box.w / natural.w : 0;
  const sy = box.h > 0 && natural.h > 0 ? box.h / natural.h : 0;
  return Math.max(sx, sy) > MAX_UPSCALE ? 'upscaled' : 'show';
}

const EXT = /\.[A-Za-z0-9]{2,5}$/;
const SIZE_SUFFIX = /(?:-\d+x\d+|@\d+x)(?=\.[A-Za-z0-9]{2,5}$|$)/;

function parts(
  raw: string,
  base: string | null,
): { host: string; path: string; query: string } | null {
  try {
    const u = base ? new URL(raw.trim(), base) : new URL(raw.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const slash = u.pathname.lastIndexOf('/') + 1;
    const dir = u.pathname.slice(0, slash);
    const file = u.pathname.slice(slash);
    return {
      host: u.hostname.toLowerCase().replace(/^www\./, ''),
      path: dir + file.replace(SIZE_SUFFIX, ''),
      // The query is the identity only for resizer endpoints, whose path has no file extension.
      query: EXT.test(file) ? '' : u.search,
    };
  } catch {
    return null;
  }
}

/**
 * Are these two URLs the same picture? Both are resolved against `base` (the entry URL). Compared by
 * host (ignoring a leading `www.`) and path; the scheme and hash are ignored, the query only when the
 * path has no file extension, and a trailing size suffix on the file name (`-1200x630`, `@2x`) is
 * ignored. Different hosts are never the same picture.
 */
export function sameImage(a: string | null, b: string | null, base: string | null = null): boolean {
  if (!a || !b) return false;
  const x = parts(a, base);
  const y = parts(b, base);
  return !!x && !!y && x.host === y.host && x.path === y.path && x.query === y.query;
}

/** True when `parent` has no other element or text content than `child`. */
function onlyContains(parent: Element, child: Element): boolean {
  for (const n of Array.from(parent.childNodes)) {
    if (n === child) continue;
    if (n.nodeType === 3 && !(n.textContent ?? '').trim()) continue;
    return false;
  }
  return true;
}

export const HERO_DUP_ATTR = 'data-hero-dup';

/**
 * If the body's first image is the hero's picture, marks it (or the outermost wrapper around it whose
 * only content is that image: a link, a picture, a paragraph, a figure with no caption) with
 * `data-hero-dup`, so CSS can hide it while the hero shows without leaving an empty link. A figure
 * with a caption is kept. Only the first image is considered. Returns the marked element.
 */
export function markHeroDuplicate(
  root: Element | DocumentFragment,
  heroUrl: string | null,
  entryUrl: string | null,
): Element | null {
  if (!heroUrl) return null;
  const img = root.querySelector('img');
  if (!img || !sameImage(heroUrl, img.getAttribute('src'), entryUrl)) return null;
  let target: Element = img;
  while (
    target.parentElement &&
    target.parentElement !== root &&
    onlyContains(target.parentElement, target)
  ) {
    target = target.parentElement;
  }
  target.setAttribute(HERO_DUP_ATTR, '');
  return target;
}
