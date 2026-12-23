import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render } from '@testing-library/angular';
import { vi } from 'vitest';

import type { Meal, Recipe } from '@core/api-client/listoAPI.schemas';
import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { ALEX, listApi, shoppingList } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/cupboard/fr.json';
import { MenuCupboard } from './menu-cupboard';

export const ADDITION = 'POST /api/list/additions?storeId=s1';

export type Opened = { api: FakeApi; added: ReturnType<typeof vi.fn>; closed: ReturnType<typeof vi.fn> };

export type MenuCupboardSetup = {
  meals: Meal[];
  recipes: Recipe[];
  items?: object[];
  listed?: object[];
  catalogue?: object[];
};

export const openMenuCupboard = async ({
  meals,
  recipes,
  items = [],
  listed,
  catalogue = [],
}: MenuCupboardSetup): Promise<Opened> => {
  const api = listApi(items, { recipes: listed });
  api.on('GET /api/articles', { body: catalogue });
  api.on(ADDITION, { body: shoppingList(items, { revision: 2 }) });
  const added = vi.fn();
  const closed = vi.fn();
  const view = await render(MenuCupboard, {
    imports: [getTranslocoTestingModule({ langs: { fr: {}, 'cupboard/fr': french } })],
    providers: [
      provideHttpClient(),
      provideRouter([]),
      provideTranslocoScope('cupboard'),
      { provide: SessionStore, useValue: { status: signal<SessionStatus>('ready'), member: signal(ALEX) } },
    ],
    inputs: { meals, recipes },
    on: { added, closed },
  });
  const shoppingListStore = TestBed.inject(ShoppingListStore);
  TestBed.tick();
  await vi.waitFor(() => {
    if (!shoppingListStore.list()) {
      throw new Error('The list is not read yet');
    }
  });
  view.fixture.detectChanges();
  return { api, added, closed };
};
