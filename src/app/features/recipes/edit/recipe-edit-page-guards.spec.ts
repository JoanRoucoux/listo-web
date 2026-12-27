import { SpyLocation } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';

import { fireEvent, screen, waitFor } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ingredient, recipe } from '@core/recipes/recipe-fixtures';
import { RecipesStore } from '@core/recipes/recipes-store';

import { CREATE, RECIPES, type Screen, click, draftOn, renderScreen, sheet, type } from '../recipes-page-harness';
import { RecipeEditPage } from './recipe-edit-page';

const REPLACE = 'PUT /api/recipes/curry';
const REMOVE = 'DELETE /api/recipes/curry';
const CURRY = recipe('curry', 'Curry', {
  ingredients: [ingredient('Riz', { measure: 'weight', unit: 'weight', amount: 300 })],
  steps: ['Cuire.'],
});
const BY_SAM = { ...CURRY, name: 'Curry vert', steps: ['Par Sam.'] };
const GONE = { status: 404, body: { code: 'recipe-not-found' } };
const CHANGED = 'Cette recette a changé sur un autre appareil.';
const DISCARD = /Abandonner la saisie/;

type Leaving = { canLeave: () => boolean | Promise<boolean> };

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 60));

const render = (draft?: object, recipes: object[] = [CURRY]): Promise<Screen> =>
  renderScreen(RecipeEditPage, { recipes, recipeId: 'curry', draft });

const name = (): Promise<HTMLElement> => screen.findByRole('textbox', { name: 'Nom de la recette' });

const readAgain = async (view: Screen, recipes: object[]): Promise<void> => {
  view.api.on(RECIPES, { body: recipes });
  await TestBed.inject(RecipesStore).load();
  await pause();
};

const fill = async (label: string, value: string): Promise<void> => {
  fireEvent.input(await screen.findByLabelText(label), { target: { value } });
};

const stepArea = (): Promise<HTMLElement> => screen.findByRole('textbox', { name: 'Ce qu’il faut faire' });

const write = async (text: string): Promise<void> => {
  fireEvent.input(await stepArea(), { target: { value: text } });
};

describe('RecipeEditPage, what must not be lost', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('should take the new version of a form left untouched', async () => {
    const view = await render();
    await name();

    await readAgain(view, [BY_SAM]);

    expect(await name()).toHaveValue('Curry vert');
    expect(screen.queryByText(CHANGED)).not.toBeInTheDocument();
    expect((view.instance as Leaving).canLeave()).toBe(true);
  });

  it('should warn a touched form, and read the new version only after asking', async () => {
    const view = await render();
    await type('Nom de la recette', 'Le mien');

    await readAgain(view, [BY_SAM]);

    expect(await screen.findByText(CHANGED)).toBeInTheDocument();
    expect(await name()).toHaveValue('Le mien');
    await click('Voir la nouvelle version');
    await userEvent.click((await sheet(DISCARD)).getByRole('button', { name: 'Continuer la saisie' }));
    expect(await name()).toHaveValue('Le mien');
    await click('Voir la nouvelle version');
    await userEvent.click((await sheet(DISCARD)).getByRole('button', { name: 'Abandonner' }));
    expect(await name()).toHaveValue('Curry vert');
    expect(screen.queryByText(CHANGED)).not.toBeInTheDocument();
  });

  it('should save one’s own version knowingly', async () => {
    const view = await render();
    view.api.on(REPLACE, { body: CURRY });
    await type('Nom de la recette', 'Le mien');
    await readAgain(view, [BY_SAM]);

    await click('Enregistrer ma version');
    await pause();

    expect(view.api.calls.find(({ route }) => route === REPLACE)!.body).toMatchObject({ name: 'Le mien' });
  });

  it('should count a step being written as a change, and ask before closing its sheet', async () => {
    const view = await render();
    await click('Ajouter une étape');
    await write('Un long texte.');
    await write('');
    expect((view.instance as Leaving).canLeave()).toBe(true);
    await write('Un long texte.');
    expect((view.instance as Leaving).canLeave()).not.toBe(true);
    await userEvent.click(
      (await sheet(/Quitter sans enregistrer/)).getByRole('button', { name: 'Continuer à modifier' }),
    );

    fireEvent.keyDown(document, { key: 'Escape' });
    await userEvent.click((await sheet(DISCARD)).getByRole('button', { name: 'Continuer la saisie' }));
    expect(await stepArea()).toHaveValue('Un long texte.');
    fireEvent.keyDown(document, { key: 'Escape' });
    await userEvent.click((await sheet(DISCARD)).getByRole('button', { name: 'Abandonner' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect((view.instance as Leaving).canLeave()).toBe(true);
  });

  it('should close an untouched sheet at once', async () => {
    await render();

    await click('Ajouter une étape');
    await click('Fermer');
    await click(/^Riz/);
    await click('Fermer');
    await click('Ajouter un ingrédient');
    await click('Fermer');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should ask before closing the sheet of an ingredient changed', async () => {
    const view = await render();
    await click(/^Riz/);
    await fill('Quantité en grammes', '450');
    expect((view.instance as Leaving).canLeave()).not.toBe(true);
    await userEvent.click(
      (await sheet(/Quitter sans enregistrer/)).getByRole('button', { name: 'Continuer à modifier' }),
    );

    await userEvent.click((await sheet('Riz')).getByRole('button', { name: 'Fermer' }));
    await userEvent.click((await sheet(DISCARD)).getByRole('button', { name: 'Continuer la saisie' }));
    await userEvent.click((await sheet('Riz')).getByRole('button', { name: 'Fermer' }));
    await userEvent.click((await sheet(DISCARD)).getByRole('button', { name: 'Fermer' }));
    await userEvent.click((await sheet('Riz')).getByRole('button', { name: 'Fermer' }));
    await userEvent.click((await sheet(DISCARD)).getByRole('button', { name: 'Abandonner' }));

    expect(await screen.findByRole('button', { name: /^Riz/ })).toHaveTextContent('300 g');
    expect((view.instance as Leaving).canLeave()).toBe(true);
  });

  it('should save once however often it is pressed', async () => {
    const view = await render();
    const release = view.api.hold(REPLACE);
    await type('Nom de la recette', 'Curry doux');
    const save = screen.getByRole('button', { name: 'Enregistrer' });

    save.click();
    save.click();
    await pause();
    release({ body: CURRY });
    await pause();

    expect(view.api.routes().filter((route) => route === REPLACE)).toHaveLength(1);
  });

  it('should keep a removed recipe as a new one', async () => {
    const view = await render();
    view.api.on(REPLACE, GONE);
    view.api.on(CREATE, 'offline', { status: 201, body: recipe('r2', 'Curry long') });
    view.api.on('PUT /api/recipes/r2', { body: recipe('r2', 'Curry long') });
    await type('Nom de la recette', 'Curry long');
    await click('Enregistrer');

    await click('Enregistrer comme nouvelle recette');
    await screen
      .findByText('Hors connexion : réessayez quand le réseau reviendra.')
      .catch(() => screen.findByRole('alert'));
    await click('Enregistrer comme nouvelle recette');

    await waitFor(() =>
      expect(view.navigate).toHaveBeenCalledWith('/recipes/r2', expect.objectContaining({ replaceUrl: true })),
    );
    const sent = view.api.calls
      .filter(({ route }) => route === CREATE)
      .map(({ body }) => body as { mutationId: string });
    expect(sent).toHaveLength(2);
    expect(sent[0]!.mutationId).toBe(sent[1]!.mutationId);
  });

  it('should never go below a quarter, nor above what the API takes', async () => {
    await render(undefined, [
      recipe('curry', 'Curry', {
        ingredients: [ingredient('Citron', { amount: 0.25 }), ingredient('Sel', { amount: 99_999 })],
      }),
    ]);

    await click(/^Citron/);
    expect((await sheet('Citron')).getByRole('button', { name: 'Moins' })).toBeDisabled();
    await click('Fermer');
    await click(/^Sel/);

    expect((await sheet('Sel')).getByRole('button', { name: 'Plus' })).toBeDisabled();
  });

  it('should keep the draft, offer it again, and forget it once saved', async () => {
    const view = await render();
    await type('Nom de la recette', 'Curry du soir');
    await click('Ajouter une étape');
    await write('Une étape en cours.');
    await waitFor(() =>
      expect(draftOn(view.disk)).toMatchObject({
        recipeId: 'curry',
        form: { name: 'Curry du soir', steps: [{ text: 'Cuire.' }, { text: 'Une étape en cours.' }] },
      }),
    );
    const kept = draftOn(view.disk) as object;
    TestBed.resetTestingModule();
    document.body.innerHTML = '';

    const again = await render(kept);
    again.api.on(REPLACE, { body: CURRY });
    await click('Reprendre le brouillon');
    expect(await name()).toHaveValue('Curry du soir');
    expect(screen.getByText('Une étape en cours.')).toBeInTheDocument();
    await click('Enregistrer');

    await waitFor(() => expect(draftOn(again.disk)).toBeNull());
  });

  it('should say that a resumed draft is older than the recipe', async () => {
    const view = await render();
    await type('Nom de la recette', 'Le mien');
    await waitFor(() => expect(draftOn(view.disk)).toBeTruthy());
    const kept = draftOn(view.disk) as object;
    TestBed.resetTestingModule();
    document.body.innerHTML = '';

    await render(kept, [BY_SAM]);
    await click('Reprendre le brouillon');

    expect(await screen.findByText(CHANGED)).toBeInTheDocument();
  });

  it('should forget the draft once undone by hand, started over, left or removed', async () => {
    const view = await render();
    await fill('Nom de la recette', 'Autre');
    await waitFor(() => expect(draftOn(view.disk)).toBeTruthy());
    await fill('Nom de la recette', 'Curry');
    await waitFor(() => expect(draftOn(view.disk)).toBeNull());

    await fill('Nom de la recette', 'Autre');
    await waitFor(() => expect(draftOn(view.disk)).toBeTruthy());
    const kept = draftOn(view.disk) as object;
    const left = (view.instance as Leaving).canLeave();
    await click('Quitter');
    await expect(left).resolves.toBe(true);
    await waitFor(() => expect(draftOn(view.disk)).toBeNull());
    TestBed.resetTestingModule();
    document.body.innerHTML = '';

    const again = await render(kept);
    await click('Repartir de zéro');
    expect(await name()).toHaveValue('Curry');
    await waitFor(() => expect(draftOn(again.disk)).toBeNull());
    TestBed.resetTestingModule();
    document.body.innerHTML = '';

    const last = await render(kept);
    last.api.on(REMOVE, { status: 204 });
    await click('Reprendre le brouillon');
    await click('Supprimer la recette');
    await click('Supprimer');
    await waitFor(() => expect(draftOn(last.disk)).toBeNull());
  });

  it('should go back in history when it was opened from the recipe', async () => {
    vi.spyOn(SpyLocation.prototype, 'getState').mockReturnValue({ fromDetail: true });
    const back = vi.spyOn(SpyLocation.prototype, 'back').mockReturnValue();
    const view = await render();
    view.api.on(REPLACE, { body: CURRY });

    await click('Retour à la recette');
    expect(back).toHaveBeenCalledTimes(1);
    await type('Nom de la recette', 'Curry doux');
    await click('Enregistrer');

    await waitFor(() => expect(back).toHaveBeenCalledTimes(2));
    expect(view.navigate).not.toHaveBeenCalled();
  });

  it('should step back to the list when a slide of the list opened it', async () => {
    vi.spyOn(SpyLocation.prototype, 'getState').mockReturnValue({ fromList: true });
    const back = vi.spyOn(SpyLocation.prototype, 'back').mockReturnValue();
    await render();

    await click('Retour aux recettes');

    expect(back).toHaveBeenCalledTimes(1);
  });

  it('should go back to the list after a removal when the list opened it', async () => {
    vi.spyOn(SpyLocation.prototype, 'getState').mockReturnValue({ fromList: true });
    const back = vi.spyOn(SpyLocation.prototype, 'back').mockReturnValue();
    const view = await render();
    view.api.on(REMOVE, { status: 204 });

    await click('Supprimer la recette');
    await click('Supprimer');

    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
    expect(view.navigate).not.toHaveBeenCalled();
  });

  it.each([
    ['from the recipe of the list', { fromDetail: true, fromList: true }, [[-2]], []],
    ['from a recipe opened directly', { fromDetail: true }, [], [['/recipes', { replaceUrl: true }]]],
  ])('should leave a removed recipe behind, %s', async (_, state, gone, navigated) => {
    vi.spyOn(SpyLocation.prototype, 'getState').mockReturnValue(state);
    const historyGo = vi.spyOn(SpyLocation.prototype, 'historyGo').mockReturnValue();
    const view = await render();
    view.api.on(REMOVE, { status: 204 });

    await click('Supprimer la recette');
    await click('Supprimer');
    await pause();

    expect(historyGo.mock.calls).toEqual(gone);
    expect(view.navigate.mock.calls).toEqual(navigated);
  });
});
