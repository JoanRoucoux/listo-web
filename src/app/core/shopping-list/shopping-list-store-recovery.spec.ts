import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import type { ListItem, ShoppingList, Store } from '@core/api-client/listoAPI.schemas';
import { type SessionStatus, SessionStore } from '@core/session/session-store';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';

import { ShoppingListStore } from './shopping-list-store';

const LIST = 'GET /api/list';
const STORE = 'GET /api/store';
const ADD = 'POST /api/list/items';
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

describe('ShoppingListStore, what may be lost or late', () => {
  const status = signal<SessionStatus>('ready');
  let api: FakeApi;
  let store: ShoppingListStore;

  const ready = async (): Promise<void> => {
    store = TestBed.inject(ShoppingListStore);
    TestBed.tick();
    await vi.waitFor(() => expect(store.list()).toBeDefined());
    await vi.waitFor(() => expect(store.store()).toBeDefined());
  };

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

  const sent = (): string[] =>
    api.calls.filter(({ route }) => route === ADD).map(({ body }) => (body as { mutationId: string }).mutationId);

  const REQUEST = { articleId: 'a-i3', quantity: 2 };

  it('should repair a change it missed when a read of the same revision shows it', async () => {
    await ready();
    api.on(LIST, { body: list(3, [item('i1', { quantity: 9 })]) });

    await store.load();

    expect(store.list()!.items.map(({ quantity }) => quantity)).toEqual([9]);
  });

  it('should keep the mutation id of a lost addition until an answer arrives', async () => {
    await ready();
    api.on(ADD, 'offline', 'offline', { body: { listId: 'l1', revision: 4, item: item('i3') } }, 'offline');

    await store.add(REQUEST);
    await store.add(REQUEST);
    await store.add(REQUEST);
    await store.add(REQUEST);

    const [first, second, third, fourth] = sent();
    expect([second, third]).toEqual([first, first]);
    expect(fourth).not.toBe(first);
  });

  it('should take a new addition for a new one once the list has shown the lost one', async () => {
    await ready();
    api.on(ADD, 'offline');
    const lost = await store.add(REQUEST);
    api.on(LIST, { body: list(4, [item('i3', { quantity: 2 })]) });
    await store.load();

    await store.add(REQUEST);
    await lost.retry!();

    const [first, second, third] = sent();
    expect(second).not.toBe(first);
    expect(third).toBe(first);
  });

  it('should do the same for a new article, found by its name', async () => {
    await ready();
    const request = { article: { name: 'Crème', aisle: 'fresh' as const, unit: 'piece' as const }, quantity: 1 };
    api.on(ADD, 'offline');
    await store.add(request);
    api.on(LIST, { body: list(4, [item('i3', { name: 'creme' })]) });
    await store.load();

    await store.add(request);

    const [first, second] = sent();
    expect(second).not.toBe(first);
  });

  it('should not blame another device for its own completion whose answer was lost', async () => {
    await ready();
    api.on(FINISH, 'offline');
    await store.finish('l1', []);
    api.on(LIST, { body: list(0, [], { id: 'l2' }) });

    await store.load();

    expect(store.list()?.id).toBe('l2');
    expect(store.notice()).toBeUndefined();
  });

  it('should tell of a later completion when the lost one had not happened', async () => {
    await ready();
    api.on(FINISH, 'offline');
    await store.finish('l1', []);
    await store.load();
    api.on(LIST, { body: list(0, [], { id: 'l2' }) });

    await store.load();

    expect(store.notice()).toBe('finished');
  });

  it('should not put the old order back with a read started before the new one', async () => {
    await ready();
    const releaseFirst = api.hold(STORE);
    const reading = store.load();
    const saved: Store = { ...SHOP, aisles: ['fresh', 'grocery'] };
    store.storeChanged(saved);
    const releaseSecond = api.hold(STORE);

    releaseFirst({ body: SHOP });
    await vi.waitFor(() => expect(api.routes().filter((route) => route === STORE)).toHaveLength(3));

    expect(store.store()?.aisles).toEqual(saved.aisles);
    releaseSecond({ body: saved });
    await reading;
  });

  it('should still tell of a completion after its own one was refused', async () => {
    await ready();
    api.on(FINISH, { status: 409, body: { code: 'conflict' } });
    await store.finish('l1', []);
    api.on(LIST, { body: list(0, [], { id: 'l2' }) });

    await store.load();

    expect(store.notice()).toBe('finished');
  });

  it('should forget a lost addition that the session outlived', async () => {
    await ready();
    const release = api.hold(ADD);
    const adding = store.add(REQUEST);
    status.set('signed-out');
    TestBed.tick();
    release('offline');
    await adding;
    status.set('ready');
    TestBed.tick();
    await vi.waitFor(() => expect(store.list()).toBeDefined());
    api.on(ADD, 'offline');

    await store.add(REQUEST);

    const [first, second] = sent();
    expect(second).not.toBe(first);
  });

  it.each([
    ['the next list is there', [list(0, [], { id: 'l2' })]],
    [
      'it was taken and the list finished',
      [list(4, [item('i3', { takenAt: '2026-12-22T09:00:00Z' })]), list(0, [], { id: 'l2' })],
    ],
    ['it came and was removed', [list(4, [item('i3', { quantity: 2 })]), list(5, [])]],
  ])('should forget a lost addition once %s', async (_case, lists) => {
    await ready();
    api.on(ADD, 'offline');
    await store.add(REQUEST);
    for (const next of lists) {
      api.on(LIST, { body: next });
      await store.load();
    }

    await store.add(REQUEST);

    const [first, second] = sent();
    expect(second).not.toBe(first);
  });

  it('should keep the id while the applied lists show the same line', async () => {
    await ready();
    api.on(ADD, 'offline');
    await store.add(REQUEST);
    api.on(LIST, { body: list(4, [item('i1')]) });
    await store.load();

    await store.add(REQUEST);

    const [first, second] = sent();
    expect(second).toBe(first);
  });

  it('should tell of a completion that follows a write answered after its own lost one', async () => {
    await ready();
    api.on(FINISH, 'offline');
    await store.finish('l1', []);
    api.on('PUT /api/list/items/i1/taken', { body: { listId: 'l1', revision: 4, item: item('i1') } });
    await store.take('i1', true);
    api.on(LIST, { body: list(0, [], { id: 'l2' }) });

    await store.load();

    expect(store.notice()).toBe('finished');
  });

  it('should not call an item gone when the whole list was replaced by its own completion', async () => {
    await ready();
    api.on(FINISH, 'offline');
    await store.finish('l1', []);
    api.on('PUT /api/list/items/i1/taken', { status: 404, body: { code: 'item-not-found' } });
    api.on(LIST, { body: list(0, [], { id: 'l2' }) });

    await store.take('i1', true);

    expect(store.list()?.id).toBe('l2');
    expect(store.notice()).toBeUndefined();
  });
});
