import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { KitchenBell } from '@core/cooking/kitchen-bell';
import { KitchenTimers } from '@core/cooking/kitchen-timers';
import { ingredient, recipe } from '@core/recipes/recipe-fixtures';
import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';
import { memoryDisk } from '@core/storage/memory-storage-harness';
import { WakeLock } from '@core/wake-lock/wake-lock';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { ALEX, sessionStub } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import notebook from '../../../../../public/i18n/notebook/fr.json';
import french from '../../../../../public/i18n/recipes/fr.json';
import { RecipeCookPage } from './recipe-cook-page';

export const COOK = 'POST /api/recipes/curry/cookings';

export const CURRY = recipe('curry', 'Curry {{name}}', {
  cookedCount: 3,
  steps: ['Émincer les oignons.', 'Laisser mijoter 20 minutes avec le riz.', 'Cuire le riz 10 minutes.'],
  ingredients: [
    ingredient('Oignons jaunes', { aisle: 'fruits-vegetables', amount: 2 }),
    ingredient('Riz', { aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 300 }),
  ],
});

export let api: FakeApi;
export let navigate: ReturnType<typeof vi.spyOn>;
export const release = vi.fn();
export const status = signal<SessionStatus>('ready');
export const bell = { arm: vi.fn(), ring: vi.fn(), resume: vi.fn() };

type Setup = {
  recipes?: object[];
  servings?: string;
  fromDetail?: boolean;
  failing?: boolean;
  ringing?: { text: string; number: number };
  meal?: string;
  fromMenu?: boolean;
};

export const open = async ({
  recipes = [CURRY],
  servings = '6',
  fromDetail = false,
  failing = false,
  ringing,
  meal,
  fromMenu = false,
}: Setup = {}): Promise<Awaited<ReturnType<typeof render<RecipeCookPage>>>> => {
  api = fakeApi();
  api.on('GET /api/recipes', { body: recipes });
  if (failing) {
    api.on('GET /api/recipes', { status: 503 }, { body: [CURRY] });
  }
  api.on(COOK, { body: { ...CURRY, cookedCount: 4 } });
  const disk = memoryDisk();
  const { storage } = disk.open();
  await storage.claim({ member: ALEX });
  const view = await render(RecipeCookPage, {
    imports: [getTranslocoTestingModule({ langs: { fr: {}, 'recipes/fr': french, 'notebook/fr': notebook } })],
    configureTestBed: (testBed) => {
      if (ringing) {
        const request = { recipeId: 'curry', recipeName: 'Curry', servings: 4, slot: 0, ...ringing };
        testBed.inject(KitchenTimers).start(request, 600);
      }
    },
    providers: [
      provideHttpClient(),
      provideRouter([]),
      provideTranslocoScope('recipes', 'notebook'),
      { provide: SessionStore, useValue: sessionStub(status) },
      { provide: KitchenBell, useValue: bell },
      { provide: DeviceStorage, useValue: storage },
      {
        provide: DeviceOwner,
        useFactory: () => {
          const owner = new DeviceOwner();
          owner.id.set(ALEX.id);
          return owner;
        },
      },
      { provide: WakeLock, useValue: { hold: () => release } },
      {
        provide: ActivatedRoute,
        useFactory: () => ({
          snapshot: {
            paramMap: convertToParamMap({ recipeId: 'curry' }),
            queryParamMap: convertToParamMap({
              ...(servings ? { servings } : {}),
              ...(meal ? { meal } : {}),
              timer: inject(KitchenTimers).all()[0]?.id,
            }),
          },
        }),
      },
    ],
  });
  const location = TestBed.inject(Location);
  vi.spyOn(location, 'getState').mockReturnValue({ fromDetail, fromMenu });
  vi.spyOn(location, 'back').mockReturnValue();
  navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  TestBed.tick();
  return view;
};

export const click = async (name: string | RegExp): Promise<void> =>
  userEvent.click(await screen.findByRole('button', { name }));
