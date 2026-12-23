import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';

import { fireEvent, screen } from '@testing-library/angular';
import { vi } from 'vitest';

import { KitchenTimers } from '@core/cooking/kitchen-timers';
import { UpdateHold } from '@core/pwa/update-hold';
import { CookingOutbox } from '@core/recipes/cooking-outbox';
import { recipe } from '@core/recipes/recipe-fixtures';
import { RecipesStore } from '@core/recipes/recipes-store';

import { COOK, CURRY, api, click, navigate, open, release, status } from './recipe-cook-page-harness';

describe('RecipeCookPage, leaving and coming back', () => {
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

  const main = (): HTMLElement => {
    const element = document.createElement('div');
    element.id = 'main-content';
    document.body.append(element);
    return element;
  };

  it('starts each step at its beginning', async () => {
    const scrolled = main();
    await open();
    await screen.findByRole('button', { name: 'Suivant' });
    scrolled.scrollTop = 300;

    await click('Suivant');
    expect(scrolled.scrollTop).toBe(0);
    scrolled.scrollTop = 300;
    await click('Précédent');
    expect(scrolled.scrollTop).toBe(0);
    await click('Suivant');
    await click('Suivant');
    scrolled.scrollTop = 300;
    await click('J’ai cuisiné');

    expect(scrolled.scrollTop).toBe(0);
    scrolled.remove();
  });

  it('holds any update of the app while it is shown', async () => {
    const view = await open();
    const hold = TestBed.inject(UpdateHold);
    expect(hold.held()).toBe(true);

    view.fixture.destroy();

    expect(hold.held()).toBe(false);
  });

  it('leaves when the session ends', async () => {
    await open();
    await screen.findByRole('button', { name: 'Suivant' });

    status.set('signed-out');
    TestBed.tick();

    expect(navigate).toHaveBeenCalled();
  });

  it('offers a timer for each duration of a step', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await open({ recipes: [recipe('curry', 'Curry', { steps: ['Cuire 10 min, puis 25 min.'] })] });

    await click('Minuteur 10 min');
    await click('Minuteur 25 min');

    expect(screen.getAllByRole('timer').map((timer) => timer.textContent.trim())).toEqual(['10:00', '25:00']);
    expect(screen.queryByRole('button', { name: /^Minuteur/ })).not.toBeInTheDocument();
  });

  it('keeps a timer with its step when another is inserted before it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await open();
    await click('Suivant');
    await click('Minuteur 20 min');
    const store = TestBed.inject(RecipesStore);

    api.on('GET /api/recipes', { body: [{ ...CURRY, steps: ['Couper.', ...CURRY.steps] }] });
    await store.load();
    TestBed.tick();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Étape 2 sur 4');
    expect(screen.getByText('Étape 2', { exact: false, selector: 'li span' })).toBeInTheDocument();
    await click('Suivant');
    expect(screen.queryByRole('button', { name: 'Minuteur 20 min' })).not.toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent('20:00');
  });

  it('stops the timers of the recipe once it is cooked', async () => {
    await open();
    await click('Suivant');
    await click('Minuteur 20 min');
    await click('Suivant');

    await click('J’ai cuisiné');

    expect(TestBed.inject(KitchenTimers).all()).toEqual([]);
    expect(TestBed.inject(Title).getTitle()).toBe('Cuisine | Listo');
  });

  it('does not let a key held on « Suivant » go on to record a cooking', async () => {
    await open();
    const next = await screen.findByRole('button', { name: 'Suivant' });

    expect(fireEvent.keyDown(next, { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(next, { key: 'Enter', repeat: true })).toBe(false);
    await click('Suivant');
    await click('Suivant');
    const done = screen.getByRole('button', { name: 'J’ai cuisiné' });
    expect(fireEvent.keyDown(done, { key: 'Enter', repeat: true })).toBe(false);
  });

  it('counts the cookings still to be sent in the number it announces', async () => {
    await open();
    api.on(COOK, 'offline');
    TestBed.inject(CookingOutbox).add('curry');
    await click('Suivant');
    await click('Suivant');

    await click('J’ai cuisiné');

    expect(screen.getByText('C’est la cinquième fois que le foyer cuisine cette recette.')).toBeInTheDocument();
  });

  it.each([
    ['at its step', { text: 'Cuire le riz 10 minutes.', number: 3 }, 3],
    ['at the step that moved', { text: 'Cuire le riz 10 minutes.', number: 2 }, 3],
    ['at its old place when the step was rewritten', { text: 'Cuire 8 minutes.', number: 2 }, 2],
  ])('opens on the timer it was asked for, %s', async (_case, ringing, step) => {
    await open({ ringing });

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(`Étape ${step} sur 3`);
  });
});
