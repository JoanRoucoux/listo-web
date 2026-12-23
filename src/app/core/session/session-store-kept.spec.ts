import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { Logger } from '@core/logger/logger';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage, type KeptSession } from '@core/storage/device-storage';
import { type Disk, memoryDisk } from '@core/storage/memory-storage-harness';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';

import { SessionStore } from './session-store';

const SESSION = 'GET /api/session';
const ALEX: KeptSession = { member: { id: 'm1', firstName: 'Alex' }, household: { id: 'h1', name: 'Maison' } };
const SAM: KeptSession = { member: { id: 'm2', firstName: 'Sam' }, household: { id: 'h1', name: 'Maison' } };
const ready = (session: KeptSession): { body: object } => ({ body: { state: 'ready', ...session } });
const REFUSED = { status: 401, body: { status: 401 } };

describe('SessionStore with a kept session', () => {
  let disk: Disk;
  let api: FakeApi;
  let store: SessionStore;

  const create = (): SessionStore => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: DeviceStorage, useValue: disk.open().storage },
        { provide: Logger, useValue: { warn: vi.fn(), error: vi.fn(), debug: vi.fn() } },
      ],
    });
    store = TestBed.inject(SessionStore);
    return store;
  };
  const pass = async (milliseconds: number): Promise<void> => {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(milliseconds);
    TestBed.tick();
  };
  const keep = (session: KeptSession): void => {
    disk.records.set('session', session);
    disk.records.set(`${session.member.id}/stores`, []);
  };
  const asked = (): number => api.routes().filter((route) => route === SESSION).length;
  const doubted = (): boolean => TestBed.inject(DeviceOwner).doubted();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    disk = memoryDisk();
    api = fakeApi();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    Reflect.deleteProperty(document, 'visibilityState');
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('should keep a ready session', async () => {
    api.on(SESSION, ready(ALEX));

    create();
    await pass(0);

    expect(disk.session()).toEqual(ALEX);
    expect(doubted()).toBe(false);
  });

  it('should answer whoever needs a real answer with what the API said', async () => {
    api.on(SESSION, ready(ALEX));
    create();
    store.reload();
    await pass(0);

    expect(store.answered()).toBe('ready');
  });

  it('should answer at once from the kept session when the API cannot be reached', async () => {
    keep(ALEX);
    api.on(SESSION, 'offline');

    create();
    await pass(0);

    expect(store.status()).toBe('ready');
    expect(store.member()).toEqual(ALEX.member);
    expect(store.household()).toEqual(ALEX.household);
    expect(doubted()).toBe(true);
    const settled = store.settled();
    await pass(0);
    await expect(settled).resolves.toBe('ready');
  });

  it('should wait a little for the API before it answers from the kept session', async () => {
    keep(ALEX);
    api.hold(SESSION);

    create();
    await pass(100);
    expect(store.status()).toBe('loading');
    await pass(50);

    expect(store.status()).toBe('ready');
    expect(doubted()).toBe(true);
  });

  it('should replace the kept session with the real answer', async () => {
    keep(ALEX);
    const release = api.hold(SESSION);
    create();
    await pass(200);

    release(ready({ ...ALEX, household: { id: 'h1', name: 'Chez nous' } }));
    await pass(0);

    expect(store.household()?.name).toBe('Chez nous');
    expect(doubted()).toBe(false);
    expect(disk.session()?.household?.name).toBe('Chez nous');
    expect(disk.records.has('m1/stores')).toBe(true);
  });

  it.each([
    ['refused', REFUSED, 'signed-out'],
    ['enrolling', { body: { state: 'enrolling', member: ALEX.member } }, 'enrolling'],
    ['without a household', { body: { state: 'without-household', member: ALEX.member } }, 'without-household'],
  ])('should wipe everything once the session is %s', async (_case, reply, status) => {
    keep(ALEX);
    const release = api.hold(SESSION);
    create();
    await pass(200);

    release(reply);
    await pass(0);

    expect(store.status()).toBe(status);
    expect(disk.records.size).toBe(0);
    expect(doubted()).toBe(false);
  });

  it('should wipe what another member kept before it keeps the new one', async () => {
    keep(ALEX);
    api.on(SESSION, ready(SAM));

    create();
    await pass(0);

    expect(store.member()).toEqual(SAM.member);
    expect([...disk.records.keys()]).toEqual(['session']);
    expect(TestBed.inject(DeviceOwner).id()).toBe('m2');
  });

  it('should ask again while the kept session is not confirmed', async () => {
    keep(ALEX);
    api.on(SESSION, 'offline', 'offline', 'offline', ready(ALEX));
    create();
    await pass(0);

    await pass(1_000);
    expect(asked()).toBe(2);
    await pass(2_000);
    expect(asked()).toBe(3);
    await pass(5_000);
    await pass(0);

    expect(asked()).toBe(4);
    expect(doubted()).toBe(false);
    await pass(30_000);
    expect(asked()).toBe(4);
  });

  it('should not ask again while the app is hidden, and ask on the way back', async () => {
    keep(ALEX);
    api.on(SESSION, 'offline', ready(ALEX));
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    create();
    await pass(30_000);
    expect(asked()).toBe(1);

    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    await pass(0);

    expect(doubted()).toBe(false);
  });

  it('should ask again when the network comes back', async () => {
    keep(ALEX);
    api.on(SESSION, 'offline', ready(ALEX));
    create();
    await pass(0);

    window.dispatchEvent(new Event('online'));
    await pass(0);

    expect(asked()).toBe(2);
    expect(doubted()).toBe(false);
    window.dispatchEvent(new Event('online'));
    await pass(0);
    expect(asked()).toBe(2);
  });

  it('should be signed out, kept session gone, when the network drops right after a sign out', async () => {
    api.on(SESSION, ready(ALEX), 'offline');
    api.on('POST /api/logout', { status: 204 });
    create();
    await pass(0);

    const done = store.signOut();
    await pass(200);

    await expect(done).resolves.toBe(true);
    expect(store.status()).toBe('unreachable');
    expect(store.member()).toBeUndefined();
    expect(disk.records.size).toBe(0);
  });

  it('should keep the session when the sign out did not reach the API', async () => {
    api.on(SESSION, ready(ALEX));
    api.on('POST /api/logout', 'offline');
    create();
    await pass(0);

    await expect(store.signOut()).resolves.toBe(false);

    expect(disk.session()).toEqual(ALEX);
  });

  it('should wait for a kept session slow to read rather than fail', async () => {
    let answer!: (kept: KeptSession) => void;
    const session = new Promise<KeptSession>((resolve) => (answer = resolve));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: DeviceStorage, useValue: { session: () => session } },
        { provide: Logger, useValue: { warn: vi.fn(), error: vi.fn() } },
      ],
    });
    api.on(SESSION, 'offline');
    store = TestBed.inject(SessionStore);

    await pass(2_000);
    expect(store.status()).toBe('loading');
    answer(ALEX);
    await pass(0);

    expect(store.status()).toBe('ready');
  });

  it('should ask again when the network comes back to an app that reached nothing', async () => {
    api.on(SESSION, 'offline', ready(ALEX));
    create();
    await pass(200);
    expect(store.status()).toBe('unreachable');

    window.dispatchEvent(new Event('online'));
    await pass(0);

    expect(store.status()).toBe('ready');
  });

  it('should answer from memory when the storage has nothing left and the session is not confirmed', async () => {
    keep(ALEX);
    api.on(SESSION, 'offline');
    create();
    await pass(0);
    disk.records.clear();

    document.dispatchEvent(new Event('visibilitychange'));
    await pass(200);

    expect(asked()).toBe(2);
    expect(store.status()).toBe('ready');
    expect(store.member()).toEqual(ALEX.member);
    expect(doubted()).toBe(true);
  });

  it('should refresh with the answer of the API, never with the kept session', async () => {
    keep(ALEX);
    api.on(SESSION, ready(ALEX));
    create();
    await pass(0);
    const release = api.hold(SESSION);
    let refreshed: string | undefined;

    void store.refresh().then((status) => (refreshed = status));
    await pass(500);
    expect(store.status()).toBe('ready');
    expect(refreshed).toBeUndefined();
    release(ready(ALEX));
    await pass(0);

    expect(refreshed).toBe('ready');
  });

  it('should call a session it only kept unreachable for whoever needs a real answer', async () => {
    keep(ALEX);
    api.on(SESSION, 'offline');
    create();
    await pass(0);

    const confirmed = store.confirmed();
    await pass(0);

    await expect(confirmed).resolves.toBe('unreachable');
    expect(store.answered()).toBe('unreachable');
    expect(store.status()).toBe('ready');
  });

  it('should send the second sign out only once the session was renewed', async () => {
    keep(ALEX);
    api.on(SESSION, ready(ALEX));
    api.on('POST /api/logout', { status: 403 }, { status: 204 });
    create();
    await pass(0);
    const release = api.hold(SESSION);
    const done = store.signOut();

    await pass(500);
    expect(api.routes().filter((route) => route === 'POST /api/logout')).toHaveLength(1);
    release(ready(ALEX));
    await pass(200);

    await expect(done).resolves.toBe(true);
  });

  it('should answer from a kept session read late once the API has already failed', async () => {
    let answer!: (kept: KeptSession) => void;
    const session = new Promise<KeptSession>((resolve) => (answer = resolve));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: DeviceStorage, useValue: { session: () => session } },
        { provide: Logger, useValue: { warn: vi.fn(), error: vi.fn() } },
      ],
    });
    api.on(SESSION, 'offline');
    store = TestBed.inject(SessionStore);
    await pass(10);

    answer(ALEX);
    await pass(0);

    expect(store.status()).toBe('ready');
  });

  it('should keep the kept session on an answer that names no state', async () => {
    keep(ALEX);
    api.on(SESSION, { body: {} });

    create();
    await pass(0);

    expect(store.status()).toBe('unreachable');
    expect(disk.session()).toEqual(ALEX);
  });

  it('should stay loading while a slow API is asked and nothing was kept', async () => {
    api.hold(SESSION);

    create();
    await pass(1_000);

    expect(store.status()).toBe('loading');
  });

  it('should ignore a kept session read after the API answered', async () => {
    let answer!: (kept: KeptSession) => void;
    const session = new Promise<KeptSession>((resolve) => (answer = resolve));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: DeviceStorage, useValue: { session: () => session, claim: () => Promise.resolve() } },
        { provide: Logger, useValue: { warn: vi.fn(), error: vi.fn() } },
      ],
    });
    api.on(SESSION, ready(SAM));
    store = TestBed.inject(SessionStore);
    await pass(10);

    answer(ALEX);
    await pass(0);

    expect(store.member()).toEqual(SAM.member);
    expect(doubted()).toBe(false);
  });
});
