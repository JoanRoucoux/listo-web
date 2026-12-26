import { TestBed } from '@angular/core/testing';

import { screen, waitFor, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { meal, menu } from '@core/menu/menu-fixtures';
import { recipe } from '@core/recipes/recipe-fixtures';
import { DeviceOwner } from '@core/storage/device-owner';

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
  openMenu,
  read,
  refresh,
  sessionStatus,
  slot,
} from './menu-page-harness';

const LUNCH = meal('m1', '2026-12-23', 'noon');
const DINNER = meal('m2', '2026-12-23', 'evening', { recipeId: 'soup', name: 'Soupe' });
const old = (id: string, name: string): ReturnType<typeof recipe> =>
  recipe(id, name, { cookedCount: 1, lastCookedAt: '2026-10-20T19:00:00Z' });
const announced = (): HTMLElement => screen.getByTestId('menu-announcer');
const offline = (): void => {
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
  window.dispatchEvent(new Event('offline'));
  TestBed.tick();
};
const comeBackOn = (date: Date): void => {
  vi.setSystemTime(date);
  document.dispatchEvent(new Event('visibilitychange'));
  TestBed.tick();
};

describe('MenuPage repairs', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 23, 10, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('says that a week is not kept before the session is confirmed, and offers to try again', async () => {
    const { api } = await openMenu();
    await screen.findAllByRole('region');
    TestBed.inject(DeviceOwner).doubted.set(true);
    TestBed.tick();

    await click(/^Semaine suivante/);
    await click(/^Semaine suivante/);

    expect(await screen.findByText('Cette semaine n’est pas enregistrée sur ce téléphone.')).toBeInTheDocument();
    await click('Réessayer');
    expect(refresh).toHaveBeenCalled();
    expect(api.routes()).not.toContain(read('2027-01-04'));
  });

  it('says that a week is not kept as soon as the network is gone', async () => {
    await openMenu({ before: (api) => void api.hold(read(NEXT_WEEK)) });
    await screen.findAllByRole('region');
    await click(/^Semaine suivante/);

    offline();

    expect(await screen.findByText('Cette semaine n’est pas enregistrée sur ce téléphone.')).toBeInTheDocument();
  });

  it('places two suggestions touched in a row on two evenings, and one touched twice once', async () => {
    const { api } = await openMenu({ recipes: [CURRY, old('quiche', 'Quiche'), old('tian', 'Tian')] });
    const release = api.hold(PLAN);

    await click(/^Quiche/);
    await click(/^Quiche/);
    api.on(PLAN, { body: menu(WEEK) });
    await click(/^Tian, .*placer jeudi soir$/);
    release({ body: menu(WEEK) });

    await waitFor(() => expect(api.calls.filter(({ route }) => route === PLAN)).toHaveLength(2));
    expect(api.calls.filter(({ route }) => route === PLAN).map(({ body }) => body)).toMatchObject([
      { recipeId: 'quiche', day: '2026-12-23' },
      { recipeId: 'tian', day: '2026-12-24' },
    ]);
  });

  it('holds every slot of a plan of three meals that is still running', async () => {
    const { api } = await openMenu({ recipes: [CURRY, SOUP, old('quiche', 'Quiche')], meals: [DINNER] });
    api.hold(PLAN);

    await click('Choisir une recette pour jeudi soir');
    await click('3', 'radio');
    await click(/^Curry/);

    expect(await screen.findByRole('button', { name: /^Quiche, .*placer samedi soir$/ })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'vendredi soir' })).toHaveAttribute('aria-busy', 'true');
    await click('Choisir une recette pour jeudi midi');
    expect(within(screen.getByRole('dialog')).getByRole('radio', { name: '2' })).toBeDisabled();
  });

  it('gives the focus to the freed slot once the leftovers are gone, and says so', async () => {
    const { api } = await openMenu({ meals: [{ ...LUNCH, meals: 2 }] });
    const release = api.hold('PATCH /api/menu/meals/m1');

    await click(/^Retirer les restes/);
    release({ body: menu(WEEK, LUNCH) });

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Choisir une recette pour mercredi soir' })).toHaveFocus(),
    );
    expect(announced()).toHaveTextContent('Restes retirés');
  });

  it('leads to the list once a blank week is filled from another', async () => {
    const { api } = await openMenu();
    api.on(WEEKS, { body: [{ week: LAST_WEEK, recipes: ['Curry'] }] });
    const release = api.hold(COPY);

    await click('Reprendre une semaine');
    await click(/^Semaine du 14 décembre/);
    expect(screen.getByRole('button', { name: 'Reprendre une semaine' })).toBeDisabled();
    release({ body: menu(WEEK, DINNER) });

    await waitFor(() => expect(screen.getByRole('button', { name: /^Mettre le menu sur la liste/ })).toHaveFocus());
  });

  it('gives the focus back to the button once a week is added to another', async () => {
    const { api } = await openMenu({ meals: [LUNCH] });
    api.on(WEEKS, { body: [{ week: LAST_WEEK, recipes: ['Curry'] }] });
    api.on(COPY, { body: menu(WEEK, LUNCH, DINNER) });

    await click('Reprendre une semaine');
    await click(/^Semaine du 14 décembre/);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Reprendre une semaine' })).toHaveFocus());
  });

  it('keeps the streak in sight without any recipe', async () => {
    await openMenu({
      recipes: [],
      before: (api) =>
        api.on('GET /api/notebook', { body: { streak: 5, weekListDone: true, weekMenuDone: true, stickers: [] } }),
    });

    expect(await screen.findByRole('img', { name: '5 semaines bouclées d’affilée' })).toBeInTheDocument();
  });

  it.each([[/^Mettre le menu sur la liste/], [/^Choisir une recette pour jeudi soir/], [/^Reprendre une semaine/]])(
    'closes the sheet %s opens when the week moves on at midnight',
    async (opener) => {
      const failed = vi.spyOn(console, 'error');
      await openMenu({ meals: [LUNCH], before: (api) => void api.hold(read(NEXT_WEEK)) });
      await click(opener);
      await screen.findByRole('dialog');

      comeBackOn(new Date(2026, 11, 28, 8, 0));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(failed).not.toHaveBeenCalled();
    },
  );

  it.each([[/^Mettre le menu sur la liste/], [/^Choisir une recette pour jeudi soir/]])(
    'keeps the sheet %s opens from throwing when the session ends',
    async (opener) => {
      const failed = vi.spyOn(console, 'error');
      await openMenu({ meals: [LUNCH] });
      await click(opener);
      await screen.findByRole('dialog');

      sessionStatus.set('loading');
      TestBed.tick();

      expect(failed).not.toHaveBeenCalled();
    },
  );

  it('keeps quiet when the page is left before the answer of a write', async () => {
    const { api, router } = await openMenu({ meals: [LUNCH] });
    const release = api.hold('DELETE /api/menu/meals/m1');
    await click('Retirer Curry, mercredi midi');

    await router.navigateByUrl('/away');
    TestBed.tick();
    release({ status: 204 });

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole('heading', { name: 'Menu' })).not.toBeInTheDocument();
  });

  it('no longer says the menu is on the list once it has changed', async () => {
    const { api } = await openMenu({ meals: [LUNCH] });
    api.on('POST /api/list/additions?storeId=s1', { body: { id: 'l1', revision: 2, items: [] } });
    api.on(PLAN, { body: menu(WEEK, LUNCH, meal('m9', '2026-12-24', 'evening')) });
    await click(/^Mettre le menu sur la liste/);
    await click(/^Ajouter \d/);
    await userEvent.click((await screen.findAllByRole('button', { name: 'Fermer' })).at(-1)!);
    expect(screen.getByRole('link', { name: 'Voir la liste' })).toBeInTheDocument();

    await click('Choisir une recette pour jeudi soir');
    await click(/^Curry/);

    await waitFor(() => expect(screen.queryByRole('link', { name: 'Voir la liste' })).not.toBeInTheDocument());
  });

  it.each([
    [new Date(2026, 11, 23, 14, 59), 'mercredi midi'],
    [new Date(2026, 11, 23, 15, 0), 'mercredi soir'],
  ])('offers at %s to cook the meal of %s', async (now, name) => {
    vi.setSystemTime(now);
    await openMenu({ meals: [LUNCH, DINNER] });

    const next = await slot(name);
    expect(next.getByRole('link', { name: /^Cuisiner/ })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^Cuisiner/ })).toHaveLength(1);
    expect((await slot('mercredi midi')).getByRole('button', { name: /^J’ai cuisiné/ })).toBeInTheDocument();
  });

  it('keeps lunch as the next meal in the afternoon when no dinner waits', async () => {
    vi.setSystemTime(new Date(2026, 11, 23, 20, 0));
    await openMenu({ meals: [LUNCH] });

    expect((await slot('mercredi midi')).getByRole('link', { name: /^Cuisiner/ })).toBeInTheDocument();
  });

  it('does not propose next week what is planned this week', async () => {
    await openMenu({
      url: `/menu?week=${NEXT_WEEK}`,
      recipes: [CURRY, old('quiche', 'Quiche'), old('tian', 'Tian')],
      meals: [meal('m3', '2026-12-24', 'evening', { recipeId: 'quiche', name: 'Quiche' })],
    });

    expect(await screen.findByRole('button', { name: /^Tian/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Quiche/ })).not.toBeInTheDocument();
  });

  it.each([
    [meal('m4', '2026-12-25', 'noon'), '1 repas au plus : un créneau suivant est déjà pris.'],
    [meal('m4', '2026-12-25', 'evening'), '2 repas au plus : un créneau suivant est déjà pris.'],
  ])('says in the sheet why no more meals fit beside %o', async (taken, reason) => {
    await openMenu({ meals: [taken] });

    await click('Choisir une recette pour jeudi soir');

    expect(within(screen.getByRole('dialog')).getByText(reason)).toBeInTheDocument();
  });

  it('says in the sheet that the week stops on Sunday evening', async () => {
    await openMenu();

    await click('Choisir une recette pour dimanche midi');

    const sheet = within(screen.getByRole('dialog'));
    expect(sheet.getByText(/^2 repas au plus.*la semaine s’arrête dimanche soir\.$/)).toBeInTheDocument();
  });

  it('does not offer for the list what was just recorded as cooked without network', async () => {
    const { api } = await openMenu({ meals: [LUNCH] });
    api.on('POST /api/recipes/curry/cookings', 'offline');
    expect(await screen.findByRole('button', { name: /^Mettre le menu sur la liste/ })).toBeEnabled();

    await click('J’ai cuisiné Curry, mercredi midi');

    expect(screen.getByRole('button', { name: /^Mettre le menu sur la liste/ })).toBeDisabled();
    expect(api.routes()).not.toContain('PATCH /api/menu/meals/m1');
  });

  it('caps at sixty the servings a meal sends to the cooking page', async () => {
    await openMenu({ recipes: [recipe('curry', 'Curry', { servings: 30 })], meals: [{ ...LUNCH, meals: 3 }] });

    expect(await screen.findByRole('link', { name: /^Cuisiner/ })).toHaveAttribute(
      'href',
      '/recipes/curry/cook?servings=60&meal=m1',
    );
  });

  it('marks the leftovers busy with their meal', async () => {
    const { api } = await openMenu({ meals: [{ ...LUNCH, meals: 2 }] });
    api.hold('DELETE /api/menu/meals/m1');

    await click('Retirer Curry, mercredi midi');

    expect(screen.getByRole('group', { name: 'mercredi soir' })).toHaveAttribute('aria-busy', 'true');
    expect(bodyOf(api, 'DELETE /api/menu/meals/m1')).toBeUndefined();
  });

  it('keeps the leftovers and says why when they cannot be removed', async () => {
    const { api } = await openMenu({ meals: [{ ...LUNCH, meals: 2 }] });
    api.on('PATCH /api/menu/meals/m1', 'offline');

    await click(/^Retirer les restes/);

    expect(await screen.findByRole('alert')).toHaveTextContent('Listo ne répond pas.');
    expect(screen.getByRole('button', { name: /^Retirer les restes/ })).toBeInTheDocument();
    expect(announced()).toHaveTextContent('');
  });

  it('shows another week when the current one cannot be read', async () => {
    await openMenu({ url: `/menu?week=${NEXT_WEEK}`, before: (api) => api.on(read(WEEK), 'offline') });

    expect(await screen.findAllByRole('region')).toHaveLength(7);
  });

  it.each([
    [new Date(2026, 11, 22, 10, 0), 'Lundi, 1 repas à noter'],
    [new Date(2026, 11, 25, 10, 0), 'Lundi à jeudi, 2 repas à noter'],
  ])('folds the days gone at %s', async (now, name) => {
    vi.setSystemTime(now);
    await openMenu({ meals: [meal('m0', '2026-12-21', 'evening'), LUNCH] });

    expect(await screen.findByRole('button', { name })).toHaveAttribute('aria-expanded', 'false');
  });

  it('folds no day of another week, nor on a Monday', async () => {
    vi.setSystemTime(new Date(2026, 11, 21, 10, 0));
    await openMenu({ meals: [LUNCH] });
    expect(await screen.findAllByRole('region')).toHaveLength(7);

    await click(/^Semaine précédente/);

    expect(await screen.findAllByRole('region')).toHaveLength(7);
    expect(screen.queryByRole('button', { name: /^Lundi/ })).not.toBeInTheDocument();
  });

  it('puts the weeks to take again first while nothing is planned', async () => {
    await openMenu();

    expect(await screen.findByRole('button', { name: 'Reprendre une semaine' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /^Mettre le menu sur la liste/ })).not.toBeInTheDocument();
  });
});
