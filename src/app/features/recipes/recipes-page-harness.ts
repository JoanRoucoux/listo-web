import { provideHttpClient } from '@angular/common/http';
import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';
import { type Disk, memoryDisk } from '@core/storage/memory-storage-harness';

import { type FakeApi } from '@shared/testing/fake-api';
import { ALEX, article, listApi, sessionStub } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import cupboard from '../../../../public/i18n/cupboard/fr.json';
import french from '../../../../public/i18n/recipes/fr.json';

export const RECIPES = 'GET /api/recipes';
export const CREATE = 'POST /api/recipes';
export const IMPORT = 'POST /api/recipes/imports';

export const CORIANDER = article('a1', 'Coriandre', {
  aisle: 'fruits-vegetables',
  unit: 'pack',
  packWord: 'botte',
});
export const CREAM = article('a2', 'Crème fraîche', { unit: 'volume' });
export const RICE = article('a3', 'Riz', { aisle: 'grocery', unit: 'weight' });

export type Screen = {
  api: FakeApi;
  navigate: ReturnType<typeof vi.spyOn>;
  instance: unknown;
  leave: () => void;
  disk: Disk;
};

export type ScreenSetup = {
  recipes?: object[];
  recipeId?: string;
  list?: object[];
  listOverrides?: object;
  before?: (api: FakeApi) => void;
  draft?: object;
};

export const renderScreen = async <Component>(
  component: Type<Component>,
  { recipes = [], recipeId, list = [], listOverrides, before, draft }: ScreenSetup = {},
): Promise<Screen> => {
  const api = listApi(list, listOverrides);
  api.on(RECIPES, { body: recipes });
  api.on('GET /api/articles', { body: [CORIANDER, CREAM, RICE] });
  before?.(api);
  const disk = memoryDisk();
  const { storage } = disk.open();
  await storage.claim({ member: ALEX });
  if (draft) {
    await storage.write(ALEX.id, 'draft', draft as never);
  }
  const view = await render(component, {
    imports: [getTranslocoTestingModule({ langs: { fr: {}, 'recipes/fr': french, 'cupboard/fr': cupboard } })],
    providers: [
      provideHttpClient(),
      provideRouter([]),
      provideTranslocoScope('recipes', 'cupboard'),
      { provide: SessionStore, useValue: sessionStub() },
      { provide: DeviceStorage, useValue: storage },
      {
        provide: DeviceOwner,
        useFactory: () => {
          const owner = new DeviceOwner();
          owner.id.set(ALEX.id);
          return owner;
        },
      },
      ...(recipeId
        ? [{ provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ recipeId }) } } }]
        : []),
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  TestBed.tick();
  return { api, navigate, instance: view.fixture.componentInstance, leave: () => view.fixture.destroy(), disk };
};

export const click = async (name: string | RegExp, role: 'button' | 'link' | 'radio' = 'button'): Promise<void> =>
  userEvent.click(await screen.findByRole(role, { name }));

export const type = async (name: string | RegExp, text: string): Promise<void> => {
  const field = await screen.findByRole('textbox', { name });
  await userEvent.clear(field);
  await userEvent.type(field, text);
};

export const sheet = async (name: string | RegExp): Promise<ReturnType<typeof within>> =>
  within(await screen.findByRole('dialog', { name }));

export const draftOn = (disk: Disk): unknown => disk.get(ALEX.id, 'draft');

export const bodyOf = (api: FakeApi, route: string): unknown => api.calls.find((call) => call.route === route)?.body;
