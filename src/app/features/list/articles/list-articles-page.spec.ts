import { SpyLocation } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';

import { fireEvent, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { listItem, shoppingList, storeOverview } from '@shared/testing/list-fixtures';

import {
  ARTICLES,
  CREAM,
  UNREACHABLE,
  click,
  line,
  listed,
  minus,
  open,
  plus,
  renderPage,
  reset,
  restore,
  round,
  rows,
  shown,
} from './list-articles-page-harness';

const ADD = 'POST /api/list/items?storeId=s1';
const LIST = 'GET /api/list?storeId=s1';
const FIELD = 'Ajouter ou chercher un article';

describe('ListArticlesPage', () => {
  const fromList = (): void => {
    vi.spyOn(SpyLocation.prototype, 'getState').mockReturnValue({ fromList: true });
  };

  beforeEach(reset);

  afterEach(restore);

  it('should be a section of the app, and leave the keyboard closed', async () => {
    await shown();

    expect(screen.getByRole('heading', { level: 1, name: 'Articles' })).toHaveFocus();
    expect(screen.getByRole('textbox', { name: FIELD })).not.toHaveFocus();
    expect(screen.getByRole('link', { current: 'page' })).toHaveAttribute('href', '/articles');
    expect(screen.queryByRole('link', { name: 'Fermer' })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Lidl' })).toHaveAttribute('aria-haspopup', 'dialog');
  });

  it('should be ready to type and lead back when the list opens it', async () => {
    fromList();
    await shown();

    expect(screen.getByRole('textbox', { name: 'Ajouter un article' })).toHaveFocus();
    expect(screen.getByRole('heading', { level: 1, name: 'Articles' })).toHaveClass('sr-only');
    expect(screen.getByRole('link', { name: 'Fermer' })).toHaveAttribute('href', '/');
    expect(rows()).toHaveLength(7);
    expect(screen.queryByRole('button', { name: 'Lidl' })).not.toBeInTheDocument();
  });

  it('should open the stores from the current one', async () => {
    await shown();

    await click('Lidl');
    expect(screen.getByRole('dialog', { name: 'Vos magasins' })).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fermer' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should say what the round and the name do', async () => {
    await shown();

    expect(screen.getByText(/^Le rond ajoute l’article/)).toBeInTheDocument();
  });

  it('should group the articles by aisle in the order of the store, alphabetical in French', async () => {
    await shown();

    await vi.waitFor(() =>
      expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent?.trim())).toEqual([
        'Frais',
        'Fruits et légumes',
        'Boulangerie',
      ]),
    );
    expect(rows()).toEqual(['Beurre doux', 'Crème entière', 'Épinards', 'Farine', 'Œufs', 'Bananes', 'Pain']);
  });

  it('should add from an aisle in one tap, and keep the focus on the round', async () => {
    const { api } = await shown((next) =>
      next.on(ADD, {
        body: { listId: 'l1', revision: 2, item: listItem('i1', { articleId: 'cream', unit: 'volume', quantity: 40 }) },
      }),
    );

    await click(round('Crème entière'));

    expect(api.calls.find(({ route }) => route === ADD)?.body).toMatchObject({ articleId: 'cream', quantity: 40 });
    expect(listed()).toEqual(['40 cl']);
    expect(screen.getByTestId('article-announcer')).toHaveTextContent('Crème entière. Ajouté 40 cl');
    expect(minus('Crème entière')).toHaveFocus();
  });

  it('should add once on a double touch of the round', async () => {
    const { api } = await shown((next) => void next.hold(ADD));
    await vi.waitFor(() => expect(TestBed.inject(ShoppingListStore).list()).toBeDefined());
    TestBed.tick();
    const button = plus('Crème entière');

    fireEvent.click(button, { detail: 1 });
    TestBed.tick();
    fireEvent.click(button, { detail: 1 });
    TestBed.tick();

    await vi.waitFor(() => expect(listed()).toEqual(['40 cl']));
    expect(api.routes().filter((route) => route === ADD)).toHaveLength(1);
    expect(api.routes().filter((route) => route.startsWith('DELETE'))).toEqual([]);
  });

  it('should not add twice on a double press of the keyboard', async () => {
    const { api } = await shown((next) => void next.hold(ADD));
    await vi.waitFor(() => expect(TestBed.inject(ShoppingListStore).list()).toBeDefined());
    TestBed.tick();
    plus('Crème entière').focus();

    await userEvent.keyboard('{Enter}');
    TestBed.tick();
    await userEvent.keyboard('{Enter}');
    TestBed.tick();

    expect(api.routes().filter((route) => route === ADD)).toHaveLength(1);
    expect(listed()).toEqual([]);
  });

  describe('with an article on the list', () => {
    const CHANGE = 'PATCH /api/list/items/i1';
    const REMOVE = 'DELETE /api/list/items/i1';
    const withCream = async (quantity: number, more: object = {}): Promise<FakeApi> => {
      const { api } = await shown((next) => {
        next.on(LIST, {
          body: shoppingList([
            listItem('i1', { articleId: 'cream', name: 'Crème entière', unit: 'volume', quantity, ...more }),
          ]),
        });
        next.hold(CHANGE);
        next.hold(ADD);
        next.on(REMOVE, { body: { listId: 'l1', revision: 2 } });
      });
      await vi.waitFor(() => expect(listed()).toHaveLength(1));
      return api;
    };
    const sent = (api: FakeApi, route: string): unknown[] =>
      api.calls.filter((call) => call.route === route).map(({ body }) => body);

    it.each([40, 25])('should take the article off the list from its round, at %i cl', async (quantity) => {
      const api = await withCream(quantity);

      await click(round('Crème entière'));

      expect(sent(api, REMOVE)).toHaveLength(1);
      expect(listed()).toEqual([]);
      expect(screen.getByTestId('article-announcer')).toHaveTextContent('Crème entière. Retiré de la liste');
      expect(plus('Crème entière')).toHaveFocus();
    });

    it.each([
      ['a quantity of its own', 25, {}],
      ['a recipe', 40, { recipeIds: ['curry'] }],
    ])('should offer to undo when %s would be lost', async (_, quantity, more) => {
      await withCream(quantity, more);

      await click(round('Crème entière'));
      expect(await screen.findByText('Retiré de la liste', { selector: 'ui-toast *' })).toBeInTheDocument();
      await click('Annuler');

      await vi.waitFor(() => expect(listed()).toEqual([`${quantity} cl`]));
    });

    it('should not propose to undo what one tap brings back', async () => {
      await withCream(40);

      await click(round('Crème entière'));

      expect(screen.queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument();
    });

    it('should save another quantity from the sheet of the search too', async () => {
      const api = await withCream(40);
      await userEvent.type(screen.getByRole('textbox', { name: FIELD }), 'crè');

      await open('Crème entière');
      await click('Plus');
      await click('Enregistrer');

      expect(sent(api, CHANGE)).toEqual([{ quantity: 50 }]);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await vi.waitFor(() => expect(line('Crème entière')).toHaveFocus());
    });
  });

  it('should keep the quantity saved for the next tap on the round, and add nothing from the sheet', async () => {
    const { api } = await shown((next) => {
      next.on('GET /api/articles/usual?storeId=s1', { body: [CREAM] });
      next.hold(ADD);
    });
    const usual = (): HTMLElement => screen.getByRole('region', { name: 'Vos habituels' });
    await screen.findByRole('region', { name: 'Vos habituels' });

    await userEvent.click(within(usual()).getByRole('button', { name: /^Crème entière/ }));
    await click('Plus');
    await click('Enregistrer');

    expect(api.routes()).not.toContain(ADD);
    expect(within(usual()).getByText('50 cl')).toBeInTheDocument();
    expect(within(usual()).getByRole('button', { name: round('Crème entière') })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    await userEvent.click(within(usual()).getByRole('button', { name: round('Crème entière') }));

    expect(api.calls.find(({ route }) => route === ADD)?.body).toMatchObject({ articleId: 'cream', quantity: 50 });
  });

  it('should forget the quantity saved for the next tap once another store is chosen', async () => {
    await shown((next) => {
      next.on('GET /api/stores', { body: [storeOverview('s1', 'Lidl'), storeOverview('s2', 'Auchan')] });
      next.on('GET /api/list?storeId=s2', { body: shoppingList([], { id: 'l2' }) });
      next.on('GET /api/articles/usual?storeId=s1', { body: [CREAM] });
      next.on('GET /api/articles/usual?storeId=s2', { body: [CREAM] });
    });
    const usual = async (): Promise<HTMLElement> => screen.findByRole('region', { name: 'Vos habituels' });
    await userEvent.click(within(await usual()).getByRole('button', { name: /^Crème entière/ }));
    await click('Plus');
    await click('Enregistrer');
    expect(within(await usual()).getByText('50 cl')).toBeInTheDocument();

    TestBed.inject(ShoppingListStore).select('s2');
    TestBed.tick();

    await vi.waitFor(async () => expect(within(await usual()).queryByText('50 cl')).not.toBeInTheDocument());
  });

  it('should offer no removal of the line from the sheet of the articles', async () => {
    await shown((next) => {
      next.on(LIST, {
        body: shoppingList([
          listItem('i1', { articleId: 'cream', name: 'Crème entière', unit: 'volume', quantity: 40 }),
        ]),
      });
    });
    await vi.waitFor(() => expect(listed()).toHaveLength(1));

    await open('Crème entière');

    expect(screen.queryByRole('button', { name: 'Retirer de la liste' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Supprimer l’article' })).toBeInTheDocument();
  });

  it('should say that the articles are coming', async () => {
    await renderPage((next) => next.hold(ARTICLES));

    expect(screen.getByRole('status')).toHaveTextContent('Chargement de vos articles…');
  });

  it('should say when there is no article at all, and still take a new one', async () => {
    await renderPage((next) => next.on(ARTICLES, { body: [] }));
    expect(await screen.findByText('Aucun article pour l’instant.')).toBeInTheDocument();

    await userEvent.type(screen.getByRole('textbox', { name: FIELD }), 'kiwi');

    expect(screen.getByRole('button', { name: /Nouvel article «\sKiwi\s»/ })).toBeInTheDocument();
  });

  it.each([
    ['title', () => screen.getByRole('heading', { level: 1 }), () => undefined],
    ['field', () => screen.getByRole('textbox', { name: 'Ajouter un article' }), fromList],
  ])('should offer to read the articles again, and take the focus to the %s', async (_, target, setup) => {
    setup();
    await renderPage((next) => next.on(ARTICLES, 'offline', { body: [CREAM] }));
    expect(await screen.findByRole('alert')).toHaveTextContent(UNREACHABLE);

    await click('Réessayer');

    expect(await screen.findByRole('button', { name: round('Crème entière') })).toBeInTheDocument();
    expect(target()).toHaveFocus();
  });
});
