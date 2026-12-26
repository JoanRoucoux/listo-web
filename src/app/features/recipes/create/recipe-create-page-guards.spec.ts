import { TestBed } from '@angular/core/testing';

import { fireEvent, screen, waitFor, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { recipe } from '@core/recipes/recipe-fixtures';
import { SessionStore } from '@core/session/session-store';

import { CREATE, IMPORT, type Screen, click, draftOn, renderScreen, sheet, type } from '../recipes-page-harness';
import { RecipeCreatePage } from './recipe-create-page';

const ADDRESS = 'https://recettes.example/risotto';
const RICE_LINE = { name: 'Riz', articleId: 'a3', aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 320 };
const WINE_LINE = { name: 'Vin blanc', unit: 'volume', measure: 'volume', amount: 10 };
const TOFU_LINE = { name: 'Tofu', unit: 'piece', measure: 'piece', amount: 1 };
const IMPORTED = {
  name: 'Risotto',
  site: 'recettes.example',
  sourceUrl: ADDRESS,
  servings: 4,
  steps: ['Remuer.'],
  ingredients: [RICE_LINE, WINE_LINE, TOFU_LINE],
};
const SORTED = { ...IMPORTED, ingredients: [RICE_LINE] };

type Leaving = { canLeave: () => boolean | Promise<boolean> };

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 60));

const render = async (imported: object = IMPORTED, draft?: object): Promise<Screen> => {
  const view = await renderScreen(RecipeCreatePage, { draft });
  view.api.on(IMPORT, { body: imported });
  return view;
};

const fetch = async (): Promise<void> => {
  await type('Lien de la recette', ADDRESS);
  await click('Récupérer la recette');
};

const shelf = async (name: string, aisle: string): Promise<void> => {
  const group = await screen.findByRole('group', { name: `Rayon de ${name}` });
  await userEvent.click(within(group).getByRole('button', { name: aisle }));
};

const mutationIds = (view: Screen): (string | undefined)[] =>
  view.api.calls
    .filter(({ route }) => route === CREATE)
    .map(({ body }) => (body as { mutationId?: string }).mutationId);

describe('RecipeCreatePage, what must not be lost', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('should show a name with braces as it is', async () => {
    await render({ ...IMPORTED, ingredients: [{ ...WINE_LINE, name: '{{name}}' }] });

    await fetch();

    expect(await screen.findByRole('group', { name: 'Rayon de {{name}}' })).toBeInTheDocument();
  });

  it('should leave a draft written by hand alone when the page answers late', async () => {
    const view = await render();
    const release = view.api.hold(IMPORT);
    await fetch();
    await click('Écrire à la main', 'radio');
    expect(screen.getByRole('status')).toHaveTextContent(/^$/);
    await type('Nom de la recette', 'Soupe');
    await click('Continuer');

    release({ body: IMPORTED });
    await pause();

    expect(screen.getByRole('textbox', { name: 'Nom de la recette' })).toHaveValue('Soupe');
  });

  it('should ignore an answer for an address changed since', async () => {
    const view = await render();
    const release = view.api.hold(IMPORT);
    await fetch();
    await type('Lien de la recette', 'https://recettes.example/autre');

    release({ body: IMPORTED });
    await pause();

    expect(screen.queryByRole('dialog', { name: 'Risotto' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Récupérer la recette' })).toBeEnabled();
  });

  it('should neither be edited nor closed while the recipe is sent, and send it once', async () => {
    const view = await render(SORTED);
    await fetch();
    const release = view.api.hold(CREATE);
    const add = await screen.findByRole('button', { name: 'Ajouter aux recettes' });

    add.click();
    add.click();
    await pause();

    expect(screen.getByRole('button', { name: 'Modifier avant d’ajouter' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Fermer' })).not.toBeInTheDocument();
    release({ status: 201, body: recipe('r1', 'Risotto') });
    expect(await screen.findByText('Recette ajoutée')).toBeInTheDocument();
    expect(mutationIds(view)).toHaveLength(1);
  });

  it('should send the same id when a lost answer is retried, from the editor too', async () => {
    const view = await render(SORTED);
    await fetch();
    view.api.on(CREATE, 'offline', 'offline', { status: 201, body: recipe('r1', 'Risotto') });

    await click('Ajouter aux recettes');
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'Écrire à la main' })).not.toBeInTheDocument();
    await click('Ajouter aux recettes');
    await screen.findByRole('alert');
    await click('Modifier avant d’ajouter');
    view.api.on('PUT /api/recipes/r1', { body: recipe('r1', 'Risotto') });
    await click('Enregistrer');
    await waitFor(() => expect(view.navigate).toHaveBeenCalled());

    const ids = mutationIds(view);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(1);
    expect(ids[0]).toMatch(/^[\da-f-]{36}$/);
  });

  it('should ask before leaving a preview once an aisle is chosen', async () => {
    const view = await render();
    await fetch();
    const page = view.instance as Leaving;
    await screen.findByRole('dialog', { name: 'Risotto' });
    expect(page.canLeave()).toBe(true);

    await shelf('Vin blanc', 'Boissons');
    const stayed = page.canLeave();
    await userEvent.click(
      (await sheet(/Quitter sans enregistrer/)).getByRole('button', { name: 'Continuer à modifier' }),
    );
    await expect(stayed).resolves.toBe(false);
    expect(screen.getByRole('dialog', { name: 'Risotto' })).toBeInTheDocument();

    const left = page.canLeave();
    await userEvent.click((await sheet(/Quitter sans enregistrer/)).getByRole('button', { name: 'Quitter' }));
    await expect(left).resolves.toBe(true);
    await waitFor(() => expect(draftOn(view.disk)).toBeNull());
  });

  it('should keep the focus in the sheet, and say what is left to file', async () => {
    await render();
    await fetch();

    const dialog = await screen.findByRole('dialog', { name: 'Risotto' });
    await waitFor(() => expect(dialog).toHaveFocus());
    expect(screen.getByRole('status')).toHaveTextContent('Recette trouvée. À ranger : 2 ingrédients.');

    await shelf('Vin blanc', 'Boissons');
    const next = screen.getByRole('group', { name: 'Rayon de Tofu' });
    await waitFor(() => expect(within(next).getAllByRole('button')[0]).toHaveFocus());
    expect(screen.getByRole('status')).toHaveTextContent('À ranger : 1 ingrédient.');

    await shelf('Tofu', 'Frais');
    const add = screen.getByRole('button', { name: 'Ajouter aux recettes' });
    await waitFor(() => expect(add).toHaveFocus());
    expect(screen.getByRole('status')).toHaveTextContent('Recette trouvée.');
  });

  it('should leave a preview without a word once the session is over', async () => {
    const view = await render();
    await fetch();
    await shelf('Vin blanc', 'Boissons');
    (TestBed.inject(SessionStore).status as unknown as { set: (value: string) => void }).set('signed-out');

    expect((view.instance as Leaving).canLeave()).toBe(true);
  });

  it('should say why a page without ingredient cannot be added', async () => {
    await render({ ...IMPORTED, ingredients: [] });

    await fetch();

    expect(await screen.findByText('Ajoutez au moins un ingrédient.')).toBeInTheDocument();
  });

  it('should keep the imported page and offer it again', async () => {
    const view = await render();
    await fetch();
    await shelf('Vin blanc', 'Boissons');
    await waitFor(() =>
      expect(draftOn(view.disk)).toMatchObject({
        site: 'recettes.example',
        form: {
          name: 'Risotto',
          ingredients: expect.arrayContaining([expect.objectContaining({ name: 'Vin blanc', aisle: 'drinks' })]),
        },
      }),
    );
    const kept = draftOn(view.disk) as object;
    TestBed.resetTestingModule();
    document.body.innerHTML = '';

    const again = await render(IMPORTED, kept);
    await click('Reprendre le brouillon');

    expect(await screen.findByRole('dialog', { name: 'Risotto' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Rayon de Vin blanc' })).not.toBeInTheDocument();
    expect((again.instance as Leaving).canLeave()).not.toBe(true);
    expect(again.api.routes()).not.toContain(IMPORT);
  });

  it('should keep a recipe written by hand, resume it, and forget it once saved', async () => {
    const view = await render();
    await click('Écrire à la main', 'radio');
    await type('Nom de la recette', 'Soupe');
    await click('Continuer');
    await type('Nom de la recette', 'Soupe de Sam');
    await waitFor(() => expect(draftOn(view.disk)).toMatchObject({ form: { name: 'Soupe de Sam' } }));
    const kept = draftOn(view.disk) as { form: { ingredients: object[] } };
    kept.form.ingredients = [
      { key: 'k', articleId: 'a3', name: 'Riz', aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 100 },
    ];
    TestBed.resetTestingModule();
    document.body.innerHTML = '';

    const again = await render(IMPORTED, kept);
    again.api.on(CREATE, { status: 201, body: recipe('r1', 'Soupe de Sam') });
    await click('Reprendre le brouillon');
    expect(await screen.findByRole('textbox', { name: 'Nom de la recette' })).toHaveValue('Soupe de Sam');
    await click('Enregistrer');

    await waitFor(() => expect(draftOn(again.disk)).toBeNull());
  });

  it('should drop the draft when starting over', async () => {
    const form = { name: 'Vieux', servings: 4, minutes: 0, labels: [], ingredients: [], steps: [] };
    const view = await render(IMPORTED, { form });

    await click('Repartir de zéro');

    expect(await screen.findByRole('textbox', { name: 'Lien de la recette' })).toBeInTheDocument();
    await waitFor(() => expect(draftOn(view.disk)).toBeNull());
  });

  it('should drop the draft of a recipe written by hand when it is left knowingly', async () => {
    const view = await render();
    await click('Écrire à la main', 'radio');
    await type('Nom de la recette', 'Soupe');
    fireEvent.submit(screen.getByRole('textbox', { name: 'Nom de la recette' }).closest('form')!);
    await waitFor(() => expect(draftOn(view.disk)).toBeTruthy());

    const left = (view.instance as Leaving).canLeave();
    await click('Quitter');
    await expect(left).resolves.toBe(true);

    await waitFor(() => expect(draftOn(view.disk)).toBeNull());
  });
});
