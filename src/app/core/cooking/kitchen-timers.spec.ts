import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { UpdateHold } from '@core/pwa/update-hold';
import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';

import { ALEX, SAM, sessionStub } from '@shared/testing/list-fixtures';

import { KitchenBell } from './kitchen-bell';
import { KitchenTimers, type TimerRequest, clockOf, lengthOf } from './kitchen-timers';

const RICE: TimerRequest = {
  recipeId: 'curry',
  recipeName: 'Curry',
  servings: 4,
  text: 'Cuire 10 minutes.',
  number: 2,
  slot: 0,
};

describe('KitchenTimers', () => {
  const status = signal<SessionStatus>('ready');
  const bell = { arm: vi.fn(), ring: vi.fn(), resume: vi.fn() };

  const open = (): KitchenTimers => {
    TestBed.configureTestingModule({
      providers: [
        { provide: SessionStore, useValue: sessionStub(status) },
        { provide: KitchenBell, useValue: bell },
      ],
    });
    TestBed.inject(DeviceOwner).id.set(ALEX.id);
    const timers = TestBed.inject(KitchenTimers);
    TestBed.tick();
    return timers;
  };

  const later = async (ms: number): Promise<void> => {
    await vi.advanceTimersByTimeAsync(ms);
    TestBed.tick();
  };
  const held = (): boolean => TestBed.inject(UpdateHold).held();

  beforeEach(() => {
    vi.useFakeTimers();
    status.set('ready');
    vi.clearAllMocks();
  });

  afterEach(() => vi.useRealTimers());

  it('rings once at the end of each timer, and keeps it until it is stopped', async () => {
    const timers = open();
    timers.start(RICE, 600);
    timers.start({ ...RICE, slot: 1 }, 1200);
    expect(bell.arm).toHaveBeenCalledTimes(2);

    await later(599_000);
    expect(bell.ring).not.toHaveBeenCalled();
    await later(1_000);

    expect(bell.ring).toHaveBeenCalledOnce();
    expect(timers.all().map(({ left }) => left)).toEqual([0, 600]);
    expect(timers.rang()).toEqual([timers.all()[0]!.id]);
    await later(600_000);
    expect(bell.ring).toHaveBeenCalledTimes(2);
    await later(60_000);
    expect(bell.ring).toHaveBeenCalledTimes(2);
  });

  it('replaces the timer started again for the same duration of a step', () => {
    const timers = open();
    timers.start(RICE, 600);
    timers.start(RICE, 600);

    expect(timers.all()).toHaveLength(1);
  });

  it('gives back a timer stopped too fast, with the end it had', async () => {
    const timers = open();
    timers.start(RICE, 600);
    const { id, endsAt } = timers.all()[0]!;
    await later(5_000);

    timers.stop(id);
    expect(timers.all()).toEqual([]);
    expect(timers.stopped()).toMatchObject({ id });
    timers.restore();

    expect(timers.all()).toMatchObject([{ id, endsAt, left: 595 }]);
    expect(timers.stopped()).toBeUndefined();
    await later(595_000);
    expect(bell.ring).toHaveBeenCalledOnce();
  });

  it('offers nothing back for a timer that had ended, or once the offer is gone', async () => {
    const timers = open();
    timers.start(RICE, 1);
    timers.start({ ...RICE, slot: 1 }, 600);
    await later(1_000);
    const [ended, running] = timers.all();

    timers.stop(ended!.id);
    expect(timers.stopped()).toBeUndefined();
    timers.stop(running!.id);
    timers.forgetStopped();
    timers.restore();

    expect(timers.all()).toEqual([]);
  });

  it('holds the update while a timer is there', async () => {
    const timers = open();
    expect(held()).toBe(false);

    timers.start(RICE, 600);
    TestBed.tick();
    expect(held()).toBe(true);

    timers.stop(timers.all()[0]!.id);
    TestBed.tick();
    expect(held()).toBe(false);
  });

  it('keeps one timer a step when the one stopped is started again, then asked back', () => {
    const timers = open();
    timers.start(RICE, 600);
    timers.stop(timers.all()[0]!.id);

    timers.start(RICE, 600);
    timers.restore();

    expect(timers.all()).toHaveLength(1);
    expect(timers.stopped()).toBeUndefined();
  });

  it('keeps the offer to take back a timer when another one starts', () => {
    const timers = open();
    timers.start(RICE, 600);
    timers.stop(timers.all()[0]!.id);

    timers.start({ ...RICE, slot: 1 }, 600);

    expect(timers.stopped()).toBeDefined();
  });

  it('lets the update through a minute after the last timer ended, the timer still there', async () => {
    const timers = open();
    timers.start(RICE, 600);
    await later(600_000);
    await later(59_000);
    expect(held()).toBe(true);

    await later(2_000);

    expect(held()).toBe(false);
    expect(timers.all()).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('drops the timers of a recipe cooked, without offering them back', () => {
    const timers = open();
    timers.start(RICE, 600);
    timers.start({ ...RICE, recipeId: 'soup' }, 600);

    timers.stopRecipe('curry');

    expect(timers.all().map(({ recipeId }) => recipeId)).toEqual(['soup']);
    expect(timers.stopped()).toBeUndefined();
  });

  it.each([
    ['the session ends', () => status.set('signed-out')],
    ['another member arrives', () => TestBed.inject(DeviceOwner).id.set(SAM.id)],
  ])('drops everything when %s', async (_case, change) => {
    const timers = open();
    timers.start(RICE, 600);
    timers.start({ ...RICE, slot: 1 }, 600);
    timers.stop(timers.all()[1]!.id);
    TestBed.tick();

    change();
    TestBed.tick();
    await later(600_000);

    expect(timers.all()).toEqual([]);
    expect(timers.stopped()).toBeUndefined();
    expect(bell.ring).not.toHaveBeenCalled();
    expect(held()).toBe(false);
  });

  it('catches up when the app returns, and wakes the sound', () => {
    const timers = open();
    timers.start(RICE, 600);
    vi.setSystemTime(Date.now() + 700_000);

    document.dispatchEvent(new Event('visibilitychange'));

    expect(bell.resume).toHaveBeenCalled();
    expect(bell.ring).toHaveBeenCalledOnce();
  });

  it.each([
    [59, '00:59', '59 s'],
    [600, '10:00', '10 min'],
    [5400, '1:30:00', '1 h 30 min'],
  ])('writes %i seconds as %s and %s', (seconds, clock, length) => {
    expect(clockOf(seconds)).toBe(clock);
    expect(lengthOf(seconds)).toBe(length);
  });
});
