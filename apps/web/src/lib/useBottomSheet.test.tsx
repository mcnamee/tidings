import { act, cleanup, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMatchMedia } from '../test-utils';
import { useBottomSheet, type BottomSheetOptions } from './useBottomSheet';

// The behaviour the article sheet (TID-088) and the story sheet (TID-089) share, on a bare sheet. The
// release rules themselves are in sheetMotion.test.ts and the gesture's in useSheetDrag.test.tsx.

let clock = 0;
beforeEach(() => {
  installMatchMedia();
  clock = 0;
  vi.useFakeTimers();
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    fn(clock);
    return 1;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(816);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup(over: Partial<BottomSheetOptions> = {}, scrollTop = 0) {
  const navigateBack = vi.fn();
  const onOpened = vi.fn();
  let close = () => {};
  function Probe({ active }: { active: boolean }) {
    const sheetRef = useRef<HTMLDivElement>(null);
    const headerRef = useRef<HTMLDivElement>(null);
    const scrollerRef = useRef<HTMLDivElement>(null);
    const barRef = useRef<HTMLDivElement>(null);
    ({ close } = useBottomSheet({
      root: document.body,
      isDesktop: false,
      sheetRef,
      headerRef,
      scrollerRef,
      barRef,
      animateOpen: () => true,
      onOpened,
      navigateBack,
      ...over,
      active,
    }));
    return (
      <div ref={sheetRef} data-testid="sheet">
        <div ref={headerRef} data-testid="header">
          <button type="button">X</button>
        </div>
        <div ref={scrollerRef} data-testid="body">
          <a href="/a">row</a>
        </div>
        <div ref={barRef} data-testid="bar">
          <button type="button">Bar</button>
        </div>
      </div>
    );
  }
  const view = render(<Probe active={over.active ?? true} />);
  const q = (id: string) => screen.getByTestId(id);
  q('body').scrollTop = scrollTop;
  return {
    navigateBack,
    onOpened,
    close: () => act(() => close()),
    sheet: q('sheet'),
    q,
    setActive: (a: boolean) => view.rerender(<Probe active={a} />),
  };
}
const run = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
function touch(type: string, y: number, target: EventTarget) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  const t = { identifier: 1, clientX: 100, clientY: y };
  Object.defineProperty(e, 'changedTouches', { value: [t] });
  Object.defineProperty(e, 'touches', { value: type === 'touchend' ? [] : [t] });
  act(() => void target.dispatchEvent(e));
}
/** A slow pull from y 100 through `ys`, then a pause (so the release has no speed) and a lift. */
function swipe(target: Element, ys: number[]) {
  touch('touchstart', 100, target);
  for (const y of ys) {
    clock += 200;
    touch('touchmove', y, target);
  }
  clock += 200;
  touch('touchend', ys[ys.length - 1] ?? 100, document);
}
const key = (k: string) =>
  act(
    () =>
      void document.dispatchEvent(
        new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }),
      ),
  );

describe('useBottomSheet', () => {
  it('rises in 300 ms, then reports it and leaves nothing inline', () => {
    const s = setup();
    expect(s.sheet.style.transition).toBe('transform 300ms var(--ease-ios) 0ms');
    run(299);
    expect(s.onOpened).not.toHaveBeenCalled();
    run(1);
    expect(s.onOpened).toHaveBeenCalledOnce();
    expect(s.sheet).not.toHaveAttribute('style');
  });

  it('close and Escape slide it away, once, then go back', () => {
    const s = setup();
    run(400);
    key('Escape');
    s.close();
    expect(s.sheet.style.transform).toBe('translateY(calc(100% + 12px))');
    run(300);
    expect(s.navigateBack).toHaveBeenCalledOnce();
  });

  it('a short pull springs back and clears every style; a long one commits', () => {
    const s = setup();
    run(400);
    swipe(s.q('header'), [120, 200]);
    expect(s.sheet.style.transform).toBe('translateY(0px)');
    run(400);
    expect(s.sheet).not.toHaveAttribute('style');
    expect(s.navigateBack).not.toHaveBeenCalled();
    swipe(s.q('header'), [120, 420]);
    run(300);
    expect(s.navigateBack).toHaveBeenCalledOnce();
  });

  it('starts from the body only at the top, and never from the bar', () => {
    const s = setup({}, 50);
    run(400);
    swipe(s.q('body'), [120, 500]);
    swipe(s.q('bar'), [120, 500]);
    expect(s.sheet).not.toHaveAttribute('style');
    s.q('body').scrollTop = 0;
    swipe(s.q('body'), [120, 500]);
    run(300);
    expect(s.navigateBack).toHaveBeenCalledOnce();
  });

  it('under another sheet (inactive) it takes no Escape or swipe', () => {
    const s = setup();
    run(400);
    s.setActive(false);
    key('Escape');
    swipe(s.q('header'), [120, 500]);
    run(400);
    expect(s.navigateBack).not.toHaveBeenCalled();
    s.setActive(true);
    key('Escape');
    run(300);
    expect(s.navigateBack).toHaveBeenCalledOnce();
  });

  it('keeps Tab inside the sheet', () => {
    const s = setup();
    run(400);
    s.q('bar').querySelector('button')!.focus();
    key('Tab');
    expect(screen.getByRole('button', { name: 'X' })).toHaveFocus();
  });
});
