import { provideHttpClient } from '@angular/common/http';
import { Component, computed, inject, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import type { Article, ListItem } from '@core/api-client/listoAPI.schemas';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { SessionStore } from '@core/session/session-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { article, listApi, listItem, sessionStub } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import { ListArticleSheet } from './list-article-sheet';

const LIST = 'GET /api/list?storeId=s1';
const ARTICLES = 'GET /api/articles';
const EDIT = 'PATCH /api/articles/a-milk';
const MILK = article('a-milk', 'Lait', { unit: 'volume', usualQuantity: 100 }) as Article;
const LINE = listItem('milk', { name: 'Lait', unit: 'volume', quantity: 150 }) as ListItem;

@Component({
  selector: 'app-host',
  imports: [ListArticleSheet],
  template: `
    @if (listed()) {
      <app-list-article-sheet
        [article]="article()"
        [item]="item()"
        (closed)="closed.emit()"
        (saved)="saved.emit($event)"
      />
    }
  `,
})
class Host {
  #shoppingList = inject(ShoppingListStore);

  readonly item = input<ListItem>();
  readonly article = input<Article>();
  readonly closed = output<void>();
  readonly saved = output<Article>();

  protected readonly listed = computed(() => !!this.#shoppingList.list());
}

describe('ListArticleSheet', () => {
  let api: FakeApi;
  const closed = vi.fn();
  const saved = vi.fn();

  const open = async (
    inputs: { item?: ListItem; article?: Article },
    setup?: (next: FakeApi) => void,
    items: object[] = inputs.item ? [inputs.item] : [],
  ): Promise<void> => {
    api = listApi(items);
    api.on(ARTICLES, { body: [MILK] });
    setup?.(api);
    const view = await render(Host, {
      inputs,
      on: { closed, saved },
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french } })],
      providers: [
        provideHttpClient(),
        provideTranslocoScope('list'),
        { provide: SessionStore, useValue: sessionStub() },
      ],
    });
    leave = () => view.fixture.destroy();
    await screen.findByRole('dialog');
    await vi.waitFor(() => expect(TestBed.inject(CatalogueStore).loaded()).toBe(true));
    TestBed.tick();
  };

  let leave = (): void => undefined;

  const click = async (name: string | RegExp): Promise<void> =>
    userEvent.click(await screen.findByRole('button', { name }));
  const units = async (): Promise<void> => click(/^Unité/);
  const pick = async (name: string): Promise<void> => userEvent.click(screen.getByRole('button', { name }));
  const edits = (): unknown[] => api.calls.filter(({ route }) => route === EDIT).map(({ body }) => body);
  const sheet = (name: string): HTMLElement => screen.getByRole('dialog', { name });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    closed.mockReset();
    saved.mockReset();
  });

  it('should say which recipes a line is for, rather than who added it', async () => {
    const item = { ...LINE, recipeIds: ['curry'] };
    await open({ item }, (next) =>
      next.on(LIST, {
        body: {
          id: 'l1',
          revision: 1,
          first: false,
          items: [item],
          recipes: [{ recipeId: 'curry', name: 'Curry', servings: 2 }],
        },
      }),
    );

    expect(screen.getByText(/^Pour.*Curry$/)).toBeInTheDocument();
    expect(screen.queryByText(/^Ajouté par/)).not.toBeInTheDocument();
  });

  it('should say nothing of an origin for an article that is not on the list', async () => {
    await open({ article: MILK });

    expect(sheet('Lait')).not.toHaveTextContent(/Ajouté par|Pour :/);
    expect(screen.getByRole('button', { name: 'Ajouter 1 L à la liste' })).toBeInTheDocument();
  });

  it('should write the unit at once, and show the quantity the server gives the line', async () => {
    let lines: object[] = [LINE];
    await open({ item: LINE }, (next) => {
      next.on(EDIT, { body: { ...MILK, unit: 'weight' } });
      lines = [{ ...LINE, unit: 'weight', quantity: 250 }];
    });
    api.on(LIST, { body: { id: 'l1', revision: 2, first: false, items: lines } });
    api.on(ARTICLES, { body: [{ ...MILK, unit: 'weight' }] });

    await units();
    expect(sheet('Ça se compte en quoi\u202f?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Au volume', pressed: true })).toBeInTheDocument();
    await pick('Au poids');

    expect(edits()).toEqual([{ unit: 'weight' }]);
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ unit: 'weight' }));
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Enregistrer 250 g' })).toBeInTheDocument());
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^Unité/ })).toHaveFocus());
  });

  it('should write the word of a pack', async () => {
    await open({ article: MILK }, (next) =>
      next.on(EDIT, { body: { ...MILK, unit: 'pack', packWord: 'bouteille', usualQuantity: 1 } }),
    );

    await units();
    await pick('Bouteille');

    expect(edits()).toEqual([{ unit: 'pack', packWord: 'bouteille' }]);
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^Unité/ })).toHaveTextContent('bouteille'));
  });

  it('should write nothing for the unit it has already', async () => {
    await open({ article: MILK });
    await units();

    await pick('Au volume');
    TestBed.tick();

    expect(edits()).toEqual([]);
    expect(sheet('Lait')).toBeInTheDocument();
  });

  it('should stay on the units and say why the change was refused', async () => {
    await open({ article: MILK }, (next) => next.on(EDIT, { status: 400 }));
    await units();

    await pick('Au poids');

    expect(await screen.findByRole('alert')).toHaveTextContent('Le changement n’a pas pu être enregistré.');
    expect(sheet('Ça se compte en quoi\u202f?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Au volume', pressed: true })).toBeInTheDocument();
    expect(saved).not.toHaveBeenCalled();
    await click('Retour');
    expect(sheet('Lait')).toBeInTheDocument();
  });

  it('should keep the quantity chosen when someone else changes the line', async () => {
    await open({ item: LINE });
    await userEvent.click(screen.getByRole('button', { name: 'Plus' }));
    const chosen = screen.getByRole('button', { name: /^Enregistrer/ }).textContent;
    api.on(LIST, { body: { id: 'l1', revision: 2, first: false, items: [{ ...LINE, quantity: 20 }] } });

    await TestBed.inject(ShoppingListStore).load();
    TestBed.tick();

    expect(screen.getByRole('button', { name: /^Enregistrer/ })).toHaveTextContent(chosen.trim());
  });

  it('should stay open on a line that someone else takes', async () => {
    await open({ item: LINE });
    api.on(LIST, {
      body: {
        id: 'l1',
        revision: 2,
        first: false,
        items: [{ ...LINE, takenAt: '2026-12-22T09:00:00Z', takenBy: { id: 'm2', firstName: 'Sam' } }],
      },
    });

    await TestBed.inject(ShoppingListStore).load();
    TestBed.tick();

    expect(sheet('Lait')).toBeInTheDocument();
    expect(closed).not.toHaveBeenCalled();
  });

  it('should show a line whose article the catalogue does not hold, and close its rows', async () => {
    await open({ item: { ...LINE, articleId: 'local:k1' } }, (next) => next.on(ARTICLES, { body: [] }));

    expect(sheet('Lait')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Unité/ })).toBeDisabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should tell that the article is gone, and add nothing', async () => {
    await open({ article: MILK }, (next) => next.on(ARTICLES, { body: [] }));

    expect(screen.getByRole('alert')).toHaveTextContent('Cet article a été supprimé par un autre membre du foyer.');
    expect(screen.getByRole('button', { name: /^Ajouter/ })).toBeDisabled();
  });

  it('should close once on a removal it made itself', async () => {
    await open({ item: LINE }, (next) =>
      next.on('DELETE /api/list/items/milk', { body: { listId: 'l1', revision: 2 } }),
    );

    await click('Retirer de la liste');
    TestBed.tick();

    expect(closed).toHaveBeenCalledOnce();
    expect(TestBed.inject(ShoppingListStore).notice()).toBeUndefined();
  });

  it('should drop the drag of a secondary view once back on the main one', async () => {
    await open({ article: MILK });
    await units();
    const panel = sheet('Ça se compte en quoi\u202f?');
    panel.style.translate = '0 300px';

    await click('Fermer');

    expect(sheet('Lait').style.translate).toBe('');
    expect(closed).not.toHaveBeenCalled();
    await click('Fermer');
    expect(closed).toHaveBeenCalled();
  });

  const packed = { ...MILK, unit: 'pack', packWord: 'bouteille', usualQuantity: 1 };
  const PACKED_LINE = { ...LINE, unit: 'pack', packWord: 'bouteille', quantity: 1 };
  const list = (revision: number, line: object): { body: object } => ({
    body: { id: 'l1', revision, first: false, items: [line] },
  });

  it.each([
    ['another counted unit', 'À la pièce', { unit: 'piece', packWord: undefined }, 'Enregistrer ×2'],
    ['a measured unit', 'Au poids', { unit: 'weight', packWord: undefined, quantity: 250 }, 'Enregistrer 250 g'],
  ])('should keep or drop the quantity picked for %s', async (_, unit, change, button) => {
    await open({ item: PACKED_LINE as unknown as ListItem }, (next) => next.on(ARTICLES, { body: [packed] }), [
      PACKED_LINE,
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'Plus' }));
    expect(screen.getByRole('button', { name: 'Enregistrer 2 bouteilles' })).toBeInTheDocument();
    api.on(EDIT, { body: { ...packed, ...change } });
    api.on(LIST, list(2, { ...PACKED_LINE, ...change }));
    api.on(ARTICLES, { body: [{ ...packed, ...change }] });

    await units();
    await pick(unit);

    expect(await screen.findByRole('button', { name: button })).toBeInTheDocument();
  });

  it('should stay on the units until the list is read again', async () => {
    await open({ item: LINE }, (next) => next.on(EDIT, { body: { ...MILK, unit: 'weight' } }));
    const answer = api.hold(LIST);
    await units();
    await pick('Au poids');
    await vi.waitFor(() => expect(saved).not.toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve));

    expect(sheet('Ça se compte en quoi\u202f?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retour' })).toBeDisabled();
    answer(list(2, { ...LINE, unit: 'weight', quantity: 250 }));

    expect(await screen.findByRole('button', { name: 'Enregistrer 250 g' })).toBeInTheDocument();
  });

  it('should go back all the same when the list cannot be read', async () => {
    await open({ item: LINE }, (next) => next.on(EDIT, { body: { ...MILK, unit: 'weight' } }));
    api.on(LIST, 'offline');

    await units();
    await pick('Au poids');

    await vi.waitFor(() => expect(sheet('Lait')).toBeInTheDocument());
    expect(saved).toHaveBeenCalled();
  });

  it('should say nothing more once closed while the list is read after a lost answer', async () => {
    await open({ item: LINE }, (next) => next.on(EDIT, 'offline'));
    api.on(ARTICLES, { body: [{ ...MILK, unit: 'weight' }] });
    const answer = api.hold(LIST);
    await units();
    await pick('Au poids');
    await vi.waitFor(() => expect(api.routes().filter((route) => route === LIST).length).toBeGreaterThan(1));

    leave();
    answer(list(2, LINE));
    await new Promise((resolve) => setTimeout(resolve));

    expect(saved).not.toHaveBeenCalled();
  });
});
