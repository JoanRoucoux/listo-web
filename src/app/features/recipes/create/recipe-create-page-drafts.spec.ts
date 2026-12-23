import { SpyLocation } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';

import { screen, waitFor } from '@testing-library/angular';
import { vi } from 'vitest';

import { ingredient, recipe } from '@core/recipes/recipe-fixtures';

import { CREATE, IMPORT, type Screen, click, draftOn, renderScreen, type } from '../recipes-page-harness';
import { RecipeCreatePage } from './recipe-create-page';

const ADDRESS = 'https://recettes.example/risotto';
const IMPORTED = {
  name: 'Risotto',
  site: 'recettes.example',
  sourceUrl: ADDRESS,
  servings: 4,
  steps: ['Remuer.'],
  ingredients: [{ name: 'Riz', articleId: 'a3', aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 320 }],
};
const SAVED = recipe('r1', 'Risotto', {
  sourceUrl: ADDRESS,
  steps: ['Remuer.'],
  ingredients: [ingredient('riz', { aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 320 })],
});
const REPLACE = 'PUT /api/recipes/r1';
const NEW_AGAIN = 'Enregistrer comme nouvelle recette';
const GONE = { status: 404, body: { code: 'recipe-not-found' } };
const RENAMED = { ...SAVED, name: 'Risotto vert' };

type Body = { name: string; mutationId?: string };
type Kept = { recipeId?: string; form: { sent?: boolean; name: string } };

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 60));

const clear = (): void => {
  TestBed.resetTestingModule();
  document.body.innerHTML = '';
};

const render = async (draft?: object, recipes: object[] = []): Promise<Screen> => {
  const view = await renderScreen(RecipeCreatePage, { draft, recipes });
  view.api.on(IMPORT, { body: IMPORTED });
  return view;
};

const fetch = async (): Promise<void> => {
  await type('Lien de la recette', ADDRESS);
  await click('Récupérer la recette');
  await screen.findByRole('button', { name: 'Ajouter aux recettes' });
};

const lose = async (view: Screen): Promise<void> => {
  await fetch();
  view.api.on(CREATE, 'offline', { status: 201, body: SAVED });
  await click('Ajouter aux recettes');
  await screen.findByRole('alert');
};

const rename = async (): Promise<void> => {
  await click('Modifier avant d’ajouter');
  await type('Nom de la recette', 'Risotto vert');
  await click('Enregistrer');
};

const sent = (view: Screen, route: string): Body[] =>
  view.api.calls.filter((call) => call.route === route).map(({ body }) => body as Body);

const opened = (view: Screen): Promise<void> =>
  waitFor(() => expect(view.navigate).toHaveBeenCalledWith('/recipes/r1', { replaceUrl: true }));

describe('RecipeCreatePage, a creation sent again', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('should send what is on screen over the recipe already created', async () => {
    const view = await render();
    await lose(view);
    view.api.on(REPLACE, { body: RENAMED });

    await rename();
    await opened(view);

    expect(sent(view, CREATE)).toHaveLength(2);
    expect(sent(view, REPLACE)).toEqual([expect.objectContaining({ name: 'Risotto vert' })]);
    expect(sent(view, REPLACE)[0]).not.toHaveProperty('mutationId');
  });

  it('should not send anything more when the recipe answered is the one on screen', async () => {
    const view = await render();
    await lose(view);

    await click('Ajouter aux recettes');
    expect(await screen.findByText('Recette ajoutée')).toBeInTheDocument();

    expect(sent(view, REPLACE)).toHaveLength(0);
    await waitFor(() => expect(draftOn(view.disk)).toBeNull());
  });

  it('should remember through a restart that the creation was sent', async () => {
    const view = await render();
    await fetch();
    view.api.hold(CREATE);
    await click('Ajouter aux recettes');
    await pause();
    const kept = draftOn(view.disk) as Kept;
    expect(kept.form.sent).toBe(true);
    clear();

    const again = await render({ ...kept, form: { ...kept.form, name: 'Risotto vert' } });
    again.api.on(CREATE, { status: 201, body: SAVED });
    again.api.on(REPLACE, { body: RENAMED });
    await click('Reprendre le brouillon');
    await click('Ajouter aux recettes');

    expect(await screen.findByText('Recette ajoutée')).toBeInTheDocument();
    expect(sent(again, REPLACE)).toHaveLength(1);
  });

  it('should turn the draft into an edit when the change cannot be sent', async () => {
    const view = await render();
    await fetch();
    view.api.on(CREATE, 'offline', { status: 201, body: { ...SAVED, name: 'Ancien nom' } });
    view.api.on(REPLACE, 'offline', { body: SAVED });
    await click('Ajouter aux recettes');
    await screen.findByRole('alert');

    await click('Ajouter aux recettes');
    expect(await screen.findByRole('textbox', { name: 'Nom de la recette' })).toHaveValue('Risotto');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await waitFor(() => expect(draftOn(view.disk)).toMatchObject({ recipeId: 'r1' }));
    await click('Enregistrer');
    await opened(view);

    expect(sent(view, CREATE)).toHaveLength(2);
    expect(sent(view, REPLACE)).toHaveLength(2);
    await waitFor(() => expect(draftOn(view.disk)).toBeNull());
  });

  it('should keep a PUT for the next save when it fails in the editor', async () => {
    const view = await render();
    await lose(view);
    view.api.on(REPLACE, 'offline', { body: RENAMED });

    await rename();
    await screen.findByRole('alert');
    await waitFor(() => expect(draftOn(view.disk)).toMatchObject({ recipeId: 'r1' }));
    await click('Enregistrer');
    await opened(view);

    expect(sent(view, CREATE)).toHaveLength(2);
    expect(sent(view, REPLACE)).toHaveLength(2);
  });

  it.each([
    ['from the preview', false],
    ['from the editor', true],
  ])('should offer a new recipe when the one created was removed since, %s', async (_, edited) => {
    const view = await render();
    await lose(view);
    view.api.on(CREATE, GONE, { status: 201, body: { ...SAVED, id: 'r2' } });
    if (edited) {
      await rename();
    } else {
      await click('Ajouter aux recettes');
    }

    await click(NEW_AGAIN);
    await waitFor(() => expect(sent(view, CREATE)).toHaveLength(3));
    await pause();

    const [first, second, third] = sent(view, CREATE);
    expect(second!.mutationId).toBe(first!.mutationId);
    expect(third!.mutationId).not.toBe(first!.mutationId);
    expect(sent(view, REPLACE)).toHaveLength(0);
  });

  it('should offer a new recipe when it is removed between the two requests', async () => {
    const view = await render();
    await fetch();
    view.api.on(CREATE, 'offline', { status: 201, body: { ...SAVED, name: 'Ancien nom' } });
    view.api.on(REPLACE, GONE);
    await click('Ajouter aux recettes');
    await screen.findByRole('alert');

    await click('Ajouter aux recettes');

    expect(await screen.findByRole('button', { name: NEW_AGAIN })).toBeInTheDocument();
  });

  const FORM = {
    name: 'Curry du soir',
    servings: 4,
    minutes: 0,
    labels: [],
    ingredients: [{ key: 'k', articleId: 'a3', name: 'Riz', aisle: 'grocery', unit: 'weight', measure: 'weight' }],
    steps: [],
  };

  it('should ask about the draft of another recipe, and take it back to its editor', async () => {
    const draft = { recipeId: 'curry', form: FORM, base: { ...FORM, name: 'Curry' } };
    const view = await render(draft, [recipe('curry', 'Curry')]);

    await click('Reprendre le brouillon');

    expect(view.navigate).toHaveBeenCalledWith('/recipes/curry/edit', { replaceUrl: true, state: { resume: true } });
    expect(draftOn(view.disk)).toEqual(draft);
  });

  it('should save as a new recipe the draft of a recipe removed since', async () => {
    const view = await render({ recipeId: 'gone', form: FORM, base: { ...FORM, name: 'Curry' } });
    await pause();
    view.api.on(CREATE, { status: 201, body: recipe('r1', 'Curry du soir') });
    view.api.on(REPLACE, { body: recipe('r1', 'Curry du soir') });

    await click('Reprendre le brouillon');
    await click('Enregistrer');
    await opened(view);

    expect(sent(view, CREATE)[0]!.mutationId).toMatch(/^[\da-f-]{36}$/);
  });

  it('should open at once the draft it was sent here to resume', async () => {
    vi.spyOn(SpyLocation.prototype, 'getState').mockReturnValue({ resume: true });

    await render({ form: FORM });

    expect(await screen.findByRole('textbox', { name: 'Nom de la recette' })).toHaveValue('Curry du soir');
    expect(screen.queryByRole('button', { name: 'Reprendre le brouillon' })).not.toBeInTheDocument();
  });
});
