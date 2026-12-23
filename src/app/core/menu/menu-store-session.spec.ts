import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { UpdateHold } from '@core/pwa/update-hold';
import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';
import { type Disk, memoryDisk } from '@core/storage/memory-storage-harness';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { type FakeStreams, fakeEventSource } from '@shared/testing/fake-events';
import { ALEX, sessionStub } from '@shared/testing/list-fixtures';

import { meal, menu } from './menu-fixtures';
import { MenuStore } from './menu-store';
import { addDays } from './week';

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
  let streams: FakeStreams;
  const status = signal<SessionStatus>('ready');

  let storage = (): DeviceStorage => disk.open().storage;

  const open = async (member: string | undefined = ALEX.id): Promise<MenuStore> => {
    TestBed.resetTestingModule();
    await disk.open().storage.claim({ member: ALEX });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: SessionStore, useValue: sessionStub(status) },
        { provide: DeviceStorage, useValue: storage() },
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
    streams = fakeEventSource();
    online = true;
    vi.spyOn(window.navigator, 'onLine', 'get').mockImplementation(() => online);
    api = fakeApi();
    storage = () => disk.open().storage;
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

  it('should read again only the week shown and the current one, and never evict the week shown', async () => {
    const store = await ready();
    const weeks = Array.from({ length: 13 }, (_, index) => addDays(NEXT, index * 7));
    for (const week of weeks) {
      api.on(read(week), { body: menu(week) });
      store.watch(week);
    }
    await vi.waitFor(() => expect(store.meals(weeks.at(-1)!)).toEqual([]));
    store.watch(NEXT);
    await vi.waitFor(() => expect(count(read(NEXT))).toBe(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    const menuReads = (): string[] => api.routes().filter((route) => route.startsWith('GET /api/menu?'));
    const before = menuReads().length;

    streams.last().open();
    await new Promise((resolve) => setTimeout(resolve, 40));

    expect(menuReads().slice(before)).toEqual([read(WEEK), read(NEXT)]);
    expect(store.meals(NEXT)).toEqual([]);
    expect(store.meals(WEEK)).toEqual([CURRY]);
  });

  it('should keep the neighbours of the week shown before the other visited weeks', async () => {
    const store = await ready();
    const weeks = Array.from({ length: 13 }, (_, index) => addDays(NEXT, index * 7));
    for (const week of weeks) {
      api.on(read(week), { body: menu(week) });
    }
    for (const week of [weeks[0]!, weeks[2]!, ...weeks.slice(3), weeks[1]!]) {
      store.watch(week);
    }
    await vi.waitFor(() => expect(store.meals(weeks[1]!)).toEqual([]));

    expect(store.meals(weeks[0]!)).toEqual([]);
    expect(store.meals(weeks[2]!)).toEqual([]);
    expect(store.meals(weeks[3]!)).toBeUndefined();
  });

  it('should tell an unread week while the session is not confirmed, and read it once it is', async () => {
    const store = await ready();
    TestBed.inject(DeviceOwner).doubted.set(true);
    TestBed.tick();
    store.watch(NEXT);
    expect(store.failed(NEXT)).toBe(true);

    TestBed.inject(DeviceOwner).doubted.set(false);
    TestBed.tick();

    await vi.waitFor(() => expect(store.meals(NEXT)).toEqual([]));
  });

  it('should not tell a week unread while the kept menu is being read', async () => {
    const kept = disk.open().storage;
    let release!: () => void;
    const slow = new Promise<void>((resolve) => (release = resolve));
    storage = () => ({ ...kept, read: async (owner, name) => (await slow, kept.read(owner, name)) });
    const store = await open();
    TestBed.inject(DeviceOwner).doubted.set(true);

    expect(store.failed(NEXT)).toBe(false);
    release();

    await vi.waitFor(() => expect(store.failed(NEXT)).toBe(true));
  });

  it('should keep the fresh menu when the kept one is read after it', async () => {
    disk.records.set('session', { member: ALEX });
    disk.records.set(`${ALEX.id}/menu`, { [WEEK]: [SOUP] });
    const kept = disk.open().storage;
    let release!: () => void;
    const slow = new Promise<void>((resolve) => (release = resolve));
    storage = () => ({
      ...kept,
      read: async (owner, name) => {
        const value = await kept.read(owner, name);
        await slow;
        return value;
      },
    });
    const store = await open();
    await vi.waitFor(() => expect(ids(store)).toEqual(['m1']));

    release();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(ids(store)).toEqual(['m1']);
  });

  it('should send another mutation id when the number of meals changed since the lost answer', async () => {
    const store = await ready([]);
    api.on(PLAN, 'offline');

    await store.plan(DRAFT);
    await store.plan({ ...DRAFT, meals: 3 });

    const [one, other] = api.calls.filter(({ route }) => route === PLAN).map(({ body }) => body);
    expect((other as { mutationId: string }).mutationId).not.toBe((one as { mutationId: string }).mutationId);
  });

  it('should take a new mutation id after a success the menu does not show', async () => {
    const store = await ready([]);
    api.on(PLAN, { body: menu(WEEK) });

    await store.plan(DRAFT);
    await store.plan(DRAFT);

    const [one, other] = api.calls.filter(({ route }) => route === PLAN).map(({ body }) => body);
    expect((other as { mutationId: string }).mutationId).not.toBe((one as { mutationId: string }).mutationId);
  });

  it('should drop a write that was waiting when the member changed', async () => {
    const store = await ready();
    const release = api.hold(read(WEEK));
    streams.last().open();
    await vi.waitFor(() => expect(count(read(WEEK))).toBe(2));
    const removed = store.remove(CURRY);

    status.set('signed-out');
    TestBed.tick();
    status.set('ready');
    TestBed.tick();
    release({ body: menu(WEEK) });

    await expect(removed).resolves.toBe(false);
    expect(count(REMOVE)).toBe(0);
  });

  it('should drop the kept menu read after the session ended', async () => {
    disk.records.set('session', { member: ALEX });
    disk.records.set(`${ALEX.id}/menu`, { [NEXT]: [SOUP] });
    const kept = disk.open().storage;
    let release!: () => void;
    const slow = new Promise<void>((resolve) => (release = resolve));
    storage = () => ({ ...kept, read: async (owner, name) => (await slow, kept.read(owner, name)) });
    const store = await open();

    status.set('signed-out');
    TestBed.tick();
    release();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(store.meals(NEXT)).toBeUndefined();
  });

  it('should wait for the last touch before sending the stretch, and hold the update until then', async () => {
    const store = await ready();
    api.on('PATCH /api/menu/meals/m1', { body: menu(WEEK, { ...CURRY, meals: 3 }) });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

    void store.stretch(CURRY, 2);
    expect(TestBed.inject(UpdateHold).held()).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    void store.stretch(CURRY, 3);
    await vi.advanceTimersByTimeAsync(300);
    expect(count('PATCH /api/menu/meals/m1')).toBe(0);
    await vi.advanceTimersByTimeAsync(100);

    expect(api.calls.filter(({ route }) => route.startsWith('PATCH')).map(({ body }) => body)).toEqual([{ meals: 3 }]);
  });

  it('should read the recipes again when the server no longer has one', async () => {
    const store = await ready([]);
    api.on(PLAN, { status: 404, body: { code: 'recipe-not-found' } });
    await vi.waitFor(() => expect(count('GET /api/recipes')).toBe(1));

    await store.plan(DRAFT);

    await vi.waitFor(() => expect(count('GET /api/recipes')).toBe(2));
  });
});
