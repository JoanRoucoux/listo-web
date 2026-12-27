import { TestBed } from '@angular/core/testing';

import { screen, waitFor } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { meal, menu } from '@core/menu/menu-fixtures';
import { MenuStore } from '@core/menu/menu-store';

import { SwipeLesson } from '@shared/swipe-lesson/swipe-lesson';
import type { Reply } from '@shared/testing/fake-api';

import { CURRY, type MenuScreen, PLAN, SOUP, WEEK, click, openMenu, read, slot } from './menu-page-harness';

const LUNCH = meal('m1', '2026-12-23', 'noon', { meals: 2 });
const SOUPED = meal('m9', '2026-12-23', 'noon', { recipeId: 'soup', name: 'Soupe', meals: 2 });
const BACK = meal('m8', '2026-12-23', 'noon', { meals: 2 });
const REMOVE = 'DELETE /api/menu/meals/m1';
const CHANGE = 'Changer Curry, mercredi midi';
const OFFLINE = 'offline' as const;

const planned = (recipeId: string): object => ({ recipeId, day: '2026-12-23', slot: 'noon', meals: 2 });

describe('MenuPage, changing a recipe', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 23, 10, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const open = async (...plans: Reply[]): Promise<MenuScreen> => {
    const screenOpened = await openMenu({
      meals: [LUNCH],
      before: (api) => {
        api.on(REMOVE, { status: 204 });
        if (plans.length) {
          api.on(PLAN, ...plans);
        }
      },
    });
    await screen.findByRole('button', { name: CHANGE });
    return screenOpened;
  };

  const change = async (to = /^Soupe/): Promise<void> => {
    await click(CHANGE);
    await click(to);
  };
  const writes = (routes: string[]): string[] => routes.filter((route) => !route.startsWith('GET'));
  const bodies = (calls: { route: string; body: unknown }[]): unknown[] =>
    calls.filter(({ route }) => route === PLAN).map(({ body }) => body);

  it('offers to change or take off a planned recipe, and only to take off leftovers', async () => {
    await open();

    expect(screen.getByRole('button', { name: CHANGE })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retirer Curry, mercredi midi' })).toBeInTheDocument();
    const rest = await slot('mercredi soir');
    expect(rest.getByRole('button', { name: /^Retirer les restes de «\sCurry\s», mercredi soir$/ })).toBeEnabled();
    expect(rest.queryByRole('button', { name: /^Changer/ })).not.toBeInTheDocument();
  });

  it('replaces the recipe on the same meal, for as many meals, and says so', async () => {
    const { api } = await open();
    const release = api.hold(PLAN);

    await change();
    await waitFor(() => expect(screen.queryByRole('button', { name: CHANGE })).not.toBeInTheDocument());
    expect(screen.getByRole('group', { name: 'mercredi midi' })).toHaveAttribute('aria-busy', 'true');
    release({ body: menu(WEEK, SOUPED) });

    await waitFor(() => expect(screen.getByRole('link', { name: 'Soupe' })).toHaveFocus());
    expect(writes(api.routes())).toEqual([REMOVE, PLAN]);
    expect(bodies(api.calls)[0]).toMatchObject(planned(SOUP.id));
    expect(screen.getByTestId('menu-announcer')).toHaveTextContent('Au menu, mercredi midi : Soupe.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('gives the focus to the new recipe even when both answers come at once', async () => {
    await open({ body: menu(WEEK, SOUPED) });

    await change();

    await waitFor(() => expect(screen.getByRole('link', { name: 'Soupe' })).toHaveFocus());
  });

  it('keeps the number of meals the stepper still waits to send', async () => {
    const { api } = await open({ body: menu(WEEK, SOUPED) });
    api.on('PATCH /api/menu/meals/m1', { body: menu(WEEK, { ...LUNCH, meals: 3 }) });
    await click('Un repas de plus, mercredi midi');

    await change();

    await waitFor(() => expect(bodies(api.calls)[0]).toMatchObject({ meals: 3 }));
  });

  it('writes nothing when the sheet is closed or the same recipe is picked', async () => {
    const { api } = await open();

    await click(CHANGE);
    expect(screen.getByRole('dialog', { name: 'Choisir une recette' })).toHaveTextContent('Mercredi 23 décembre, midi');
    await click('Fermer');
    expect(screen.getByRole('button', { name: CHANGE })).toHaveFocus();
    await change(new RegExp(`^${CURRY.name}`));

    expect(writes(api.routes())).toEqual([]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('puts the former recipe back when the new one cannot be planned', async () => {
    const { api } = await open({ status: 500 }, { body: menu(WEEK, BACK) });

    await change();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^La recette n’a pas été changée\s: «\sCurry\s» reste au menu\.$/,
    );
    expect(writes(api.routes())).toEqual([REMOVE, PLAN, PLAN]);
    expect(bodies(api.calls)[1]).toMatchObject(planned(CURRY.id));
    expect(screen.getByRole('link', { name: 'Curry' })).toBeInTheDocument();

    api.on('DELETE /api/menu/meals/m8', OFFLINE);
    await click('Retirer Curry, mercredi midi');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Listo ne répond pas.'));
  });

  it('says that the new recipe was deleted, the former one back', async () => {
    await open({ status: 404, body: { code: 'recipe-not-found' } }, { body: menu(WEEK, BACK) });

    await change();

    expect(await screen.findByRole('alert')).toHaveTextContent('Cette recette a été supprimée sur un autre appareil.');
  });

  it('says plainly that the former recipe could not be put back', async () => {
    const { api } = await open(OFFLINE, OFFLINE);
    api.on(read(WEEK), OFFLINE);

    await change();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^La recette n’a pas été changée, et «\sCurry\s» n’a pas pu être remise au menu\.$/,
    );
    expect(screen.getByRole('button', { name: 'Choisir une recette pour mercredi midi' })).toBeInTheDocument();
  });

  it('counts the change as done when only the answer was lost', async () => {
    const { api } = await open(OFFLINE, { status: 422, body: { code: 'slot-taken' } });
    api.on(read(WEEK), { body: menu(WEEK, SOUPED) });

    await change();

    await waitFor(() =>
      expect(screen.getByTestId('menu-announcer')).toHaveTextContent('Au menu, mercredi midi : Soupe.'),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says that the slot was taken when someone else filled it meanwhile', async () => {
    const taken = { status: 422, body: { code: 'slot-taken' } };
    const { api } = await open(taken, taken);
    api.on(read(WEEK), { body: menu(WEEK, meal('m7', '2026-12-23', 'noon', { recipeId: 'x', name: 'Autre' })) });

    await change();

    expect(await screen.findByRole('alert')).toHaveTextContent('Ce créneau vient d’être pris.');
  });

  it('leaves the meal where it is when it cannot be taken off', async () => {
    const { api } = await open();
    api.on(REMOVE, OFFLINE);

    await change();

    expect(await screen.findByRole('alert')).toHaveTextContent('Listo ne répond pas.');
    expect(writes(api.routes())).toEqual([REMOVE]);
  });

  it('keeps the meal when the chosen recipe is gone', async () => {
    const { api, streams } = await open();
    await click(CHANGE);
    api.on('GET /api/recipes', { body: [CURRY] });
    const option = screen.getByRole('button', { name: /^Soupe/ });
    streams.last().open();
    await waitFor(() => expect(option).not.toBeInTheDocument());

    expect(writes(api.routes())).toEqual([]);
  });

  it('plans on the slot when the meal to change left it from another phone', async () => {
    const { api } = await open({ body: menu(WEEK, SOUPED) });
    await click(CHANGE);
    api.on(read(WEEK), { body: menu(WEEK) });
    TestBed.inject(MenuStore).watch(WEEK);
    await waitFor(() => expect(screen.queryByRole('button', { name: CHANGE })).not.toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: /^Soupe/ }));

    await waitFor(() => expect(writes(api.routes())).toEqual([PLAN]));
  });

  it('tells how a meal slides until a row was opened once', async () => {
    localStorage.clear();
    await open();
    const hint = 'Glissez un repas vers la gauche pour le changer ou le retirer.';
    expect(screen.getByText(hint)).toBeInTheDocument();

    TestBed.inject(SwipeLesson).learn();
    TestBed.tick();

    expect(screen.queryByText(hint)).not.toBeInTheDocument();
    localStorage.clear();
  });

  it('does not open the sheet while the meal waits for the server', async () => {
    const { api } = await open();
    const release = api.hold(REMOVE);
    await click('Retirer Curry, mercredi midi');

    await click(CHANGE);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    release({ status: 204 });
  });
});
