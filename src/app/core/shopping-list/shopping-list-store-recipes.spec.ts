import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { type SessionStatus, SessionStore } from '@core/session/session-store';

import { type FakeApi } from '@shared/testing/fake-api';
import { ALEX, listApi, listItem, shoppingList, storeOverview, takenBy } from '@shared/testing/list-fixtures';

import { ShoppingListStore } from './shopping-list-store';

const LIST = 'GET /api/list?storeId=s1';
const ADDITION = 'POST /api/list/additions?storeId=s1';
const WITHDRAWAL = 'DELETE /api/list/recipes/curry?storeId=s1';

const BODY = {
  mutationId: 'm-1',
  recipes: [{ recipeId: 'curry', servings: 4 }],
  lines: [{ articleId: 'a-rice', quantity: 300, recipeId: 'curry' }],
  skipped: 1,
};

const RECIPES = [{ recipeId: 'curry', name: 'Curry', servings: 6 }];

describe('ShoppingListStore, recipes', () => {
  let api: FakeApi;
  let store: ShoppingListStore;

  const ready = async (): Promise<void> => {
    store = TestBed.inject(ShoppingListStore);
    TestBed.tick();
    await vi.waitFor(() => expect(store.list()).toBeDefined());
  };

  const quantities = (): [string, number][] => store.list()!.items.map(({ id, quantity }) => [id, quantity]);

  const sent = (route: string): unknown => api.calls.find((call) => call.route === route)!.body;

  beforeEach(() => {
    api = listApi([listItem('milk')]);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: SessionStore, useValue: { status: signal<SessionStatus>('ready'), member: signal(ALEX) } },
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('adds recipes at once and takes the list answered', async () => {
    api.on(ADDITION, { body: shoppingList([listItem('milk'), listItem('rice', { quantity: 300 })], { revision: 2 }) });
    await ready();

    await expect(store.addRecipes('s1', BODY)).resolves.toBeUndefined();

    expect(sent(ADDITION)).toEqual(BODY);
    expect(quantities()).toEqual([
      ['milk', 1],
      ['rice', 300],
    ]);
  });

  it('waits for what is still to be sent before adding', async () => {
    const answer = api.hold('POST /api/list/items?storeId=s1');
    api.on(ADDITION, { body: shoppingList([listItem('milk')], { revision: 3 }) });
    await ready();
    store.add({ articleId: 'a-bread', quantity: 1 });

    const added = store.addRecipes('s1', BODY);
    await new Promise((resolve) => setTimeout(resolve));
    expect(api.routes()).not.toContain(ADDITION);

    answer({ body: { listId: 'l1', revision: 2, item: listItem('bread') } });
    await expect(added).resolves.toBeUndefined();
    expect(api.routes()).toContain(ADDITION);
  });

  it.each([
    [{ status: 404, body: { code: 'recipe-not-found' } }, 'gone'],
    [{ status: 404, body: { code: 'article-not-found' } }, 'article'],
    [{ status: 404, body: { code: 'store-not-found' } }, 'store'],
    [{ status: 400, body: {} }, 'refused'],
    [{ status: 503 }, 'unreachable'],
    ['offline' as const, 'unreachable'],
  ])('answers why an addition of %j failed', async (reply, failure) => {
    api.on(ADDITION, reply);
    await ready();

    await expect(store.addRecipes('s1', BODY)).resolves.toBe(failure);
  });

  it('says offline without sending when the queue cannot empty', async () => {
    api.on('POST /api/list/items?storeId=s1', 'offline');
    await ready();
    store.add({ articleId: 'a-bread', quantity: 1 });

    await expect(store.addRecipes('s1', BODY)).resolves.toBe('offline');
    expect(api.routes()).not.toContain(ADDITION);
  });

  it('says offline when the phone says so after a lost answer', async () => {
    api.on(ADDITION, 'offline');
    await ready();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    await expect(store.addRecipes('s1', BODY)).resolves.toBe('offline');
  });

  it('reads and fills the list of another store without showing it', async () => {
    api.on('GET /api/stores', { body: [storeOverview('s1', 'Lidl'), storeOverview('s2', 'Auchan')] });
    api.on('GET /api/list?storeId=s2', { body: shoppingList([listItem('milk')], { id: 'l2' }) });
    api.on('POST /api/list/additions?storeId=s2', {
      body: shoppingList([listItem('milk'), listItem('bread')], { id: 'l2', revision: 2 }),
    });
    await ready();
    expect(store.listOf('s2')).toBeUndefined();

    await expect(store.readList('s2')).resolves.toBeUndefined();
    expect(store.listOf('s2')!.items.map(({ name }) => name)).toEqual(['milk']);

    await expect(store.addRecipes('s2', BODY)).resolves.toBeUndefined();
    expect(store.listOf('s2')!.items.map(({ name }) => name)).toEqual(['milk', 'bread']);
    expect(store.storeId()).toBe('s1');
    await vi.waitFor(() => expect(api.routes().filter((route) => route === 'GET /api/stores')).toHaveLength(2));
  });

  it('says why the list of another store could not be read', async () => {
    api.on('GET /api/list?storeId=s2', { status: 503 });
    await ready();

    await expect(store.readList('s2')).resolves.toBe('unreachable');

    window.dispatchEvent(new Event('offline'));
    await expect(store.readList('s2')).resolves.toBe('offline');
  });

  it('sends nothing to a store the household does not have', async () => {
    await ready();

    await expect(store.addRecipes('gone', BODY)).resolves.toBe('store');
    expect(api.routes().filter((route) => route.includes('additions'))).toEqual([]);
  });

  it('takes a recipe back and answers how to add the same thing again', async () => {
    const before = shoppingList(
      [
        listItem('rice', { quantity: 500, recipeIds: ['curry'] }),
        listItem('coco', { quantity: 40, recipeIds: ['curry'] }),
        listItem('lime', { quantity: 2, recipeIds: ['curry'], ...takenBy(ALEX) }),
        listItem('milk', { quantity: 1 }),
      ],
      { revision: 4, recipes: RECIPES },
    );
    api.on(LIST, { body: before });
    api.on(WITHDRAWAL, {
      body: shoppingList(
        [listItem('rice', { quantity: 200 }), listItem('lime', { quantity: 2, ...takenBy(ALEX) }), listItem('milk')],
        { revision: 5 },
      ),
    });
    await ready();

    await expect(store.withdraw('curry')).resolves.toEqual({
      restore: {
        storeId: 's1',
        recipes: [{ recipeId: 'curry', servings: 6 }],
        lines: [
          { articleId: 'a-rice', quantity: 300, recipeId: 'curry' },
          { articleId: 'a-coco', quantity: 40, recipeId: 'curry' },
        ],
        skipped: 0,
      },
    });
    expect(quantities()).toEqual([
      ['rice', 200],
      ['lime', 2],
      ['milk', 1],
    ]);
  });

  it.each([
    ['nothing is left to give back', [listItem('lime', { recipeIds: ['curry'], ...takenBy(ALEX) })], RECIPES],
    ['the recipe is not on the list', [listItem('milk')], []],
  ])('offers no way back when %s', async (_case, items, recipes) => {
    api.on(LIST, { body: shoppingList(items, { recipes }) });
    api.on(WITHDRAWAL, { body: shoppingList([], { revision: 2 }) });
    await ready();

    await expect(store.withdraw('curry')).resolves.toEqual({ restore: undefined });
  });

  it('answers why a withdrawal failed', async () => {
    api.on(WITHDRAWAL, { status: 503 });
    await ready();

    await expect(store.withdraw('curry')).resolves.toEqual({ failure: 'unreachable' });
  });

  it('takes nothing back without the network', async () => {
    api.on('POST /api/list/items?storeId=s1', 'offline');
    await ready();
    store.add({ articleId: 'a-bread', quantity: 1 });

    await expect(store.withdraw('curry')).resolves.toEqual({ failure: 'offline' });
    expect(api.routes()).not.toContain(WITHDRAWAL);
  });
});
