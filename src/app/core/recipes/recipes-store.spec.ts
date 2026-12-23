import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import type { Recipe, RecipeDraft } from '@core/api-client/listoAPI.schemas';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { UpdateHold } from '@core/pwa/update-hold';
import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';
import { type Disk, memoryDisk } from '@core/storage/memory-storage-harness';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { type FakeStreams, fakeEventSource } from '@shared/testing/fake-events';
import { ALEX, SAM, sessionStub } from '@shared/testing/list-fixtures';

import { recipe } from './recipe-fixtures';
import { RecipesStore } from './recipes-store';

const LIST = 'GET /api/recipes';
const CREATE = 'POST /api/recipes';
const REPLACE = 'PUT /api/recipes/curry';
const REMOVE = 'DELETE /api/recipes/curry';
const ARTICLES = 'GET /api/articles';

const CURRY = recipe('curry', 'Curry');
const SOUP = recipe('soup', 'Soupe');
const DRAFT: RecipeDraft = {
  name: 'Curry',
  servings: 4,
  labels: [],
  ingredients: [{ articleId: 'a1', measure: 'piece', amount: 1 }],
  steps: [],
};
const NEW_ARTICLE: RecipeDraft = {
  ...DRAFT,
  ingredients: [{ article: { name: 'Feta', aisle: 'fresh', unit: 'piece' }, measure: 'piece' }],
};

describe('RecipesStore', () => {
  let api: FakeApi;
  let disk: Disk;
  let streams: FakeStreams;
  let online = true;
  const status = signal<SessionStatus>('ready');

  const open = (session: SessionStatus = 'ready'): RecipesStore => {
    status.set(session);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: SessionStore, useValue: sessionStub(status) },
        { provide: DeviceStorage, useValue: disk.open().storage },
      ],
    });
    const owner = TestBed.inject(DeviceOwner);
    const store = TestBed.inject(RecipesStore);
    if (session === 'ready') {
      owner.claim({ member: ALEX });
    }
    TestBed.tick();
    return store;
  };

  const names = (store: RecipesStore): string[] => store.recipes().map(({ name }) => name);
  const reads = (): number => api.routes().filter((route) => route === LIST).length;
  const articleReads = (): number => api.routes().filter((route) => route === ARTICLES).length;

  beforeEach(() => {
    api = fakeApi();
    api.on(LIST, { body: [CURRY] });
    api.on(ARTICLES, { body: [] });
    disk = memoryDisk();
    streams = fakeEventSource();
    online = true;
    vi.spyOn(window.navigator, 'onLine', 'get').mockImplementation(() => online);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should read the recipes and keep them on the device', async () => {
    const store = open();

    expect(store.loaded()).toBe(false);
    await vi.waitFor(() => expect(names(store)).toEqual(['Curry']));
    expect(store.loaded()).toBe(true);
    await vi.waitFor(() => expect(disk.get(ALEX.id, 'recipes')).toEqual([CURRY]));
  });

  it('should show the kept recipes without network', async () => {
    disk.records.set('session', { member: ALEX });
    disk.records.set(`${ALEX.id}/recipes`, [SOUP]);
    api.on(LIST, 'offline');

    const store = open();

    await vi.waitFor(() => expect(names(store)).toEqual(['Soupe']));
    expect(store.failed()).toBe(false);
  });

  it('should ignore kept recipes that are not a list, and tell a read that failed', async () => {
    disk.records.set('session', { member: ALEX });
    disk.records.set(`${ALEX.id}/recipes`, 'broken');
    api.on(LIST, 'offline');

    const store = open();

    await vi.waitFor(() => expect(store.failed()).toBe(true));
    expect(store.loaded()).toBe(false);
    api.on(LIST, { body: [CURRY] });
    await store.load();
    expect(store.failed()).toBe(false);
    expect(names(store)).toEqual(['Curry']);
  });

  it('should read nothing before the session is confirmed', async () => {
    const store = open('loading');
    await store.load();

    TestBed.inject(DeviceOwner).recall({ member: ALEX });
    status.set('ready');
    TestBed.tick();
    await store.load();

    expect(reads()).toBe(0);
  });

  it('should keep one read running and at most one waiting', async () => {
    const release = api.hold(LIST);
    const store = open();
    await vi.waitFor(() => expect(reads()).toBe(1));

    const first = store.load();
    const second = store.load();
    release({ body: [CURRY] });
    await Promise.all([first, second]);

    expect(reads()).toBe(2);
  });

  it('should read again on a change of the recipes and on every opening of the stream', async () => {
    const store = open();
    await vi.waitFor(() => expect(names(store)).toEqual(['Curry']));

    api.on(LIST, { body: [CURRY, SOUP] });
    streams.last().send({ type: 'recipes-changed', author: SAM });
    await vi.waitFor(() => expect(names(store)).toEqual(['Curry', 'Soupe']));

    streams.last().send({ type: 'menu-changed', author: SAM });
    expect(reads()).toBe(2);
    streams.last().open();
    await vi.waitFor(() => expect(reads()).toBe(3));
  });

  it('should read once for a return to the app', async () => {
    const store = open();
    await vi.waitFor(() => expect(names(store)).toEqual(['Curry']));
    streams.last().open();
    await vi.waitFor(() => expect(reads()).toBe(2));
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    TestBed.tick();
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(streams.all).toHaveLength(2));

    streams.last().open();
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(reads()).toBe(3);
  });

  it('should forget everything with the session, and never show a member what another kept', async () => {
    const store = open();
    await vi.waitFor(() => expect(names(store)).toEqual(['Curry']));

    status.set('signed-out');
    TestBed.tick();
    expect(store.loaded()).toBe(false);

    api.on(LIST, { body: [SOUP] });
    status.set('ready');
    TestBed.tick();
    await vi.waitFor(() => expect(names(store)).toEqual(['Soupe']));

    api.on(LIST, 'offline');
    TestBed.inject(DeviceOwner).claim({ member: SAM });
    TestBed.tick();
    await vi.waitFor(() => expect(store.failed()).toBe(true));
    expect(names(store)).toEqual([]);
  });

  it('should drop the answer of a read made for a session that is over', async () => {
    const release = api.hold(LIST);
    const store = open();
    await vi.waitFor(() => expect(reads()).toBe(1));

    status.set('signed-out');
    TestBed.tick();
    release({ body: [CURRY] });
    await vi.waitFor(() => expect(store.loaded()).toBe(false));
  });

  it('should drop the failure of a read made for a session that is over', async () => {
    const release = api.hold(LIST);
    const store = open();
    await vi.waitFor(() => expect(reads()).toBe(1));

    status.set('signed-out');
    TestBed.tick();
    release('offline');
    await new Promise((resolve) => setTimeout(resolve));
    status.set('unreachable');

    expect(store.failed()).toBe(false);
  });

  it('should keep a saved recipe in memory only while no member is known', async () => {
    api.on(CREATE, { status: 201, body: SOUP });
    status.set('ready');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: SessionStore, useValue: sessionStub(status) },
        { provide: DeviceStorage, useValue: disk.open().storage },
      ],
    });
    const store = TestBed.inject(RecipesStore);
    TestBed.tick();
    await vi.waitFor(() => expect(names(store)).toEqual(['Curry']));

    await store.save(DRAFT);

    expect(names(store)).toEqual(['Curry', 'Soupe']);
    expect(disk.records.size).toBe(0);
  });

  it('should add a recipe at its place by name, and keep it', async () => {
    api.on(LIST, { body: [SOUP] });
    api.on(CREATE, { status: 201, body: CURRY });
    const store = open();
    await vi.waitFor(() => expect(names(store)).toEqual(['Soupe']));

    const saved = await store.save(DRAFT);

    expect(saved).toEqual({ recipe: CURRY });
    expect(names(store)).toEqual(['Curry', 'Soupe']);
    expect(api.calls.find(({ route }) => route === CREATE)?.body).toEqual(DRAFT);
    await vi.waitFor(() => expect(disk.get(ALEX.id, 'recipes')).toHaveLength(2));
    expect(articleReads()).toBe(1);
  });

  it('should replace a recipe and learn the articles it created', async () => {
    api.on(REPLACE, { body: recipe('curry', 'Curry doux') });
    const store = open();
    await vi.waitFor(() => expect(names(store)).toEqual(['Curry']));
    await vi.waitFor(() => expect(TestBed.inject(CatalogueStore).loaded()).toBe(true));

    await store.save(NEW_ARTICLE, 'curry');

    expect(names(store)).toEqual(['Curry doux']);
    await vi.waitFor(() => expect(articleReads()).toBe(2));
  });

  it('should hold the app update while it writes', async () => {
    const release = api.hold(CREATE);
    const store = open();
    const hold = TestBed.inject(UpdateHold);

    const saving = store.save(DRAFT);
    await vi.waitFor(() => expect(hold.held()).toBe(true));
    release({ status: 201, body: CURRY });
    await saving;

    expect(hold.held()).toBe(false);
  });

  it('should read the recipes before showing a lone saved one', async () => {
    api.on(LIST, 'offline', { body: [CURRY, SOUP] });
    api.on(CREATE, { status: 201, body: CURRY });
    const store = open();
    await vi.waitFor(() => expect(store.failed()).toBe(true));

    await store.save(DRAFT);

    await vi.waitFor(() => expect(names(store)).toEqual(['Curry', 'Soupe']));
  });

  it('should not let a read made before a write undo it', async () => {
    api.on(CREATE, { status: 201, body: SOUP });
    const store = open();
    await vi.waitFor(() => expect(names(store)).toEqual(['Curry']));
    const release = api.hold(LIST);
    const reading = store.load();
    await vi.waitFor(() => expect(reads()).toBe(2));

    await store.save(DRAFT);
    api.on(LIST, { body: [CURRY, SOUP] });
    release({ body: [CURRY] });
    await reading;

    expect(names(store)).toEqual(['Curry', 'Soupe']);
    await vi.waitFor(() => expect(reads()).toBe(3));
  });

  it.each<[string, number, string, string]>([
    ['the household is full', 422, 'recipe-limit', 'limit'],
    ['an article is gone', 404, 'article-not-found', 'article'],
    ['the draft is refused', 400, '', 'refused'],
    ['the server fails', 500, '', 'unreachable'],
  ])('should say why a recipe was not saved when %s', async (_, status_, code, failure) => {
    api.on(CREATE, { status: status_, body: { code: code || undefined } });
    const store = open();

    expect(await store.save(DRAFT)).toEqual({ failure });
  });

  it('should read the recipes again after an answer that may be lost', async () => {
    api.on(CREATE, 'offline');
    const store = open();
    await vi.waitFor(() => expect(names(store)).toEqual(['Curry']));

    expect(await store.save(DRAFT)).toEqual({ failure: 'unreachable' });
    await vi.waitFor(() => expect(reads()).toBe(2));

    online = false;
    expect(await store.save(DRAFT)).toEqual({ failure: 'offline' });
  });

  it('should drop a recipe that another device removed', async () => {
    api.on(REPLACE, { status: 404, body: { code: 'recipe-not-found' } });
    const store = open();
    await vi.waitFor(() => expect(names(store)).toEqual(['Curry']));

    expect(await store.save(DRAFT, 'curry')).toEqual({ failure: 'gone' });
    expect(names(store)).toEqual([]);
  });

  it('should remove a recipe, one already gone included', async () => {
    api.on(REMOVE, { status: 204 }, { status: 404, body: { code: 'recipe-not-found' } });
    const store = open();
    await vi.waitFor(() => expect(names(store)).toEqual(['Curry']));

    expect(await store.remove('curry')).toBeUndefined();
    expect(names(store)).toEqual([]);
    expect(await store.remove('curry')).toBeUndefined();
  });

  it('should say why a recipe was not removed, and keep it', async () => {
    api.on(REMOVE, 'offline');
    const store = open();
    await vi.waitFor(() => expect(names(store)).toEqual(['Curry']));
    online = false;

    expect(await store.remove('curry')).toBe('offline');
    expect(names(store)).toEqual(['Curry']);
  });

  it('should find a recipe by its id', async () => {
    const store = open();

    await vi.waitFor(() => expect(store.find('curry')?.name).toBe('Curry'));
    expect(store.find('none') as Recipe | undefined).toBeUndefined();
  });
});
