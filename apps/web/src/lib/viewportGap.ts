/**
 * Owner, 2026-12-06: with the translucent status bar, the installed iPhone app reports a layout
 * viewport shorter than the screen by the status bar height, so `position: fixed; bottom: 0` (and
 * 100dvh) stop short. This measures that shortfall into `--vp-gap` (0 everywhere else) so full-height
 * fixed layers can reach the real bottom edge.
 */
export function viewportGap(
  standalone: boolean,
  screenW: number,
  screenH: number,
  innerW: number,
  innerH: number,
): number {
  if (!standalone) return 0;
  const portrait = innerH >= innerW;
  const full = portrait ? Math.max(screenW, screenH) : Math.min(screenW, screenH);
  const gap = Math.round(full - innerH);
  // Only a status-bar-sized shortfall; anything else (keyboard, split view) is left alone.
  return gap > 0 && gap <= 80 ? gap : 0;
}

export function installViewportGap(): void {
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone =
    nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
  const apply = () => {
    const gap = viewportGap(
      standalone,
      window.screen.width,
      window.screen.height,
      window.innerWidth,
      window.innerHeight,
    );
    document.documentElement.style.setProperty('--vp-gap', `${gap}px`);
  };
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', apply);
}
