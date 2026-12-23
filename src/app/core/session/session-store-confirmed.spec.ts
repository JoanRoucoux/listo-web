import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { Logger } from '@core/logger/logger';
import { DeviceStorage, type KeptSession } from '@core/storage/device-storage';
import { type Disk, memoryDisk } from '@core/storage/memory-storage-harness';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';

import { SessionStore } from './session-store';

const SESSION = 'GET /api/session';
const ALEX: KeptSession = { member: { id: 'm1', firstName: 'Alex' }, household: { id: 'h1', name: 'Maison' } };
const ready = (session: KeptSession): { body: object } => ({ body: { state: 'ready', ...session } });

describe('SessionStore, whoever needs a real answer', () => {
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

  it('should say the API did not answer only once it has not, and until it does', async () => {
    keep(ALEX);
    const release = api.hold(SESSION);
    create();
    await pass(200);
    expect(store.unanswered()).toBe(false);

    release({ status: 503 });
    await pass(0);
    expect(store.unanswered()).toBe(true);
    const next = api.hold(SESSION);
    store.reload();
    await pass(200);
    expect(store.unanswered()).toBe(true);
    next(ready(ALEX));
    await pass(0);

    expect(store.unanswered()).toBe(false);
  });

  it('should answer whoever needs a real answer with what the API said', async () => {
    api.on(SESSION, ready(ALEX));
    create();
    store.reload();
    await pass(0);

    expect(store.answered()).toBe('ready');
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
});
