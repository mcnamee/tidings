import { createContext, type MutableRefObject, type RefObject } from 'react';

/**
 * TID-083: what the article screen tells its layer about the hero. The screen decides whether the
 * phone hero is on (a layout effect, so the first paint is right) and, from a sentinel at the top of
 * the card, whether the card has reached the header. The layer turns those into `data-hero` on its
 * header frame and drops the padding the hero replaces.
 */
export interface HeroSlot {
  /** The phone hero is reserved or showing: no padding under the header, a transparent header. */
  setActive: (active: boolean) => void;
  /** The card's top edge has reached the header: the glass fades in. */
  setCollapsed: (collapsed: boolean) => void;
  /** Measured height of the header frame (the sentinel's root margin). */
  headerHeight: number;
  /** Set before the hero collapses, so the layer can keep the reader's text where it was. */
  anchor: MutableRefObject<{ el: HTMLElement; top: number } | null>;
  /** TID-088: the box that scrolls the article below lg (the sheet's scroller, not the document). */
  scroller: RefObject<HTMLElement | null>;
}

export const HeroContext = createContext<HeroSlot | null>(null);
