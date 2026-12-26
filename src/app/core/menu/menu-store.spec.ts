import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { UpdateHold } from '@core/pwa/update-hold';
import { CookingOutbox } from '@core/recipes/cooking-outbox';
import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';
import { type Disk, memoryDisk } from '@core/storage/memory-storage-harness';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { type FakeStreams, fakeEventSource } from '@shared/testing/fake-events';
import { ALEX, SAM, sessionStub } from '@shared/testing/list-fixtures';

import { meal, menu } from './menu-fixtures';
import { MenuStore } from './menu-store';

const WEEK = '2026-12-21';
const NEXT = '2026-12-28';
const read = (week: string): string => `GET /api/menu?week=${week}`;
const PLAN = 'POST /api/menu/meals';
const CHANGE = 'PATCH /api/menu/meals/m1';
const REMOVE = 'DELETE /api/menu/meals/m1';
const COPY = 'POST /api/menu/copies';

const CURRY = meal('m1', '2026-12-23', 'noon');
const SOUP = meal('m2', '2026-12-24', 'evening', { recipeId: 'soup', name: 'Soupe' });
const DRAFT = { recipeId: 'curry', day: '2026-12-23', slot: 'noon', meals: 1 } as const;
const SLOT = '2026-12-23 noon';

describe('MenuStore', () => {
  let api: FakeApi;
  let disk: Disk;
  let streams: FakeStreams;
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
  const bodies = (route: string): unknown[] =>
    api.calls.filter((call) => call.route === route).map((call) => call.body);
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
    api.on(read(WEEK), { body: menu(WEEK, CURRY) });
    api.on(read(NEXT), { body: menu(NEXT) });
    api.on('GET /api/recipes', { body: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('should read the current week at once and keep it on the device', async () => {
    const store = await ready();

    expect(store.failed(WEEK)).toBe(false);
    await vi.waitFor(() => expect(disk.get(ALEX.id, 'menu')).toEqual({ [WEEK]: { meals: [CURRY], unplanned: [] } }));
  });

  it('should show the kept weeks without network, and tell a week it does not have', async () => {
    disk.records.set('session', { member: ALEX });
    disk.records.set(`${ALEX.id}/menu`, { [WEEK]: { meals: [SOUP], unplanned: [] } });
    api.on(read(WEEK), 'offline');
    api.on(read(NEXT), 'offline');

    const store = await open();
    store.watch(NEXT);

    await vi.waitFor(() => expect(ids(store)).toEqual(['m2']));
    await vi.waitFor(() => expect(store.failed(NEXT)).toBe(true));
    expect(store.failed(WEEK)).toBe(false);
    api.on(read(NEXT), { body: menu(NEXT) });
    store.watch(NEXT);
    await vi.waitFor(() => expect(store.meals(NEXT)).toEqual([]));
    expect(store.failed(NEXT)).toBe(false);
  });

  it('should keep the recipes of the week that have no meal yet, after a removal too', async () => {
    const unplanned = [{ recipeId: 'soup', name: 'Soupe' }];
    api.on(read(WEEK), { body: { ...menu(WEEK, CURRY), unplanned } });
    api.on(REMOVE, { status: 204 });
    const store = await open();
    expect(store.unplanned(NEXT)).toEqual([]);
    await vi.waitFor(() => expect(store.unplanned(WEEK)).toEqual(unplanned));

    await store.remove(CURRY);

    expect(store.unplanned(WEEK)).toEqual(unplanned);
  });

  it('should ignore a kept menu of another shape', async () => {
    disk.records.set('session', { member: ALEX });
    disk.records.set(`${ALEX.id}/menu`, 'broken');
    api.on(read(WEEK), 'offline');

    const store = await open();

    await vi.waitFor(() => expect(store.failed(WEEK)).toBe(true));
    expect(store.meals(WEEK)).toBeUndefined();
  });

  it('should keep the current week and the last ones visited only', async () => {
    const store = await ready();
    const weeks = Array.from({ length: 14 }, (_, index) => `2027-0${1 + Math.floor(index / 9)}-${index}`);
    for (const week of weeks) {
      api.on(read(week), { body: menu(week) });
      store.watch(week);
    }

    await vi.waitFor(() => expect(store.meals(weeks.at(-1)!)).toEqual([]));
    const kept = Object.keys(disk.get(ALEX.id, 'menu')!);
    expect(kept).toHaveLength(12);
    expect(kept).toContain(WEEK);
    expect(kept).not.toContain(weeks[0]);
  });

  it('should read the visited weeks again on menu-changed and when the stream opens', async () => {
    const store = await ready();
    store.watch(NEXT);
    await vi.waitFor(() => expect(store.meals(NEXT)).toEqual([]));

    streams.last().send({ type: 'menu-changed', author: SAM });
    await vi.waitFor(() => expect([count(read(WEEK)), count(read(NEXT))]).toEqual([2, 2]));
    streams.last().open();
    await vi.waitFor(() => expect([count(read(WEEK)), count(read(NEXT))]).toEqual([3, 3]));
    streams.last().send({ type: 'recipes-changed', author: SAM });
    await vi.waitFor(() => expect(count('GET /api/recipes')).toBeGreaterThan(1));
    expect(count(read(WEEK))).toBe(3);
  });

  it('should read the new week by itself when Sunday turns into Monday', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 27, 23, 59));
    api.on(read(WEEK), { body: menu(WEEK) });
    await open();

    await vi.advanceTimersByTimeAsync(61_000);
    TestBed.tick();

    await vi.waitFor(() => expect(count(read(NEXT))).toBe(1));
  });

  it('should plan once the answer is there, the slot being busy meanwhile', async () => {
    const store = await ready([]);
    const release = api.hold(PLAN);

    const planned = store.plan(DRAFT);
    await vi.waitFor(() => expect(count(PLAN)).toBe(1));

    expect(store.busy(SLOT)).toBe(true);
    expect(store.meals(WEEK)).toEqual([]);
    expect(TestBed.inject(UpdateHold).held()).toBe(true);
    release({ body: menu(WEEK, CURRY) });
    await expect(planned).resolves.toBe(true);
    expect(ids(store)).toEqual(['m1']);
    expect(store.busy(SLOT)).toBe(false);
    expect(bodies(PLAN)).toEqual([{ ...DRAFT, mutationId: expect.any(String) }]);
  });

  it('should reuse the mutation id when a plan without answer is tried again', async () => {
    const store = await ready([]);
    api.on(PLAN, 'offline', { status: 503 }, { body: menu(WEEK, CURRY) });
    api.on(read(WEEK), { body: menu(WEEK) });

    await expect(store.plan(DRAFT)).resolves.toBe(false);
    expect(store.failure()).toEqual({ key: SLOT, reason: 'unreachable' });
    online = false;
    await expect(store.plan(DRAFT)).resolves.toBe(false);
    expect(store.failure()).toEqual({ key: SLOT, reason: 'offline' });
    await expect(store.plan(DRAFT)).resolves.toBe(true);

    const sent = bodies(PLAN) as { mutationId: string }[];
    expect(new Set(sent.map(({ mutationId }) => mutationId)).size).toBe(1);
    expect(store.failure()).toBeUndefined();
  });

  it('should take a new mutation id once the read shows that the plan landed', async () => {
    const store = await ready([]);
    api.on(PLAN, 'offline');
    api.on(read(WEEK), { body: menu(WEEK, CURRY) });

    await store.plan(DRAFT);
    await vi.waitFor(() => expect(ids(store)).toEqual(['m1']));
    await store.plan(DRAFT);

    const sent = bodies(PLAN) as { mutationId: string }[];
    expect(sent[0]!.mutationId).not.toBe(sent[1]!.mutationId);
  });

  it.each<[string, number, string]>([
    ['slot-taken', 422, 'slot'],
    ['recipe-not-found', 404, 'recipe'],
    ['invalid-request', 400, 'refused'],
  ])('should say that %s refused the plan, and read the week again', async (code, answered, reason) => {
    const store = await ready([]);
    api.on(PLAN, { status: answered, body: { code } });
    api.on(read(WEEK), { body: menu(WEEK, SOUP) });

    await expect(store.plan(DRAFT)).resolves.toBe(false);

    expect(store.failure()).toEqual({ key: SLOT, reason });
    await vi.waitFor(() => expect(ids(store)).toEqual(['m2']));
    store.dismiss();
    expect(store.failure()).toBeUndefined();
  });

  it('should send the last value once when the stepper is touched twice quickly', async () => {
    const store = await ready();
    api.on(CHANGE, { body: menu(WEEK, { ...CURRY, meals: 3 }) });

    store.stretch(CURRY, 2, 30);
    store.stretch(CURRY, 3, 30);

    expect(store.wanted(CURRY)).toBe(3);
    expect(store.busy(SLOT)).toBe(false);
    await vi.waitFor(() => expect(bodies(CHANGE)).toEqual([{ meals: 3 }]));
    await vi.waitFor(() => expect(store.meals(WEEK)![0]!.meals).toBe(3));
    expect(store.wanted(store.meals(WEEK)![0]!)).toBe(3);
    expect(TestBed.inject(UpdateHold).held()).toBe(false);
  });

  it('should send nothing when the stepper comes back to where it was', async () => {
    const store = await ready();

    store.stretch(CURRY, 2, 10);
    store.stretch(CURRY, 1, 10);

    await vi.waitFor(() => expect(TestBed.inject(UpdateHold).held()).toBe(false));
    expect(count(CHANGE)).toBe(0);
    expect(store.wanted(CURRY)).toBe(1);
  });

  it('should go back to the server value and say why when a stretch is refused', async () => {
    const store = await ready();
    api.on(CHANGE, { status: 422, body: { code: 'slot-taken' } });

    store.stretch(CURRY, 2, 0);

    await vi.waitFor(() => expect(store.failure()).toEqual({ key: SLOT, reason: 'slot' }));
    expect(store.wanted(CURRY)).toBe(1);
  });

  it('should remove once answered, and drop the stretch that was waiting', async () => {
    const store = await ready([CURRY, SOUP]);
    api.on(REMOVE, { status: 204 });
    api.on(read(WEEK), { body: menu(WEEK, SOUP) });

    store.stretch(CURRY, 2, 20);
    await expect(store.remove(CURRY)).resolves.toBe(true);

    expect(ids(store)).toEqual(['m2']);
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(count(CHANGE)).toBe(0);
    expect(TestBed.inject(UpdateHold).held()).toBe(false);
  });

  it('should say that a meal was removed on another device', async () => {
    const store = await ready();
    api.on(CHANGE, { status: 404, body: { code: 'meal-not-found' } });

    store.stretch(CURRY, 2, 0);

    await vi.waitFor(() => expect(store.failure()?.reason).toBe('meal'));
    api.on(REMOVE, 'offline');
    await expect(store.remove(CURRY)).resolves.toBe(false);
    expect(store.failure()?.reason).toBe('unreachable');
  });

  it('should send a write only after the read that was running, so that it has the last word', async () => {
    const store = await ready();
    const release = api.hold(read(WEEK));
    streams.last().open();
    await vi.waitFor(() => expect(count(read(WEEK))).toBe(2));
    api.on(REMOVE, { status: 204 });

    const removed = store.remove(CURRY);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(count(REMOVE)).toBe(0);
    release({ body: menu(WEEK, CURRY) });
    await removed;

    expect(ids(store)).toEqual([]);
  });

  it('should copy a week and count what it added', async () => {
    const store = await ready([CURRY]);
    api.on(COPY, { body: menu(WEEK, CURRY, SOUP) }, 'offline');

    await expect(store.copy('2026-12-14', WEEK)).resolves.toBe(1);
    expect(ids(store)).toEqual(['m1', 'm2']);
    expect(bodies(COPY)).toEqual([{ from: '2026-12-14', to: WEEK }]);
    await expect(store.copy('2026-12-14', WEEK)).resolves.toBe('unreachable');
  });

  it('should mark a meal cooked through the outbox, with its meal', async () => {
    const store = await ready();
    api.on('POST /api/recipes/curry/cookings', 'offline');

    expect(store.cooked(CURRY)).toBe(false);
    store.cook(CURRY);

    expect(store.cooked(CURRY)).toBe(true);
    expect(TestBed.inject(CookingOutbox).covers('m1')).toBe(true);
    expect(store.cooked({ ...SOUP, cookedAt: '2026-12-22T19:00:00Z' })).toBe(true);
  });

  it('should write nothing while the session is not confirmed', async () => {
    const store = await ready();
    TestBed.inject(DeviceOwner).doubted.set(true);

    await expect(store.plan(DRAFT)).resolves.toBe(false);

    expect(count(PLAN)).toBe(0);
    expect(store.failure()?.reason).toBe('offline');
  });

  it('should drop everything with the session, late answers included', async () => {
    const store = await ready();
    const release = api.hold(read(WEEK));
    streams.last().open();
    await vi.waitFor(() => expect(count(read(WEEK))).toBe(2));
    store.stretch(CURRY, 2, 20);

    status.set('signed-out');
    TestBed.tick();
    release({ body: menu(WEEK, SOUP) });
    await new Promise((resolve) => setTimeout(resolve, 40));

    expect(store.meals(WEEK)).toBeUndefined();
    expect(count(CHANGE)).toBe(0);
    expect(TestBed.inject(UpdateHold).held()).toBe(false);
  });
});
