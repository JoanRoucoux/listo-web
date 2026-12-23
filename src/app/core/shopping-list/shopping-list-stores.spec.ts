import { vi } from 'vitest';

import { ALEX, listItem, shoppingList, storeOverview, takenBy } from '@shared/testing/list-fixtures';

import { STORE_KEY } from './current-store';
import {
  A,
  ADD_A,
  B,
  BREAD,
  GONE,
  LIST_A,
  LIST_B,
  MILK,
  STORES,
  TAKE,
  TAKE_BREAD,
  type TwoStores,
  endTwoStores,
  listA,
  twoStores,
} from './two-stores-harness';

describe('ShoppingListStore with several stores', () => {
  let api: TwoStores['api'];
  let store: TwoStores['store'];
  let names: TwoStores['names'];
  let count: TwoStores['count'];
  let settled: TwoStores['settled'];
  let later: TwoStores['later'];
  let shows: TwoStores['shows'];
  let hear: TwoStores['hear'];
  let start: TwoStores['start'];
  let ready: TwoStores['ready'];

  beforeEach(() => {
    ({ api, store, names, count, settled, later, shows, hear, start, ready } = twoStores());
  });

  afterEach(endTwoStores);

  it('should show the oldest store until one is chosen', async () => {
    await ready();

    expect(store().storeId()).toBe('a');
    expect(store().store()?.name).toBe('Lidl');
    expect(localStorage.getItem(STORE_KEY)).toBeNull();
  });

  it('should show the store chosen last on this device', async () => {
    localStorage.setItem(STORE_KEY, 'b');

    start();

    await shows('Pain');
    expect(count(LIST_A)).toBe(0);
  });

  it('should fall back without a word when the chosen store is gone before it was shown', async () => {
    localStorage.setItem(STORE_KEY, 'gone');
    api.on('GET /api/list?storeId=gone', GONE);

    start();

    await shows('Lait');
    expect(store().notice()).toBeUndefined();
    expect(store().failure()).toBe(false);
    expect(localStorage.getItem(STORE_KEY)).toBeNull();
  });

  it('should show the known list of a store at once when switching, then read it again', async () => {
    await ready();
    store().select('b');
    await shows('Pain');
    api.on(LIST_A, listA(2, [MILK, BREAD]));

    store().select('a');

    expect(names()).toEqual(['Lait']);
    await shows('Lait', 'Pain');
    expect(localStorage.getItem(STORE_KEY)).toBe('a');
  });

  it('should land a write queued for a store there, and never show it on another', async () => {
    await ready();
    const release = api.hold(ADD_A);
    store().add({ articleId: 'a-eggs', quantity: 1 });
    store().take('milk', true);
    api.on(TAKE, { body: { listId: 'la', revision: 3, item: { ...MILK, ...takenBy(ALEX) } } });

    store().select('b');
    release({ body: { listId: 'la', revision: 2, item: listItem('eggs', { name: 'Œufs' }) } });
    await settled();
    await shows('Pain');
    const reads = count(LIST_A) + count(LIST_B);
    await later();

    expect(count(LIST_A) + count(LIST_B)).toBe(reads);
    expect(store().trolley()).toEqual([]);
    api.on(LIST_A, 'offline');
    store().select('a');
    expect(names()).toContain('Œufs');
    expect(
      store()
        .trolley()
        .map(({ name }) => name),
    ).toEqual(['Lait']);
  });

  it('should drop without a word what waits for a store that is gone, and go on', async () => {
    await ready();
    api.on(TAKE, { status: 404, body: { code: 'item-not-found' } });
    api.on(TAKE_BREAD, { body: { listId: 'lb', revision: 2, item: { ...BREAD, ...takenBy(ALEX) } } });
    store().take('milk', true);
    api.on(LIST_A, GONE);
    store().select('b');
    await shows('Pain');
    store().take('bread', true);

    await settled();

    expect(api.routes()).toContain(TAKE_BREAD);
    expect(store().notice()).toBeUndefined();
  });

  it.each([
    ['not saved, when it is another one', true, 'failed'],
    ['removed, when it is on screen', false, 'closed'],
  ])('should drop an addition to a store that is gone and say it was %s', async (_case, switched, notice) => {
    await ready();
    const release = api.hold(ADD_A);
    store().add({ articleId: 'a-eggs', quantity: 1 });
    api.on(STORES, { body: [B] });
    if (switched) {
      api.on(STORES, { body: [A, B] }, { body: [B] });
      store().select('b');
    }

    release(GONE);

    await settled();
    await shows('Pain');
    await later();
    expect(store().notice()).toBe(notice);
  });

  it('should say so when the store on screen was removed on another phone', async () => {
    await ready();
    store().select('b');
    await shows('Pain');
    api.on(STORES, { body: [A] });

    hear('store-changed', 'b');

    await shows('Lait');
    expect(store().storeId()).toBe('a');
    expect(store().notice()).toBe('closed');
    expect(localStorage.getItem(STORE_KEY)).toBeNull();
    store().reportGone();
    expect(store().notice()).toBe('closed');
  });

  it('should say nothing when another store is removed, and drop it', async () => {
    await ready();
    api.on(STORES, { body: [A] });

    hear('store-changed', 'b');

    await vi.waitFor(() => expect(store().stores()).toHaveLength(1));
    expect(store().notice()).toBeUndefined();
  });

  it.each([
    ['item-added', { item: listItem('eggs'), startedAt: '2026-12-23T09:00:00Z' }],
    ['list-finished', {}],
  ] as const)('should only read the counts again on %s in another store', async (type, extra) => {
    await ready();
    const reads = count(LIST_A);
    api.on(STORES, { body: [A, { ...B, left: 7 }] });

    hear(type, 'b', extra);

    await vi.waitFor(() => expect(store().stores()).toContainEqual({ ...B, left: 7 }));
    expect(count(LIST_A)).toBe(reads);
    expect(count(LIST_B)).toBe(0);
    expect(names()).toEqual(['Lait']);
    expect(store().news()).toBeUndefined();
  });

  it('should settle an addition of another store from its event', async () => {
    await ready();
    api.on(ADD_A, 'offline');
    store().add({ articleId: 'a-eggs', quantity: 1 });
    await vi.waitFor(() => expect(store().offline()).toBe(true));
    const { mutationId } = api.calls.find(({ route }) => route === ADD_A)!.body as { mutationId: string };
    store().select('b');

    hear('item-added', 'a', { item: listItem('eggs'), mutationId, author: ALEX });

    await settled();
    await shows('Pain');
  });

  it('should read the list of a new order of the aisles of the store', async () => {
    await ready();
    const lists = count(LIST_A);
    const stores = count(STORES);

    hear('store-changed', 'a');

    await vi.waitFor(() => expect(count(LIST_A)).toBe(lists + 1));
    expect(count(STORES)).toBe(stores + 1);
  });

  it('should tell of nothing when the counts do not come', async () => {
    await ready();
    api.on(STORES, 'offline');

    await expect(store().refreshStores()).resolves.toBe(false);

    expect(store().stores()).toHaveLength(2);
  });

  it('should read again after a read that a change made useless', async () => {
    await ready();
    const release = api.hold(STORES);
    const older = store().refreshStores();
    store().storeChanged({ id: 'a', name: 'Carrefour', aisles: ['fresh'] });
    api.on(STORES, {
      body: [
        { ...A, name: 'Carrefour' },
        { ...B, left: 9 },
      ],
    });

    release({ body: [A, B] });
    await older;

    await vi.waitFor(() => expect(store().stores()).toContainEqual({ ...B, left: 9 }));
    expect(store().stores()[0]).toMatchObject({ name: 'Carrefour' });
  });

  it('should finish the list of the store it was asked for, even after a switch', async () => {
    await ready();
    api.on('POST /api/list/completion', { body: shoppingList([], { id: 'la2', revision: 0 }) });

    const finishing = store().finish('la', []);
    store().select('b');

    await expect(finishing).resolves.toMatchObject({ id: 'la2' });
    await shows('Pain');
    expect(store().notice()).toBeUndefined();
  });

  it('should keep a new store and make it the current one', async () => {
    await ready();
    api.on('GET /api/list?storeId=c', listA(0, [], 'lc'));
    api.on(STORES, { body: [A, B, storeOverview('c', 'Monoprix')] });

    store().storeCreated({ id: 'c', name: 'Monoprix', aisles: ['fresh'] });

    expect(store().store()?.name).toBe('Monoprix');
    await shows();
  });

  it('should forget a store removed here, with what waited for it and without a word', async () => {
    await ready();
    api.on(TAKE, 'offline');
    store().take('milk', true);
    await vi.waitFor(() => expect(store().offline()).toBe(true));
    api.on(STORES, { body: [B] });

    store().removingStore('a', true);
    store().storeRemoved('a');

    await shows('Pain');
    expect(store().pending()).toBe(0);
    expect(store().notice()).toBeUndefined();
  });

  it('should tell again of a removal by another phone after its own one failed', async () => {
    await ready();
    api.on(STORES, { body: [B] });
    store().removingStore('a', true);
    store().removingStore('a', false);

    await store().refreshStores();

    expect(store().notice()).toBe('closed');
  });

  it('should forget the choice of a store removed here', async () => {
    await ready();
    store().select('b');
    await shows('Pain');
    api.on(STORES, { body: [A] });

    store().storeRemoved('b');

    expect(localStorage.getItem(STORE_KEY)).toBeNull();
    await shows('Lait');
  });

  it('should rename one store and leave the others', async () => {
    await ready();
    api.on(STORES, { body: [{ ...A, name: 'Carrefour' }, B] });

    store().storeChanged({ id: 'a', name: 'Carrefour', aisles: ['fresh'] });

    expect(
      store()
        .stores()
        .map(({ name }) => name),
    ).toEqual(['Carrefour', 'Marché']);
  });
});
