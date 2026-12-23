import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { ALEX, listItem, takenBy } from '@shared/testing/list-fixtures';

import { STORE_KEY } from './current-store';
import { ServerLists } from './server-lists';
import {
  A,
  ADD_A,
  B,
  BREAD,
  GONE,
  LIST_A,
  MILK,
  STORES,
  TAKE,
  TAKE_BREAD,
  type TwoStores,
  endTwoStores,
  listA,
  twoStores,
} from './two-stores-harness';

const added = { body: { listId: 'la', revision: 2, item: listItem('eggs', { name: 'Œufs' }) } };
const NOT_FOUND = { status: 404, body: { code: 'item-not-found' } };
const BROKEN = { status: 500 };

describe('ShoppingListStore with several stores, edges', () => {
  let api: TwoStores['api'];
  let store: TwoStores['store'];
  let count: TwoStores['count'];
  let settled: TwoStores['settled'];
  let later: TwoStores['later'];
  let shows: TwoStores['shows'];
  let hear: TwoStores['hear'];
  let start: TwoStores['start'];
  let ready: TwoStores['ready'];

  beforeEach(() => {
    ({ api, store, count, settled, later, shows, hear, start, ready } = twoStores());
  });

  afterEach(endTwoStores);

  it('should not give a gone store an addition made before the stores are known', async () => {
    localStorage.setItem(STORE_KEY, 'gone');
    api.on('GET /api/list?storeId=gone', GONE);
    api.on(ADD_A, added);
    const release = api.hold(STORES);
    start();

    store().add({ articleId: 'a-eggs', quantity: 1 });
    release({ body: [A, B] });

    await settled();
    expect(api.routes()).toContain(ADD_A);
    expect(api.routes()).not.toContain('POST /api/list/items?storeId=gone');
    expect(store().notice()).toBeUndefined();
  });

  it.each([
    ['a tick on a removed article', NOT_FOUND],
    ['a tick answered without its article', { body: { listId: 'la', revision: 2 } }],
  ])('should not speak of %s of another store', async (_case, reply) => {
    await ready();
    const release = api.hold(TAKE);
    store().take('milk', true);
    api.on(LIST_A, listA(2, []));
    store().select('b');

    release(reply);

    await settled();
    await shows('Pain');
    await later();
    expect(store().notice()).toBeUndefined();
  });

  it('should not speak of an addition without its article to another store', async () => {
    await ready();
    const release = api.hold(ADD_A);
    store().add({ articleId: 'a-eggs', quantity: 1 }, listItem('eggs', { name: 'Œufs' }) as never);
    store().change(store().list()!.items.at(-1)!.id, 3);
    store().select('b');

    release({ body: { listId: 'la', revision: 2 } });

    await settled();
    expect(store().notice()).toBeUndefined();
  });

  it('should count again from nothing the failures of the write after a removed store', async () => {
    await ready();
    api.on(TAKE, BROKEN);
    api.on(TAKE_BREAD, BROKEN, {
      body: { listId: 'lb', revision: 2, item: { ...listItem('bread'), ...takenBy(ALEX) } },
    });
    store().take('milk', true);
    await vi.waitFor(() => expect(count(TAKE)).toBe(1));
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(count(TAKE)).toBe(2));
    await later();
    store().select('b');
    store().take('bread', true);
    api.on(STORES, { body: [B] });

    store().storeRemoved('a');
    await vi.waitFor(() => expect(count(TAKE_BREAD)).toBe(1));
    await later();
    window.dispatchEvent(new Event('online'));

    await vi.waitFor(() => expect(count(TAKE_BREAD)).toBe(2));
    await settled();
    await shows('Pain');
    expect(store().notice()).toBeUndefined();
  });

  it('should keep one read of the stores running and one waiting, whatever is heard', async () => {
    await ready();
    const reads = count(STORES);
    const release = api.hold(STORES);

    for (let event = 0; event < 20; event += 1) {
      hear('item-added', 'b', { item: listItem('eggs') });
    }
    await later();
    expect(count(STORES)).toBe(reads + 1);
    api.on(STORES, { body: [A, { ...B, left: 9 }] });
    release({ body: [A, B] });

    await vi.waitFor(() => expect(store().stores()).toContainEqual({ ...B, left: 9 }));
    await later();
    expect(count(STORES)).toBe(reads + 2);
  });

  it('should read the stores again after a read that failed', async () => {
    await ready();
    const release = api.hold(STORES);
    const first = store().refreshStores();
    const second = store().refreshStores();
    api.on(STORES, { body: [A] });

    release('offline');

    await expect(first).resolves.toBe(false);
    await expect(second).resolves.toBe(true);
    expect(store().stores()).toHaveLength(1);
  });

  it('should forget the news when the store on screen changes', async () => {
    await ready();
    const news = { item: MILK, startedAt: '2026-12-23T09:00:00Z', listId: 'la' };
    hear('item-added', 'a', news);
    expect(store().news()).toBeDefined();

    store().select('b');
    expect(store().news()).toBeUndefined();
    store().select('a');
    expect(store().news()).toBeUndefined();
    await shows('Lait');
    hear('item-added', 'a', news);
    expect(store().news()).toBeDefined();
    api.on(STORES, { body: [B] });
    hear('store-changed', 'a');

    await shows('Pain');
    expect(store().news()).toBeUndefined();
  });

  it('should say that a list was finished elsewhere only for the store on screen', async () => {
    await ready();
    const lists = TestBed.inject(ServerLists);
    const list = (id: string): never => ({ id, revision: 1, first: false, items: [] }) as never;

    lists.of('b').adopt(list('lb1'));
    lists.of('b').adopt(list('lb2'));

    expect(store().notice()).toBeUndefined();
  });

  it('should send nothing more about the lines of a store that is gone', async () => {
    await ready();
    const release = api.hold(ADD_A);
    const eggs = listItem('eggs', { name: 'Œufs' }) as never;
    store().add({ articleId: 'a-eggs', quantity: 1 }, eggs);
    store().change(store().list()!.items.at(-1)!.id, 3);
    store().add({ articleId: 'a-eggs', quantity: 2 }, eggs);
    api.on(ADD_A, GONE);
    api.on(STORES, { body: [B] });

    release(GONE);

    await settled();
    expect(api.routes().filter((route) => route.startsWith('PATCH'))).toEqual([]);
  });

  it('should show the list of a known store before the stores answer', async () => {
    await ready();
    const release = api.hold(STORES);
    api.on(LIST_A, listA(2, [BREAD]));

    const read = store().load();

    await shows('Pain');
    await read;
    release({ body: [A, B] });
  });

  it('should read the other store once the stores say the one shown is gone', async () => {
    await ready();
    const release = api.hold(STORES);
    void store().load();
    await later();
    api.on(STORES, { body: [B] });

    release({ body: [B] });

    await shows('Pain');
    expect(store().notice()).toBe('closed');
  });

  it('should wait for the stores when the list of a known store is refused', async () => {
    await ready();
    api.on(LIST_A, GONE);
    api.on(STORES, { body: [B] });

    await store().load();

    await shows('Pain');
  });
});
