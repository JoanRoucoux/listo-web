import { TestBed } from '@angular/core/testing';

import { screen, waitFor, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { meal, menu } from '@core/menu/menu-fixtures';
import { recipe } from '@core/recipes/recipe-fixtures';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import {
  COPY,
  CURRY,
  LAST_WEEK,
  NEXT_WEEK,
  PLAN,
  SOUP,
  WEEK,
  WEEKS,
  bodyOf,
  click,
  day,
  openMenu,
  read,
  slot,
} from './menu-page-harness';

const LUNCH = meal('m1', '2026-12-23', 'noon');
const DINNER = meal('m2', '2026-12-23', 'evening', { recipeId: 'soup', name: 'Soupe' });

describe('MenuPage', () => {
  let online = true;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 23, 10, 0));
    online = true;
    vi.spyOn(window.navigator, 'onLine', 'get').mockImplementation(() => online);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows the seven days of the week with their two slots', async () => {
    await openMenu({ meals: [meal('m1', '2026-12-21', 'evening', { meals: 2 })] });

    expect(await screen.findByText('Semaine du 21 décembre')).toBeInTheDocument();
    expect((await screen.findAllByRole('region')).map((region) => region.querySelector('h2')!.textContent)).toEqual([
      'Mercredi 23',
      'Jeudi 24',
      'Vendredi 25',
      'Samedi 26',
      'Dimanche 27',
    ]);
    expect((await day('Mercredi 23')).getByText('Aujourd’hui')).toBeInTheDocument();
    await click('Lundi et mardi, 1 repas à noter');
    expect(screen.getByRole('button', { name: /^Lundi et mardi/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('region')).toHaveLength(7);
    const monday = await day('Lundi 21');
    expect(monday.getByRole('button', { name: 'Choisir une recette pour lundi midi' })).toBeEnabled();
    expect((await slot('lundi soir')).getByRole('link', { name: 'Curry' })).toHaveAttribute('href', '/recipes/curry');
    await waitFor(() =>
      expect(screen.getByRole('group', { name: 'lundi soir' })).toHaveTextContent('4 portions × 2 repas'),
    );
    expect((await slot('mardi midi')).getByText('Restes')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'mardi midi' })).toHaveTextContent('Curry');
  });

  it('moves from week to week in the address, and falls back to this one', async () => {
    const { router } = await openMenu({ url: '/menu?week=nope' });
    expect(await screen.findByText('Semaine du 21 décembre')).toBeInTheDocument();

    await click(/^Semaine suivante\s: semaine du 28 décembre$/);
    expect(await screen.findByText('Semaine du 28 décembre')).toBeInTheDocument();
    expect(router.url).toBe('/menu?week=2026-12-28');

    await click(/^Semaine précédente\s: semaine du 21 décembre$/);
    await waitFor(() => expect(router.url).toBe('/menu'));
  });

  it('offers to cook the next meal of today, with its servings and its meal', async () => {
    await openMenu({ meals: [{ ...LUNCH, meals: 2 }, meal('m3', '2026-12-24', 'evening')] });

    const next = await slot('mercredi midi');
    expect(next.getByRole('link', { name: 'Cuisiner Curry, mercredi midi' })).toHaveAttribute(
      'href',
      '/recipes/curry/cook?servings=8&meal=m1',
    );
    expect(screen.getAllByRole('link', { name: /^Cuisiner/ })).toHaveLength(1);
    expect((await slot('jeudi soir')).queryByRole('button', { name: /J’ai cuisiné/ })).not.toBeInTheDocument();
  });

  it('records a past meal as cooked, with its meal, and says so', async () => {
    const { api } = await openMenu({
      meals: [meal('m1', '2026-12-22', 'evening'), DINNER],
      before: (fake) => fake.on('POST /api/recipes/curry/cookings', { body: CURRY }),
    });

    await click(/^Lundi et mardi/);
    await click('J’ai cuisiné Curry, mardi soir');

    const past = await slot('mardi soir');
    expect(past.getByText('Cuisiné')).toBeInTheDocument();
    expect(past.queryByRole('button', { name: /J’ai cuisiné/ })).not.toBeInTheDocument();
    await waitFor(() => expect(bodyOf(api, 'POST /api/recipes/curry/cookings')).toMatchObject({ mealId: 'm1' }));
    expect(screen.getByRole('button', { name: 'Lundi et mardi' })).toBeInTheDocument();
    expect((await slot('mercredi soir')).getByRole('link', { name: /^Cuisiner/ })).toBeInTheDocument();
  });

  it('plans a recipe chosen in the sheet, for as many meals as fit', async () => {
    const { api } = await openMenu({ meals: [meal('m4', '2026-12-25', 'noon')] });
    api.on(PLAN, { body: menu(WEEK, meal('m9', '2026-12-24', 'evening', { meals: 2 })) });

    await click('Choisir une recette pour jeudi soir');
    const sheet = within(await screen.findByRole('dialog', { name: 'Choisir une recette' }));
    expect(sheet.getByText('Jeudi 24 décembre, soir')).toBeInTheDocument();
    expect(sheet.queryByRole('textbox')).not.toBeInTheDocument();
    expect(sheet.getByRole('radio', { name: '2' })).toBeDisabled();
    await userEvent.click(sheet.getByRole('button', { name: /^Curry/ }));

    await waitFor(() =>
      expect(bodyOf(api, PLAN)).toEqual({
        mutationId: expect.any(String),
        recipeId: 'curry',
        day: '2026-12-24',
        slot: 'evening',
        meals: 1,
      }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('menu-announcer')).toHaveTextContent('Au menu, jeudi soir'));
  });

  it('searches the recipes above eight of them, and takes the chosen number of meals', async () => {
    const many = Array.from({ length: 9 }, (_, index) => recipe(`r${index}`, `Recette ${index}`));
    const { api } = await openMenu({ recipes: [...many, SOUP] });
    api.on(PLAN, { body: menu(WEEK) });

    await click('Choisir une recette pour jeudi soir');
    const sheet = within(await screen.findByRole('dialog'));
    await userEvent.type(sheet.getByRole('textbox', { name: 'Chercher une recette' }), 'sou');
    expect(sheet.getAllByRole('button', { name: /Recette|Soupe/ })).toHaveLength(1);
    await userEvent.click(sheet.getByRole('radio', { name: '3' }));
    await userEvent.click(sheet.getByRole('button', { name: /^Soupe/ }));

    await waitFor(() => expect(bodyOf(api, PLAN)).toMatchObject({ recipeId: 'soup', meals: 3 }));
  });

  it('leads a household without recipes to a new one', async () => {
    await openMenu({ recipes: [] });

    expect(await screen.findByText('Aucune recette pour l’instant.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nouvelle recette' })).toHaveAttribute('href', '/recipes/new');
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('stretches a meal with the stepper and says why it cannot', async () => {
    const { api } = await openMenu({ meals: [LUNCH, meal('m2', '2026-12-23', 'evening')] });
    const lunch = await slot('mercredi midi');

    await userEvent.click(lunch.getByRole('button', { name: 'Un repas de plus, mercredi midi' }));

    expect(lunch.getByRole('status')).toHaveTextContent('Le créneau suivant est déjà pris.');
    expect(lunch.getByRole('button', { name: 'Un repas de moins, mercredi midi' })).toBeDisabled();
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(api.routes().some((route) => route.startsWith('PATCH'))).toBe(false);
  });

  it('says that nothing goes past Sunday evening', async () => {
    await openMenu({ meals: [meal('m1', '2026-12-27', 'evening')] });

    await click('Un repas de plus, dimanche soir');

    expect((await slot('dimanche soir')).getByRole('status')).toHaveTextContent('rien après dimanche soir');
  });

  it('sends the stretch once, and removes a leftover by shortening its meal', async () => {
    const { api } = await openMenu({ meals: [LUNCH] });
    api.on('PATCH /api/menu/meals/m1', { body: menu(WEEK, { ...LUNCH, meals: 3 }) });

    await click('Un repas de plus, mercredi midi');
    await click('Un repas de plus, mercredi midi');

    await screen.findByRole('button', { name: /^Retirer les restes de «\sCurry\s», jeudi midi$/ });
    api.on('PATCH /api/menu/meals/m1', { body: menu(WEEK, { ...LUNCH, meals: 2 }) });
    await click(/^Retirer les restes de «\sCurry\s», jeudi midi$/);
    await waitFor(() => expect(screen.queryByRole('button', { name: /restes.*jeudi midi/ })).not.toBeInTheDocument());
    expect(api.calls.filter((call) => call.route.startsWith('PATCH')).map((call) => call.body)).toEqual([
      { meals: 3 },
      { meals: 2 },
    ]);
  });

  it('removes a meal, then gives the focus to its free slot', async () => {
    const { api } = await openMenu({ meals: [LUNCH] });
    api.on('DELETE /api/menu/meals/m1', { status: 204 });
    api.on(read(WEEK), { body: menu(WEEK) });

    await click('Retirer Curry, mercredi midi');

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Choisir une recette pour mercredi midi' })).toHaveFocus(),
    );
    expect(screen.getByTestId('menu-announcer')).toHaveTextContent('Retiré du menu');
  });

  it('keeps a removed recipe readable, with nothing to open or cook', async () => {
    await openMenu({ meals: [{ ...LUNCH, recipeId: 'gone', name: 'Ancienne tarte' }] });

    const gone = await slot('mercredi midi');
    await waitFor(() =>
      expect(screen.getByRole('group', { name: 'mercredi midi' })).toHaveTextContent('Recette supprimée'),
    );
    expect(gone.getByText('Ancienne tarte')).toBeInTheDocument();
    expect(gone.queryByRole('link')).not.toBeInTheDocument();
    expect(gone.queryByRole('button', { name: /cuisiné/ })).not.toBeInTheDocument();
    expect(gone.getByRole('button', { name: 'Retirer Ancienne tarte, mercredi midi' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Mettre le menu sur la liste/ })).toBeDisabled();
    expect(screen.getByText('Les recettes supprimées ne sont pas ajoutées.')).toBeInTheDocument();
  });

  it('only reads a past week, except for what was cooked', async () => {
    await openMenu({
      url: `/menu?week=${LAST_WEEK}`,
      weeks: { [LAST_WEEK]: [meal('m1', '2026-12-15', 'evening', { meals: 2 })] },
    });

    const tuesday = await slot('mardi soir');
    expect(tuesday.getByRole('button', { name: 'J’ai cuisiné Curry, mardi soir' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^(Choisir|Retirer|Un repas|Mettre|Reprendre)/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'lundi midi' })).toHaveTextContent('Rien de prévu');
    expect(screen.queryByRole('heading', { name: 'À refaire' })).not.toBeInTheDocument();
  });

  it('proposes what was not cooked for four weeks, on the first free evening from today', async () => {
    const old = recipe('quiche', 'Quiche', { cookedCount: 1, lastCookedAt: '2026-11-20T19:00:00Z' });
    const recent = recipe('pesto', 'Pesto', { cookedCount: 1, lastCookedAt: '2026-12-10T19:00:00Z' });
    const { api } = await openMenu({ recipes: [CURRY, old, recent], meals: [DINNER] });
    api.on(PLAN, { body: menu(WEEK) });

    await click(/^Quiche, il y a 4 semaines\s: placer jeudi soir$/);

    expect(screen.queryByRole('button', { name: /^Pesto/ })).not.toBeInTheDocument();
    await waitFor(() => expect(bodyOf(api, PLAN)).toMatchObject({ recipeId: 'quiche', day: '2026-12-24', meals: 1 }));
  });

  it('takes a past week again, and says how many recipes came', async () => {
    const { api } = await openMenu();
    api.on(WEEKS, { body: [{ week: LAST_WEEK, recipes: ['Curry', 'Soupe'] }] });
    api.on(COPY, { body: menu(WEEK, DINNER) });

    await click('Reprendre une semaine');
    const sheet = within(await screen.findByRole('dialog', { name: 'Reprendre une semaine' }));
    expect(sheet.getByText('Pour la semaine du 21 décembre')).toBeInTheDocument();
    await userEvent.click(await sheet.findByRole('button', { name: /Semaine du 14 décembre/ }));

    await waitFor(() => expect(bodyOf(api, COPY)).toEqual({ from: LAST_WEEK, to: WEEK }));
    await waitFor(() => expect(screen.getByTestId('menu-announcer')).toHaveTextContent('1 recette reprise.'));
  });

  it('says that there is no week to take again, or that they cannot be read', async () => {
    const { api } = await openMenu();
    api.on(WEEKS, 'offline', { body: [] });

    await click('Reprendre une semaine');
    const sheet = within(await screen.findByRole('dialog'));
    await userEvent.click(await sheet.findByRole('button', { name: 'Réessayer' }));

    expect(await sheet.findByText('Aucune semaine à reprendre pour l’instant.')).toBeInTheDocument();
    await userEvent.click(sheet.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('puts the uncooked meals from today on the list', async () => {
    const { api } = await openMenu({
      before: (fake) => fake.on('GET /api/articles', { body: [{ id: 'a-Riz', name: 'Riz', usualQuantity: 500 }] }),
      meals: [
        meal('m0', '2026-12-22', 'evening'),
        { ...LUNCH, meals: 2 },
        meal('m3', '2026-12-25', 'noon', { cookedAt: '2026-12-20T10:00:00Z' }),
      ],
    });
    api.on('POST /api/list/additions?storeId=s1', { body: { id: 'l1', revision: 2, items: [] } });

    await click('Mettre le menu sur la liste 1 article');
    const sheet = within(await screen.findByRole('dialog', { name: 'Recettes du menu' }));
    expect(screen.getByText(/à la liste de Lidl/)).toBeInTheDocument();
    await userEvent.click(await sheet.findByRole('button', { name: 'Ajouter 1 article à la liste' }));

    await waitFor(() =>
      expect(bodyOf(api, 'POST /api/list/additions?storeId=s1')).toMatchObject({
        recipes: [{ recipeId: 'curry', servings: 8 }],
      }),
    );
    await userEvent.click((await screen.findAllByRole('button', { name: 'Fermer' })).at(-1)!);
    expect(screen.getByRole('link', { name: 'Voir la liste' })).toHaveAttribute('href', '/');
  });

  it('disables the writes and says so without network, keeping what was read', async () => {
    const { api } = await openMenu({ meals: [LUNCH] });
    await screen.findByRole('button', { name: 'Retirer Curry, mercredi midi' });
    online = false;
    window.dispatchEvent(new Event('offline'));
    TestBed.tick();

    expect(await screen.findByText('Hors connexion')).toBeInTheDocument();
    for (const name of [/^Retirer/, /^Un repas/, /^Choisir/, /^Reprendre/]) {
      for (const control of screen.getAllByRole('button', { name })) {
        expect(control).toBeDisabled();
      }
    }
    expect(screen.getByRole('link', { name: /^Cuisiner/ })).toBeInTheDocument();
    expect(api.routes().filter((route) => route.startsWith('DELETE'))).toEqual([]);
    expect(TestBed.inject(ShoppingListStore).offline()).toBe(true);
  });

  it('tells a week that cannot be read, and reads it again', async () => {
    await openMenu({
      url: `/menu?week=${NEXT_WEEK}`,
      before: (api) => api.on(read(NEXT_WEEK), 'offline', { body: menu(NEXT_WEEK) }),
    });

    expect(await screen.findByText('Listo ne répond pas. Réessayez dans un instant.')).toBeInTheDocument();
    await click('Réessayer');

    expect(await screen.findAllByRole('region')).toHaveLength(7);
  });

  it('says what refused a plan, beside the slot', async () => {
    const { api } = await openMenu();
    api.on(PLAN, { status: 422, body: { code: 'slot-taken' } });

    await click('Choisir une recette pour jeudi soir');
    await click(/^Curry/);

    const thursday = await slot('jeudi soir');
    expect(await thursday.findByRole('alert')).toHaveTextContent('Ce créneau vient d’être pris.');
  });
});
