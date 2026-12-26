import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { type RenderResult, render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { EVERY_AISLE } from '@core/catalogue/aisle-tones';
import { type SessionStatus, SessionStore } from '@core/session/session-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { article, listApi, sessionStub, storeOverview } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import { ListFeedbackStore } from '../feedback/list-feedback-store';
import { ListArticlesPage } from './list-articles-page';
import { OPEN_AISLES_KEY } from './list-articles-store';

export const ARTICLES = 'GET /api/articles';
export const UNREACHABLE = 'Listo ne répond pas. Réessayez dans un instant.';
export const CREAM = article('cream', 'Crème entière', { unit: 'volume', usualQuantity: 40 });
export const BUTTER = article('butter', 'Beurre doux');
const EGGS = article('eggs', 'Œufs');
const FLOUR = article('flour', 'Farine');
const SPINACH = article('spinach', 'Épinards');
const BANANAS = article('bananas', 'Bananes', { aisle: 'fruits-vegetables' });
const BREAD = article('bread', 'Pain', { aisle: 'bakery' });

export const status = signal<SessionStatus>('ready');

type Rendered = { api: FakeApi; view: RenderResult<ListArticlesPage> };

export const renderPage = async (setup?: (next: FakeApi) => void): Promise<Rendered> => {
  const api = listApi([]);
  api.on('GET /api/stores', { body: [storeOverview('s1', 'Lidl', { aisles: ['fresh', 'fruits-vegetables'] })] });
  api.on(ARTICLES, { body: [CREAM, BREAD, FLOUR, EGGS, BANANAS, SPINACH, BUTTER] });
  setup?.(api);
  const view = await render(ListArticlesPage, {
    imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french } })],
    providers: [
      provideHttpClient(),
      provideRouter([]),
      provideTranslocoScope('list'),
      ListFeedbackStore,
      { provide: SessionStore, useValue: sessionStub(status) },
    ],
  });
  TestBed.tick();
  return { api, view };
};

export const shown = async (setup?: (next: FakeApi) => void): Promise<Rendered> => {
  const rendered = await renderPage(setup);
  await screen.findByRole('button', { name: /^Crème entière/ });
  return rendered;
};

const rowElements = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('ui-item-row[data-row]')];
const plain = (element: Element | null): string => element!.textContent!.replace(/\s+/g, ' ').trim();

export const rows = (): string[] => rowElements().map((row) => plain(row.querySelector('.type-item')));

export const listed = (): string[] =>
  rowElements()
    .filter((row) => row.querySelector('[aria-pressed="true"]'))
    .map((row) => plain(row.querySelector('.tabular-nums')));

export const round = (name: string): string => `Mettre ${name} sur la liste`;

export const plus = (name: string): HTMLElement => screen.getByRole('button', { name: round(name), pressed: false });

export const minus = (name: string): HTMLElement => screen.getByRole('button', { name: round(name), pressed: true });

export const line = (name: string): HTMLElement => screen.getByRole('button', { name: new RegExp(`^${name}`) });

export const click = async (name: string | RegExp): Promise<void> =>
  userEvent.click(await screen.findByRole('button', { name }));

export const open = async (name: string): Promise<void> => click(new RegExp(`^${name}`));

export const problem = (answered: number, code: string): { status: number; body: object } => ({
  status: answered,
  body: { code },
});

export const edited = (overrides: object): { body: object } => ({ body: { ...CREAM, ...overrides } });

export const unfoldAll = (): void => localStorage.setItem(OPEN_AISLES_KEY, JSON.stringify(EVERY_AISLE));

export const reset = (): void => {
  status.set('ready');
  unfoldAll();
};

export const restore = (): void => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
};
