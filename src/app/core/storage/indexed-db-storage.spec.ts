import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { Logger } from '@core/logger/logger';

import { type FakeIndexedDb, fakeIndexedDb } from '@shared/testing/fake-indexed-db';

import { DeviceStorage } from './device-storage';
import { IndexedDbStorage } from './indexed-db-storage';

const ALEX = { member: { id: 'm1', firstName: 'Alex' }, household: { id: 'h1', name: 'Maison' } };
const SAM = { member: { id: 'm2', firstName: 'Sam' } };
const STORES = [{ id: 's1', name: 'Lidl', aisles: [], left: 0 }];

describe('IndexedDbStorage', () => {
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

  it('should be the storage of the device', () => {
    expect(create()).toBeInstanceOf(IndexedDbStorage);
  });

  it('should keep the session and what belongs to its member', async () => {
    const storage = create();

    await storage.claim(ALEX);
    await storage.write('m1', 'stores', STORES);

    await expect(storage.session()).resolves.toEqual(ALEX);
    await expect(storage.read('m1', 'stores')).resolves.toEqual(STORES);
    await expect(storage.read('m1', 'catalogue')).resolves.toBeUndefined();
  });

  it('should write everything of one tick in one transaction', async () => {
    const storage = create();
    await storage.claim(ALEX);
    const before = db.transactions();

    const first = storage.write('m1', 'stores', STORES);
    const second = storage.write('m1', 'catalogue', []);
    await Promise.all([first, second]);

    expect(db.transactions()).toBe(before + 1);
    await expect(storage.read('m1', 'catalogue')).resolves.toEqual([]);
  });

  it('should read what was written just before, in the same tick', async () => {
    const storage = create();
    await storage.claim(ALEX);

    const written = storage.write('m1', 'stores', STORES);

    await expect(storage.read('m1', 'stores')).resolves.toEqual(STORES);
    await written;
  });

  it('should find again what an earlier run kept', async () => {
    await create().claim(ALEX);
    TestBed.resetTestingModule();

    await expect(create().session()).resolves.toEqual(ALEX);
  });

  it('should log a single failure when several requests meet it', async () => {
    const storage = create();
    db.failing.add('open');

    await Promise.all([storage.session(), storage.claim(ALEX)]);

    expect(warn).toHaveBeenCalledOnce();
  });

  it('should keep nothing of a member other than the one claimed', async () => {
    const storage = create();
    await storage.claim(ALEX);
    await storage.write('m1', 'stores', STORES);

    await storage.claim(SAM);
    await storage.write('m1', 'stores', STORES);

    expect([...db.records.keys()]).toEqual(['session']);
  });

  it('should keep what belongs to the member claimed again', async () => {
    const storage = create();
    await storage.claim(ALEX);
    await storage.write('m1', 'stores', STORES);

    await storage.claim(ALEX);

    await expect(storage.read('m1', 'stores')).resolves.toEqual(STORES);
  });

  it('should wipe everything, what was about to be written included', async () => {
    const storage = create();
    await storage.claim(ALEX);
    await storage.write('m1', 'stores', STORES);

    const late = storage.write('m1', 'catalogue', []);
    await storage.wipe();
    await late;
    await storage.write('m1', 'stores', STORES);

    expect([...db.records.keys()]).toEqual([]);
  });

  it('should read nothing of a record with another shape', async () => {
    const storage = create();
    await storage.claim(ALEX);
    db.records.set('m1/stores', { shape: 0, value: STORES });
    db.records.set('m1/catalogue', 'not a record');

    await expect(storage.read('m1', 'stores')).resolves.toBeUndefined();
    await expect(storage.read('m1', 'catalogue')).resolves.toBeUndefined();
  });

  it('should wipe what another member left when the kept session cannot be read', async () => {
    const storage = create();
    db.records.set('m2/stores', { shape: 1, value: STORES });

    await storage.claim(ALEX);

    expect([...db.records.keys()]).toEqual(['session']);
  });

  it.each(['open', 'blocked', 'commit', 'put'] as const)(
    'should be no storage for the rest of the session after a failure of %s, logged once',
    async (failure) => {
      const storage = create();
      db.failing.add(failure);

      await storage.claim(ALEX);
      db.failing.clear();
      const opened = db.opened();
      await storage.write('m1', 'stores', STORES);
      await expect(storage.session()).resolves.toBeUndefined();

      expect(db.records.size).toBe(0);
      expect(db.opened()).toBe(opened);
      expect(warn).toHaveBeenCalledOnce();
    },
  );

  it('should give up on a database that never opens', async () => {
    vi.useFakeTimers();
    const storage = create();
    db.failing.add('hang');

    const session = storage.session();
    await vi.advanceTimersByTimeAsync(3_000);

    await expect(session).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
  });

  it('should leave a database time to answer after the app was suspended', async () => {
    vi.useFakeTimers();
    const storage = create();
    db.failing.add('hang');

    void storage.session();
    await vi.advanceTimersToNextTimerAsync();

    expect(warn).not.toHaveBeenCalled();
  });

  it.each(['versionchange', 'close'] as const)('should open again after a %s of the connection', async (event) => {
    const storage = create();
    await storage.claim(ALEX);

    db.interrupt(event);
    await storage.write('m1', 'stores', STORES);

    await expect(storage.read('m1', 'stores')).resolves.toEqual(STORES);
    expect(db.opened()).toBe(2);
    expect(warn).not.toHaveBeenCalled();
  });

  it('should write again what the closing of the connection cut short', async () => {
    const storage = create();
    await storage.claim(ALEX);

    const written = storage.write('m1', 'stores', STORES);
    await Promise.resolve();
    await Promise.resolve();
    db.interrupt('close');
    await written;

    expect(db.records.has('m1/stores')).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it('should open again when a transaction finds the connection already closing', async () => {
    const storage = create();
    await storage.claim(ALEX);

    db.sever();
    await storage.write('m1', 'stores', STORES);

    await expect(storage.read('m1', 'stores')).resolves.toEqual(STORES);
    expect(db.opened()).toBe(2);
    expect(warn).not.toHaveBeenCalled();
  });

  it('should give up after a few connections lost in a row', async () => {
    const storage = create();
    db.failing.add('gone');

    await storage.claim(ALEX);
    const opened = db.opened();
    await storage.session();

    expect(opened).toBe(3);
    expect(db.opened()).toBe(opened);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('should be no storage without a word where the browser has none', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const storage = create();

    await storage.claim(ALEX);
    await storage.write('m1', 'stores', STORES);
    await storage.wipe();

    await expect(storage.session()).resolves.toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });
});
