import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { WritesLock } from './writes-lock';

type Grant = (lock: object | null) => unknown;

const withLocks = (lock: object | null): { released: () => boolean; asked: unknown[] } => {
  let released = false;
  const asked: unknown[] = [];
  vi.stubGlobal('navigator', {
    locks: {
      request: (name: string, options: object, grant: Grant) => {
        asked.push(name, options);
        return Promise.resolve(grant(lock)).then(() => void (released = true));
      },
    },
  });
  return { released: () => released, asked };
};

describe('WritesLock', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('should hold the writes where the browser has no lock', async () => {
    vi.stubGlobal('navigator', {});
    const lock = TestBed.inject(WritesLock);

    await expect(lock.held).resolves.toBe(true);
    expect(lock.holding()).toBe(true);
  });

  it('should hold the writes until the app is destroyed', async () => {
    const locks = withLocks({});
    const lock = TestBed.inject(WritesLock);

    await expect(lock.held).resolves.toBe(true);
    expect(locks.asked).toEqual(['listo-writes', { ifAvailable: true }]);
    expect(lock.holding()).toBe(true);
    expect(locks.released()).toBe(false);

    TestBed.resetTestingModule();
    await vi.waitFor(() => expect(locks.released()).toBe(true));
  });

  it('should leave the writes to the tab that holds them', async () => {
    withLocks(null);
    const lock = TestBed.inject(WritesLock);

    await expect(lock.held).resolves.toBe(false);
    expect(lock.holding()).toBe(false);
  });

  it('should leave the writes alone when the lock never answers, and take none granted too late', async () => {
    vi.useFakeTimers();
    let grant!: Grant;
    vi.stubGlobal('navigator', {
      locks: { request: (_name: string, _options: object, given: Grant) => ((grant = given), new Promise(() => 0)) },
    });
    const lock = TestBed.inject(WritesLock);

    await vi.advanceTimersByTimeAsync(3_000);

    await expect(lock.held).resolves.toBe(false);
    expect(grant({})).toBeUndefined();
    expect(lock.holding()).toBe(false);
    vi.useRealTimers();
  });

  it('should stop holding the writes once the lock is taken back', async () => {
    let lose!: (error: Error) => void;
    vi.stubGlobal('navigator', {
      locks: {
        request: (_name: string, _options: object, grant: Grant) => {
          void grant({});
          return new Promise((_resolve, reject) => (lose = reject));
        },
      },
    });
    const lock = TestBed.inject(WritesLock);
    await expect(lock.held).resolves.toBe(true);

    lose(new Error('stolen'));

    await vi.waitFor(() => expect(lock.holding()).toBe(false));
  });

  it('should hold the writes when the lock cannot be asked', async () => {
    vi.stubGlobal('navigator', { locks: { request: () => Promise.reject(new Error('refused')) } });
    const lock = TestBed.inject(WritesLock);

    await expect(lock.held).resolves.toBe(true);
    expect(lock.holding()).toBe(true);
  });
});
