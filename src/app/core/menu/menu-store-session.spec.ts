import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';
import { type Disk, memoryDisk } from '@core/storage/memory-storage-harness';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { fakeEventSource } from '@shared/testing/fake-events';
import { ALEX, sessionStub } from '@shared/testing/list-fixtures';

import { meal, menu } from './menu-fixtures';
import { MenuStore } from './menu-store';

const WEEK = '2026-12-21';
const NEXT = '2026-12-28';
const read = (week: string): string => `GET /api/menu?week=${week}`;
const PLAN = 'POST /api/menu/meals';
const REMOVE = 'DELETE /api/menu/meals/m1';
const COPY = 'POST /api/menu/copies';

const CURRY = meal('m1', '2026-12-23', 'noon');
const SOUP = meal('m2', '2026-12-24', 'evening', { recipeId: 'soup', name: 'Soupe' });
const DRAFT = { recipeId: 'curry', day: '2026-12-23', slot: 'noon', meals: 1 } as const;
const SLOT = '2026-12-23 noon';

describe('MenuStore and the session', () => {
  let api: FakeApi;
  let disk: Disk;
  let online = true;
  const status = signal<SessionStatus>('ready');

  const open = async (member: string | undefined = ALEX.id): Promise<MenuStore> => {
    TestBed.resetTestingModule();
    await disk.open().storage.claim({ member: ALEX });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: SessionStore, useValue: sessionStub(status) },
        { provide: DeviceStorage, useValue: disk.open().storage },
      ],
    });
    TestBed.inject(DeviceOwner).id.set(member);
    const store = TestBed.inject(MenuStore);
    TestBed.tick();
    return store;
  };

  const ids = (store: MenuStore, week = WEEK): string[] | undefined => store.meals(week)?.map(({ id }) => id);
  const count = (route: string): number => api.routes().filter((other) => other === route).length;
  const ready = async (meals = [CURRY]): Promise<MenuStore> => {
    api.on(read(WEEK), { body: menu(WEEK, ...meals) });
    const store = await open();
    await vi.waitFor(() => expect(store.meals(WEEK)).toEqual(meals));
    return store;
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 23, 10, 0));
    status.set('ready');
    disk = memoryDisk();
    fakeEventSource();
    online = true;
    vi.spyOn(window.navigator, 'onLine', 'get').mockImplementation(() => online);
    api = fakeApi();
    api.on(read(WEEK), { body: menu(WEEK, CURRY) });
    api.on(read(NEXT), { body: menu(NEXT) });
    api.on('GET /api/recipes', { body: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('should count what a copy adds to a week that was never read', async () => {
    const store = await ready();
    api.on(COPY, { body: menu(NEXT, SOUP) });

    await expect(store.copy(WEEK, NEXT)).resolves.toBe(1);
  });

  it('should not read while the session is not confirmed', async () => {
    const store = await ready();
    TestBed.inject(DeviceOwner).doubted.set(true);
    TestBed.tick();
    store.watch(NEXT);

    expect(count(read(NEXT))).toBe(0);
  });

  it('should forget a write and a failed read that end after the session', async () => {
    const store = await ready();
    const releaseWrite = api.hold(PLAN);
    const planned = store.plan(DRAFT);
    await vi.waitFor(() => expect(count(PLAN)).toBe(1));
    status.set('signed-out');
    TestBed.tick();
    releaseWrite({ body: menu(WEEK, SOUP) });
    await planned;
    expect(store.meals(WEEK)).toBeUndefined();
    expect(store.busy(SLOT)).toBe(false);

    status.set('ready');
    const releaseRead = api.hold(read(NEXT));
    store.watch(NEXT);
    TestBed.tick();
    await vi.waitFor(() => expect(count(read(NEXT))).toBe(1));
    status.set('signed-out');
    TestBed.tick();
    releaseRead('offline');
    await Promise.resolve();
    expect(store.failed(NEXT)).toBe(false);
  });

  it('should forget a refusal that arrives after the session', async () => {
    const store = await ready();
    const release = api.hold(REMOVE);
    const removed = store.remove(CURRY);
    await vi.waitFor(() => expect(count(REMOVE)).toBe(1));
    status.set('signed-out');
    TestBed.tick();
    release('offline');

    await expect(removed).resolves.toBe(false);
    expect(store.failure()).toBeUndefined();
  });

  it('should keep nothing on the device while the member is unknown', async () => {
    const store = await open('');

    await vi.waitFor(() => expect(ids(store)).toEqual(['m1']));
    expect(disk.get(ALEX.id, 'menu')).toBeUndefined();
  });
});
