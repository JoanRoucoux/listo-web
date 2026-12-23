import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';

import { fireEvent, screen, waitFor, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { KitchenTimers } from '@core/cooking/kitchen-timers';
import { ingredient, recipe } from '@core/recipes/recipe-fixtures';
import { RecipesStore } from '@core/recipes/recipes-store';

import { COOK, CURRY, api, bell, click, navigate, open, release, status } from './recipe-cook-page-harness';

describe('RecipeCookPage', () => {
  const heading = (): HTMLElement => screen.getByRole('heading', { level: 1 });
  const chips = (): HTMLElement[] =>
    within(screen.getByRole('list', { name: 'Pour cette étape' })).queryAllByRole('listitem');
  const later = async (ms: number): Promise<void> => {
    await vi.advanceTimersByTimeAsync(ms);
    TestBed.tick();
  };
  const timedClick = async (name: string | RegExp): Promise<void> =>
    userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(await screen.findByRole('button', { name }));

  beforeEach(() => {
    release.mockReset();
    status.set('ready');
    vi.clearAllMocks();
    document.title = 'Cuisine | Listo';
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows one step at a time with what its text names, for the portions asked', async () => {
    await open();

    await waitFor(() => expect(heading()).toHaveFocus());
    expect(heading()).toHaveTextContent('Étape 1 sur 3');
    expect(screen.getByText('Curry {{name}}')).toBeInTheDocument();
    expect(screen.getByText('6 portions')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Étape 1 sur 3' })).toBeInTheDocument();
    expect(chips().map((chip) => chip.textContent.trim())).toEqual(['Oignons jaunes ×3']);
    expect(screen.getByRole('button', { name: 'Précédent' })).toBeDisabled();

    await click('Suivant');

    expect(heading()).toHaveTextContent('Étape 2 sur 3');
    expect(chips().map((chip) => chip.textContent.trim())).toEqual(['Riz 450 g']);
    expect(screen.getByTestId('cook-announcer')).toHaveTextContent('Étape 2 sur 3. Laisser mijoter');
    expect(screen.getByRole('button', { name: 'Suivant' })).toHaveFocus();

    await click('Précédent');

    expect(heading()).toHaveTextContent('Étape 1 sur 3');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Suivant' })).toHaveFocus());
  });

  it.each([['0'], ['21'], ['2.5'], ['x'], ['']])('keeps the portions of the recipe for "%s"', async (servings) => {
    await open({ servings });

    expect(await screen.findByText('4 portions')).toBeInTheDocument();
  });

  it('counts down from the end of the timer, over steps and while the phone sleeps', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open();
    await timedClick('Suivant');

    await timedClick('Minuteur 20 min');

    expect(screen.getByRole('timer')).toHaveTextContent('20:00');
    expect(screen.getByRole('button', { name: 'Arrêter le minuteur de l’étape 2' })).toHaveTextContent('Arrêter');
    expect(screen.getByTestId('cook-announcer')).toHaveTextContent(/Minuteur lancé\s: 20 min\./);
    await later(1_000);
    expect(document.title).toBe('19:59 · Cuisine');

    await timedClick('Suivant');
    await timedClick('Minuteur 10 min');
    expect(screen.getByRole('button', { name: 'Arrêter le minuteur de l’étape 2' })).toBeInTheDocument();
    await later(1_250);
    expect(document.title).toBe('09:59 · Cuisine');

    vi.setSystemTime(Date.now() + 3_600_000);
    document.dispatchEvent(new Event('visibilitychange'));
    TestBed.tick();

    expect(screen.getAllByRole('timer')[0]).toHaveTextContent('Terminé');
    expect(bell.ring).toHaveBeenCalled();
    expect(document.title).toBe('Terminé · Cuisine');
    expect(screen.getByTestId('cook-announcer')).toHaveTextContent('Le minuteur de l’étape 3 est terminé.');

    await timedClick('Arrêter le minuteur de l’étape 2');
    await timedClick('Arrêter le minuteur de l’étape 3');

    expect(document.title).toBe('Cuisine | Listo');
    expect(screen.getByRole('button', { name: 'Minuteur 10 min' })).toHaveFocus();
  });

  it('gives the page its title back when left with a timer running, and keeps the timer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const view = await open();
    await timedClick('Suivant');
    await timedClick('Minuteur 20 min');
    await later(1_000);

    view.fixture.destroy();

    expect(TestBed.inject(Title).getTitle()).toBe('Cuisine | Listo');
    expect(release).toHaveBeenCalled();
    expect(TestBed.inject(KitchenTimers).all()).toHaveLength(1);
  });

  it('counts the cooking once and ends on its screen', async () => {
    await open();
    await click('Suivant');
    await click('Suivant');

    await userEvent.dblClick(screen.getByRole('button', { name: 'J’ai cuisiné' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Curry {{name}}' })).toHaveFocus();
    expect(screen.getByText(/^Cuisiné\s!$/)).toBeInTheDocument();
    expect(screen.getByText('C’est la quatrième fois que le foyer cuisine cette recette.')).toBeInTheDocument();
    await waitFor(() => expect(api.calls.filter((call) => call.route === COOK)).toHaveLength(1));
    expect(release).toHaveBeenCalled();
  });

  it('ignores the second tap of a double tap on the last step', async () => {
    await open();
    await click('Suivant');

    await userEvent.dblClick(screen.getByRole('button', { name: 'Suivant' }));

    expect(heading()).toHaveTextContent('Étape 3 sur 3');
    expect(screen.getByRole('button', { name: 'J’ai cuisiné' })).toBeInTheDocument();
  });

  it('says the first time for a recipe never cooked, without any step', async () => {
    await open({ recipes: [recipe('curry', 'Curry')] });

    expect(await screen.findByText('Aucune étape notée.')).toBeInTheDocument();
    await click('J’ai cuisiné');

    expect(screen.getByText('C’est la première fois que le foyer cuisine cette recette.')).toBeInTheDocument();
  });

  it('keeps a step on screen when the recipe loses some, and leaves once it is removed', async () => {
    await open();
    await click('Suivant');
    await click('Suivant');
    const store = TestBed.inject(RecipesStore);

    api.on('GET /api/recipes', { body: [{ ...CURRY, steps: ['Tout mélanger.'] }] });
    await store.load();
    TestBed.tick();
    expect(heading()).toHaveTextContent('Étape 1 sur 1');

    api.on('GET /api/recipes', { body: [] });
    await store.load();
    TestBed.tick();
    expect(heading()).toHaveTextContent('Cette recette n’existe plus.');
  });

  it('offers to read the recipes again when they cannot be read', async () => {
    await open({ recipes: [], failing: true });

    await click('Réessayer');

    expect(await screen.findByRole('heading', { level: 1, name: 'Étape 1 sur 3' })).toBeInTheDocument();
  });

  it.each([
    [true, 0],
    [false, 1],
  ])('leads back to the recipe when opened from it: %s', async (fromDetail, navigations) => {
    await open({ fromDetail });

    await click('Quitter le mode cuisine');

    expect(navigate).toHaveBeenCalledTimes(navigations);
    expect(TestBed.inject(Location).back).toHaveBeenCalledTimes(1 - navigations);
  });

  it('ignores a repeated tap on a button that stays', async () => {
    await open();
    await click('Suivant');

    fireEvent.click(screen.getByRole('button', { name: 'Précédent' }), { detail: 2 });
    TestBed.tick();
    expect(heading()).toHaveTextContent('Étape 2 sur 3');

    await click('Suivant');
    fireEvent.click(screen.getByRole('button', { name: 'J’ai cuisiné' }), { detail: 2 });
    TestBed.tick();
    expect(heading()).toHaveTextContent('Étape 3 sur 3');
  });

  it('counts hours, names what has no amount and counts beyond the eighth time', async () => {
    const stew = recipe('curry', 'Curry', {
      cookedCount: 11,
      steps: ['Ajouter le sel, puis laisser 2 heures.', 'Laisser 1 h.'],
      ingredients: [ingredient('Sel', { amount: undefined })],
    });
    vi.useFakeTimers({ toFake: ['Date'] });
    await open({ recipes: [stew] });

    await screen.findByRole('list', { name: 'Pour cette étape' });
    expect(chips().map((chip) => chip.textContent.trim())).toEqual(['Sel']);
    await click('Minuteur 2 h');
    expect(screen.getByRole('timer')).toHaveTextContent('2:00:00');
    await click('Suivant');
    await click('Minuteur 1 h');
    await click('Arrêter le minuteur de l’étape 2');
    await click('J’ai cuisiné');

    expect(screen.getByText('C’est la 12e fois que le foyer cuisine cette recette.')).toBeInTheDocument();
    await click('Retour à la recette');
    expect(navigate).toHaveBeenCalledOnce();
  });

  it('marks the meal it was opened from, and offers to go back to the menu', async () => {
    await open({ meal: 'm1', fromMenu: true, servings: '24' });
    expect(await screen.findByText('24 portions')).toBeInTheDocument();
    await click('Suivant');
    await click('Suivant');

    await click('J’ai cuisiné');

    await waitFor(() =>
      expect(api.calls.find((call) => call.route === COOK)?.body).toEqual({
        mutationId: expect.any(String),
        mealId: 'm1',
      }),
    );
    await click('Retour au menu');
    expect(TestBed.inject(Location).back).toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('goes to the menu when a meal is cooked from a link that did not come from it', async () => {
    await open({ meal: 'm1' });

    await click('Quitter le mode cuisine');

    expect(navigate).toHaveBeenCalledWith('/menu', { replaceUrl: true });
  });

  it('keeps the meal on the timers it starts, and never asks more than three meals of twenty', async () => {
    await open({ meal: 'm1', servings: '61' });
    await click('Suivant');

    await click('Minuteur 20 min');

    expect(screen.getByText('4 portions')).toBeInTheDocument();
    expect(TestBed.inject(KitchenTimers).all()[0]).toMatchObject({ mealId: 'm1' });
  });
});
