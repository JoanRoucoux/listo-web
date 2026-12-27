import { provideHttpClient } from '@angular/common/http';
import { Component, computed, inject, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen, within } from '@testing-library/angular';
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
import { type ArticleSheetView, ListArticleSheet, type NextQuantity } from './list-article-sheet';

const LIST = 'GET /api/list?storeId=s1';
const ARTICLES = 'GET /api/articles';
const EDIT = 'PATCH /api/articles/a-milk';
const CHANGE = 'PATCH /api/list/items/milk';
const MILK = article('a-milk', 'Lait', { unit: 'volume', usualQuantity: 100 }) as Article;
const LINE = listItem('milk', { name: 'Lait', unit: 'volume', quantity: 150 }) as ListItem;
const PACKED = { ...MILK, unit: 'pack', packWord: 'bouteille', usualQuantity: 1 } as Article;
const PACKED_LINE = { ...LINE, unit: 'pack', packWord: 'bouteille', quantity: 3 } as ListItem;

@Component({
  selector: 'app-host',
  imports: [ListArticleSheet],
  template: `
    @if (listed()) {
      <app-list-article-sheet
        [article]="article()"
        [item]="item()"
        [next]="next()"
        [view]="view()"
        (closed)="closed.emit()"
        (planned)="planned.emit($event)"
        (saved)="saved.emit($event)"
      />
    }
  `,
})
class Host {
  #shoppingList = inject(ShoppingListStore);

  readonly item = input<ListItem>();
  readonly article = input<Article>();
  readonly next = input<NextQuantity>();
  readonly view = input<ArticleSheetView>('edit');
  readonly closed = output<void>();
  readonly planned = output<NextQuantity & { articleId: string }>();
  readonly saved = output<Article>();

  protected readonly listed = computed(() => !!this.#shoppingList.list());
}

describe('ListArticleSheet', () => {
  let api: FakeApi;
  const closed = vi.fn();
  const planned = vi.fn();
  const saved = vi.fn();

  const list = (revision: number, ...items: object[]): { body: object } => ({
    body: { id: 'l1', revision, first: false, items },
  });

  const open = async (
    inputs: { item?: ListItem; article?: Article; next?: NextQuantity; view?: ArticleSheetView },
    setup?: (next: FakeApi) => void,
    items: object[] = inputs.item ? [inputs.item] : [],
    articles: object[] = [MILK],
  ): Promise<void> => {
    api = listApi(items);
    api.on(ARTICLES, { body: articles });
    setup?.(api);
    const view = await render(Host, {
      inputs,
      on: { closed, planned, saved },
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

  const click = async (name: string): Promise<void> => userEvent.click(await screen.findByRole('button', { name }));
  const choose = async (unit: string): Promise<void> =>
    userEvent.selectOptions(screen.getByRole('combobox', { name: 'Se compte' }), unit);
  const quantity = (): HTMLElement => screen.getByRole('group', { name: 'Quantité' });
  const writes = (route: string): unknown[] => api.calls.filter((call) => call.route === route).map(({ body }) => body);
  const settle = async (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    closed.mockReset();
    planned.mockReset();
    saved.mockReset();
  });

  it('should take a line off the list from the sheet of the list, and never remove the article', async () => {
    await open({ item: LINE }, (next) =>
      next.on('DELETE /api/list/items/milk', { body: { listId: 'l1', revision: 2 } }),
    );
    expect(screen.queryByRole('button', { name: 'Supprimer l’article' })).not.toBeInTheDocument();

    await click('Retirer de la liste');
    TestBed.tick();

    expect(closed).toHaveBeenCalledOnce();
    expect(TestBed.inject(ShoppingListStore).notice()).toBeUndefined();
  });

  it('should close on a save that changes nothing, and write nothing', async () => {
    await open({ item: LINE });

    await click('Enregistrer');
    await settle();

    expect(closed).toHaveBeenCalledOnce();
    expect(writes(EDIT)).toEqual([]);
    expect(writes(CHANGE)).toEqual([]);
    expect(planned).not.toHaveBeenCalled();
  });

  it('should save the quantity of a line', async () => {
    await open({ item: LINE });

    await click('Plus');
    await click('Enregistrer');

    await vi.waitFor(() => expect(writes(CHANGE)).toEqual([expect.objectContaining({ quantity: 200 })]));
    expect(closed).toHaveBeenCalledOnce();
  });

  it('should say what the next tap adds for an article that is not on the list', async () => {
    await open({ article: MILK });

    await click('Plus');
    await click('Enregistrer');

    expect(planned).toHaveBeenCalledWith({ articleId: 'a-milk', unit: 'volume', quantity: 150 });
    expect(api.routes().filter((route) => route.startsWith('POST'))).toEqual([]);
  });

  it('should start from what the next tap was to add, while the unit still fits', async () => {
    await open({ article: MILK, next: { unit: 'volume', quantity: 50 } });

    expect(quantity()).toHaveTextContent('50 cl');
  });

  it('should drop a next quantity of another unit', async () => {
    await open({ article: MILK, next: { unit: 'weight', quantity: 500 } });

    expect(quantity()).toHaveTextContent('50 cl');
  });

  it.each([
    ['pot', '3 pots'],
    ['piece', '×3'],
    ['weight', '250 g'],
    ['volume', '1 bouteille'],
  ])('should keep the quantity between counted units only, choosing %s', async (unit, shown) => {
    await open({ item: PACKED_LINE }, undefined, [PACKED_LINE], [PACKED]);

    await choose(unit);

    if (unit === 'volume') {
      expect(quantity()).toHaveTextContent('50 cl');
    } else {
      expect(quantity()).toHaveTextContent(shown);
    }
  });

  it('should keep a quantity typed before another counted unit is chosen', async () => {
    await open({ item: PACKED_LINE }, undefined, [PACKED_LINE], [PACKED]);

    await click('Plus');
    await choose('piece');

    expect(quantity()).toHaveTextContent('×4');
  });

  it('should say nothing of a refused change once the sheet is gone', async () => {
    await open({ item: LINE });
    const answer = api.hold(EDIT);
    await choose('weight');
    await click('Enregistrer');

    leave();
    answer({ status: 400 });
    await settle();

    expect(writes(CHANGE)).toEqual([]);
    expect(closed).not.toHaveBeenCalled();
  });

  it('should keep the quantity typed over the one the server rewrites on a unit change', async () => {
    await open({ item: LINE }, (next) => {
      next.on(EDIT, { body: { ...MILK, unit: 'weight' } });
    });
    api.on(LIST, list(2, { ...LINE, unit: 'weight', quantity: 250 }));
    const answer = api.hold(LIST);

    await choose('weight');
    await click('Plus');
    await click('Enregistrer');
    await settle();

    expect(writes(CHANGE)).toEqual([]);
    expect(closed).not.toHaveBeenCalled();
    answer(list(2, { ...LINE, unit: 'weight', quantity: 250 }));

    await vi.waitFor(() => expect(writes(CHANGE)).toEqual([expect.objectContaining({ quantity: 300 })]));
    expect(writes(EDIT)).toEqual([{ unit: 'weight' }]);
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ unit: 'weight' }));
    expect(closed).toHaveBeenCalledOnce();
  });

  it('should keep a counted quantity when the server rewrites it', async () => {
    await open(
      { item: PACKED_LINE },
      (next) => next.on(EDIT, { body: { ...PACKED, unit: 'piece' } }),
      [PACKED_LINE],
      [PACKED],
    );
    api.on(LIST, list(2, { ...PACKED_LINE, unit: 'piece', packWord: undefined, quantity: 1 }));

    await choose('piece');
    await click('Enregistrer');

    await vi.waitFor(() => expect(writes(CHANGE)).toEqual([expect.objectContaining({ quantity: 3 })]));
  });

  it('should write the quantity of a new unit even when the list cannot be read again', async () => {
    await open({ item: LINE }, (next) => next.on(EDIT, { body: { ...MILK, unit: 'weight' } }));
    api.on(LIST, 'offline');

    await choose('weight');
    await click('Enregistrer');

    await vi.waitFor(() => expect(closed).toHaveBeenCalledOnce());
    expect(TestBed.inject(ShoppingListStore).pending()).toBeGreaterThan(0);
  });

  it('should open on the confirmation, and close rather than go back', async () => {
    await open({ article: MILK, view: 'delete' });
    expect(screen.getByRole('dialog', { name: 'Supprimer Lait\u202f?' })).toBeInTheDocument();

    await click('Annuler');

    expect(closed).toHaveBeenCalledOnce();
  });

  it('should close the confirmation opened from a slide', async () => {
    await open({ article: MILK, view: 'delete' });

    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fermer' }));

    expect(closed).toHaveBeenCalledOnce();
  });

  it('should end a lost change and then write the quantity', async () => {
    await open({ item: LINE }, (next) => next.on(EDIT, 'offline'));
    api.on(ARTICLES, { body: [{ ...MILK, unit: 'weight' }] });
    api.on(LIST, list(2, { ...LINE, unit: 'weight', quantity: 250 }));

    await choose('weight');
    await click('Plus');
    await click('Enregistrer');

    await vi.waitFor(() => expect(closed).toHaveBeenCalledOnce());
    expect(writes(CHANGE)).toEqual([expect.objectContaining({ quantity: 300 })]);
    expect(saved).toHaveBeenCalled();
  });

  it('should stay on what was typed since a lost change shows as applied', async () => {
    await open({ article: MILK }, (next) => next.on(EDIT, 'offline'));
    const answer = api.hold(ARTICLES);

    await userEvent.clear(screen.getByRole('textbox', { name: 'Nom' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Nom' }), 'Lait frais');
    await click('Enregistrer');
    await screen.findByRole('alert');
    await userEvent.type(screen.getByRole('textbox', { name: 'Nom' }), ' entier');
    answer({ body: [{ ...MILK, name: 'Lait frais' }] });

    await vi.waitFor(() => expect(saved).toHaveBeenCalled());
    expect(closed).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveValue('Lait frais entier');
  });

  it('should still write the quantity when the sheet goes before the answer', async () => {
    await open({ item: LINE }, (next) => next.on(LIST, list(1, LINE)));
    const answer = api.hold(EDIT);

    await choose('weight');
    await click('Enregistrer');
    leave();
    answer({ body: { ...MILK, unit: 'weight' } });

    await vi.waitFor(() => expect(writes(CHANGE)).toEqual([expect.objectContaining({ quantity: 250 })]));
    expect(saved).not.toHaveBeenCalled();
  });

  it('should say nothing more once closed while the list is read after a lost answer', async () => {
    await open({ item: LINE }, (next) => next.on(EDIT, 'offline'));
    api.on(ARTICLES, { body: [{ ...MILK, unit: 'weight' }] });
    const answer = api.hold(LIST);
    await choose('weight');
    await click('Enregistrer');
    await vi.waitFor(() => expect(api.routes().filter((route) => route === LIST).length).toBeGreaterThan(1));

    leave();
    answer(list(2, LINE));
    await settle();

    expect(saved).not.toHaveBeenCalled();
  });

  it('should keep the quantity chosen when someone else changes the line', async () => {
    await open({ item: LINE });
    await click('Plus');
    api.on(LIST, list(2, { ...LINE, quantity: 20 }));

    await TestBed.inject(ShoppingListStore).load();
    TestBed.tick();

    expect(quantity()).toHaveTextContent('2 L');
  });

  it('should save a name without writing over the quantity someone else has set', async () => {
    await open({ item: LINE }, (next) => next.on(EDIT, { body: { ...MILK, name: 'Lait entier' } }));
    api.on(LIST, list(2, { ...LINE, quantity: 300 }));
    await TestBed.inject(ShoppingListStore).load();
    TestBed.tick();
    expect(quantity()).toHaveTextContent('3 L');

    const name = screen.getByRole('textbox', { name: 'Nom' });
    await userEvent.clear(name);
    await userEvent.type(name, 'Lait entier');
    await click('Enregistrer');

    await vi.waitFor(() => expect(closed).toHaveBeenCalled());
    expect(writes(EDIT)).toEqual([{ name: 'Lait entier' }]);
    expect(writes(CHANGE)).toEqual([]);
  });

  it('should find the quantity of the line again when the unit goes back to what it was', async () => {
    await open({ item: LINE });

    await choose('weight');
    await choose('volume');

    expect(quantity()).toHaveTextContent('1,5 L');
  });

  it('should stay open on a line that someone else takes', async () => {
    await open({ item: LINE });
    api.on(LIST, list(2, { ...LINE, takenAt: '2026-12-22T09:00:00Z', takenBy: { id: 'm2', firstName: 'Sam' } }));

    await TestBed.inject(ShoppingListStore).load();
    TestBed.tick();

    expect(screen.getByRole('dialog', { name: 'Modifier' })).toBeInTheDocument();
    expect(closed).not.toHaveBeenCalled();
  });

  it('should show a line whose article the catalogue does not hold, and close its fields', async () => {
    await open({ item: { ...LINE, articleId: 'local:k1' } }, undefined, undefined, []);

    expect(screen.getByRole('textbox', { name: 'Nom' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should tell that the article is gone, and save nothing', async () => {
    await open({ article: MILK }, undefined, [], []);

    expect(screen.getByRole('alert')).toHaveTextContent('Cet article a été supprimé par un autre membre du foyer.');
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  });
});
