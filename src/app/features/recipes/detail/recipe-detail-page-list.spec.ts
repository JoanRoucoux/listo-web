import { TestBed } from '@angular/core/testing';

import { screen, waitFor } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ingredient, recipe } from '@core/recipes/recipe-fixtures';
import { RecipesStore } from '@core/recipes/recipes-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { listItem, shoppingList } from '@shared/testing/list-fixtures';

import { RECIPES, click, renderScreen, sheet } from '../recipes-page-harness';
import { RecipeDetailPage } from './recipe-detail-page';

const ADDITION = 'POST /api/list/additions?storeId=s1';
const WITHDRAWAL = 'DELETE /api/list/recipes/curry?storeId=s1';

const CURRY = recipe('curry', 'Curry', {
  ingredients: [
    ingredient('Riz', { aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 300 }),
    ingredient('Sel', { aisle: 'grocery', measure: 'pinch', amount: 1 }),
  ],
});

const RICE = listItem('rice', {
  articleId: 'a-Riz',
  name: 'Riz',
  unit: 'weight',
  quantity: 450,
  recipeIds: ['curry'],
});

const LISTED = { list: [RICE], listOverrides: { recipes: [{ recipeId: 'curry', name: 'Curry', servings: 6 }] } };

const render = (setup: Parameters<typeof renderScreen>[1] = {}): ReturnType<typeof renderScreen> =>
  renderScreen(RecipeDetailPage, { recipes: [CURRY], recipeId: 'curry', ...setup });

const bodies = (api: FakeApi, route: string): unknown[] =>
  api.calls.filter((call) => call.route === route).map((call) => call.body);

const emptied = (api: FakeApi): void => api.on(WITHDRAWAL, { body: shoppingList([], { revision: 3 }) });

describe('RecipeDetailPage and the list', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('offers to add the recipe, for the portions chosen, and to cook it', async () => {
    const { api } = await render({
      before: (next) => next.on(ADDITION, { body: shoppingList([RICE], { revision: 2, ...LISTED.listOverrides }) }),
    });

    const add = await screen.findByRole('button', { name: /Ajouter à la liste/ });
    expect(add).toHaveTextContent('Ajouter à la liste');
    expect(add).toHaveTextContent('1 article');
    expect(screen.getByRole('link', { name: /^Cuisiner/ })).toHaveAttribute('href', '/recipes/curry/cook?servings=4');
    await click('Une portion de plus');
    await click('Une portion de plus');
    await click(/Ajouter à la liste/);

    const dialog = await sheet('Curry');
    expect(dialog.getByRole('group', { name: 'Portions' })).toHaveTextContent('6');
    expect(dialog.getByRole('button', { name: /^Riz/ })).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Ajouter 1 article à la liste' }));
    const added = await sheet('Sur la liste Lidl');
    expect(bodies(api, ADDITION)[0]).toMatchObject({
      recipes: [{ recipeId: 'curry', servings: 6 }],
      lines: [{ articleId: 'a-Riz', quantity: 450, recipeId: 'curry' }],
      skipped: 1,
    });
    await userEvent.click(added.getAllByRole('button', { name: 'Fermer' }).at(-1)!);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('pour 6 portions')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('link', { name: /^Cuisiner/ })).toHaveFocus());
  });

  it('keeps the portions chosen when the sheet is closed, and the focus on what opened it', async () => {
    await render();

    await click('Une portion de plus');
    await click(/Ajouter à la liste/);
    await userEvent.click((await sheet('Curry')).getByRole('button', { name: 'Fermer' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Portions' })).toHaveTextContent('5');
    expect(screen.getByRole('button', { name: /Ajouter à la liste/ })).toHaveFocus();
  });

  it('says the recipe is on the list, for the portions it was added for', async () => {
    await render(LISTED);

    expect(await screen.findByText('pour 6 portions')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Portions' })).toHaveTextContent('6');
    expect(screen.getByRole('button', { name: 'Retirer de la liste' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /Ajouter à la liste|Mettre à jour/ })).not.toBeInTheDocument();

    await click('Une portion de moins');

    expect(screen.getByRole('button', { name: /Mettre à jour/ })).toHaveTextContent('pour 5 portions');
    expect(screen.queryByRole('button', { name: 'Retirer de la liste' })).not.toBeInTheDocument();

    await click(/Mettre à jour/);
    expect((await sheet('Curry')).getByRole('group', { name: 'Portions' })).toHaveTextContent('5');
  });

  it('takes the recipe back, then adds the same thing again on demand', async () => {
    const { api } = await render({
      ...LISTED,
      before: (next) => {
        emptied(next);
        next.on(ADDITION, { body: shoppingList([RICE], { revision: 4, ...LISTED.listOverrides }) });
      },
    });

    await click('Retirer de la liste');

    expect(await screen.findByText('Recette retirée de la liste')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /Ajouter à la liste|Mettre à jour/ })).toHaveFocus());

    await click('Annuler');

    expect(await screen.findByText('pour 6 portions')).toBeInTheDocument();
    expect(screen.queryByText('Recette retirée de la liste')).not.toBeInTheDocument();
    expect(bodies(api, ADDITION)).toEqual([
      {
        mutationId: expect.any(String),
        recipes: [{ recipeId: 'curry', servings: 6 }],
        lines: [{ articleId: 'a-Riz', quantity: 450, recipeId: 'curry' }],
        skipped: 0,
      },
    ]);
    await waitFor(() => expect(screen.getByRole('link', { name: /^Cuisiner/ })).toHaveFocus());
  });

  it('keeps the way back after a failure, with the same mutation id, and drops it on request', async () => {
    const { api } = await render({
      ...LISTED,
      before: (next) => {
        emptied(next);
        next.on(ADDITION, { status: 503 });
      },
    });

    await click('Retirer de la liste');
    await click('Annuler');
    expect(await screen.findByRole('alert')).toHaveTextContent('Listo ne répond pas. Réessayez dans un instant.');
    await click('Annuler');
    await waitFor(() => expect(bodies(api, ADDITION)).toHaveLength(2));
    const [first, second] = bodies(api, ADDITION) as { mutationId: string }[];
    expect(second!.mutationId).toBe(first!.mutationId);

    await click('Fermer');
    expect(screen.queryByText('Recette retirée de la liste')).not.toBeInTheDocument();
  });

  it('drops the way back once the recipe is on the list again', async () => {
    const { api } = await render({ ...LISTED, before: emptied });
    await click('Retirer de la liste');
    await screen.findByText('Recette retirée de la liste');

    api.on('GET /api/list?storeId=s1', { body: shoppingList([RICE], { revision: 9, ...LISTED.listOverrides }) });
    await TestBed.inject(ShoppingListStore).load();

    await waitFor(() => expect(screen.queryByText('Recette retirée de la liste')).not.toBeInTheDocument());
  });

  it('says why the recipe was not taken back', async () => {
    await render({ ...LISTED, before: (next) => next.on(WITHDRAWAL, { status: 503 }) });

    await click('Retirer de la liste');

    expect(await screen.findByRole('alert')).toHaveTextContent('Listo ne répond pas. Réessayez dans un instant.');
    expect(screen.queryByText('Recette retirée de la liste')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Retirer de la liste' })).toHaveFocus());
  });

  it('keeps what the sheet shows when the recipe changes underneath, and leaves once it is removed', async () => {
    const { api } = await render();
    await click(/Ajouter à la liste/);

    api.on(RECIPES, { body: [recipe('curry', 'Curry', { ingredients: [ingredient('Lait')] })] });
    await TestBed.inject(RecipesStore).load();
    expect(await (await sheet('Curry')).findByRole('button', { name: /^Lait/ })).toBeInTheDocument();

    api.on(RECIPES, { body: [] });
    await TestBed.inject(RecipesStore).load();

    expect(await screen.findByRole('heading', { name: 'Cette recette n’existe plus.' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('follows the portions chosen in the sheet', async () => {
    await render();

    await click(/Ajouter à la liste/);
    await userEvent.click((await sheet('Curry')).getByRole('button', { name: 'Une portion de plus' }));
    await userEvent.click((await sheet('Curry')).getByRole('button', { name: 'Fermer' }));

    expect(screen.getByRole('group', { name: 'Portions' })).toHaveTextContent('5');
  });

  it('cannot withdraw without a network, and says so', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await render(LISTED);
    const withdraw = await screen.findByRole('button', { name: 'Retirer de la liste' });
    window.dispatchEvent(new Event('offline'));

    await waitFor(() => expect(withdraw).toBeDisabled());
    expect(screen.getByText(/Hors connexion/)).toBeInTheDocument();
  });

  it('gives the focus back after a button lost it while waiting', async () => {
    let release: (reply?: { status: number }) => void = () => undefined;
    await render({ ...LISTED, before: (next) => (release = next.hold(WITHDRAWAL)) });

    await click('Retirer de la liste');
    (document.activeElement as HTMLElement).blur();
    release({ status: 503 });

    await waitFor(() => expect(screen.getByRole('button', { name: 'Retirer de la liste' })).toHaveFocus());
  });

  it('lets the way back leave after a while', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await render({ ...LISTED, before: emptied });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: 'Retirer de la liste' }));
    await screen.findByText('Recette retirée de la liste');
    (document.activeElement as HTMLElement).blur();

    await vi.advanceTimersByTimeAsync(21_000);
    TestBed.tick();

    await waitFor(() => expect(screen.queryByText('Recette retirée de la liste')).not.toBeInTheDocument());
    vi.useRealTimers();
  });

  it('takes back a recipe listed for more portions than the page offers', async () => {
    const { api } = await render({
      list: [RICE],
      listOverrides: { recipes: [{ recipeId: 'curry', name: 'Curry', servings: 28 }] },
      before: emptied,
    });

    expect(await screen.findByText('pour 28 portions')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Portions' })).toHaveTextContent('20');
    await click('Retirer de la liste');

    expect(bodies(api, WITHDRAWAL)).toHaveLength(1);
  });

  it('forgets the failure once the list shows that the recipe was taken back after all', async () => {
    const { api } = await render({ ...LISTED, before: (next) => next.on(WITHDRAWAL, { status: 503 }) });
    await click('Retirer de la liste');
    await screen.findByRole('alert');

    api.on('GET /api/list?storeId=s1', { body: shoppingList([], { revision: 9 }) });
    await TestBed.inject(ShoppingListStore).load();

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('forgets the failure once the list shows that the recipe came back after all', async () => {
    const { api } = await render({
      ...LISTED,
      before: (next) => {
        emptied(next);
        next.on(ADDITION, { status: 503 });
      },
    });
    await click('Retirer de la liste');
    await click('Annuler');
    await screen.findByRole('alert');

    api.on('GET /api/list?storeId=s1', { body: shoppingList([RICE], { revision: 9, ...LISTED.listOverrides }) });
    await TestBed.inject(ShoppingListStore).load();

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('drops the way back once another store is shown', async () => {
    const { api } = await render({ ...LISTED, before: emptied });
    await click('Retirer de la liste');
    await screen.findByText('Recette retirée de la liste');
    api.on('GET /api/list?storeId=s2', { body: shoppingList([], { revision: 3, storeId: 's2' }) });

    TestBed.inject(ShoppingListStore).select('s2');

    await waitFor(() => expect(screen.queryByText('Recette retirée de la liste')).not.toBeInTheDocument());
  });

  it('drops the way back once the list was finished elsewhere', async () => {
    const { api } = await render({ ...LISTED, before: emptied });
    await click('Retirer de la liste');
    await screen.findByText('Recette retirée de la liste');

    api.on('GET /api/list?storeId=s1', { body: shoppingList([], { id: 'l2', revision: 1 }) });
    await TestBed.inject(ShoppingListStore).load();

    await waitFor(() => expect(screen.queryByText('Recette retirée de la liste')).not.toBeInTheDocument());
  });

  it('leaves no error behind when it is left during a withdrawal', async () => {
    let release: (reply?: { status: number }) => void = () => undefined;
    const { api, leave } = await render({ ...LISTED, before: (next) => (release = next.hold(WITHDRAWAL)) });
    await click('Retirer de la liste');
    await waitFor(() => expect(bodies(api, WITHDRAWAL)).toHaveLength(1));

    leave();
    release({ status: 503 });
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
});
