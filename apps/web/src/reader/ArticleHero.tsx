import { useRef } from 'react';
import { heroVerdict } from '../lib/hero';
import { rememberBroken, rememberSmall } from '../lists/rowLayout';

export type HeroState = 'pending' | 'shown' | 'collapsed';

/**
 * TID-083: the article's lead picture. `phone` is the full-bleed hero under the status bar (the
 * `.hero` rules in index.css); `desktop` is the 2:1 rounded lead image in the column. The box is
 * reserved at its final size while the image loads, and goes away without a trace (no broken-image
 * glyph) when the image fails, is under 300 px wide or would be stretched more than 1.33x.
 * The picture is decorative: `alt=""` (we have a URL, not a caption, and the title follows).
 */
export function ArticleHero({
  url,
  variant,
  state,
  onShown,
  onCollapse,
}: {
  url: string;
  variant: 'phone' | 'desktop';
  state: Exclude<HeroState, 'collapsed'>;
  onShown: () => void;
  onCollapse: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const shown = state === 'shown';
  return (
    <div
      ref={box}
      data-testid="article-hero"
      data-state={state}
      className={
        variant === 'phone'
          ? 'hero'
          : 'relative mb-6 aspect-[2/1] w-full overflow-hidden rounded-lg bg-sunken'
      }
    >
      {!shown && (
        <div aria-hidden="true" className="skeleton absolute inset-0 animate-skeleton bg-sunken" />
      )}
      <img
        src={url}
        alt=""
        data-testid="article-hero-img"
        loading="eager"
        decoding="async"
        fetchPriority="high"
        referrerPolicy="no-referrer"
        draggable={false}
        onError={() => {
          rememberBroken(url);
          onCollapse();
        }}
        onLoad={(e) => {
          const img = e.currentTarget;
          const el = box.current;
          const verdict = heroVerdict(
            { w: img.naturalWidth, h: img.naturalHeight },
            { w: el?.offsetWidth ?? 0, h: el?.offsetHeight ?? 0 },
          );
          if (verdict === 'show') return onShown();
          // Under 300 px is "small" for the list rows too; a stretched one is only unusable here.
          if (verdict === 'small') rememberSmall(url);
          else rememberBroken(url);
          onCollapse();
        }}
        className={`hero-img ${shown ? '' : 'opacity-0'}`}
      />
    </div>
  );
}
