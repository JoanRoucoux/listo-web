import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { Today } from './today';

describe.each(['Europe/Paris', 'Asia/Tokyo', 'America/New_York'])('Today in %s', (zone) => {
  beforeEach(() => {
    vi.stubEnv('TZ', zone);
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 27, 23, 59, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('should move on at midnight while the app stays open', () => {
    const today = TestBed.inject(Today);
    expect(today.day()).toBe('2026-12-27');

    vi.advanceTimersByTime(60_000);
    expect(today.day()).toBe('2026-12-28');

    vi.advanceTimersByTime(86_400_000);
    expect(today.day()).toBe('2026-12-29');
  });

  it('should look again when the app comes back, its timers having slept', () => {
    const today = TestBed.inject(Today);
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');

    vi.setSystemTime(new Date(2027, 0, 4, 8, 0));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(today.day()).toBe('2026-12-27');

    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(today.day()).toBe('2027-01-04');
  });

  it('should drop its timer with the app', () => {
    TestBed.inject(Today);

    TestBed.resetTestingModule();

    expect(vi.getTimerCount()).toBe(0);
  });

  it('should turn to the afternoon at three while the app stays open', () => {
    vi.setSystemTime(new Date(2026, 11, 27, 14, 59, 0));
    const today = TestBed.inject(Today);
    expect(today.afternoon()).toBe(false);

    vi.advanceTimersByTime(60_000);
    expect(today.afternoon()).toBe(true);

    vi.advanceTimersByTime(9 * 3_600_000);
    expect(today.afternoon()).toBe(false);
    expect(today.day()).toBe('2026-12-28');
  });
});
