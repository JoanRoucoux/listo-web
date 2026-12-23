import { provideHttpClient } from '@angular/common/http';
import { type WritableSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { expect, vi } from 'vitest';

import type { ListEvent } from '@core/api-client/listoAPI.schemas';
import { type SessionStatus, SessionStore } from '@core/session/session-store';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { type FakeStreams, fakeEventSource } from '@shared/testing/fake-events';
import { ALEX, SAM, listItem, shoppingList, storeOverview } from '@shared/testing/list-fixtures';

import { ShoppingListStore } from './shopping-list-store';

export const STORES = 'GET /api/stores';
export const LIST_A = 'GET /api/list?storeId=a';
export const LIST_B = 'GET /api/list?storeId=b';
export const ADD_A = 'POST /api/list/items?storeId=a';
export const TAKE = 'PUT /api/list/items/milk/taken';
export const TAKE_BREAD = 'PUT /api/list/items/bread/taken';

export const A = storeOverview('a', 'Lidl', { left: 1 });
export const B = storeOverview('b', 'Marché', { left: 1 });
export const MILK = listItem('milk', { name: 'Lait' });
export const BREAD = listItem('bread', { name: 'Pain' });
export const GONE = { status: 404, body: { code: 'store-not-found' } };

export const listA = (revision: number, items: object[], id = 'la'): { body: object } => ({
  body: shoppingList(items, { id, revision }),
});
export const listB = listA(1, [BREAD], 'lb');

export type TwoStores = {
  status: WritableSignal<SessionStatus>;
  api: FakeApi;
  store: () => ShoppingListStore;
  names: () => string[] | undefined;
  count: (route: string) => number;
  settled: () => Promise<void>;
  later: () => Promise<void>;
  shows: (...expected: string[]) => Promise<void>;
  hear: (type: ListEvent['type'], storeId: string, extra?: object) => void;
  start: () => void;
  ready: () => Promise<void>;
};

export const twoStores = (): TwoStores => {
  const status = signal<SessionStatus>('ready');
  const api: FakeApi = fakeApi();
  api.on(STORES, { body: [A, B] });
  api.on(LIST_A, listA(1, [MILK]));
  api.on(LIST_B, listB);
  api.on('GET /api/articles', { body: [] });
  const streams: FakeStreams = fakeEventSource();
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), { provide: SessionStore, useValue: { status, member: signal(ALEX) } }],
  });
  let started: ShoppingListStore | undefined;
  const store = (): ShoppingListStore => (started ??= TestBed.inject(ShoppingListStore));

  const names = (): string[] | undefined =>
    store()
      .list()
      ?.items.map(({ name }) => name);
  const count = (route: string): number => api.routes().filter((other) => other === route).length;
  const settled = (): Promise<void> => vi.waitFor(() => expect(store().pending()).toBe(0));
  const later = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));
  const shows = (...expected: string[]): Promise<void> => vi.waitFor(() => expect(names()).toEqual(expected));
  const hear = (type: ListEvent['type'], storeId: string, extra: object = {}): void =>
    streams.last().send({ type, storeId, listId: `l${storeId}`, revision: 2, author: SAM, ...extra });
  const start = (): void => {
    store();
    TestBed.tick();
  };
  const ready = async (): Promise<void> => {
    start();
    await shows('Lait');
    await later();
  };

  return { status, api, store, names, count, settled, later, shows, hear, start, ready };
};

export const endTwoStores = (): void => {
  TestBed.resetTestingModule();
  localStorage.clear();
  vi.unstubAllGlobals();
};
