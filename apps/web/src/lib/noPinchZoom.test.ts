import { afterEach, describe, expect, it } from 'vitest';
import { installNoPinchZoom } from './noPinchZoom';

let uninstall: (() => void) | undefined;
afterEach(() => uninstall?.());

function touch(type: string, fingers: number): Event {
  const e = new Event(type, { cancelable: true });
  Object.defineProperty(e, 'touches', { value: { length: fingers } });
  return e;
}

describe('installNoPinchZoom', () => {
  it('cancels WebKit pinch gestures', () => {
    uninstall = installNoPinchZoom();
    for (const type of ['gesturestart', 'gesturechange']) {
      const e = new Event(type, { cancelable: true });
      document.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(true);
    }
  });

  it('cancels a two-finger move but leaves a one-finger scroll alone', () => {
    uninstall = installNoPinchZoom();
    document.dispatchEvent(touch('touchstart', 2));
    const two = touch('touchmove', 2);
    document.dispatchEvent(two);
    expect(two.defaultPrevented).toBe(true);
    document.dispatchEvent(touch('touchend', 1));
    const one = touch('touchmove', 1);
    document.dispatchEvent(one);
    expect(one.defaultPrevented).toBe(false);
  });

  it('has no touchmove listener while one finger is down, so scrolling never waits on it', () => {
    uninstall = installNoPinchZoom();
    document.dispatchEvent(touch('touchstart', 1));
    const one = touch('touchmove', 2);
    document.dispatchEvent(one);
    expect(one.defaultPrevented).toBe(false);
  });

  it('stops cancelling once uninstalled', () => {
    installNoPinchZoom()();
    const e = new Event('gesturestart', { cancelable: true });
    document.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });
});
