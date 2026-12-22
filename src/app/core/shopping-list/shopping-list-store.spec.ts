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
    api.on(STORE, { body: SHOP });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), { provide: SessionStore, useValue: { status } }],
    });
  });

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

    await store.add({ articleId: line.articleId, quantity: 1 });

    expect(names()).toEqual(expected);
  });

  it('should read the list again when a repeated addition finds its line gone', async () => {
    await ready();
    api.on(ADD, { body: { listId: 'l1', revision: 4 } });

    await expect(store.add({ articleId: 'a-i1', quantity: 1 })).resolves.toEqual({ outcome: 'done', item: undefined });

    expect(reads()).toBe(2);
  });

  it('should apply the next revision without reading the list again', async () => {
    await ready();
    const taken = item('i1', { takenBy: ME, takenAt: '2026-12-22T09:00:00Z' });
    api.on(TAKE, { body: { listId: 'l1', revision: 4, startedAt: '2026-12-22T09:00:00Z', item: taken } });

    await expect(store.take('i1', true)).resolves.toBe('done');

    expect(store.list()).toMatchObject({ revision: 4, startedAt: '2026-12-22T09:00:00Z' });
    expect(names()).toEqual(['i1', 'i2']);
    expect(store.trolley()).toHaveLength(1);
    expect(reads()).toBe(1);
    expect(api.calls.find(({ route }) => route === TAKE)?.body).toEqual({ taken: true });
  });

  it.each([2, 3])('should ignore revision %i when it has revision 3', async (revision) => {
    await ready();
    api.on(TAKE, { body: { listId: 'l1', revision, item: item('i1', { quantity: 9 }) } });

    await store.take('i1', true);

    expect(store.list()?.items[0]?.quantity).toBe(1);
    expect(store.list()?.revision).toBe(3);
  });

  it('should read the list again after a gap', async () => {
    await ready();
    api.on(LIST, { body: list(6, [item('i9')]) });
    api.on(CHANGE, { body: { listId: 'l1', revision: 6, item: item('i1', { quantity: 2 }) } });

    await store.change('i1', 2);

    expect(names()).toEqual(['i9']);
    expect(store.notice()).toBeUndefined();
  });

  it('should read the list again when an answer lacks its item', async () => {
    await ready();
    api.on(LIST, { body: list(4, [item('i9')]) });
    api.on(CHANGE, { body: { listId: 'l1', revision: 4 } });

    await store.change('i1', 2);

    expect(names()).toEqual(['i9']);
  });

  it('should read the list again and say so when the answer is about another list', async () => {
    await ready();
    api.on(LIST, { body: list(0, [], { id: 'l2' }) });
    api.on(REMOVE, { body: { listId: 'l2', revision: 0 } });

    await expect(store.remove('i1')).resolves.toBe('done');

    expect(store.list()?.id).toBe('l2');
    expect(store.notice()).toBe('finished');
    store.dismissNotice();
    expect(store.notice()).toBeUndefined();
  });

  it('should drop the removed item', async () => {
    await ready();
    api.on(REMOVE, { body: { listId: 'l1', revision: 4 } });

    await store.remove('i1');

    expect(names()).toEqual(['i2']);
  });

  it('should append an added item and send one mutation id', async () => {
    await ready();
    api.on(ADD, { body: { listId: 'l1', revision: 4, item: item('i3') } });

    await expect(store.add({ articleId: 'a-i3', quantity: 2 })).resolves.toMatchObject({ outcome: 'done' });

    expect(names()).toEqual(['i1', 'i2', 'i3']);
    expect(api.calls.at(-1)?.body).toEqual({ articleId: 'a-i3', quantity: 2, mutationId: expect.any(String) });
  });

  it.each(['offline', { status: 503 }] as const)('should retry an addition with the same id after %j', async (lost) => {
    await ready();
    api.on(ADD, lost, { body: { listId: 'l1', revision: 4, item: item('i3') } });

    const first = await store.add({ articleId: 'a-i3', quantity: 2 });

    expect(first.outcome).toBe('failed');
    await expect(first.retry!()).resolves.toMatchObject({ outcome: 'done' });
    const [before, after] = api.calls.filter(({ route }) => route === ADD).map(({ body }) => body);
    expect(after).toEqual(before);
    expect(names()).toContain('i3');
  });

  it.each(['article-exists', 'article-not-found'] as const)('should say %s without offering a retry', async (code) => {
    await ready();
    api.on(ADD, { status: code === 'article-exists' ? 422 : 404, body: { code } });

    await expect(store.add({ articleId: 'a-i3', quantity: 1 })).resolves.toEqual({ outcome: code });
  });

  it('should offer no retry for a refused addition', async () => {
    await ready();
    api.on(ADD, { status: 400 });

    await expect(store.add({ articleId: 'a-i3', quantity: 1 })).resolves.toEqual({ outcome: 'failed' });
  });

  it.each([
    ['take', (): Promise<string> => store.take('i1', true), TAKE],
    ['change', (): Promise<string> => store.change('i1', 2), CHANGE],
    ['remove', (): Promise<string> => store.remove('i1'), REMOVE],
  ])('should report a %s that did not go through', async (_name, write, route) => {
    await ready();
    api.on(route, 'offline');

    await expect(write()).resolves.toBe('failed');
    expect(store.list()?.revision).toBe(3);
  });

  it('should read the list again and say that the item is gone', async () => {
    await ready();
    api.on(LIST, { body: list(4, [item('i2')]) });
    api.on(CHANGE, { status: 404, body: { code: 'item-not-found' } });

    await expect(store.change('i1', 2)).resolves.toBe('gone');

    expect(names()).toEqual(['i2']);
    expect(store.notice()).toBe('gone');
  });

  it('should say that the list was finished rather than the item gone', async () => {
    await ready();
    api.on(LIST, { body: list(0, [], { id: 'l2' }) });
    api.on(TAKE, { status: 404, body: { code: 'item-not-found' } });

    await expect(store.take('i1', true)).resolves.toBe('gone');

    expect(store.notice()).toBe('finished');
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
});
