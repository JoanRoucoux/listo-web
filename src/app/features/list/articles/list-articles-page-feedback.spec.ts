import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { type RenderResult, render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { SessionStore } from '@core/session/session-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { FakeApi, Reply } from '@shared/testing/fake-api';
import { article, listApi, listItem, sessionStub, shoppingList } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import { ListFeedbackStore } from '../feedback/list-feedback-store';
import { ListArticlesPage } from './list-articles-page';

const ADD = 'POST /api/list/items?storeId=s1';
const ARTICLES = 'GET /api/articles';
const EGGS = article('eggs', 'Œufs', { usualQuantity: 6 });
const added: Reply = { body: { listId: 'l1', revision: 2, item: listItem('i1', { articleId: 'eggs' }) } };

describe('ListArticlesPage, messages and focus', () => {
  let api: FakeApi;

  const renderPage = async (setup?: (next: FakeApi) => void): Promise<RenderResult<ListArticlesPage>> => {
    api = listApi([]);
    api.on(ARTICLES, { body: [EGGS] });
    setup?.(api);
    const view = await render(ListArticlesPage, {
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
    return view;
  };

  const field = (): HTMLElement => screen.getByRole('textbox', { name: 'Ajouter ou chercher un article' });
  const type = async (text: string): Promise<void> => userEvent.type(field(), text);
  const click = async (name: string | RegExp): Promise<void> =>
    userEvent.click(await screen.findByRole('button', { name }));
  const announced = (): HTMLElement => screen.getByTestId('article-announcer');
  const pickUnit = async (name: string): Promise<void> => userEvent.click(screen.getByRole('radio', { name }));

  afterEach(() => vi.unstubAllGlobals());

  it('should keep the chosen quantity when the catalogue answers', async () => {
    await renderPage();
    await type('oe');
    await screen.findByRole('button', { name: 'Ajouter Œufs' });
    const release = api.hold(ARTICLES);
    const catalogue = TestBed.inject(CatalogueStore);
    catalogue.reload();
    TestBed.tick();
    await click(/^Œufs/);
    await pickUnit('×12');

    release({ body: [{ ...EGGS, uses: 3 }] });
    await vi.waitFor(() => expect(catalogue.articles()[0]).toMatchObject({ uses: 3 }));
    TestBed.tick();

    expect(screen.getByRole('button', { name: 'Ajouter ×12' })).toBeInTheDocument();
  });

  it('should announce an addition', async () => {
    await renderPage((next) => next.on(ADD, added));
    await type('oe');

    await click('Ajouter Œufs');

    await vi.waitFor(() => expect(announced()).toHaveTextContent('Œufs. Ajouté ×6'));
    expect(announced()).toHaveAttribute('aria-live', 'polite');
  });

  it('should announce a new article and put the focus on what it says', async () => {
    await renderPage((next) => next.on(ADD, added));
    await type('houmous');
    await click(/Nouvel article/);
    await click('Frais');

    await click('Ajouter à la liste');

    const done = await screen.findByRole('heading', { level: 1, name: /^Ajouté au rayon Frais/ });
    await vi.waitFor(() => expect(done).toHaveFocus());
    expect(announced()).toHaveTextContent(/^Houmous\. Ajouté au rayon Frais/);
  });

  it('should give the focus back to the field after "Retour aux suggestions"', async () => {
    await renderPage();
    await type('houmous');
    await click(/Nouvel article/);

    await click('Retour aux suggestions');

    await vi.waitFor(() => expect(field()).toHaveFocus());
  });

  it('should keep a refusal that arrives after the screen was left', async () => {
    let release!: (reply: Reply) => void;
    const view = await renderPage((next) => (release = next.hold(ADD)));
    await type('oe');
    await click('Ajouter Œufs');

    view.fixture.destroy();
    release({ status: 400 });

    await vi.waitFor(() => expect(TestBed.inject(ShoppingListStore).notice()).toBe('failed'));
  });

  it('should give the focus back to the row after removing from the sheet, then after "Annuler"', async () => {
    await renderPage((next) => {
      next.on('GET /api/list?storeId=s1', {
        body: shoppingList([listItem('i1', { articleId: 'eggs', name: 'Œufs' })]),
      });
      next.on('DELETE /api/list/items/i1', { body: { listId: 'l1', revision: 2 } });
      next.on(ADD, added);
    });
    await type('oe');
    await click(/^Œufs/);
    await click('Modifier ou retirer de la liste');

    await click('Retirer de la liste');
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^Œufs/ })).toHaveFocus());
    await click('Annuler');

    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^Œufs/ })).toHaveFocus());
  });

  it('should not bring the undo of the list along', async () => {
    const dropped = vi.spyOn(ListFeedbackStore.prototype, 'dismissRemoved');

    await renderPage();

    expect(dropped).toHaveBeenCalled();
    dropped.mockRestore();
  });

  it('should start the stepper over when the unit changes', async () => {
    await renderPage();
    await type('houmous');
    await click(/Nouvel article/);
    await pickUnit('Au poids');
    await pickUnit('À la pièce');
    const more = screen.getByRole('button', { name: 'Plus' });
    for (let step = 1; step < 99; step += 1) {
      more.click();
      TestBed.tick();
    }

    expect(more).toBeDisabled();
  });
});
