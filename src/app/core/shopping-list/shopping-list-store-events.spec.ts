import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import type { ListEvent, ListItem, ShoppingList } from '@core/api-client/listoAPI.schemas';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { SessionStore } from '@core/session/session-store';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { type FakeStreams, fakeEventSource } from '@shared/testing/fake-events';

import { ShoppingListStore } from './shopping-list-store';

const LIST = 'GET /api/list?storeId=s1';
const ADD = 'POST /api/list/items?storeId=s1';
const TAKE = 'PUT /api/list/items/i1/taken';

const ME = { id: 'm1', firstName: 'Alex' };
const SAM = { id: 'm2', firstName: 'Sam' };
const AT = '2026-12-22T09:00:00Z';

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

const event = (type: ListEvent['type'], revision: number, overrides: Partial<ListEvent> = {}): ListEvent => ({
  type,
  storeId: 's1',
  listId: 'l1',
  revision,
  author: SAM,
  ...overrides,
});

describe('ShoppingListStore and the stream', () => {
  let api: FakeApi;
  let streams: FakeStreams;
  let store: ShoppingListStore;

  const names = (): string[] => store.list()!.items.map(({ name }) => name);
  const reads = (): number => api.routes().filter((route) => route === LIST).length;
  const later = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));
  const hear = (heard: ListEvent): void => streams.last().send(heard);

  beforeEach(async () => {
    api = fakeApi();
    api.on(LIST, { body: list(3, [item('i1')]) });
    api.on('GET /api/stores', { body: [{ id: 's1', name: 'Lidl', aisles: ['fresh'] }] });
    api.on('GET /api/articles', {
      body: [{ id: 'a-i3', name: 'i3', aisle: 'fresh', unit: 'piece', usualQuantity: 1, uses: 0 }],
    });
    streams = fakeEventSource();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: SessionStore, useValue: { status: signal('ready'), member: signal(ME) } },
      ],
    });
    store = TestBed.inject(ShoppingListStore);
    TestBed.tick();
    await vi.waitFor(() => expect(store.list()).toBeDefined());
    await vi.waitFor(() => expect(TestBed.inject(CatalogueStore).loaded()).toBe(true));
    await later();
    api.calls.length = 0;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it.each([
    ['an addition', event('item-added', 4, { item: item('i2') }), ['i1', 'i2']],
    ['a change', event('item-changed', 4, { item: item('i1', { name: 'changed' }) }), ['changed']],
    ['a removal', event('item-removed', 4, { itemId: 'i1' }), []],
  ])('should apply %s without reading the list', async (_case, heard, expected) => {
    hear(heard);
    await later();

    expect(names()).toEqual(expected);
    expect(reads()).toBe(0);
  });

  it('should move a line that someone else takes to the trolley', () => {
    hear(event('item-taken', 4, { startedAt: AT, item: item('i1', { takenBy: SAM, takenAt: AT }) }));

    expect(store.trolley()).toHaveLength(1);
    expect(store.list()?.startedAt).toBe(AT);
  });

  it.each([
    ['a gap', event('item-added', 6, { item: item('i2') })],
    ['another list', event('item-added', 1, { listId: 'l2', item: item('i2') })],
    ['a finished list', event('list-finished', 4)],
    ['a new order of the aisles', event('store-changed', 4)],
  ])('should read the list again on %s', async (_case, heard) => {
    hear(heard);

    await vi.waitFor(() => expect(reads()).toBe(1));
  });

  it.each([1, 3, 4])('should read the list on the end of this one, whatever revision %i says', async (revision) => {
    hear(event('list-finished', revision));

    await vi.waitFor(() => expect(reads()).toBe(1));
  });

  it('should not read again for the end of a list already replaced', async () => {
    api.on(LIST, { body: list(0, [], { id: 'l2' }) });
    hear(event('list-finished', 4));
    await vi.waitFor(() => expect(store.list()?.id).toBe('l2'));
    api.calls.length = 0;

    hear(event('list-finished', 4));
    await later();

    expect(reads()).toBe(0);
  });

  it.each<[string, ListEvent]>([
    ['recipes that changed', { type: 'recipes-changed', author: SAM }],
    ['a type it does not know that names no store', { type: 'menu-changed' as ListEvent['type'], author: SAM }],
  ])('should change and read nothing on %s', async (_case, heard) => {
    hear(heard);
    await later();

    expect(api.routes()).toEqual([]);
    expect(names()).toEqual(['i1']);
  });

  it('should read the list again on a type it does not know that names no revision', async () => {
    hear({ type: 'menu-changed' as ListEvent['type'], storeId: 's1', author: SAM });

    await vi.waitFor(() => expect(reads()).toBe(1));
  });

  it('should read the stores on such a type about another store', async () => {
    hear({ type: 'menu-changed' as ListEvent['type'], storeId: 's2', author: SAM });

    await vi.waitFor(() => expect(api.routes()).toEqual(['GET /api/stores']));
  });

  it('should read the list again on an end that names no list', async () => {
    hear({ type: 'list-finished', storeId: 's1', author: SAM });

    await vi.waitFor(() => expect(reads()).toBe(1));
  });

  it.each([
    ['the next revision', event('list-changed', 4)],
    ['a later revision', event('list-changed', 9)],
    ['another list', event('list-changed', 1, { listId: 'l2' })],
  ])('should read the list again when several lines changed at %s', async (_case, heard) => {
    hear(heard);

    await vi.waitFor(() => expect(reads()).toBe(1));
    await later();
    expect(reads()).toBe(1);
  });

  it.each([2, 3])('should not read for several lines changed at revision %i, already known', async (revision) => {
    hear(event('list-changed', revision));
    await later();

    expect(api.routes()).toEqual([]);
  });

  it('should count the stores again when several lines of another one changed', async () => {
    hear(event('list-changed', 4, { storeId: 's2', listId: 'l9' }));

    await vi.waitFor(() => expect(api.routes()).toEqual(['GET /api/stores']));
  });

  it('should ignore an older event', async () => {
    hear(event('item-removed', 2, { itemId: 'i1' }));
    await later();

    expect(names()).toEqual(['i1']);
    expect(reads()).toBe(0);
  });

  it('should read the list and send what waits when the stream opens', async () => {
    api.on(TAKE, 'offline', { body: { listId: 'l1', revision: 4, item: item('i1') } });
    store.take('i1', true);
    await vi.waitFor(() => expect(store.offline()).toBe(true));

    streams.last().open();

    await vi.waitFor(() => expect(store.pending()).toBe(0));
    const written = (): string[] => api.routes().filter((route) => route !== 'GET /api/articles');
    await vi.waitFor(() => expect(written().at(-2)).toBe(LIST));
  });

  it('should read the list when the stream is refused', async () => {
    streams.last().fail(2);

    await vi.waitFor(() => expect(reads()).toBe(1));
  });

  it.each([
    ['before', true],
    ['after', false],
  ])('should never show twice an addition whose event comes %s its answer', async (_case, eventFirst) => {
    const release = api.hold(ADD);
    const line = item('i3', { quantity: 2 });
    const answer = { body: { listId: 'l1', revision: 4, item: line } };
    const seen: string[] = [];
    const look = (): void =>
      void seen.push(
        store
          .list()!
          .items.map(({ name, quantity }) => `${name}:${quantity}`)
          .join(),
      );

    store.add({ articleId: 'a-i3', quantity: 2 });
    look();
    const { mutationId } = api.calls.find(({ route }) => route === ADD)!.body as { mutationId: string };
    const heard = event('item-added', 4, { author: ME, item: line, mutationId });
    if (eventFirst) {
      hear(heard);
      look();
      release(answer);
    } else {
      release(answer);
      await vi.waitFor(() => expect(store.pending()).toBe(0));
      look();
      hear(heard);
    }
    look();
    await later();
    look();

    expect(new Set(seen)).toEqual(new Set(['i1:1,i3:2']));
    expect(store.pending()).toBe(0);
    expect(store.news()).toBeUndefined();
  });

  it('should tell what someone else takes or adds during a shop', () => {
    const line = item('i2', { name: 'Lait' });

    hear(event('item-added', 4, { startedAt: AT, item: line }));

    expect(store.news()).toEqual({ type: 'item-added', by: 'Sam', item: line });
    hear(event('item-taken', 5, { startedAt: AT, item: line }));
    expect(store.news()?.type).toBe('item-taken');
  });

  it.each([
    ['in preparation', event('item-added', 4, { item: item('i2') })],
    ['my own other phone', event('item-taken', 4, { author: ME, startedAt: AT, item: item('i1') })],
    ['a change', event('item-changed', 4, { startedAt: AT, item: item('i1') })],
    ['another list', event('item-added', 1, { listId: 'l2', startedAt: AT, item: item('i2') })],
  ])('should tell nothing of %s', (_case, heard) => {
    hear(heard);

    expect(store.news()).toBeUndefined();
  });
});
