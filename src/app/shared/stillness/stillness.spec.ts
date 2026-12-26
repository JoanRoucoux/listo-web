import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { Stillness } from './stillness';

describe('Stillness', () => {
  const point = (type: string): boolean => document.dispatchEvent(new Event(type));

  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

  it.each(['pointerup', 'pointercancel'])('should last from a press to two seconds after %s', (type) => {
    const stillness = TestBed.inject(Stillness);
    expect(stillness.touched()).toBe(false);

    point('pointerdown');
    vi.advanceTimersByTime(5000);
    expect([stillness.pressed(), stillness.touched()]).toEqual([true, true]);

    point(type);
    vi.advanceTimersByTime(1999);
    expect([stillness.pressed(), stillness.touched()]).toEqual([false, true]);
    vi.advanceTimersByTime(1);
    expect(stillness.touched()).toBe(false);
  });

  it('should start again with each press', () => {
    const { touched } = TestBed.inject(Stillness);
    for (let press = 0; press < 3; press += 1) {
      point('pointerdown');
      point('pointerup');
      vi.advanceTimersByTime(1800);
    }

    expect(touched()).toBe(true);
  });

  it('should hold a value back while the screen is touched', () => {
    const source = signal('one');
    const held = TestBed.inject(Stillness).held(source);
    expect(held()).toBe('one');

    point('pointerdown');
    source.set('two');
    expect(held()).toBe('one');

    point('pointerup');
    vi.advanceTimersByTime(2000);
    expect(held()).toBe('two');
  });

  it('should give a first value at once, touched or not', () => {
    const stillness = TestBed.inject(Stillness);
    point('pointerdown');

    expect(stillness.held(signal('one'))()).toBe('one');
  });

  it('should stop listening with the app', () => {
    const { touched } = TestBed.inject(Stillness);
    point('pointerdown');
    point('pointerup');
    TestBed.resetTestingModule();

    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(2000);
    expect(touched()).toBe(true);
  });
});
