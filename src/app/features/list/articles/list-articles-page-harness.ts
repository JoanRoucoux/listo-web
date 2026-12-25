import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { type RenderResult, render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { type SessionStatus, SessionStore } from '@core/session/session-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { article, listApi, sessionStub, storeOverview } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import { ListFeedbackStore } from '../feedback/list-feedback-store';
import { ListArticlesPage } from './list-articles-page';

export const ARTICLES = 'GET /api/articles';
export const CORRECT = 'Corriger le nom ou le rayon';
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

export const rows = (): string[] =>
  [...document.querySelectorAll('[data-article] app-article-match-name')].map((name) => name.textContent!.trim());

export const tags = (): string[] =>
  [...document.querySelectorAll('[data-row] ui-tag')].map((tag) => tag.textContent!.replace(/\s+/g, ' ').trim());

export const row = (name: string): HTMLElement =>
  screen.getByRole('button', {
    name: (label, element) => 'article' in (element as HTMLElement).dataset && label.startsWith(name),
  });

export const click = async (name: string | RegExp): Promise<void> =>
  userEvent.click(await screen.findByRole('button', { name }));

export const correct = async (name: string): Promise<void> => {
  if (!screen.queryByRole('button', { name: CORRECT })) {
    await userEvent.click(row(name));
  }
  await click(CORRECT);
};

export const reset = (): void => {
  status.set('ready');
};

export const restore = (): void => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
};
