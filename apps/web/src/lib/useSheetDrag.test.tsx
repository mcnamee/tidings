import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { installMatchMedia, type FakeMedia } from '../test-utils';
import { useSheetDrag, type SheetDragOptions, type SheetRelease } from './useSheetDrag';
import { useRef } from 'react';

// TID-088 AC 7 to 9 and 10: the swipe-down gesture, driven with synthetic touch events. The
// geometry is a sheet with a header, a body and a bottom bar.

let media: FakeMedia;
let clock = 0;
beforeEach(() => {
  media = installMatchMedia();
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  // Frames run at once, so every move reaches `onDrag`.
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    fn(clock);
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

interface Spies {
  onStart: Mock<() => void>;
  onDrag: Mock<(d: number) => void>;
  onEnd: Mock<(r: SheetRelease) => void>;
}

function setup(over: Partial<SheetDragOptions> = {}, bodyScrollTop = 0) {
  const spies: Spies = { onStart: vi.fn(), onDrag: vi.fn(), onEnd: vi.fn() };
  const els = {} as {
    sheet: HTMLElement;
    header: HTMLElement;
    body: HTMLElement;
    bar: HTMLElement;
  };
  function Probe() {
    const ref = useRef<HTMLDivElement>(null);
    useSheetDrag({
      enabled: true,
      target: ref,
      height: () => 800,
      shouldStart: (t) => {
        if (!(t instanceof Node)) return false;
        if (els.bar.contains(t)) return false;
        if (els.header.contains(t)) return true;
        return els.body.contains(t) && els.body.scrollTop <= 0;
      },
      ...spies,
      ...over,
    });
    return (
      <div ref={ref} data-testid="sheet">
        <div data-testid="header">
          <button type="button">X</button>
        </div>
        <div data-testid="body">
          <p>text</p>
        </div>
        <div data-testid="bar">
          <button type="button">Next</button>
        </div>
      </div>
    );
  }
  const view = render(<Probe />);
  const q = (id: string) => view.getByTestId(id);
  Object.assign(els, { sheet: q('sheet'), header: q('header'), body: q('body'), bar: q('bar') });
  els.body.scrollTop = bodyScrollTop;
  return { ...spies, els, view };
}

type TouchSpec = { id?: number; x: number; y: number };
function touch(type: string, spec: TouchSpec | TouchSpec[], target: EventTarget, touches?: number) {
  const list = Array.isArray(spec) ? spec : [spec];
  const e = new Event(type, { bubbles: true, cancelable: true });
  const mk = (s: TouchSpec) => ({ identifier: s.id ?? 1, clientX: s.x, clientY: s.y });
  Object.defineProperty(e, 'changedTouches', { value: list.map(mk) });
  Object.defineProperty(e, 'touches', {
    value:
      type === 'touchend' || type === 'touchcancel'
        ? []
        : list.slice(0, touches ?? list.length).map(mk),
  });
  act(() => {
    target.dispatchEvent(e);
  });
  return e;
}
/** A finger down at (x0, y0) that moves to each y in turn, `gap` ms apart. Returns the move events. */
function pull(target: EventTarget, ys: number[], gap = 80, x = 100, y0 = 100) {
  touch('touchstart', { x, y: y0 }, target);
  const moves: Event[] = [];
  for (const y of ys) {
    clock += gap;
    moves.push(touch('touchmove', { x, y }, target));
  }
  return moves;
}
const lift = (y: number, x = 100) => touch('touchend', { x, y }, document);

describe('where it can start (AC 7)', () => {
  it('starts on the header at any scroll position, and on the body only when it is at the top', () => {
    const top = setup({}, 0);
    pull(top.els.header, [130, 200]);
    expect(top.onStart).toHaveBeenCalledTimes(1);
    lift(200);
    top.view.unmount();

    const scrolled = setup({}, 40);
    pull(scrolled.els.header, [130, 200]);
    expect(scrolled.onStart).toHaveBeenCalledTimes(1); // header: whatever the scroll
    lift(200);
    pull(scrolled.els.body, [130, 200]);
    expect(scrolled.onStart).toHaveBeenCalledTimes(1); // body not at the top: the body scrolls
    lift(200);
  });

  it('a body drag at the top starts it, and the decision is not revisited mid-touch', () => {
    const { els, onStart, view } = setup({}, 0);
    touch('touchstart', { x: 100, y: 100 }, els.body);
    els.body.scrollTop = 0;
    clock += 50;
    touch('touchmove', { x: 100, y: 140 }, els.body);
    expect(onStart).toHaveBeenCalledTimes(1);
    lift(140);
    view.unmount();

    // Started scrolled, reaches the top part-way: still the body's.
    const again = setup({}, 60);
    touch('touchstart', { x: 100, y: 100 }, again.els.body);
    again.els.body.scrollTop = 0; // the scroll got to the top during the touch
    clock += 50;
    const e = touch('touchmove', { x: 100, y: 160 }, again.els.body);
    expect(again.onStart).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
  });

  it('never starts on the bottom bar', () => {
    const { els, onStart, onEnd } = setup();
    pull(els.bar, [140, 300, 500]);
    lift(500);
    expect(onStart).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('drops a mostly horizontal or upward move, and does not block scrolling', () => {
    const { els, onStart, onEnd } = setup();
    const sideways = pull(els.header, [108], 80, 160); // 60 px across, 8 px down
    expect(sideways.every((e) => !e.defaultPrevented)).toBe(true);
    lift(108);
    const up = pull(els.header, [60, 20]);
    expect(up.every((e) => !e.defaultPrevented)).toBe(true);
    lift(20);
    expect(onStart).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('a second finger drops it (before the lock) or cancels it (after)', () => {
    const { els, onStart, onEnd } = setup();
    touch('touchstart', { x: 100, y: 100 }, els.header);
    touch(
      'touchstart',
      [
        { id: 1, x: 100, y: 100 },
        { id: 2, x: 200, y: 100 },
      ],
      els.header,
    );
    clock += 50;
    const e = touch('touchmove', { x: 100, y: 200 }, els.header);
    expect(e.defaultPrevented).toBe(false);
    expect(onStart).not.toHaveBeenCalled();

    pull(els.header, [130, 200]);
    expect(onStart).toHaveBeenCalledTimes(1);
    touch(
      'touchstart',
      [
        { id: 1, x: 100, y: 200 },
        { id: 2, x: 200, y: 100 },
      ],
      els.header,
    );
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd.mock.calls[0]?.[0]).toMatchObject({ commit: false });
  });
});

describe('following the finger (AC 8)', () => {
  it('locks after 10 px and measures the travel from the lock point', () => {
    const { els, onStart, onDrag } = setup();
    touch('touchstart', { x: 100, y: 100 }, els.header);
    clock += 16;
    const early = touch('touchmove', { x: 100, y: 105 }, els.header);
    expect(onStart).not.toHaveBeenCalled();
    expect(early.defaultPrevented).toBe(false); // a 5 px move is still the page's
    clock += 16;
    const lock = touch('touchmove', { x: 100, y: 112 }, els.header);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(lock.defaultPrevented).toBe(true);
    expect(onDrag).toHaveBeenLastCalledWith(0); // the 12 px dead zone is not a jump
    clock += 16;
    touch('touchmove', { x: 100, y: 172 }, els.header);
    expect(onDrag).toHaveBeenLastCalledWith(60);
    clock += 16;
    touch('touchmove', { x: 100, y: 92 }, els.header); // back above where it locked
    expect(onDrag).toHaveBeenLastCalledWith(-20);
  });

  it('binds the non-passive touchmove only while a touch is tracked', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const { els } = setup();
    const moves = () => add.mock.calls.filter((c) => c[0] === 'touchmove');
    expect(moves()).toHaveLength(0);
    touch('touchstart', { x: 100, y: 100 }, els.header);
    expect(moves()).toHaveLength(1);
    expect(moves()[0]?.[2]).toMatchObject({ passive: false });
    lift(100);
    expect(remove.mock.calls.filter((c) => c[0] === 'touchmove')).toHaveLength(1);
    // A touch the gesture does not want never binds it.
    touch('touchstart', { x: 100, y: 100 }, els.bar);
    expect(moves()).toHaveLength(1);
  });

  it('coalesces frames: moves between two animation frames call onDrag once, with the last travel', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => frames.push(fn));
    const { els, onDrag } = setup();
    touch('touchstart', { x: 100, y: 100 }, els.header);
    for (const y of [115, 130, 160, 190]) {
      clock += 4;
      touch('touchmove', { x: 100, y }, els.header);
    }
    expect(frames).toHaveLength(1);
    expect(onDrag).not.toHaveBeenCalled();
    act(() => frames[0]?.(0));
    expect(onDrag).toHaveBeenCalledTimes(1);
    expect(onDrag).toHaveBeenCalledWith(75);
  });
});

describe('release (AC 9)', () => {
  it('a slow pull past 25% of the height commits; a short one cancels', () => {
    const far = setup();
    pull(far.els.header, [130, 200, 330]); // travel from the lock at 130: 200 of 800
    clock += 300; // the finger rests, so there is no speed
    lift(330);
    expect(far.onEnd).toHaveBeenCalledTimes(1);
    expect(far.onEnd.mock.calls[0]?.[0]).toMatchObject({ d: 200, commit: true, followed: true });
    far.view.unmount();

    const short = setup();
    pull(short.els.header, [130, 200, 300]); // 170 of 800
    clock += 300;
    lift(300);
    expect(short.onEnd.mock.calls[0]?.[0]).toMatchObject({ d: 170, commit: false });
  });

  it('a quick downward flick commits with a small travel; a slow one of the same length does not', () => {
    const quick = setup();
    pull(quick.els.header, [112, 150], 20); // 38 px in 20 ms
    lift(150); // released with no pause
    expect(quick.onEnd.mock.calls[0]?.[0]).toMatchObject({ commit: true });
    expect((quick.onEnd.mock.calls[0]?.[0] as SheetRelease).v).toBeGreaterThanOrEqual(0.5);
    quick.view.unmount();

    const slow = setup();
    pull(slow.els.header, [112, 150], 200);
    lift(150);
    expect(slow.onEnd.mock.calls[0]?.[0]).toMatchObject({ commit: false });
  });

  it('a flick back up cancels even past the threshold', () => {
    const { els, onEnd } = setup();
    pull(els.header, [112, 300, 420], 100); // travel 308 (past 25%)
    clock += 20;
    touch('touchmove', { x: 100, y: 400 }, els.header);
    clock += 20;
    touch('touchmove', { x: 100, y: 372 }, els.header);
    clock += 10;
    touch('touchmove', { x: 100, y: 350 }, els.header);
    lift(350);
    const r = onEnd.mock.calls[0]?.[0] as SheetRelease;
    expect(r.d).toBeGreaterThan(0.25 * 800 - 1);
    expect(r.v).toBeLessThanOrEqual(-0.3);
    expect(r.commit).toBe(false);
  });

  it('touchcancel is a cancel', () => {
    const { els, onEnd } = setup();
    pull(els.header, [112, 400]);
    touch('touchcancel', { x: 100, y: 400 }, document);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd.mock.calls[0]?.[0]).toMatchObject({ commit: false, v: 0 });
  });

  it('flushes the last frame before reporting, and a tap or an unlocked touch reports nothing', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => frames.push(fn));
    const { els, onDrag, onEnd } = setup();
    pull(els.header, [112, 180], 5);
    lift(180);
    expect(onDrag).toHaveBeenLastCalledWith(68);
    expect(onEnd).toHaveBeenCalledTimes(1);

    touch('touchstart', { x: 100, y: 100 }, els.header);
    lift(103);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('swallows the click that follows a drag that began on a button, but not a plain tap', () => {
    vi.useFakeTimers();
    const { els } = setup();
    const button = els.header.querySelector('button') as HTMLButtonElement;
    const onClick = vi.fn();
    button.addEventListener('click', onClick);
    pull(button, [112, 250], 5);
    lift(250);
    act(() => void button.click());
    expect(onClick).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    act(() => void button.click());
    expect(onClick).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

describe('reduced motion (AC 10)', () => {
  it('nothing follows the finger, but a swipe past the threshold is still reported as a commit', () => {
    media.set('prefers-reduced-motion', true);
    const { els, onStart, onDrag, onEnd } = setup();
    const moves = pull(els.header, [112, 200, 400]);
    clock += 300;
    lift(400);
    expect(onStart).not.toHaveBeenCalled();
    expect(onDrag).not.toHaveBeenCalled();
    expect(moves.some((e) => e.defaultPrevented)).toBe(true); // the page still does not scroll
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd.mock.calls[0]?.[0]).toMatchObject({ commit: true, followed: false });
  });
});

describe('enabled', () => {
  it('does nothing when disabled', () => {
    const { els, onStart, onEnd } = setup({ enabled: false });
    pull(els.header, [112, 400]);
    lift(400);
    expect(onStart).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
  });
});
