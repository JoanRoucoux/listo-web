import { signal } from '@angular/core';

import { type FakeApi, fakeApi } from './fake-api';

export const ALEX = { id: 'm1', firstName: 'Alex' };
export const SAM = { id: 'm2', firstName: 'Sam' };

export const listItem = (id: string, overrides: object = {}): object => ({
  id,
  articleId: `a-${id}`,
  name: id,
  aisle: 'fresh',
  unit: 'piece',
  quantity: 1,
  addedBy: ALEX,
  addedAt: '2026-12-22T08:00:00Z',
  ...overrides,
});

export const takenBy = (member: object, at = '2026-12-22T09:00:00Z'): object => ({ takenBy: member, takenAt: at });

export const shoppingList = (items: object[], overrides: object = {}): object => ({
  id: 'l1',
  revision: 1,
  first: false,
  items,
  ...overrides,
});

export const article = (id: string, name: string, overrides: object = {}): object => ({
  id,
  name,
  aisle: 'fresh',
  unit: 'piece',
  usualQuantity: 1,
  uses: 0,
  ...overrides,
});

export const sessionStub = (status: unknown = signal('ready')): object => ({
  status,
  member: signal(ALEX),
  household: signal({ id: 'h1', name: 'Maison' }),
  enrolment: signal(undefined),
});

export const storeOverview = (id: string, name: string, overrides: object = {}): object => ({
  id,
  name,
  aisles: ['fruits-vegetables', 'fresh', 'grocery'],
  left: 0,
  ...overrides,
});

export const listApi = (items: object[], overrides: object = {}): FakeApi => {
  const api = fakeApi();
  api.on('GET /api/list?storeId=s1', { body: shoppingList(items, overrides) });
  api.on('GET /api/stores', { body: [storeOverview('s1', 'Lidl')] });
  api.on('GET /api/articles', { body: [] });
  return api;
};
