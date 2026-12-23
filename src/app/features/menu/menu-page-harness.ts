import { provideHttpClient } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, RouterOutlet, provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import type { Meal, Recipe } from '@core/api-client/listoAPI.schemas';
import { menu } from '@core/menu/menu-fixtures';
import { ingredient, recipe } from '@core/recipes/recipe-fixtures';
import { SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';
import { type Disk, memoryDisk } from '@core/storage/memory-storage-harness';

import type { FakeApi } from '@shared/testing/fake-api';
import { type FakeStreams, fakeEventSource } from '@shared/testing/fake-events';
import { ALEX, listApi, sessionStub } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import cupboard from '../../../../public/i18n/cupboard/fr.json';
import global from '../../../../public/i18n/fr.json';
import french from '../../../../public/i18n/menu/fr.json';
import { MenuPage } from './menu-page';

export const WEEK = '2026-12-21';
export const LAST_WEEK = '2026-12-14';
export const NEXT_WEEK = '2026-12-28';
export const read = (week: string): string => `GET /api/menu?week=${week}`;
export const PLAN = 'POST /api/menu/meals';
export const WEEKS = 'GET /api/menu/weeks';
export const COPY = 'POST /api/menu/copies';

export const CURRY = recipe('curry', 'Curry', {
  ingredients: [ingredient('Riz', { aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 100 })],
});
export const SOUP = recipe('soup', 'Soupe', { minutes: 45 });

export const scrolled = vi.fn();
export const refresh = vi.fn();
export const sessionStatus = signal('ready');

@Component({ imports: [RouterOutlet], template: '<main id="main-content"><router-outlet /></main>' })
class Shell {}

@Component({ template: '' })
class Away {}

export type MenuSetup = {
  meals?: Meal[];
  weeks?: Record<string, Meal[]>;
  recipes?: Recipe[];
  url?: string;
  before?: (api: FakeApi) => void;
};

export type MenuScreen = { api: FakeApi; disk: Disk; streams: FakeStreams; router: Router };

export const openMenu = async ({
  meals = [],
  weeks = {},
  recipes = [CURRY, SOUP],
  url = '/menu',
  before,
}: MenuSetup = {}): Promise<MenuScreen> => {
  sessionStatus.set('ready');
  refresh.mockReset();
  const streams = fakeEventSource();
  const api = listApi([]);
  api.on('GET /api/recipes', { body: recipes });
  for (const [week, planned] of Object.entries({ [LAST_WEEK]: [], [NEXT_WEEK]: [], [WEEK]: meals, ...weeks })) {
    api.on(read(week), { body: menu(week, ...planned) });
  }
  before?.(api);
  const disk = memoryDisk();
  const { storage } = disk.open();
  await storage.claim({ member: ALEX });
  Element.prototype.scrollIntoView = scrolled;
  await render(Shell, {
    imports: [getTranslocoTestingModule({ langs: { fr: global, 'menu/fr': french, 'cupboard/fr': cupboard } })],
    providers: [
      provideHttpClient(),
      provideRouter([
        { path: 'menu', component: MenuPage },
        { path: 'away', component: Away },
      ]),
      provideTranslocoScope('menu', 'cupboard'),
      { provide: SessionStore, useValue: { ...sessionStub(sessionStatus), refresh } },
      { provide: DeviceStorage, useValue: storage },
      {
        provide: DeviceOwner,
        useFactory: () => {
          const owner = new DeviceOwner();
          owner.id.set(ALEX.id);
          return owner;
        },
      },
    ],
  });
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  TestBed.tick();
  return { api, disk, streams, router };
};

export const day = async (name: string): Promise<ReturnType<typeof within>> =>
  within(await screen.findByRole('region', { name }));

export const slot = async (name: string): Promise<ReturnType<typeof within>> =>
  within(await screen.findByRole('group', { name }));

export const click = async (name: string | RegExp, role: 'button' | 'link' | 'radio' = 'button'): Promise<void> =>
  userEvent.click(await screen.findByRole(role, { name }));

export const bodyOf = (api: FakeApi, route: string): unknown => api.calls.find((call) => call.route === route)?.body;
