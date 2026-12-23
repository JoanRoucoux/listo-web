import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { type SessionStatus, SessionStore } from '@core/session/session-store';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { fakeEventSource } from '@shared/testing/fake-events';

import { CatalogueStore } from './catalogue-store';

const ARTICLES = 'GET /api/articles';
const MILK = { id: 'a1', name: 'Lait', aisle: 'fresh', unit: 'volume', usualQuantity: 100, uses: 2 };
const BREAD = { id: 'a2', name: 'Pain', aisle: 'bakery', unit: 'piece', usualQuantity: 1, uses: 1 };

describe('CatalogueStore', () => {
  const status = signal<SessionStatus>('ready');
  let api: FakeApi;

  const create = (): CatalogueStore => {
    const store = TestBed.inject(CatalogueStore);
    TestBed.tick();
    return store;
  };

  beforeEach(() => {
    status.set('ready');
    api = fakeApi();
    api.on(ARTICLES, { body: [MILK] }, { body: [MILK, BREAD] });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), { provide: SessionStore, useValue: { status } }],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('should load the catalogue and search it', async () => {
    const store = create();

    expect(store.loaded()).toBe(false);
    await vi.waitFor(() => expect(store.loaded()).toBe(true));
    expect(store.articles()).toEqual([MILK]);
    expect(store.search('lai').map(({ article }) => article.id)).toEqual(['a1']);
  });

  it('should keep the catalogue while reloading it', async () => {
    const store = create();
    await vi.waitFor(() => expect(store.loaded()).toBe(true));

    store.reload();
    TestBed.tick();

    expect(store.articles()).toEqual([MILK]);
    await vi.waitFor(() => expect(store.articles()).toEqual([MILK, BREAD]));
  });

  it('should say that the catalogue did not come', async () => {
    api.on(ARTICLES, 'offline');
    const store = create();

    await vi.waitFor(() => expect(store.failed()).toBe(true));
    expect(store.articles()).toEqual([]);
  });

  it('should keep the catalogue it has when reading it again fails', async () => {
    api.on(ARTICLES, { body: [MILK] }, 'offline');
    const store = create();
    await vi.waitFor(() => expect(store.loaded()).toBe(true));

    store.reload();
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();

    expect(store.articles()).toEqual([MILK]);
    expect(store.loaded()).toBe(true);
    expect(store.failed()).toBe(false);
  });

  it('should empty itself when the session is over', async () => {
    const store = create();
    await vi.waitFor(() => expect(store.loaded()).toBe(true));

    status.set('signed-out');
    TestBed.tick();

    expect(store.articles()).toEqual([]);
    expect(store.loaded()).toBe(false);
  });

  it('should take the kept catalogue only until it has one of its own', async () => {
    const store = create();

    store.restore([BREAD as never]);
    expect(store.articles()).toEqual([BREAD]);
    await vi.waitFor(() => expect(store.articles()).toEqual([MILK]));
    store.restore([BREAD as never]);

    expect(store.articles()).toEqual([MILK]);
  });

  const reads = (): number => api.calls.filter(({ route }) => route === ARTICLES).length;
  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 5; turn += 1) {
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };

  it('should read the catalogue again, once, when the household changed it', async () => {
    const streams = fakeEventSource();
    const store = create();
    await vi.waitFor(() => expect(store.loaded()).toBe(true));

    streams.last().send({ type: 'catalogue-changed' });
    await settle();

    expect(store.articles()).toEqual([MILK, BREAD]);
    expect(reads()).toBe(2);
  });

  it('should read it again, once, when the app comes back to the stream', async () => {
    const streams = fakeEventSource();
    const store = create();
    await vi.waitFor(() => expect(store.loaded()).toBe(true));

    streams.last().open();
    await settle();

    expect(store.articles()).toEqual([MILK, BREAD]);
    expect(reads()).toBe(2);
  });

  it('should read it once more when it changed during a read', async () => {
    const streams = fakeEventSource();
    api.on(ARTICLES, { body: [MILK, BREAD] });
    const release = api.hold(ARTICLES);
    const store = create();

    streams.last().send({ type: 'catalogue-changed' });
    await settle();
    release({ body: [MILK] });
    await settle();

    expect(store.articles()).toEqual([MILK, BREAD]);
    expect(reads()).toBe(2);
  });
});
