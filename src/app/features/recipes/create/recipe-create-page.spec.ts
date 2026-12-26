import { TestBed } from '@angular/core/testing';

import { fireEvent, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { Logger } from '@core/logger/logger';
import { ingredient, recipe } from '@core/recipes/recipe-fixtures';
import { RecipesStore } from '@core/recipes/recipes-store';

import { CREATE, IMPORT, bodyOf, click, renderScreen, sheet, type } from '../recipes-page-harness';
import { RecipeCreatePage } from './recipe-create-page';

const ADDRESS = 'https://recettes.example/risotto';
const IMPORTED = {
  name: 'Risotto',
  site: 'recettes.example',
  sourceUrl: ADDRESS,
  servings: 4,
  minutes: 40,
  steps: ['Émincer <img src=x>.'],
  ingredients: [
    { name: 'Riz', articleId: 'a3', aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 320 },
    { name: 'Vin blanc', unit: 'volume', measure: 'volume', amount: 10 },
  ],
};

type Leaving = { canLeave: () => boolean | Promise<boolean> };

const render = async (): ReturnType<typeof renderScreen> => renderScreen(RecipeCreatePage);

const imported = async (body: object = IMPORTED): ReturnType<typeof renderScreen> => {
  const view = await render();
  view.api.on(IMPORT, { body });
  await type('Lien de la recette', ADDRESS);
  await click('Récupérer la recette');
  return view;
};

describe('RecipeCreatePage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should ask for a link or a name, and leave by the close button', async () => {
    const { navigate, instance } = await render();

    const dialog = await sheet('Nouvelle recette');
    expect(dialog.getByRole('radio', { name: 'Depuis un lien' })).toBeChecked();
    expect(dialog.getByRole('button', { name: 'Récupérer la recette' })).toBeDisabled();
    expect((instance as Leaving).canLeave()).toBe(true);
    await userEvent.click(dialog.getByRole('button', { name: 'Fermer' }));

    expect(navigate).toHaveBeenCalledWith('/recipes', { replaceUrl: true });
  });

  it('should preview a page and file what has no aisle before adding it', async () => {
    const { api, navigate } = await imported();
    api.on(CREATE, { status: 201, body: recipe('r1', 'Risotto') });

    const dialog = await sheet('Risotto');
    expect(bodyOf(api, IMPORT)).toEqual({ url: ADDRESS });
    expect(dialog.getByText('recettes.example')).toBeInTheDocument();
    expect(dialog.getByText('4 portions · 40 min')).toBeInTheDocument();
    expect(dialog.getByText('1 étape récupérée')).toBeInTheDocument();
    expect(dialog.getByText('À ranger : choisissez un rayon')).toBeInTheDocument();
    const add = dialog.getByRole('button', { name: 'Ajouter aux recettes' });
    expect(add).toBeDisabled();

    await userEvent.click(
      within(dialog.getByRole('group', { name: 'Rayon de Vin blanc' })).getByRole('button', { name: 'Boissons' }),
    );
    expect(dialog.queryByRole('group', { name: 'Rayon de Vin blanc' })).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: /^Vin blanc/ }));
    expect(add).toBeDisabled();
    await userEvent.click(
      within(dialog.getByRole('group', { name: 'Rayon de Vin blanc' })).getByRole('button', { name: 'Boissons' }),
    );
    await userEvent.click(add);

    const done = await sheet('Risotto');
    expect(await done.findByText('Recette ajoutée')).toBeInTheDocument();
    expect(done.getByText(/2 ingrédients rangés par rayon, 1 étape/)).toBeInTheDocument();
    expect(bodyOf(api, CREATE)).toEqual({
      mutationId: expect.any(String),
      name: 'Risotto',
      servings: 4,
      minutes: 40,
      labels: [],
      sourceUrl: ADDRESS,
      steps: ['Émincer <img src=x>.'],
      ingredients: [
        { articleId: 'a3', measure: 'weight', amount: 320 },
        { article: { name: 'Vin blanc', aisle: 'drinks', unit: 'volume' }, measure: 'volume', amount: 10 },
      ],
    });
    await userEvent.click(done.getByRole('button', { name: 'Voir la recette' }));
    expect(navigate).toHaveBeenCalledWith('/recipes/r1', { replaceUrl: true });
  });

  it('should keep the preview when adding fails', async () => {
    const { api } = await imported({ ...IMPORTED, minutes: undefined, ingredients: [IMPORTED.ingredients[0]] });
    api.on(CREATE, { status: 422, body: { code: 'recipe-limit' } });

    const dialog = await sheet('Risotto');
    expect(dialog.getByText('4 portions')).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Ajouter aux recettes' }));

    expect(await dialog.findByText('Le foyer a déjà 1 000 recettes.')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Ajouter aux recettes' })).toBeEnabled();
  });

  it('should open the editor before adding, and ask before leaving it', async () => {
    const { api, navigate, instance } = await imported();
    api.on(CREATE, { status: 201, body: recipe('r1', 'Risotto') });

    await click('Modifier avant d’ajouter');

    expect(await screen.findByRole('heading', { level: 1, name: 'Nouvelle recette' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Nom de la recette' })).toHaveValue('Risotto');
    expect(screen.queryByRole('button', { name: 'Supprimer la recette' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour aux recettes' })).toHaveAttribute('href', '/recipes');
    const save = screen.getByRole('button', { name: 'Enregistrer' });
    expect(save).toBeDisabled();
    const leaving = (instance as Leaving).canLeave();
    await click('Continuer à modifier');
    await expect(leaving).resolves.toBe(false);

    await click(/^Vin blanc/);
    await click('Boissons');
    await userEvent.click((await sheet('Vin blanc')).getByRole('button', { name: 'Enregistrer' }));
    await userEvent.click(save);

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/recipes/r1', { replaceUrl: true }));
  });

  it('should continue by hand in the editor with the name given', async () => {
    const { instance } = await render();

    await click('Écrire à la main', 'radio');
    const next = screen.getByRole('button', { name: 'Continuer' });
    expect(next).toBeDisabled();
    await type('Nom de la recette', 'Tarte');
    await userEvent.click(next);

    expect(await screen.findByRole('textbox', { name: 'Nom de la recette' })).toHaveValue('Tarte');
    expect((instance as Leaving).canLeave()).toBeInstanceOf(Promise);
  });

  it.each<[string, number, string, string]>([
    ['the page holds no recipe', 422, 'page-without-recipe', 'Aucune recette n’a été trouvée sur cette page.'],
    ['the page cannot be read', 422, 'page-unreachable', 'Cette page n’a pas pu être lue. Vérifiez le lien.'],
    ['too many imports were made', 429, '', 'Trop d’imports en peu de temps. Réessayez dans une heure.'],
    ['the address is refused', 400, '', 'Ce lien n’est pas une adresse web.'],
    ['the server fails', 500, '', 'Listo ne répond pas. Réessayez dans un instant.'],
  ])('should say in plain words that %s, with a way out', async (_, status, code, message) => {
    const { api } = await render();
    const logger = TestBed.inject(Logger);
    const logged = [vi.spyOn(logger, 'error'), vi.spyOn(logger, 'warn')];
    api.on(IMPORT, { status, body: { code: code || undefined } });

    await type('Lien de la recette', ADDRESS);
    await click('Récupérer la recette');

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(JSON.stringify(logged.flatMap((spy) => spy.mock.calls))).not.toContain('risotto');
    await click('Écrire à la main');
    expect(screen.getByRole('radio', { name: 'Écrire à la main' })).toBeChecked();
    expect(screen.queryByText(message)).not.toBeInTheDocument();
  });

  it('should say that the phone is offline and keep the link typed', async () => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    const { api } = await render();
    api.on(IMPORT, 'offline');

    await type('Lien de la recette', ADDRESS);
    await click('Récupérer la recette');

    expect(await screen.findByText('Hors connexion : réessayez quand le réseau reviendra.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Lien de la recette' })).toHaveValue(ADDRESS);
  });

  it('should complete an address without its scheme and refuse what is none', async () => {
    const { api } = await render();
    api.on(IMPORT, { body: IMPORTED });
    const fill = (value: string): boolean =>
      fireEvent.input(screen.getByRole('textbox', { name: 'Lien de la recette' }), { target: { value } });

    fill('ftp://recettes.example');
    fireEvent.submit(screen.getByRole('textbox').closest('form')!);
    expect(await screen.findByText('Ce lien n’est pas une adresse web.')).toBeInTheDocument();
    fill('recettes');
    expect(screen.queryByText('Ce lien n’est pas une adresse web.')).not.toBeInTheDocument();
    await click('Récupérer la recette');
    expect(await screen.findByText('Ce lien n’est pas une adresse web.')).toBeInTheDocument();

    fill(' recettes.example/risotto ');
    await click('Récupérer la recette');

    await sheet('Risotto');
    expect(bodyOf(api, IMPORT)).toEqual({ url: ADDRESS });
  });

  it('should show that it reads the page, once', async () => {
    const { api } = await render();
    const release = api.hold(IMPORT);

    await type('Lien de la recette', ADDRESS);
    await click('Récupérer la recette');

    expect(screen.getByRole('status')).toHaveTextContent('Lecture de la page…');
    const fetch = screen.getByRole('button', { name: 'Récupérer la recette' });
    expect(fetch).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox'), '{Enter}');
    release({ body: IMPORTED });

    await sheet('Risotto');
    expect(api.routes().filter((route) => route === IMPORT)).toHaveLength(1);
  });

  it('should not continue by hand without a name', async () => {
    await render();

    await click('Écrire à la main', 'radio');
    await userEvent.type(screen.getByRole('textbox', { name: 'Nom de la recette' }), '  {Enter}');

    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });

  it('should preview a page while no store is known, and forget an answer that comes after leaving', async () => {
    const view = await renderScreen(RecipeCreatePage, {
      before: (api) => {
        api.on('GET /api/stores', 'offline');
        api.on(IMPORT, { body: { ...IMPORTED, ingredients: [IMPORTED.ingredients[0]] } });
      },
    });
    const release = view.api.hold(CREATE);
    await type('Lien de la recette', ADDRESS);
    await click('Récupérer la recette');
    await click('Ajouter aux recettes');

    view.leave();
    release({ status: 201, body: recipe('r1', 'Risotto') });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(view.navigate).not.toHaveBeenCalled();
  });

  it('should continue by hand with the enter key', async () => {
    await render();

    await click('Écrire à la main', 'radio');
    await type('Nom de la recette', 'Tarte{Enter}');

    expect(await screen.findByRole('heading', { level: 1, name: 'Nouvelle recette' })).toBeInTheDocument();
  });

  it('should end on the added recipe by offering to put its ingredients on the list', async () => {
    const { api } = await imported({
      ...IMPORTED,
      steps: ['Laver.', 'Ciseler.'],
      ingredients: [{ name: 'Coriandre', unit: 'pack', packWord: 'botte', measure: 'pack', amount: 1, aisle: 'fresh' }],
    });
    api.on(CREATE, {
      status: 201,
      body: recipe('r1', 'Risotto', {
        ingredients: [ingredient('Coriandre', { unit: 'pack', packWord: 'botte', measure: 'pack' })],
      }),
    });
    expect(screen.getByText('1 botte')).toBeInTheDocument();
    expect(screen.getByText('2 étapes récupérées')).toBeInTheDocument();
    await click('Ajouter aux recettes');
    expect(await screen.findByText(/1 ingrédient rangé par rayon/)).toBeInTheDocument();
    expect(bodyOf(api, CREATE)).toMatchObject({
      ingredients: [{ article: { unit: 'pack', packWord: 'botte' } }],
    });

    await click('Ajouter ses ingrédients à la liste');
    const cupboard = await sheet('Risotto');
    expect(cupboard.getByText('Vérifier le placard')).toBeInTheDocument();
    await userEvent.click(cupboard.getByRole('button', { name: 'Une portion de plus' }));
    expect(cupboard.getByRole('group', { name: 'Portions' })).toHaveTextContent('5');
    await userEvent.click(cupboard.getByRole('button', { name: 'Fermer' }));

    await vi.waitFor(() =>
      expect(screen.getByRole('button', { name: 'Ajouter ses ingrédients à la liste' })).toHaveFocus(),
    );
  });

  const added = async (): ReturnType<typeof renderScreen> => {
    const view = await imported({ ...IMPORTED, ingredients: [IMPORTED.ingredients[0]] });
    const risotto = recipe('r1', 'Risotto', { ingredients: [ingredient('Riz', { articleId: 'a3' })] });
    view.api.on(CREATE, { status: 201, body: risotto });
    view.api.on('GET /api/recipes', { body: [risotto] });
    await userEvent.click((await sheet('Risotto')).getByRole('button', { name: 'Ajouter aux recettes' }));
    await click(/à la liste$/);
    view.api.on('POST /api/list/additions?storeId=s1', {
      body: { id: 'l1', revision: 2, first: false, items: [], recipes: [] },
    });
    return view;
  };

  const send = async (): Promise<void> => click(/^Ajouter 1 article à la liste$/);

  it('should offer to see the recipe, and no longer to add it, once its ingredients are on the list', async () => {
    const { navigate } = await added();
    await send();
    await userEvent.click((await screen.findAllByRole('button', { name: 'Fermer' })).at(-1)!);

    const done = await sheet('Risotto');
    expect(done.getByRole('button', { name: 'Voir la recette' })).toHaveAttribute('data-primary');
    expect(done.queryByRole('button', { name: /à la liste$/ })).not.toBeInTheDocument();
    await userEvent.click(done.getByRole('button', { name: 'Voir la recette' }));
    expect(navigate).toHaveBeenCalledWith('/recipes/r1', { replaceUrl: true });
  });

  it('should not bring the sheet back on the way to the list', async () => {
    await added();
    await send();

    await click('Voir la liste', 'link');

    expect(screen.queryByRole('dialog', { name: 'Risotto' })).not.toBeInTheDocument();
  });

  it('should come back to the sheet when the recipe is removed while its ingredients are chosen', async () => {
    const view = await added();
    view.api.on('GET /api/recipes', { body: [] });

    await TestBed.inject(RecipesStore).load();
    TestBed.tick();

    const done = await sheet('Risotto');
    expect(done.getByRole('button', { name: /à la liste$/ })).toBeDisabled();
  });
});
