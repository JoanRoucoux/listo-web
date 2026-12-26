import { TestBed } from '@angular/core/testing';

import { screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { meal, menu } from '@core/menu/menu-fixtures';
import { ingredient, recipe } from '@core/recipes/recipe-fixtures';
import { RecipesStore } from '@core/recipes/recipes-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { SAM, listItem, takenBy } from '@shared/testing/list-fixtures';

import cupboard from '../../../../../public/i18n/cupboard/fr.json';
import { MILK, listPageHarness } from './list-page-harness';

const RECIPES = 'GET /api/recipes';
const MENU = 'GET /api/menu?week=2026-12-21';
const COURSE = { startedAt: '2026-12-23T09:00:00Z' };

const PESTO = recipe('pesto', 'Pesto', { minutes: 20 });
const DAHL = recipe('dahl', 'Dahl');
const CHILI = recipe('chili', 'Chili', {
  minutes: 40,
  ingredients: [ingredient('Riz', { aisle: 'grocery' }), ingredient('Tomate', { aisle: 'fruits-vegetables' })],
});
const QUICHE = recipe('quiche', 'Quiche');

const planned = (recipeId: string, name: string, day: string, slot: 'noon' | 'evening' = 'evening'): object =>
  meal(`${recipeId}-${day}-${slot}`, day, slot, { recipeId, name });

const WEEK = [
  planned('pesto', 'Pesto', '2026-12-23'),
  planned('dahl', 'Dahl', '2026-12-24'),
  planned('dahl', 'Dahl', '2026-12-26'),
];

describe('ListPage, choosing a recipe', () => {
  const harness = listPageHarness(['cupboard/fr', cupboard]);
  const { renderPage, click } = harness;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-23T10:00:00'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const household =
    (meals: object[] = WEEK, recipes: object[] = [CHILI, DAHL, PESTO, QUICHE]) =>
    (next: FakeApi): void => {
      next.on(RECIPES, { body: recipes });
      next.on(MENU, { body: menu('2026-12-21', ...(meals as never[])) });
    };

  const choose = async (): Promise<HTMLElement> => {
    await click('Recette');
    return screen.findByRole('dialog', { name: 'Choisir une recette' });
  };

  const choices = (sheet: HTMLElement): string[] =>
    within(sheet)
      .queryAllByRole('button')
      .filter((button) => button.textContent!.includes('ingrédient'))
      .map((button) => button.querySelector('.type-item')!.textContent!);

  const menuRow = (): HTMLElement | null => screen.queryByRole('button', { name: /du menu à ajouter/ });

  it('should tell which recipes of the menu are not on the list yet, while it is prepared', async () => {
    await renderPage([MILK], {}, household());

    expect(await screen.findByRole('button', { name: /^2 recettes du menu à ajouter/ })).toHaveTextContent(
      'Pesto, Dahl',
    );
  });

  it('should count one recipe, leaving out what is listed, cooked, past or gone', async () => {
    const meals = [
      planned('pesto', 'Pesto', '2026-12-23'),
      planned('dahl', 'Dahl', '2026-12-22'),
      meal('c', '2026-12-24', 'noon', { recipeId: 'chili', cookedAt: '2026-12-23T09:00:00Z' }),
      meal('q', '2026-12-24', 'evening', { recipeId: 'quiche', shopping: 'bought' }),
      planned('removed', 'Retirée', '2026-12-25'),
    ];
    await renderPage([MILK], {}, household(meals));

    expect(await screen.findByRole('button', { name: /^1 recette du menu à ajouter/ })).toHaveTextContent('Pesto');
  });

  it('should say nothing of the menu during the shopping', async () => {
    await renderPage([MILK], COURSE, household());
    await vi.waitFor(() => expect(TestBed.inject(RecipesStore).loaded()).toBe(true));

    expect(menuRow()).not.toBeInTheDocument();
  });

  it('should send the meals of the menu through the cupboard sheet, which stays once they are on the list', async () => {
    await renderPage([MILK], {}, household());

    await userEvent.click(await screen.findByRole('button', { name: /du menu à ajouter/ }));

    const sheet = await screen.findByRole('dialog', { name: 'Recettes du menu' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should offer what is already on the menu, then another recipe with its aisles', async () => {
    await renderPage([MILK], {}, household());
    await screen.findByRole('button', { name: /du menu à ajouter/ });

    const sheet = await choose();

    expect(within(sheet).getByText('Pour la liste Lidl')).toBeInTheDocument();
    expect(within(sheet).getByRole('heading', { name: 'Déjà au menu de la semaine' })).toBeInTheDocument();
    expect(within(sheet).getByText('Pesto ce soir, Dahl jeudi.')).toBeInTheDocument();
    expect(within(sheet).getByRole('heading', { name: 'Une autre recette' })).toBeInTheDocument();
    expect(choices(sheet)).toEqual(['Chili', 'Quiche']);
    const chili = within(sheet).getByRole('button', { name: /^Chili/ });
    expect(chili).toHaveTextContent('40 min · 2 ingrédients');
    expect(chili.querySelectorAll('[aria-hidden="true"] > span')).toHaveLength(2);
    expect(within(sheet).getByRole('link', { name: 'Nouvelle recette' })).toHaveAttribute('href', '/recipes/new');

    await userEvent.click(within(sheet).getByRole('button', { name: 'Mettre ces 2 recettes sur la liste' }));

    expect(await screen.findByRole('dialog', { name: 'Recettes du menu' })).toBeInTheDocument();
  });

  it('should speak of this noon and of one recipe', async () => {
    await renderPage([MILK], {}, household([planned('pesto', 'Pesto', '2026-12-23', 'noon')]));
    await screen.findByRole('button', { name: /du menu à ajouter/ });

    const sheet = await choose();

    expect(within(sheet).getByText('Pesto ce midi.')).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Mettre cette recette sur la liste' })).toBeInTheDocument();
  });

  it('should search every recipe by name or ingredient, and say when none matches', async () => {
    await renderPage([MILK], {}, household());
    await screen.findByRole('button', { name: /du menu à ajouter/ });
    const sheet = await choose();
    const field = within(sheet).getByRole('textbox', { name: 'Chercher une recette ou un ingrédient' });

    await userEvent.type(field, 'o');
    expect(within(sheet).queryByText('Déjà au menu de la semaine')).not.toBeInTheDocument();
    expect(within(sheet).getByRole('heading', { name: 'Vos recettes' })).toBeInTheDocument();
    await userEvent.clear(field);
    await userEvent.type(field, 'pest');
    expect(choices(sheet)).toEqual(['Pesto']);
    await userEvent.clear(field);
    await userEvent.type(field, 'xyz');

    expect(within(sheet).getByText('Aucune recette ne correspond.')).toBeInTheDocument();
  });

  it('should show the recipes already on the list, without offering them again', async () => {
    await renderPage(
      [listItem('rice', { name: 'Riz', recipeIds: ['chili'], ...takenBy(SAM) })],
      { recipes: [{ recipeId: 'chili', name: 'Chili', servings: 4 }] },
      household([]),
    );
    await vi.waitFor(() => expect(TestBed.inject(RecipesStore).loaded()).toBe(true));

    const sheet = await choose();

    const chili = within(sheet).getByRole('button', { name: /^Chili/ });
    expect(chili).toBeDisabled();
    expect(chili).toHaveTextContent('Sur la liste');
    expect(within(sheet).getByRole('heading', { name: 'Vos recettes' })).toBeInTheDocument();
  });

  it('should open the cupboard of the recipe picked, with its portions', async () => {
    await renderPage([MILK], {}, household([]));
    await vi.waitFor(() => expect(TestBed.inject(RecipesStore).loaded()).toBe(true));
    const sheet = await choose();

    await userEvent.click(within(sheet).getByRole('button', { name: /^Quiche/ }));

    const check = await screen.findByRole('dialog', { name: 'Quiche' });
    expect(screen.queryByRole('dialog', { name: 'Choisir une recette' })).not.toBeInTheDocument();
    await userEvent.click(within(check).getByRole('button', { name: 'Une portion de plus' }));
    expect(within(check).getByText('5')).toBeInTheDocument();
    await userEvent.click(within(check).getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should open the same sheet from an empty list, and say there is no recipe yet', async () => {
    await renderPage([], {}, household([], []));
    await vi.waitFor(() => expect(TestBed.inject(RecipesStore).loaded()).toBe(true));

    await userEvent.click(screen.getByRole('button', { name: /^Choisir une recette/ }));

    const sheet = await screen.findByRole('dialog', { name: 'Choisir une recette' });
    expect(within(sheet).getByText('Aucune recette pour l’instant.')).toBeInTheDocument();
    expect(within(sheet).queryByRole('textbox')).not.toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should wait for the recipes, say when they do not come and ask again', async () => {
    let release!: (reply: { status: number }) => void;
    await renderPage([MILK], {}, (next) => {
      release = next.hold(RECIPES);
    });
    const sheet = await choose();
    expect(within(sheet).getByRole('status')).toHaveTextContent('Chargement de vos recettes…');

    release({ status: 500 });
    const retry = await within(sheet).findByRole('button', { name: 'Réessayer' });
    harness.api().on(RECIPES, { body: [QUICHE] });
    await userEvent.click(retry);

    expect(await within(sheet).findByRole('button', { name: /^Quiche/ })).toBeInTheDocument();
  });

  it('should close and say so when the recipe being added is removed meanwhile', async () => {
    await renderPage([MILK], {}, household([], [CHILI, PESTO]));
    await userEvent.click(within(await choose()).getByRole('button', { name: /^Chili/ }));
    expect(await screen.findByRole('dialog', { name: 'Chili' })).toBeInTheDocument();
    harness.api().on(RECIPES, { body: [PESTO] });

    await TestBed.inject(RecipesStore).load();
    TestBed.tick();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Cette recette a été supprimée sur un autre appareil.')).toBeInTheDocument();
    harness.api().on(RECIPES, { body: [CHILI, PESTO] });
    await TestBed.inject(RecipesStore).load();
    TestBed.tick();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByText('Cette recette a été supprimée sur un autre appareil.')).not.toBeInTheDocument();
  });

  it('should drop by itself the word of a removed recipe', async () => {
    await renderPage([MILK], {}, household([], [CHILI, PESTO]));
    await userEvent.click(within(await choose()).getByRole('button', { name: /^Chili/ }));
    harness.api().on(RECIPES, { body: [PESTO] });
    vi.useFakeTimers({ shouldAdvanceTime: true });

    await TestBed.inject(RecipesStore).load();
    const gone = 'Cette recette a été supprimée sur un autre appareil.';
    await vi.waitFor(() => expect(screen.getByText(gone)).toBeInTheDocument());
    await vi.advanceTimersByTimeAsync(20_000);

    await vi.waitFor(() => expect(screen.queryByText(gone)).not.toBeInTheDocument());
  });

  it('should show neither a heading nor a message when every recipe is already on the menu', async () => {
    await renderPage([MILK], {}, household(WEEK, [DAHL, PESTO]));
    await screen.findByRole('button', { name: /du menu à ajouter/ });

    const sheet = await choose();

    expect(within(sheet).getByRole('heading', { name: 'Déjà au menu de la semaine' })).toBeInTheDocument();
    expect(within(sheet).queryByRole('heading', { name: 'Une autre recette' })).not.toBeInTheDocument();
    expect(within(sheet).queryByText('Aucune recette ne correspond.')).not.toBeInTheDocument();
    await userEvent.type(within(sheet).getByRole('textbox'), 'zzz');
    expect(within(sheet).getByText('Aucune recette ne correspond.')).toBeInTheDocument();
  });
});
