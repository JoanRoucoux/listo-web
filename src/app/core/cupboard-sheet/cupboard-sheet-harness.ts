import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen, within } from '@testing-library/angular';
import { vi } from 'vitest';

import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { type CupboardLine } from '@core/shopping-list/cupboard';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { ALEX, listApi, shoppingList } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../public/i18n/cupboard/fr.json';
import { CupboardSheet } from './cupboard-sheet';

export const ADDITION = 'POST /api/list/additions?storeId=s1';

export const line = (name: string, overrides: Partial<CupboardLine> = {}): CupboardLine => ({
  articleId: `a-${name}`,
  name,
  aisle: 'grocery',
  unit: 'piece',
  quantity: 1,
  ticked: true,
  needs: [{ recipeId: 'curry', quantity: 1 }],
  ...overrides,
});

export const RICE = line('Riz', { unit: 'weight', quantity: 300, needs: [{ recipeId: 'curry', quantity: 300 }] });
export const OIL = line('Huile', { unit: 'volume', quantity: 5, ticked: false });
export const LIME = line('Citron', { quantity: 2 });
export const CURRY = [{ recipeId: 'curry', servings: 4 }];

export type Options = {
  lines?: CupboardLine[];
  recipes?: { recipeId: string; servings: number }[];
  items?: object[];
  listed?: object[];
  servings?: number;
  before?: (api: FakeApi) => void;
};

export let api: FakeApi;
export const closed = vi.fn();
export const servingsChanged = vi.fn();

export const open = async ({
  lines = [RICE, OIL, LIME],
  recipes = CURRY,
  items = [],
  listed,
  servings,
  before,
}: Options = {}): Promise<Awaited<ReturnType<typeof render<CupboardSheet>>>> => {
  api = listApi(items, { recipes: listed });
  api.on(ADDITION, { body: shoppingList(items, { revision: 2 }) });
  before?.(api);
  const view = await render(CupboardSheet, {
    imports: [getTranslocoTestingModule({ langs: { fr: {}, 'cupboard/fr': french } })],
    providers: [
      provideHttpClient(),
      provideRouter([]),
      provideTranslocoScope('cupboard'),
      { provide: SessionStore, useValue: { status: signal<SessionStatus>('ready'), member: signal(ALEX) } },
    ],
    inputs: { title: 'Curry', lines, recipes, servings },
    on: { closed },
  });
  view.fixture.componentInstance.servings.subscribe(servingsChanged);
  const shoppingListStore = TestBed.inject(ShoppingListStore);
  TestBed.tick();
  await vi.waitFor(() => {
    if (!shoppingListStore.list()) {
      throw new Error('The list is not read yet');
    }
  });
  view.fixture.detectChanges();
  return view;
};

export const sheet = (): HTMLElement => screen.getByRole('dialog');
export const row = (name: string): HTMLElement => within(sheet()).getByRole('button', { name: new RegExp(`^${name}`) });
export const amount = (name: string): HTMLElement =>
  within(sheet()).getByRole('button', { name: new RegExp(`^Quantité de ${name}`) });
export const cta = (name: string | RegExp = /^Ajouter \d/): HTMLElement =>
  within(sheet()).getByRole('button', { name });
export const posted = (): never[] =>
  api.calls.filter((call) => call.route === ADDITION).map((call) => call.body) as never[];
