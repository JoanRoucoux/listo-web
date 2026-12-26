import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';

import { type SessionStatus, SessionStore } from '@core/session/session-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { SAM, listApi, listItem, sessionStub } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import { ListFeedbackStore } from '../feedback/list-feedback-store';
import { ListPage } from './list-page';

export const LIST = 'GET /api/list?storeId=s1';
export const ADD = 'POST /api/list/items?storeId=s1';
export const MILK = listItem('milk', { name: 'Lait', unit: 'volume', quantity: 150 });
export const APPLES = listItem('apples', {
  name: 'Pommes',
  aisle: 'fruits-vegetables',
  unit: 'weight',
  quantity: 1200,
});
export const YOGHURT = listItem('yoghurt', { name: 'Yaourts', quantity: 8, addedBy: SAM });
export const UNREACHABLE = 'Listo ne répond pas. Réessayez dans un instant.';
export const REFUSED = 'Un changement n’a pas pu être enregistré.';
export const PENDING = 'Hors connexion, 1 envoi en attente';
export const AFTER_TROUBLE = { timeout: 3_000 };

export type ListPageHarness = {
  api: () => FakeApi;
  renderPage: (items: object[], overrides?: object, setup?: (next: FakeApi) => void) => Promise<() => void>;
  click: (name: string | RegExp) => Promise<void>;
  take: (name: string) => Promise<void>;
  open: (name: string) => Promise<void>;
  remove: (name: string) => Promise<void>;
  body: (route: string) => unknown;
  change: (revision: number, item?: object, startedAt?: string) => { body: object };
};

export const listPageHarness = (...scopes: [string, object][]): ListPageHarness => {
  let api: FakeApi;
  const click = async (name: string | RegExp): Promise<void> =>
    userEvent.click(await screen.findByRole('button', { name }));
  const open = async (name: string): Promise<void> => click(new RegExp(`^${name}`));

  return {
    api: () => api,
    renderPage: async (items, overrides = {}, setup) => {
      api = listApi(items, overrides);
      setup?.(api);
      const view = await render(ListPage, {
        imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french, ...Object.fromEntries(scopes) } })],
        providers: [
          provideHttpClient(),
          provideRouter([]),
          provideTranslocoScope('list', 'cupboard'),
          ListFeedbackStore,
          { provide: SessionStore, useValue: sessionStub(signal<SessionStatus>('ready')) },
        ],
      });
      TestBed.tick();
      await screen.findAllByText(/au total|n course depuis|^Rien à prendre pour l’instant$/);
      return () => view.fixture.destroy();
    },
    click,
    take: async (name) => click(`Prendre ${name}`),
    open,
    remove: async (name) => {
      await open(name);
      await click('Retirer de la liste');
    },
    body: (route) => api.calls.find((call) => call.route === route)?.body,
    change: (revision, item, startedAt) => ({ body: { listId: 'l1', revision, item, startedAt } }),
  };
};
