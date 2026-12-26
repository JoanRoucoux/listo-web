import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import type { ListItem, ShoppingList, Store } from '@core/api-client/listoAPI.schemas';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { type SessionStatus, SessionStore } from '@core/session/session-store';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';

import { ShoppingListStore } from './shopping-list-store';

const LIST = 'GET /api/list?storeId=s1';
const STORE = 'GET /api/stores';
const ADD = 'POST /api/list/items?storeId=s1';
const CHANGE = 'PATCH /api/list/items/i1';
const REMOVE = 'DELETE /api/list/items/i1';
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

describe('ShoppingListStore', () => {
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
    api.on(STORE, { body: [SHOP] });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), { provide: SessionStore, useValue: { status, member: signal(ME) } }],
    });
  });

  const settled = async (): Promise<void> => vi.waitFor(() => expect(store.pending()).toBe(0));

  afterEach(() => vi.unstubAllGlobals());

  it('should sort the items by the aisles of the store, unticked ones after', async () => {
    api.on(LIST, {
      body: list(1, [
        item('soap', { aisle: 'cleaning' }),
        item('milk'),
        item('apple', { aisle: 'fruits-vegetables' }),
        item('rice', { aisle: 'grocery' }),
      ]),
    });
    await ready();

    expect(store.sections().map(({ aisle }) => aisle)).toEqual(['grocery', 'fresh', 'fruits-vegetables', 'cleaning']);
    expect(store.left()).toBe(4);
    expect(store.total()).toBe(4);
  });

  it('should put the taken items in the trolley, latest first', async () => {
    api.on(LIST, {
      body: list(1, [
        item('i1', { takenBy: ME, takenAt: '2026-12-22T09:00:00Z' }),
        item('i2', { takenBy: ME, takenAt: '2026-12-22T09:05:00Z' }),
        item('i3'),
      ]),
    });
    await ready();

    expect(store.trolley().map(({ id }) => id)).toEqual(['i2', 'i1']);
    expect(store.left()).toBe(1);
    expect(store.total()).toBe(3);
  });

  it('should have nothing to show before the first answer', () => {
    store = TestBed.inject(ShoppingListStore);

    expect(store.sections()).toEqual([]);
    expect(store.trolley()).toEqual([]);
    expect(store.total()).toBe(0);
  });

  it.each([
    ['added again later', item('i1', { addedAt: '2026-12-22T10:00:00Z' }), ['i3', 'i1']],
    ['added at the same time, by id', item('i2'), ['i1', 'i2', 'i3']],
  ])('should keep the order of the API for a line %s', async (_case, line, expected) => {
    api.on(LIST, { body: list(3, [item('i1'), item('i3', { addedAt: '2026-12-22T09:00:00.500Z' })]) });
    await ready();
    api.on(ADD, { body: { listId: 'l1', revision: 4, item: line } });

    store.add({ articleId: line.articleId, quantity: 1 });
    await settled();

    expect(store.list()!.items.map(({ name }) => name)).toEqual(expected);
  });

  it('should read the list again when a repeated addition finds its line gone', async () => {
    await ready();
    api.on(ADD, { body: { listId: 'l1', revision: 5 } });

    store.add({ articleId: 'a-i1', quantity: 1 });
    await settled();

    expect(reads()).toBe(2);
  });

  it('should show a write at once, then apply the next revision without reading the list again', async () => {
    await ready();
    const taken = item('i1', { takenBy: ME, takenAt: '2026-12-22T09:00:00Z' });
    api.on(TAKE, { body: { listId: 'l1', revision: 4, startedAt: '2026-12-22T09:00:00Z', item: taken } });

    store.take('i1', true);

    expect(store.trolley()).toHaveLength(1);
    expect(store.left()).toBe(1);
    expect(store.pending()).toBe(1);
    await settled();
    expect(store.list()).toMatchObject({ revision: 4, startedAt: '2026-12-22T09:00:00Z' });
    expect(names()).toEqual(['i1', 'i2']);
    expect(reads()).toBe(1);
    expect(api.calls.find(({ route }) => route === TAKE)?.body).toEqual({ taken: true });
  });

  it.each([2, 3])('should ignore revision %i when it has revision 3', async (revision) => {
    await ready();
    api.on(TAKE, { body: { listId: 'l1', revision, item: item('i1', { quantity: 9 }) } });

    store.take('i1', true);
    await settled();

    expect(store.list()?.items[0]?.quantity).toBe(1);
    expect(store.list()?.revision).toBe(3);
  });

  it('should read the list again after a gap', async () => {
    await ready();
    api.on(LIST, { body: list(6, [item('i9')]) });
    api.on(CHANGE, { body: { listId: 'l1', revision: 6, item: item('i1', { quantity: 2 }) } });

    store.change('i1', 2);
    await settled();

    expect(names()).toEqual(['i9']);
    expect(store.notice()).toBeUndefined();
  });

  it('should read the list again when an answer lacks its item', async () => {
    await ready();
    api.on(LIST, { body: list(4, [item('i9')]) });
    api.on(CHANGE, { body: { listId: 'l1', revision: 4 } });

    store.change('i1', 2);
    await settled();

    expect(names()).toEqual(['i9']);
  });

  it('should read the list again and say so when the answer is about another list', async () => {
    await ready();
    api.on(LIST, { body: list(0, [], { id: 'l2' }) });
    api.on(REMOVE, { body: { listId: 'l2', revision: 0 } });

    store.remove('i1');
    await settled();

    expect(store.list()?.id).toBe('l2');
    expect(store.notice()).toBe('finished');
    store.dismissNotice();
    expect(store.notice()).toBeUndefined();
  });

  it('should drop the removed item', async () => {
    await ready();
    api.on(REMOVE, { body: { listId: 'l1', revision: 4 } });

    store.remove('i1');
    await settled();

    expect(names()).toEqual(['i2']);
  });

  it('should show an added item at once and send one mutation id', async () => {
    api.on('GET /api/articles', {
      body: [{ id: 'a-i3', name: 'i3', aisle: 'fresh', unit: 'piece', usualQuantity: 1, uses: 0 }],
    });
    await ready();
    api.on(ADD, { body: { listId: 'l1', revision: 4, item: item('i3') } });
    await vi.waitFor(() => expect(TestBed.inject(CatalogueStore).loaded()).toBe(true));

    store.add({ articleId: 'a-i3', quantity: 2 });

    const [first, second, added] = names();
    expect([first, second]).toEqual(['i1', 'i2']);
    await settled();
    expect(names()).toEqual(['i1', 'i2', added]);
    expect(api.calls.at(-1)?.body).toEqual({ articleId: 'a-i3', quantity: 2, mutationId: expect.any(String) });
  });

  it('should ignore a late copy of a list already archived', async () => {
    await ready();
    api.on(FINISH, { body: list(0, [item('i2')], { id: 'l2' }) });

    await expect(store.finish('l1', ['i1'])).resolves.toMatchObject({ id: 'l2' });
    comeBack();
    await vi.waitFor(() => expect(reads()).toBe(2));
    await new Promise((resolve) => setTimeout(resolve));

    expect(store.list()?.id).toBe('l2');
    expect(store.notice()).toBeUndefined();
    expect(api.calls.find(({ route }) => route === FINISH)?.body).toEqual({ listId: 'l1', forgottenItemIds: ['i1'] });
  });

  it('should not blame someone else when its own completion shows up in a reload first', async () => {
    await ready();
    const release = api.hold(FINISH);
    api.on(LIST, { body: list(0, [], { id: 'l2' }) });
    const finishing = store.finish('l1', []);

    comeBack();
    await vi.waitFor(() => expect(store.list()?.id).toBe('l2'));
    release({ body: list(0, [], { id: 'l2' }) });
    await finishing;

    expect(store.notice()).toBeUndefined();
  });

  it('should keep the list when a completion fails', async () => {
    await ready();
    api.on(FINISH, 'offline');

    await expect(store.finish('l1', [])).resolves.toBeUndefined();
    expect(store.list()?.id).toBe('l1');
  });

  it('should keep a write on screen while there is no network', async () => {
    await ready();
    api.on(TAKE, 'offline');

    store.take('i1', true);

    await vi.waitFor(() => expect(store.offline()).toBe(true));
    expect(store.pending()).toBe(1);
    expect(store.trolley()).toHaveLength(1);
  });

  it('should not wait for a read held back by writes without network', async () => {
    await ready();
    api.on(TAKE, 'offline');
    store.take('i1', true);
    await vi.waitFor(() => expect(store.offline()).toBe(true));

    await expect(store.readAgain()).resolves.toBeUndefined();
  });

  it('should say that a change was refused and take it back', async () => {
    await ready();
    api.on(CHANGE, { status: 400 });

    store.change('i1', 2);
    await settled();

    expect(store.list()?.items[0]?.quantity).toBe(1);
    expect(store.notice()).toBe('failed');
  });

  it('should read the list again and say that the item is gone', async () => {
    await ready();
    api.on(LIST, { body: list(4, [item('i2')]) });
    api.on(CHANGE, { status: 404, body: { code: 'item-not-found' } });

    store.change('i1', 2);
    await settled();

    expect(names()).toEqual(['i2']);
    expect(store.notice()).toBe('gone');
  });

  it('should say that the list was finished rather than the item gone', async () => {
    await ready();
    api.on(LIST, { body: list(0, [], { id: 'l2' }) });
    api.on(TAKE, { status: 404, body: { code: 'item-not-found' } });

    store.take('i1', true);
    await settled();

    expect(store.notice()).toBe('finished');
  });
});
