import { SpyLocation } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';

import { screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import { listItem, shoppingList } from '@shared/testing/list-fixtures';

import {
  ARTICLES,
  CREAM,
  UNREACHABLE,
  click,
  renderPage,
  reset,
  restore,
  row,
  rows,
  shown,
  tags,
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
  });

  it('should be ready to type and lead back when the list opens it', async () => {
    fromList();
    await shown();

    expect(screen.getByRole('textbox', { name: 'Ajouter un article' })).toHaveFocus();
    expect(screen.getByRole('heading', { level: 1, name: 'Articles' })).toHaveClass('sr-only');
    expect(screen.getByRole('link', { name: 'Fermer' })).toHaveAttribute('href', '/');
    expect(rows()).toHaveLength(7);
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

  it('should add from an aisle in one tap, and keep the focus on the row', async () => {
    const { api } = await shown((next) =>
      next.on(ADD, {
        body: { listId: 'l1', revision: 2, item: listItem('i1', { articleId: 'cream', unit: 'volume', quantity: 40 }) },
      }),
    );

    await click('Ajouter Crème entière');

    expect(api.calls.find(({ route }) => route === ADD)?.body).toMatchObject({ articleId: 'cream', quantity: 40 });
    expect(tags()).toEqual(['40 cl sur la liste']);
    expect(screen.queryByRole('button', { name: 'Ajouter Crème entière' })).not.toBeInTheDocument();
    expect(screen.getByTestId('article-announcer')).toHaveTextContent('Crème entière. Ajouté 40 cl');
    await vi.waitFor(() => expect(row('Crème entière')).toHaveFocus());
  });

  it.each([
    ['plus', 'Ajouter Crème entière', async () => undefined],
    ['the panel', 'Ajouter 40 cl', async () => userEvent.click(row('Crème entière'))],
  ])('should add once on a double touch of %s', async (_, name, open) => {
    const { api } = await shown((next) => void next.hold(ADD));
    await vi.waitFor(() => expect(TestBed.inject(ShoppingListStore).list()).toBeDefined());
    TestBed.tick();
    await open();
    const button = screen.getByRole('button', { name });

    button.click();
    button.click();

    await vi.waitFor(() => expect(tags()).toEqual(['40 cl sur la liste']));
    expect(api.routes().filter((route) => route === ADD)).toHaveLength(1);
  });

  it('should tell what is on the list, and change it from there', async () => {
    await shown((next) => {
      next.on(LIST, {
        body: shoppingList([
          listItem('i1', { articleId: 'cream', name: 'Crème entière', unit: 'volume', quantity: 80 }),
        ]),
      });
      next.on('DELETE /api/list/items/i1', { body: { listId: 'l1', revision: 2 } });
    });
    await vi.waitFor(() => expect(tags()).toEqual(['80 cl sur la liste']));

    await userEvent.click(row('Crème entière'));
    await click('Modifier ou retirer de la liste');
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Retirer de la liste' }));

    expect(await screen.findByRole('button', { name: 'Ajouter Crème entière' })).toBeInTheDocument();
    await vi.waitFor(() => expect(row('Crème entière')).toHaveFocus());
  });

  it('should keep the place and the keyboard closed after an undo, even opened from the list', async () => {
    fromList();
    await shown((next) => {
      next.on(LIST, { body: shoppingList([listItem('i1', { articleId: 'cream', name: 'Crème entière' })]) });
      next.on('DELETE /api/list/items/i1', { body: { listId: 'l1', revision: 2 } });
      next.hold(ADD);
    });
    await vi.waitFor(() => expect(tags()).toHaveLength(1));
    await userEvent.click(row('Crème entière'));
    await click('Modifier ou retirer de la liste');
    await click('Retirer de la liste');

    expect(await screen.findByText('Vous avez retiré Crème entière')).toBeInTheDocument();
    await click('Annuler');

    await vi.waitFor(() => expect(row('Crème entière')).toHaveFocus());
  });

  it('should open one panel at a time', async () => {
    await shown();

    await userEvent.click(row('Crème entière'));
    await userEvent.click(row('Beurre doux'));

    expect(screen.getAllByRole('button', { expanded: true })).toEqual([row('Beurre doux')]);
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

    expect(await screen.findByRole('button', { name: 'Ajouter Crème entière' })).toBeInTheDocument();
    expect(target()).toHaveFocus();
  });
});
