import { TestBed } from '@angular/core/testing';

import { screen, waitFor, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { meal, menu } from '@core/menu/menu-fixtures';
import { recipe } from '@core/recipes/recipe-fixtures';

import { SAM } from '@shared/testing/list-fixtures';

import {
  COPY,
  CURRY,
  LAST_WEEK,
  NEXT_WEEK,
  PLAN,
  WEEK,
  WEEKS,
  click,
  openMenu,
  read,
  scrolled,
  slot,
} from './menu-page-harness';

const LUNCH = meal('m1', '2026-12-23', 'noon');
const DINNER = meal('m2', '2026-12-23', 'evening', { recipeId: 'soup', name: 'Soupe' });

describe('MenuPage at its edges', () => {
  let online = true;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 23, 10, 0));
    online = true;
    vi.spyOn(window.navigator, 'onLine', 'get').mockImplementation(() => online);
    scrolled.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('closes the sheet of recipes without planning, and gives the focus back', async () => {
    const { api } = await openMenu();

    await click('Choisir une recette pour jeudi soir');
    await click('Annuler');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Choisir une recette pour jeudi soir' })).toHaveFocus(),
    );
    await click('Choisir une recette pour jeudi soir');
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.routes()).not.toContain(PLAN);
  });

  it('says that no recipe matches the search, or offers a first one in the sheet', async () => {
    const many = Array.from({ length: 9 }, (_, index) => recipe(`r${index}`, `Recette ${index}`));
    await openMenu({ recipes: many });

    await click('Choisir une recette pour jeudi soir');
    await userEvent.type(screen.getByRole('textbox', { name: 'Chercher une recette' }), 'zzz');

    expect(screen.getByText('Aucune recette ne correspond.')).toBeInTheDocument();
  });

  it('offers a first recipe in the sheet when meals outlived their recipes', async () => {
    await openMenu({ recipes: [], meals: [LUNCH] });

    await click('Choisir une recette pour jeudi soir');

    expect(within(screen.getByRole('dialog')).getByRole('link', { name: 'Nouvelle recette' })).toBeInTheDocument();
  });

  it('closes the weeks to take again, leaving out the one shown, and keeps a copy that failed said', async () => {
    const { api } = await openMenu();
    api.on(WEEKS, {
      body: [
        { week: WEEK, recipes: ['Curry'] },
        { week: LAST_WEEK, recipes: ['Soupe'] },
      ],
    });
    api.on(COPY, 'offline');

    await click('Reprendre une semaine');
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fermer' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reprendre une semaine' })).toHaveFocus());
    await click('Reprendre une semaine');
    const sheet = within(screen.getByRole('dialog'));
    expect(sheet.queryByRole('button', { name: /21 décembre/ })).not.toBeInTheDocument();
    await userEvent.click(await sheet.findByRole('button', { name: /^Semaine du 14 décembre/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Listo ne répond pas.');
  });

  it.each([
    [[DINNER, LUNCH], '2 recettes reprises.'],
    [[], 'Aucune recette ajoutée'],
  ])('announces what a copy brought', async (copied, said) => {
    const { api } = await openMenu();
    api.on(WEEKS, { body: [{ week: LAST_WEEK, recipes: ['Curry'] }] });
    api.on(COPY, { body: menu(WEEK, ...copied) });

    await click('Reprendre une semaine');
    await click(/^Semaine du 14 décembre/);

    await waitFor(() => expect(screen.getByTestId('menu-announcer')).toHaveTextContent(said));
  });

  it('says that no evening is free for what waits to be cooked again, oldest first', async () => {
    const old = recipe('quiche', 'Quiche', { cookedCount: 1, lastCookedAt: '2026-11-20T19:00:00Z' });
    const older = recipe('tian', 'Tian', { cookedCount: 1, lastCookedAt: '2026-10-20T19:00:00Z' });
    const evenings = ['23', '24', '25', '26', '27'].map((date) => meal(`e${date}`, `2026-12-${date}`, 'evening'));
    await openMenu({ recipes: [CURRY, old, older], meals: evenings });

    expect(await screen.findByText('Aucun soir libre cette semaine.')).toBeInTheDocument();
    const chips = screen.getAllByRole('button', { name: /il y a/ });
    expect(chips.map((chip) => chip.textContent!.trim().split(',')[0])).toEqual(['Tian', 'Quiche']);
    expect(chips[0]).toBeDisabled();
  });

  it('counts nothing to send when everything is at hand, and hints nothing without a store', async () => {
    const { api } = await openMenu({
      meals: [{ ...LUNCH, recipeId: 'soup', name: 'Soupe' }],
      recipes: [recipe('soup', 'Soupe', { ingredients: [] })],
      before: (fake) => fake.on('GET /api/stores', { body: [] }),
    });

    expect(await screen.findByRole('button', { name: 'Mettre le menu sur la liste' })).toBeEnabled();
    expect(screen.queryByText(/le reste s’ajoute à la liste/)).not.toBeInTheDocument();
    expect(api.routes()).toContain('GET /api/stores');
  });

  it('ignores a touch on a slot that waits for the server', async () => {
    const { api } = await openMenu({ meals: [{ ...LUNCH, meals: 2 }] });
    const release = api.hold('DELETE /api/menu/meals/m1');

    await click('Retirer Curry, mercredi midi');
    const lunch = await slot('mercredi midi');
    await userEvent.click(lunch.getByRole('button', { name: 'Retirer Curry, mercredi midi' }));
    await userEvent.click(lunch.getByRole('button', { name: 'Un repas de plus, mercredi midi' }));
    await click(/^Retirer les restes/);

    await click(/^Retirer les restes/);
    expect(screen.getByRole('group', { name: 'mercredi midi' })).toHaveAttribute('aria-busy', 'true');
    expect(api.routes().filter((route) => route === 'DELETE /api/menu/meals/m1')).toHaveLength(1);
    expect(api.routes().some((route) => route.startsWith('PATCH'))).toBe(false);
    release({ status: 204 });
  });

  it('ignores a second touch on a free slot while its request runs', async () => {
    const { api } = await openMenu({ meals: [LUNCH] });
    const releasePlan = api.hold(PLAN);
    await click('Choisir une recette pour jeudi soir');
    await click(/^Curry/);
    await click('Choisir une recette pour jeudi soir');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    releasePlan({ body: menu(WEEK, LUNCH) });
  });

  it('starts a Monday at the top of the page', async () => {
    vi.setSystemTime(new Date(2026, 11, 21, 10, 0));
    await openMenu({ meals: [LUNCH] });
    await screen.findByRole('navigation', { name: 'Sections' });

    expect(scrolled).not.toHaveBeenCalled();
  });

  it('keeps the meal and says nothing done when the server cannot remove it', async () => {
    const { api } = await openMenu({ meals: [LUNCH] });
    api.on('DELETE /api/menu/meals/m1', 'offline');

    await click('Retirer Curry, mercredi midi');

    expect(await screen.findByRole('alert')).toHaveTextContent('Listo ne répond pas.');
    expect(screen.getByRole('button', { name: 'Retirer Curry, mercredi midi' })).toBeInTheDocument();
    expect(screen.getByTestId('menu-announcer')).toHaveTextContent('');
  });

  it('says that a week it does not have is not kept on the phone without network', async () => {
    await openMenu({
      url: `/menu?week=${NEXT_WEEK}`,
      before: (api) => api.on(read(NEXT_WEEK), 'offline'),
    });
    await screen.findByRole('button', { name: 'Réessayer' });
    online = false;
    window.dispatchEvent(new Event('offline'));
    TestBed.tick();

    expect(await screen.findByText('Cette semaine n’est pas enregistrée sur ce téléphone.')).toBeInTheDocument();
  });

  it('says that the slot was taken while the recipe was being chosen', async () => {
    const { api, streams } = await openMenu();
    await click('Choisir une recette pour jeudi soir');
    api.on(read(WEEK), { body: menu(WEEK, meal('m7', '2026-12-24', 'evening')) });

    streams.last().send({ type: 'menu-changed', author: SAM });

    const sheet = within(screen.getByRole('dialog'));
    expect(await sheet.findByText('Ce créneau vient d’être pris.')).toBeInTheDocument();
    expect(sheet.getByRole('button', { name: /^Curry/ })).toBeDisabled();
  });

  it('waits for the recipes before bringing today into view, so that nothing moves after', async () => {
    let release!: (reply: { body: unknown }) => void;
    await openMenu({ meals: [LUNCH], before: (api) => void (release = api.hold('GET /api/recipes')) });
    await screen.findByRole('region', { name: 'mercredi 23 décembre' });
    expect(scrolled).not.toHaveBeenCalled();

    release({ body: [CURRY] });

    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1));
  });

  it('brings today into view even when the recipes cannot be read', async () => {
    await openMenu({ meals: [LUNCH], before: (api) => api.on('GET /api/recipes', 'offline') });

    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1));
  });

  it('keeps the sections in reach while the week is being read', async () => {
    let release!: (reply: { body: unknown }) => void;
    await openMenu({ before: (api) => void (release = api.hold(read(WEEK))) });

    expect(await screen.findByRole('navigation', { name: 'Sections' })).toBeInTheDocument();
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    release({ body: menu(WEEK) });
    expect(await screen.findAllByRole('region')).toHaveLength(7);
  });

  const holdTheWait = (): (() => void)[] => {
    const held: (() => void)[] = [];
    const real = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((run: () => void, delay?: number) => {
      if (delay !== 300) {
        return real(run, delay);
      }
      held.push(run);
      return 0;
    }) as typeof setTimeout);
    return held;
  };

  const BOOK = { streak: 2, weekListDone: true, weekMenuDone: true, stickers: [] };

  it('waits a moment for the notebook before bringing today into view', async () => {
    const held = holdTheWait();
    let release!: (reply: { body: unknown }) => void;
    await openMenu({ meals: [LUNCH], before: (api) => void (release = api.hold('GET /api/notebook')) });
    await screen.findByRole('region', { name: 'mercredi 23 décembre' });
    await waitFor(() => expect(held).not.toHaveLength(0));
    expect(scrolled).not.toHaveBeenCalled();

    release({ body: BOOK });

    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1));
  });

  it('brings today into view when the notebook is slower than that moment', async () => {
    const held = holdTheWait();
    await openMenu({ meals: [LUNCH], before: (api) => void api.hold('GET /api/notebook') });
    await screen.findByRole('region', { name: 'mercredi 23 décembre' });
    await waitFor(() => expect(held).not.toHaveLength(0));

    held.forEach((run) => run());

    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1));
  });

  it.each(['pointerdown', 'touchstart', 'wheel', 'keydown'])(
    'leaves the page where it is once the member has made a %s',
    async (type) => {
      const held = holdTheWait();
      let release!: (reply: { body: unknown }) => void;
      await openMenu({ meals: [LUNCH], before: (api) => void (release = api.hold('GET /api/notebook')) });
      await screen.findByRole('region', { name: 'mercredi 23 décembre' });

      document.getElementById('main-content')!.dispatchEvent(new Event(type, { bubbles: true }));
      held.forEach((run) => run());
      release({ body: BOOK });
      await screen.findByText('bouclées d’affilée');

      expect(scrolled).not.toHaveBeenCalled();
    },
  );
});
