import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import type { Article } from '@core/api-client/listoAPI.schemas';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { SessionStore } from '@core/session/session-store';

import { article, listApi, sessionStub } from '@shared/testing/list-fixtures';

import { ShoppingListStore } from './shopping-list-store';

const ADD = 'POST /api/list/items?storeId=s1';
const CREAM = article('cream', 'Crème entière') as Article;

describe('ShoppingListStore and the catalogue', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('should keep a waiting addition on screen when its article is corrected, then removed', async () => {
    const api = listApi([]);
    api.on('GET /api/articles', { body: [CREAM] });
    api.hold(ADD);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), { provide: SessionStore, useValue: sessionStub() }],
    });
    const store = TestBed.inject(ShoppingListStore);
    const catalogue = TestBed.inject(CatalogueStore);
    TestBed.tick();
    await vi.waitFor(() => expect(catalogue.loaded()).toBe(true));
    await vi.waitFor(() => expect(store.list()).toBeDefined());
    const names = (): string[] => store.list()!.items.map(({ name }) => name);

    store.add({ articleId: 'cream', quantity: 1 });
    catalogue.put({ ...CREAM, name: 'Crème liquide' });
    expect(names()).toEqual(['Crème liquide']);

    catalogue.forget('cream');

    expect(names()).toEqual(['Crème liquide']);
  });

  it('should keep a waiting addition on screen when another member removed its article', async () => {
    const api = listApi([]);
    api.on('GET /api/articles', { body: [CREAM] }, { body: [] });
    api.hold(ADD);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), { provide: SessionStore, useValue: sessionStub() }],
    });
    const store = TestBed.inject(ShoppingListStore);
    const catalogue = TestBed.inject(CatalogueStore);
    TestBed.tick();
    await vi.waitFor(() => expect(catalogue.loaded()).toBe(true));
    await vi.waitFor(() => expect(store.list()).toBeDefined());

    store.add({ articleId: 'cream', quantity: 1 });
    catalogue.reload();
    TestBed.tick();
    await vi.waitFor(() => expect(catalogue.articles()).toEqual([]));

    expect(store.list()!.items.map(({ name }) => name)).toEqual(['Crème entière']);
  });
});
