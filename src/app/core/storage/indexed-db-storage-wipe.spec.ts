import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { Logger } from '@core/logger/logger';

import { type FakeIndexedDb, fakeIndexedDb } from '@shared/testing/fake-indexed-db';

import { DeviceStorage } from './device-storage';

const ALEX = { member: { id: 'm1', firstName: 'Alex' }, household: { id: 'h1', name: 'Maison' } };
const SAM = { member: { id: 'm2', firstName: 'Sam' } };

describe('IndexedDbStorage, wiping', () => {
  let db: FakeIndexedDb;
  let warn: ReturnType<typeof vi.fn>;

  const create = (): DeviceStorage => {
    warn = vi.fn();
    TestBed.configureTestingModule({
      providers: [{ provide: Logger, useValue: { warn, debug: vi.fn() } }],
    });
    return TestBed.inject(DeviceStorage);
  };

  beforeEach(() => {
    db = fakeIndexedDb();
    vi.stubGlobal('indexedDB', db.factory);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it.each(['delete-hang', 'delete-blocked', 'delete-throw'] as const)(
    'should not hold the sign out on a %s, and wipe at the next launch before anything is read',
    async (failure) => {
      vi.useFakeTimers();
      const storage = create();
      await storage.claim(ALEX);
      db.failing.add('commit').add(failure);

      const wiped = storage.wipe();
      await vi.advanceTimersByTimeAsync(10_000);
      await expect(wiped).resolves.toBeUndefined();
      expect(db.records.size).toBe(1);

      db.failing.clear();
      TestBed.resetTestingModule();
      const next = create().session();
      await vi.advanceTimersByTimeAsync(0);

      await expect(next).resolves.toBeUndefined();
      expect(db.records.size).toBe(0);
      TestBed.resetTestingModule();
      const before = db.transactions();
      create();
      await vi.advanceTimersByTimeAsync(0);
      expect(db.transactions()).toBe(before);
    },
  );

  it('should read nothing while a wipe could not be finished', async () => {
    const storage = create();
    await storage.claim(ALEX);
    db.failing.add('commit').add('delete-blocked');
    await storage.wipe();
    TestBed.resetTestingModule();

    await expect(create().session()).resolves.toBeUndefined();
  });

  it('should delete a database it never managed to open', async () => {
    const storage = create();
    db.failing.add('open');

    await storage.wipe();

    expect(db.deletions()).toBe(1);
  });

  it('should delete the database it can no longer clear', async () => {
    const storage = create();
    await storage.claim(ALEX);
    db.failing.add('commit');

    await storage.wipe();

    expect(db.deletions()).toBe(1);
    expect(db.records.size).toBe(0);
  });

  it('should wipe even when the wipe cannot be noted', async () => {
    const storage = create();
    await storage.claim(ALEX);
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });

    await storage.wipe();

    expect(db.records.size).toBe(0);
    expect(warn).toHaveBeenCalledOnce();
    full.mockRestore();
  });

  const keptByAlex = async (): Promise<void> => {
    const storage = create();
    await storage.claim(ALEX);
    await storage.write('m1', 'queue', []);
    TestBed.resetTestingModule();
  };

  const launch = async (member: typeof ALEX | typeof SAM): Promise<void> => {
    const storage = create();
    await storage.session();
    await storage.claim(member);
    TestBed.resetTestingModule();
  };

  it.each(['open', 'commit', 'put'] as const)(
    'should keep the waiting writes of the member whose claim meets a failure of %s',
    async (failure) => {
      await keptByAlex();
      db.failing.add(failure);
      await launch(ALEX);
      db.failing.clear();

      const storage = create();

      await expect(storage.session()).resolves.toEqual(ALEX);
      await expect(storage.read('m1', 'queue')).resolves.toEqual([]);
      expect(db.deletions()).toBe(0);
      expect(localStorage.getItem('listo.wipe')).toBeNull();
    },
  );

  it('should leave nothing of the member before at the launch after a claim that failed', async () => {
    await keptByAlex();
    db.failing.add('open');
    await launch(SAM);
    db.failing.clear();

    await expect(create().session()).resolves.toBeUndefined();

    expect(db.records.size).toBe(0);
    expect(localStorage.getItem('listo.wipe')).toBeNull();
  });

  it('should read nothing until what the member before left is cleared', async () => {
    await keptByAlex();
    db.failing.add('open');
    await launch(SAM);
    db.failing.clear();
    db.failing.add('commit');

    await expect(create().session()).resolves.toBeUndefined();

    expect(localStorage.getItem('listo.wipe')).toBe('m2');
  });

  it('should still wipe everything when a claim fails after a wipe that could not finish', async () => {
    await keptByAlex();
    db.failing.add('commit').add('delete-blocked');
    const storage = create();
    await storage.wipe();
    await storage.claim(ALEX);
    TestBed.resetTestingModule();
    db.failing.clear();

    await expect(create().session()).resolves.toBeUndefined();

    expect(db.records.size).toBe(0);
  });

  it('should not forget a wipe asked for while the member before is being cleared', async () => {
    await keptByAlex();
    localStorage.setItem('listo.wipe', 'm1');
    const storage = create();
    db.failing.add('delete-blocked');

    const wiped = storage.wipe();
    db.failing.add('commit');
    await wiped;

    expect(localStorage.getItem('listo.wipe')).toBe('1');
  });
});
