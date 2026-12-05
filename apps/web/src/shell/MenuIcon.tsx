/**
 * The Menu icon (TID-085, DESIGN_SYSTEM section 15.4): two horizontal lines with round caps, the lower
 * one about 65% of the upper, both starting on the left, like the Claude app's. Same 24 px box and
 * 1.75 px stroke as the lucide icons beside it; it follows the colour it is given (currentColor).
 */
export function MenuIcon({ className = 'size-6' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-icon="menu-two-line"
      className={className}
    >
      <path d="M4 8.5H20" />
      <path d="M4 15.5H14.4" />
    </svg>
  );
}
