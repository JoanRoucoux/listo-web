import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { WakeLock } from './wake-lock';

describe('WakeLock', () => {
  let visibility: DocumentVisibilityState;
  let release: ReturnType<typeof vi.fn>;
  let request: ReturnType<typeof vi.fn>;

  const offer = (wakeLock: unknown): void => {
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: wakeLock });
  };
  const show = (next: DocumentVisibilityState): void => {
    visibility = next;
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const later = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));
  const hold = (): (() => void) => TestBed.inject(WakeLock).hold();

  beforeEach(() => {
    visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    release = vi.fn(() => Promise.resolve());
    request = vi.fn(() => Promise.resolve({ release }));
    offer({ request });
  });

  afterEach(() => void Reflect.deleteProperty(navigator, 'wakeLock'));

  it('should keep the screen on until released', async () => {
    const stop = hold();
    await later();
    stop();

    expect(request).toHaveBeenCalledExactlyOnceWith('screen');
    expect(release).toHaveBeenCalledOnce();
    show('visible');
    expect(request).toHaveBeenCalledOnce();
  });

  it('should ask again when the page is back, and not while it is hidden', async () => {
    const stop = hold();
    await later();

    show('hidden');
    await later();
    expect(request).toHaveBeenCalledOnce();
    show('visible');
    await later();

    expect(request).toHaveBeenCalledTimes(2);
    expect(release).toHaveBeenCalledOnce();
    stop();
  });

  it('should give back a lock that arrives after it was released', async () => {
    const stop = hold();

    stop();
    await later();

    expect(release).toHaveBeenCalledOnce();
  });

  it('should say nothing when refused', async () => {
    request.mockRejectedValue(new DOMException('refused', 'NotAllowedError'));
    const stop = hold();
    await later();

    expect(stop).not.toThrow();
  });

  it('should do nothing without the API', async () => {
    Reflect.deleteProperty(navigator, 'wakeLock');

    const stop = hold();
    await later();

    expect(stop).not.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
});
