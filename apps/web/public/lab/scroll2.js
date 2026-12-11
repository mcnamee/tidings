const prevent = (e) => e.preventDefault();
const noop = () => {};
const on = {
  gesture: [
    () => document.addEventListener('gesturestart', prevent, { passive: false }),
    () => document.removeEventListener('gesturestart', prevent),
  ],
  move: [
    () => window.addEventListener('touchmove', noop, { passive: false }),
    () => window.removeEventListener('touchmove', noop),
  ],
};
let busy = false;
document.querySelectorAll('.row').forEach((row) =>
  row.addEventListener(
    'scroll',
    () => {
      if (!busy) return;
      const t = performance.now();
      while (performance.now() - t < 12) row.scrollWidth;
    },
    { passive: true },
  ),
);
document.querySelectorAll('[data-opt]').forEach((box) =>
  box.addEventListener('change', () => {
    const opt = box.dataset.opt;
    if (opt === 'busy') busy = box.checked;
    else if (on[opt]) on[opt][box.checked ? 0 : 1]();
    else document.documentElement.classList.toggle(opt, box.checked);
  }),
);
