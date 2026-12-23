import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { fireEvent, render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { article, listApi, listItem, sessionStub, shoppingList } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import { ListFeedbackStore } from '../feedback/list-feedback-store';
import { ListAddPage } from './list-add-page';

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

describe('ListAddPage, the usual articles', () => {
  let api: FakeApi;

  const renderPage = async (items: object[] = [], setup?: (next: FakeApi) => void): Promise<void> => {
    api = listApi(items);
    api.on(ARTICLES, { body: [CREAM, CRESS] });
    setup?.(api);
    await render(ListAddPage, {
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

  const field = (): HTMLElement => screen.getByRole('textbox', { name: 'Ajouter un article' });
  const click = async (name: string | RegExp): Promise<void> =>
    userEvent.click(await screen.findByRole('button', { name }));
  const added = (revision: number, item: object): { body: object } => ({ body: { listId: 'l1', revision, item } });
  const sent = (): { mutationId: string }[] =>
    api.calls.filter(({ route }) => route === ADD).map(({ body }) => body as { mutationId: string });

  afterEach(() => vi.unstubAllGlobals());

  const USUAL = 'GET /api/articles/usual?storeId=s1';
  const ARTICLE_ROW = /^Cresson/;
  const usual = (next: FakeApi): void => {
    next.on(USUAL, { body: [CRESS, CREAM] });
    next.on(ADD, added(2, listItem('i2', { articleId: 'cress', name: 'Cresson', unit: 'pack', quantity: 1 })));
  };

  it('should offer those that are not on the list, with their usual quantity', async () => {
    await renderPage([ON_LIST], usual);

    expect(await screen.findByRole('heading', { name: 'Vos habituels' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ARTICLE_ROW })).toHaveTextContent('1 botte');
    expect(screen.queryByRole('button', { name: /^Crème entière/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Écrivez le début/)).not.toBeInTheDocument();
  });

  it('should add one on a single touch, keep its row in place and never add it twice', async () => {
    await renderPage([ON_LIST], usual);
    const row = await screen.findByRole('button', { name: ARTICLE_ROW });

    await userEvent.click(row);
    await userEvent.click(row);
    await userEvent.click(row);

    expect(row).toBeInTheDocument();
    expect(row).toHaveAttribute('aria-pressed', 'true');
    expect(sent()).toEqual([{ articleId: 'cress', quantity: 1, mutationId: expect.any(String) }]);
    expect(screen.getByTestId('addition-announcer')).toHaveTextContent('Cresson. Ajouté 1 botte');
    expect(field()).not.toHaveValue('Cresson');
  });

  it('should add the usual quantity of the article, not one', async () => {
    const rice = article('rice', 'Riz', { aisle: 'grocery', unit: 'weight', usualQuantity: 500 });
    await renderPage([], (next) => {
      next.on(ARTICLES, { body: [rice] });
      next.on(USUAL, { body: [rice] });
      next.on(ADD, added(2, listItem('i2', { articleId: 'rice', unit: 'weight', quantity: 500 })));
    });

    await click(/^Riz/);

    expect(sent()).toEqual([{ articleId: 'rice', quantity: 500, mutationId: expect.any(String) }]);
  });

  it('should untick one the server refused, and add it again on another touch', async () => {
    await renderPage([], (next) => {
      next.on(USUAL, { body: [CRESS] });
      next.on(ADD, { status: 422, body: { status: 422 } });
    });
    const row = await screen.findByRole('button', { name: ARTICLE_ROW });

    await userEvent.click(row);
    await vi.waitFor(() => expect(row).toHaveAttribute('aria-pressed', 'false'));
    await userEvent.click(row);

    await vi.waitFor(() => expect(sent()).toHaveLength(2));
  });

  it('should untick one removed from the list since, and add it again', async () => {
    await renderPage([], usual);
    const row = await screen.findByRole('button', { name: ARTICLE_ROW });
    await userEvent.click(row);
    api.on('GET /api/list?storeId=s1', { body: shoppingList([], { revision: 9 }) });

    window.dispatchEvent(new Event('online'));
    TestBed.inject(ShoppingListStore).load();
    await vi.waitFor(() => expect(row).toHaveAttribute('aria-pressed', 'false'));
    await userEvent.click(row);

    await vi.waitFor(() => expect(sent()).toHaveLength(2));
  });

  it('should drop a tap on a row that moved under the finger', async () => {
    await renderPage([], (next) => next.on(USUAL, { body: [CRESS, CREAM] }));
    const first = await screen.findByRole('button', { name: ARTICLE_ROW });
    const second = screen.getByRole('button', { name: /^Crème entière/ });

    fireEvent.pointerDown(first);
    fireEvent.click(second, { detail: 1 });

    expect(second).toHaveAttribute('aria-pressed', 'false');
    expect(sent()).toEqual([]);
  });

  it('should not offer an article removed from the catalogue since', async () => {
    await renderPage([], (next) => next.on(USUAL, { body: [article('gone', 'Ancien'), CRESS] }));

    await screen.findByRole('button', { name: ARTICLE_ROW });
    expect(screen.queryByRole('button', { name: /^Ancien/ })).not.toBeInTheDocument();
  });

  it('should stay as before when there is none yet', async () => {
    await renderPage([], (next) => next.on(USUAL, { body: [] }));
    await vi.waitFor(() => expect(api.routes()).toContain(USUAL));

    expect(screen.getByText(/Écrivez le début/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Vos habituels' })).not.toBeInTheDocument();
  });
});
