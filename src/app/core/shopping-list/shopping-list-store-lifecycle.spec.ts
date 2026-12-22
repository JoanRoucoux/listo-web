import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import type { ListItem, ShoppingList, Store } from '@core/api-client/listoAPI.schemas';
import { UpdateHold } from '@core/pwa/update-hold';
import { type SessionStatus, SessionStore } from '@core/session/session-store';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';

import { ShoppingListStore } from './shopping-list-store';

const LIST = 'GET /api/list';
const STORE = 'GET /api/store';
const ADD = 'POST /api/list/items';
const CHANGE = 'PATCH /api/list/items/i1';
const TAKE = 'PUT /api/list/items/i1/taken';
const FINISH = 'POST /api/list/completion';

const ME = { id: 'm1', firstName: 'Alex' };

const item = (id: string, overrides: Partial<ListItem> = {}): ListItem => ({
  id,
  articleId: `a-${id}`,
  name: id,
  aisle: 'fresh',
  unit: 'piece',
  quantity: 1,
  addedBy: ME,
  addedAt: '2026-12-22T08:00:00Z',
  ...overrides,
});

const list = (revision: number, items: ListItem[], overrides: Partial<ShoppingList> = {}): ShoppingList => ({
  id: 'l1',
  revision,
  first: false,
  items,
  ...overrides,
});

const SHOP: Store = { id: 's1', name: 'Lidl', aisles: ['grocery', 'fresh'] };

describe('ShoppingListStore lifecycle', () => {
  const status = signal<SessionStatus>('ready');
  let api: FakeApi;
  let store: ShoppingListStore;

  const names = (): string[] => store.list()!.items.map(({ id }) => id);

  const ready = async (): Promise<void> => {
    store = TestBed.inject(ShoppingListStore);
    TestBed.tick();
    await vi.waitFor(() => expect(store.list()).toBeDefined());
    await vi.waitFor(() => expect(store.store()).toBeDefined());
  };

  const comeBack = (): void => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  };

  const reads = (): number => api.routes().filter((route) => route === LIST).length;

  beforeEach(() => {
    status.set('ready');
    api = fakeApi();
    api.on(LIST, { body: list(3, [item('i1'), item('i2', { aisle: 'grocery' })]) });
    api.on(STORE, { body: SHOP });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), { provide: SessionStore, useValue: { status } }],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('should mark an item busy while its write is pending, and hold the updates', async () => {
    await ready();
    const release = api.hold(TAKE);

    const writing = store.take('i1', true);

    expect(store.busy().get('i1')).toBe('take');
    expect(TestBed.inject(UpdateHold).held()).toBe(true);
    await expect(store.change('i1', 2)).resolves.toBe('done');
    expect(api.routes()).not.toContain(CHANGE);
    release({ body: { listId: 'l1', revision: 4, item: item('i1') } });
    await writing;
    expect(store.busy().size).toBe(0);
    expect(TestBed.inject(UpdateHold).held()).toBe(false);
  });

  it('should read the list and the store again when the app comes back', async () => {
    await ready();
    api.on(LIST, { body: list(5, [item('i9')]) });
    api.on(STORE, { body: { ...SHOP, name: 'Auchan' } });

    comeBack();

    await vi.waitFor(() => expect(names()).toEqual(['i9']));
    expect(store.store()?.name).toBe('Auchan');
  });

  it('should read once more when asked again during a read', async () => {
    await ready();
    const release = api.hold(LIST);
    const first = store.load();
    api.on(LIST, { body: list(8, [item('i8')]) });

    const second = store.load();
    release({ body: list(7, [item('i7')]) });
    await Promise.all([first, second]);

    expect(names()).toEqual(['i8']);
  });

  it('should say that the list did not come, until it does', async () => {
    api.on(LIST, 'offline', { body: list(1, []) });
    store = TestBed.inject(ShoppingListStore);
    TestBed.tick();
    await vi.waitFor(() => expect(store.failure()).toBe(true));

    await store.load();

    expect(store.failure()).toBe(false);
    expect(store.list()).toBeDefined();
  });

  it('should take the new order of the aisles and read the list again', async () => {
    await ready();

    store.storeChanged({ ...SHOP, aisles: ['fresh', 'grocery'] });

    expect(store.sections().map(({ aisle }) => aisle)).toEqual(['fresh', 'grocery']);
    await vi.waitFor(() => expect(reads()).toBe(2));
  });

  it('should empty itself when the session stops being ready, and drop late answers', async () => {
    await ready();
    const release = api.hold(TAKE);
    const writing = store.take('i1', true);

    status.set('signed-out');
    TestBed.tick();
    release({ body: { listId: 'l1', revision: 4, item: item('i1') } });
    await writing;

    expect(store.list()).toBeUndefined();
    expect(store.store()).toBeUndefined();
    comeBack();
    expect(reads()).toBe(1);
  });

  it.each([
    ['a completion', (): Promise<unknown> => store.finish('l1', []), FINISH, { body: list(0, [], { id: 'l2' }) }],
    ['an addition', (): Promise<unknown> => store.add({ articleId: 'a', quantity: 1 }), ADD, { body: {} }],
    ['a read', (): Promise<unknown> => store.load(), LIST, 'offline' as const],
  ])('should drop %s that the session outlived', async (_name, ask, route, reply) => {
    await ready();
    const release = api.hold(route);
    const asked = ask();

    status.set('signed-out');
    TestBed.tick();
    release(reply);
    await asked;

    expect(store.list()).toBeUndefined();
    expect(store.failure()).toBe(false);
  });

  it('should read the list when a write is answered before it has one', async () => {
    store = TestBed.inject(ShoppingListStore);
    api.on(ADD, { body: { listId: 'l1', revision: 4, item: item('i3') } });

    await store.add({ articleId: 'a-i3', quantity: 1 });

    expect(names()).toEqual(['i1', 'i2']);
  });

  it('should drop a read that the session outlived', async () => {
    const release = api.hold(LIST);
    store = TestBed.inject(ShoppingListStore);
    TestBed.tick();

    status.set('signed-out');
    TestBed.tick();
    release({ body: list(1, []) });
    await new Promise((resolve) => setTimeout(resolve));

    expect(store.list()).toBeUndefined();
  });

  it('should not go back to the archived list when an older read answers after the completion', async () => {
    await ready();
    const release = api.hold(LIST);
    api.on(FINISH, { body: list(0, [], { id: 'l2' }) });
    const reading = store.load();

    await store.finish('l1', []);
    api.on(LIST, { body: list(0, [], { id: 'l2' }) });
    release({ body: list(5, [item('i1')]) });
    await reading;

    expect(store.list()).toMatchObject({ id: 'l2', revision: 0 });
    expect(store.notice()).toBeUndefined();
  });
});
