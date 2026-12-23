import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';
import { type Disk, memoryDisk } from '@core/storage/memory-storage-harness';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { type FakeStreams, fakeEventSource } from '@shared/testing/fake-events';
import { ALEX, SAM, sessionStub } from '@shared/testing/list-fixtures';

import { CookingOutbox } from './cooking-outbox';
import { recipe } from './recipe-fixtures';
import { RecipesStore } from './recipes-store';

const COOK = 'POST /api/recipes/curry/cookings';
const CURRY = recipe('curry', 'Curry', { cookedCount: 3 });
const COOKED = { ...CURRY, cookedCount: 4 };

describe('CookingOutbox', () => {
  let api: FakeApi;
  let disk: Disk;
  let streams: FakeStreams;
  const status = signal<SessionStatus>('ready');

  const open = async (delay?: () => Promise<void>): Promise<{ outbox: CookingOutbox; kill: () => void }> => {
    TestBed.resetTestingModule();
    await disk.open().storage.claim({ member: ALEX });
    const device = disk.open(delay);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: SessionStore, useValue: sessionStub(status) },
        { provide: DeviceStorage, useValue: device.storage },
      ],
    });
    TestBed.inject(DeviceOwner).id.set(ALEX.id);
    const outbox = TestBed.inject(CookingOutbox);
    TestBed.tick();
    return { outbox, kill: device.kill };
  };

  const kept = (): ReturnType<Disk['get']> => disk.get(ALEX.id, 'cookings');
  const sent = (): unknown[] => api.calls.filter((call) => call.route === COOK).map((call) => call.body);
  const offline = (): void => api.on(COOK, 'offline');

  beforeEach(() => {
    status.set('ready');
    disk = memoryDisk();
    streams = fakeEventSource();
    api = fakeApi();
    api.on('GET /api/recipes', { body: [CURRY] });
    api.on(COOK, { body: COOKED });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('sends a cooking once, takes the recipe answered and forgets it', async () => {
    const { outbox } = await open();
    const recipes = TestBed.inject(RecipesStore);
    await vi.waitFor(() => expect(recipes.loaded()).toBe(true));

    outbox.add('curry');
    expect(outbox.waiting('curry')).toBe(1);

    await vi.waitFor(() => expect(outbox.waiting('curry')).toBe(0));
    expect(sent()).toEqual([{ mutationId: expect.any(String) }]);
    expect(recipes.find('curry')!.cookedCount).toBe(4);
    await vi.waitFor(() => expect(kept()).toEqual([]));
  });

  it('tells the instant the server noted the cooking, once it has answered', async () => {
    api.on(COOK, { body: { ...COOKED, lastCookedAt: '2026-12-23T18:00:00.5Z' } });
    const { outbox } = await open();
    await vi.waitFor(() => expect(TestBed.inject(RecipesStore).loaded()).toBe(true));

    const mutationId = outbox.add('curry');
    expect(outbox.answeredAt(mutationId)).toBeUndefined();

    await vi.waitFor(() => expect(outbox.answeredAt(mutationId)).toBe('2026-12-23T18:00:00.5Z'));
    expect(sent()).toEqual([{ mutationId }]);
  });

  it('keeps a cooking through a restart and sends it with the same mutation id', async () => {
    offline();
    const first = await open();
    first.outbox.add('curry');
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    expect(kept()).toHaveLength(1);
    first.kill();

    api.on(COOK, { body: COOKED });
    const { outbox } = await open();

    await vi.waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1]).toEqual(sent()[0]);
    await vi.waitFor(() => expect(outbox.waiting('curry')).toBe(0));
  });

  it.each([
    ['the network returns', () => window.dispatchEvent(new Event('online'))],
    ['the app returns', () => document.dispatchEvent(new Event('visibilitychange'))],
    ['the stream opens', () => streams.last().open()],
  ])('tries again when %s', async (_case, wake) => {
    api.on(COOK, { status: 503 }, { body: COOKED });
    const { outbox } = await open();
    outbox.add('curry');
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve));

    wake();

    await vi.waitFor(() => expect(outbox.waiting('curry')).toBe(0));
  });

  it('tries again by itself after a while', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.on(COOK, { status: 503 }, { body: COOKED });
    const { outbox } = await open();
    outbox.add('curry');
    await vi.waitFor(() => expect(sent()).toHaveLength(1));

    await vi.advanceTimersByTimeAsync(2_000);

    await vi.waitFor(() => expect(outbox.waiting('curry')).toBe(0));
  });

  it('drops a cooking the API refuses, and sends the next one', async () => {
    api.on(COOK, { status: 404, body: { code: 'recipe-not-found' } });
    api.on('POST /api/recipes/soup/cookings', { body: recipe('soup', 'Soupe') });
    const { outbox } = await open();

    outbox.add('curry');
    outbox.add('soup');

    await vi.waitFor(() => expect(outbox.waiting('soup')).toBe(0));
    expect(outbox.waiting('curry')).toBe(0);
  });

  it('drops what is older than the API remembers', async () => {
    const { outbox, kill } = await open();
    offline();
    outbox.add('curry');
    await vi.waitFor(() => expect(kept()).toHaveLength(1));
    kill();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 30 * 86_400_000);
    api.on(COOK, { body: COOKED });

    await open();

    await vi.waitFor(() => expect(kept()).toEqual([]));
    expect(sent()).toHaveLength(1);
  });

  it('forgets everything with the session, and never sends it for another member', async () => {
    offline();
    const { outbox } = await open();
    outbox.add('curry');
    await vi.waitFor(() => expect(sent()).toHaveLength(1));

    status.set('signed-out');
    TestBed.tick();
    expect(outbox.waiting('curry')).toBe(0);

    api.on(COOK, { body: COOKED });
    await disk.open().storage.claim({ member: SAM });
    TestBed.inject(DeviceOwner).id.set(SAM.id);
    status.set('ready');
    TestBed.tick();
    window.dispatchEvent(new Event('online'));
    await new Promise((resolve) => setTimeout(resolve));

    expect(sent()).toHaveLength(1);
  });

  it('sends nothing while the session is not confirmed', async () => {
    const { outbox } = await open();
    TestBed.inject(DeviceOwner).doubted.set(true);
    TestBed.tick();

    outbox.add('curry');
    await new Promise((resolve) => setTimeout(resolve));
    expect(sent()).toEqual([]);

    TestBed.inject(DeviceOwner).doubted.set(false);
    TestBed.tick();
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
  });

  it('leaves the storage to the tab that writes', async () => {
    vi.stubGlobal('navigator', {
      onLine: true,
      locks: {
        request: (_name: string, _options: object, taken: (lock: null) => void) => Promise.resolve(taken(null)),
      },
    });
    Object.defineProperty(document.defaultView!, 'navigator', { configurable: true, value: navigator });
    offline();
    const { outbox } = await open();

    outbox.add('curry');
    await vi.waitFor(() => expect(sent()).toHaveLength(1));

    expect(kept()).toBeUndefined();
    expect(outbox.waiting('curry')).toBe(1);
  });

  it('leaves alone what it read or was answered once the session ended', async () => {
    const release = api.hold(COOK);
    const { outbox } = await open();
    outbox.add('curry');
    await vi.waitFor(() => expect(sent()).toHaveLength(1));

    status.set('signed-out');
    TestBed.tick();
    release({ body: COOKED });
    await new Promise((resolve) => setTimeout(resolve));
    expect(outbox.waiting('curry')).toBe(0);

    status.set('ready');
    TestBed.tick();
    status.set('signed-out');
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    expect(sent()).toHaveLength(1);
  });

  const settle = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 20));

  it('stores a cooking before sending it', async () => {
    let release: () => void = () => undefined;
    const { outbox } = await open(() => new Promise<void>((resolve) => (release = resolve)));
    await settle();

    outbox.add('curry');
    await settle();
    expect(sent()).toEqual([]);

    release();
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
  });

  it('gives up a cooking the API fails on three times, and sends the next one', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.on(COOK, { status: 500 });
    api.on('POST /api/recipes/soup/cookings', { body: recipe('soup', 'Soupe') });
    const { outbox } = await open();
    outbox.add('curry');
    outbox.add('soup');

    await vi.advanceTimersByTimeAsync(60_000);

    expect(sent()).toHaveLength(3);
    expect(outbox.waiting('curry')).toBe(0);
    expect(outbox.waiting('soup')).toBe(0);
  });

  it('keeps trying while there is no answer at all', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    offline();
    const { outbox } = await open();
    outbox.add('curry');

    await vi.advanceTimersByTimeAsync(120_000);

    expect(sent().length).toBeGreaterThan(3);
    expect(outbox.waiting('curry')).toBe(1);
  });

  it('sends one cooking at a time, however often it is woken', async () => {
    const release = api.hold(COOK);
    const { outbox } = await open();
    outbox.add('curry');
    outbox.add('curry');
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    window.dispatchEvent(new Event('online'));
    await settle();

    expect(sent()).toHaveLength(1);
    release({ body: COOKED });
    await vi.waitFor(() => expect(sent()).toHaveLength(2));
  });

  it('ignores the answer of a session that ended, even while the next one is sending', async () => {
    const releaseOld = api.hold(COOK);
    const { outbox } = await open();
    outbox.add('curry');
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    status.set('signed-out');
    TestBed.tick();
    await disk.open().storage.wipe();
    await disk.open().storage.claim({ member: ALEX });
    status.set('ready');
    TestBed.tick();
    await settle();
    const put = vi.spyOn(TestBed.inject(RecipesStore), 'put');
    const releaseNew = api.hold(COOK);
    outbox.add('curry');
    await vi.waitFor(() => expect(sent()).toHaveLength(2));

    releaseOld({ body: COOKED });
    await settle();
    window.dispatchEvent(new Event('online'));
    await settle();

    expect(put).not.toHaveBeenCalled();
    expect(sent()).toHaveLength(2);
    releaseNew({ body: COOKED });
    await vi.waitFor(() => expect(outbox.waiting('curry')).toBe(0));
  });

  it('sends and stores nothing of one member once another is there', async () => {
    offline();
    const { outbox } = await open();
    outbox.add('curry');
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    await settle();
    api.on(COOK, { body: COOKED });
    const written = vi.spyOn(TestBed.inject(DeviceStorage), 'write');

    TestBed.inject(DeviceOwner).id.set(SAM.id);
    window.dispatchEvent(new Event('online'));
    outbox.add('curry');
    await settle();

    expect(sent()).toHaveLength(1);
    expect(written.mock.calls.filter(([owner, name]) => owner === ALEX.id && name === 'cookings')).toEqual([]);
  });

  it('sends nothing for a session that ended while the cooking was being stored', async () => {
    let release: () => void = () => undefined;
    const { outbox } = await open(() => new Promise<void>((resolve) => (release = resolve)));
    await settle();
    outbox.add('curry');
    await settle();

    status.set('signed-out');
    TestBed.tick();
    release();
    await settle();

    expect(sent()).toEqual([]);
  });

  it('names the meal that was cooked, and counts it as cooked while waiting and once sent', async () => {
    offline();
    const { outbox } = await open();

    outbox.add('curry', 'meal-1');

    expect(outbox.covers('meal-1')).toBe(true);
    expect(outbox.covers('meal-2')).toBe(false);
    await vi.waitFor(() => expect(sent()).toEqual([{ mutationId: expect.any(String), mealId: 'meal-1' }]));
    api.on(COOK, { body: COOKED });
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(outbox.waiting('curry')).toBe(0));
    expect(outbox.covers('meal-1')).toBe(true);
    status.set('signed-out');
    TestBed.tick();
    expect(outbox.covers('meal-1')).toBe(false);
  });

  it('forgets that a meal was cooked when the server refuses it', async () => {
    api.on(COOK, { status: 404, body: { code: 'recipe-not-found' } });
    const { outbox } = await open();

    outbox.add('curry', 'meal-1');

    await vi.waitFor(() => expect(outbox.waiting('curry')).toBe(0));
    expect(outbox.covers('meal-1')).toBe(false);
  });

  it('forgets what was answered once the session ends', async () => {
    api.on(COOK, { body: { ...COOKED, lastCookedAt: '2026-12-23T18:00:00.5Z' } });
    const { outbox } = await open();
    await vi.waitFor(() => expect(TestBed.inject(RecipesStore).loaded()).toBe(true));
    const mutationId = outbox.add('curry');
    await vi.waitFor(() => expect(outbox.answeredAt(mutationId)).toBeDefined());

    status.set('signed-out');
    TestBed.tick();

    expect(outbox.answeredAt(mutationId)).toBeUndefined();
  });
});
