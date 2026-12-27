import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { fireEvent, render, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { article, listApi, listItem, sessionStub, shoppingList } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import { ListFeedbackStore } from '../feedback/list-feedback-store';
import { ListArticlesPage } from './list-articles-page';
import { unfoldAll } from './list-articles-page-harness';
import { listed, round } from './list-articles-page-harness';

const ADD = 'POST /api/list/items?storeId=s1';
const ARTICLES = 'GET /api/articles';
const CREAM = article('cream', 'Crème entière', { unit: 'volume', usualQuantity: 40, uses: 31 });
const CRESS = article('cress', 'Cresson', {
  aisle: 'fruits-vegetables',
  unit: 'pack',
  packWord: 'botte',
  uses: 2,
});
const ON_LIST = listItem('i1', {
  articleId: 'cream',
  name: 'Crème entière',
  unit: 'volume',
  quantity: 40,
});

describe('ListArticlesPage, the usual articles', () => {
  let api: FakeApi;

  const renderPage = async (items: object[] = [], setup?: (next: FakeApi) => void): Promise<void> => {
    unfoldAll();
    api = listApi(items);
    api.on(ARTICLES, { body: [CREAM, CRESS] });
    setup?.(api);
    await render(ListArticlesPage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french } })],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        provideTranslocoScope('list'),
        ListFeedbackStore,
        { provide: SessionStore, useValue: sessionStub() },
      ],
    });
    TestBed.tick();
  };

  const usualOnes = (): HTMLElement => screen.getByRole('region', { name: 'Vos habituels' });
  const plus = (name: string): HTMLElement =>
    within(usualOnes()).getByRole('button', { name: round(name), pressed: false });
  const minus = (name: string): HTMLElement =>
    within(usualOnes()).getByRole('button', { name: round(name), pressed: true });
  const later = (): void => void vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1_000);
  const added = (revision: number, item: object): { body: object } => ({ body: { listId: 'l1', revision, item } });
  const sent = (): { mutationId: string }[] =>
    api.calls.filter(({ route }) => route === ADD).map(({ body }) => body as { mutationId: string });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const USUAL = 'GET /api/articles/usual?storeId=s1';
  const usual = (next: FakeApi): void => {
    next.on(USUAL, { body: [CRESS, CREAM] });
    next.on(
      ADD,
      added(2, listItem('i2', { articleId: 'cress', name: 'Cresson', unit: 'pack', packWord: 'botte', quantity: 1 })),
    );
  };

  it('should offer those that are not on the list, with their usual quantity', async () => {
    await renderPage([ON_LIST], usual);

    expect(await screen.findByRole('heading', { name: 'Vos habituels' })).toBeInTheDocument();
    expect(within(usualOnes()).getByRole('button', { name: /^Cresson/ })).toHaveTextContent(
      /Cresson.*1 botte.*Fruits et légumes/,
    );
    expect(within(usualOnes()).queryByRole('button', { name: /Crème entière/ })).not.toBeInTheDocument();
  });

  it('should add one on a single touch, keep its row in place and show it in its aisle too', async () => {
    await renderPage([ON_LIST], usual);
    await screen.findByRole('region', { name: 'Vos habituels' });

    await userEvent.click(plus('Cresson'));

    expect(minus('Cresson')).toBeInTheDocument();
    expect(listed()).toEqual(['1 botte', '1 botte', '40 cl']);
    expect(sent()).toEqual([{ articleId: 'cress', quantity: 1, mutationId: expect.any(String) }]);
    expect(screen.getByTestId('article-announcer')).toHaveTextContent('Cresson. Ajouté 1 botte');
    expect(minus('Cresson')).toHaveFocus();
  });

  it('should keep the page still when an article is added or taken off from its aisle', async () => {
    await renderPage([ON_LIST], usual);
    await screen.findByRole('region', { name: 'Vos habituels' });
    const aisle = (name: string): HTMLElement => screen.getByRole('region', { name });

    await userEvent.click(within(aisle('Fruits et légumes')).getByRole('button', { name: round('Cresson') }));
    expect(minus('Cresson')).toBeInTheDocument();
    later();
    await userEvent.click(within(aisle('Frais')).getByRole('button', { name: round('Crème entière') }));

    expect(within(usualOnes()).queryByRole('button', { name: /Crème entière/ })).not.toBeInTheDocument();
  });

  it('should edit and take off from the usual articles', async () => {
    await renderPage([], usual);
    api.on('DELETE /api/list/items/i2', { body: { listId: 'l1', revision: 3 } });
    await screen.findByRole('region', { name: 'Vos habituels' });

    await userEvent.click(plus('Cresson'));
    later();
    await userEvent.click(minus('Cresson'));
    expect(plus('Cresson')).toBeInTheDocument();
    await userEvent.click(within(usualOnes()).getByRole('button', { name: /^Cresson/ }));

    expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveValue('Cresson');
  });

  it('should add the usual quantity of the article, not one', async () => {
    const rice = article('rice', 'Riz', { aisle: 'grocery', unit: 'weight', usualQuantity: 500 });
    await renderPage([], (next) => {
      next.on(ARTICLES, { body: [rice] });
      next.on(USUAL, { body: [rice] });
      next.on(ADD, added(2, listItem('i2', { articleId: 'rice', unit: 'weight', quantity: 500 })));
    });
    await screen.findByRole('region', { name: 'Vos habituels' });

    await userEvent.click(plus('Riz'));

    expect(sent()).toEqual([{ articleId: 'rice', quantity: 500, mutationId: expect.any(String) }]);
  });

  it('should offer again one the server refused', async () => {
    await renderPage([], (next) => {
      next.on(USUAL, { body: [CRESS] });
      next.on(ADD, { status: 422, body: { status: 422 } });
    });
    await screen.findByRole('region', { name: 'Vos habituels' });

    await userEvent.click(plus('Cresson'));
    await vi.waitFor(() => expect(plus('Cresson')).toBeInTheDocument());
    later();
    await userEvent.click(plus('Cresson'));

    await vi.waitFor(() => expect(sent()).toHaveLength(2));
  });

  it('should offer again one removed from the list since', async () => {
    await renderPage([], usual);
    await screen.findByRole('region', { name: 'Vos habituels' });
    await userEvent.click(plus('Cresson'));
    api.on('GET /api/list?storeId=s1', { body: shoppingList([], { revision: 9 }) });

    window.dispatchEvent(new Event('online'));
    TestBed.inject(ShoppingListStore).load();
    await vi.waitFor(() => expect(plus('Cresson')).toBeInTheDocument());
    later();
    await userEvent.click(plus('Cresson'));

    await vi.waitFor(() => expect(sent()).toHaveLength(2));
  });

  it('should drop a tap on a row that moved under the finger', async () => {
    await renderPage([], (next) => next.on(USUAL, { body: [CRESS, CREAM] }));
    await screen.findByRole('region', { name: 'Vos habituels' });

    fireEvent.pointerDown(plus('Cresson'));
    fireEvent.click(plus('Crème entière'), { detail: 1 });

    expect(plus('Crème entière')).toBeInTheDocument();
    expect(sent()).toEqual([]);
  });

  it('should not offer an article removed from the catalogue since', async () => {
    await renderPage([], (next) => next.on(USUAL, { body: [article('gone', 'Ancien'), CRESS] }));

    await screen.findByRole('region', { name: 'Vos habituels' });
    expect(screen.queryByRole('button', { name: /Ancien/ })).not.toBeInTheDocument();
  });

  it('should go straight to the aisles when there is none yet', async () => {
    await renderPage([], (next) => next.on(USUAL, { body: [] }));
    await vi.waitFor(() => expect(api.routes()).toContain(USUAL));

    expect(await screen.findByRole('button', { name: round('Cresson') })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Vos habituels' })).not.toBeInTheDocument();
  });
});
