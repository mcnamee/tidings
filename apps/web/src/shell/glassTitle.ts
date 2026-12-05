/**
 * The title pill (TID-085, DESIGN_SYSTEM section 15.1) is a size container. Its title is one line with an
 * ellipsis; when the pill is narrower than 5.5rem (large text: rem grows, the pill does not, so 200% text
 * leaves about 3.7rem) the title may take two lines instead, as TID-006 M1 asked of every header title.
 */
export const GLASS_TITLE_PILL = '@container/title';
/** The second line steps aside (still read by screen readers) when the pill is that narrow: no room for it. */
export const GLASS_TITLE_SECOND = '@max-[5.5rem]/title:sr-only';
export const GLASS_TITLE_WRAP =
  '@max-[5.5rem]/title:whitespace-normal @max-[5.5rem]/title:break-words @max-[5.5rem]/title:line-clamp-2';
