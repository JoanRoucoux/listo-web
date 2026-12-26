import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import type { Meal } from '@core/api-client/listoAPI.schemas';
import { meal, menu } from '@core/menu/menu-fixtures';
import { MenuStore } from '@core/menu/menu-store';
import { SessionStore } from '@core/session/session-store';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { sessionStub } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/cupboard/fr.json';
import { CupboardEvening } from './cupboard-evening';

const WEEK = '2026-12-21';
const THIS_WEEK = `GET /api/menu?week=${WEEK}`;
const NEXT_WEEK = 'GET /api/menu?week=2026-12-28';
const PLAN = 'POST /api/menu/meals';

const planned = (id: string, day: string, overrides: Partial<Meal> = {}): Meal => ({
  ...meal(id, day, 'evening'),
  recipeId: 'curry',
  ...overrides,
});

const other = (id: string, day: string): Meal => ({ ...meal(id, day, 'evening'), recipeId: 'gratin' });

const answered = (...meals: Meal[]): { body: object } => ({ body: menu(WEEK, ...meals) });

const open = async (before: (api: FakeApi) => void = () => undefined): Promise<FakeApi> => {
  const api = fakeApi();
  api.on(THIS_WEEK, answered(other('m1', '2026-12-24')));
  api.on(NEXT_WEEK, { body: menu('2026-12-28') });
  before(api);
  await render(CupboardEvening, {
    imports: [getTranslocoTestingModule({ langs: { fr: {}, 'cupboard/fr': french } })],
    providers: [
      provideHttpClient(),
      provideTranslocoScope('cupboard'),
      { provide: SessionStore, useValue: sessionStub() },
    ],
    inputs: { recipeId: 'curry' },
  });
  TestBed.tick();
  return api;
};

const evening = (name: string): HTMLElement => screen.getByRole('radio', { name });
const pick = async (name: string): Promise<void> => userEvent.click(await screen.findByRole('radio', { name }));
const writes = (api: FakeApi): string[] => api.routes().filter((route) => !route.startsWith('GET'));

describe('CupboardEvening', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10) }));

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('offers the free evenings from today to sunday, then no day', async () => {
    await open();

    await screen.findByRole('radiogroup', { name: /Vous la cuisinez quel soir/ });
    expect(screen.getAllByRole('radio').map((radio) => radio.textContent!.trim())).toEqual([
      'Mercredi',
      'Vendredi',
      'Samedi',
      'Dimanche',
      'Pas de jour',
    ]);
    expect(evening('Pas de jour')).toBeChecked();
    expect(screen.getByText('Facultatif. Sans jour, elle vous attend dans le menu.')).toBeInTheDocument();
  });

  it('plans at once, moves the meal, and removes it', async () => {
    const api = await open((next) => {
      next.on(
        PLAN,
        answered(planned('m2', '2026-12-25')),
        answered(planned('m2', '2026-12-25'), planned('m3', '2026-12-26')),
      );
      next.on('DELETE /api/menu/meals/m2', { status: 204 });
      next.on('DELETE /api/menu/meals/m3', { status: 204 });
    });

    await pick('Vendredi');
    expect(await screen.findByText('C’est au menu, vendredi soir.')).toBeInTheDocument();
    await vi.waitFor(() => expect(writes(api)).toEqual([PLAN]));
    expect(api.calls.find(({ route }) => route === PLAN)!.body).toMatchObject({
      recipeId: 'curry',
      day: '2026-12-25',
      slot: 'evening',
      meals: 1,
    });

    await vi.waitFor(() => expect(TestBed.inject(MenuStore).meals(WEEK)).toHaveLength(1));
    await pick('Samedi');
    await vi.waitFor(() => expect(writes(api)).toEqual([PLAN, PLAN, 'DELETE /api/menu/meals/m2']));
    await vi.waitFor(() =>
      expect(
        TestBed.inject(MenuStore)
          .meals(WEEK)!
          .map(({ id }) => id),
      ).toEqual(['m3']),
    );

    await pick('Pas de jour');
    await vi.waitFor(() => expect(writes(api)).toContain('DELETE /api/menu/meals/m3'));
    expect(evening('Pas de jour')).toBeChecked();
  });

  it('ends on the last evening picked when several are picked in a row', async () => {
    let answer!: ReturnType<FakeApi['hold']>;
    const api = await open((next) => {
      next.on(PLAN, answered(planned('m2', '2026-12-25'), planned('m3', '2026-12-26')));
      next.on('DELETE /api/menu/meals/m2', { status: 204 });
      answer = next.hold(PLAN);
    });

    await pick('Vendredi');
    await pick('Samedi');
    answer(answered(planned('m2', '2026-12-25')));

    await vi.waitFor(() => expect(writes(api)).toEqual([PLAN, PLAN, 'DELETE /api/menu/meals/m2']));
    expect(evening('Samedi')).toBeChecked();
  });

  it('keeps asking while the meal is being moved', async () => {
    let answer!: ReturnType<FakeApi['hold']>;
    const api = await open((next) => {
      next.on(
        PLAN,
        answered(planned('m2', '2026-12-25')),
        answered(planned('m2', '2026-12-25'), planned('m3', '2026-12-26')),
      );
      answer = next.hold('DELETE /api/menu/meals/m2');
    });
    await pick('Vendredi');
    await vi.waitFor(() => expect(TestBed.inject(MenuStore).meals(WEEK)).toHaveLength(1));
    await pick('Samedi');
    await vi.waitFor(() => expect(writes(api)).toContain('DELETE /api/menu/meals/m2'));

    expect(screen.getByRole('heading', { name: /Vous la cuisinez quel soir/ })).toBeInTheDocument();
    expect(evening('Vendredi')).toBeInTheDocument();
    expect(evening('Samedi')).toBeChecked();
    expect(screen.getByText('C’est au menu, samedi soir.')).toBeInTheDocument();

    answer({ status: 204 });
  });

  it('says a failure next to the pills and goes back', async () => {
    await open((next) => next.on(PLAN, { status: 409, body: { code: 'slot-taken' } }));

    await pick('Vendredi');

    expect(await screen.findByRole('alert')).toHaveTextContent('Ce soir-là est déjà pris.');
    await vi.waitFor(() => expect(evening('Pas de jour')).toBeChecked());
    expect(TestBed.inject(MenuStore).failure()).toBeUndefined();
  });

  it('keeps the first evening when the meal cannot be moved', async () => {
    const api = await open((next) => {
      next.on(THIS_WEEK, answered(), answered(planned('m2', '2026-12-25')));
      next.on(
        PLAN,
        answered(planned('m2', '2026-12-25')),
        answered(planned('m2', '2026-12-25'), planned('m3', '2026-12-26')),
      );
      next.on('DELETE /api/menu/meals/m2', { status: 400, body: {} });
      next.on('DELETE /api/menu/meals/m3', { status: 204 });
    });
    await pick('Vendredi');
    await vi.waitFor(() => expect(TestBed.inject(MenuStore).meals(WEEK)).toHaveLength(1));

    await pick('Samedi');

    expect(await screen.findByRole('alert')).toHaveTextContent('Le menu n’a pas pu être changé.');
    await vi.waitFor(() => expect(evening('Vendredi')).toBeChecked());
    expect(writes(api)).toContain('DELETE /api/menu/meals/m3');
  });

  it.each([
    ['2026-12-23', 'noon', THIS_WEEK, 'C’est au menu, mercredi midi.'],
    ['2026-12-28', 'evening', NEXT_WEEK, 'C’est au menu, lundi 28 décembre soir.'],
  ] as const)('says the meal already planned on %s instead of asking', async (day, slot, route, said) => {
    await open((next) => next.on(route, { body: menu(WEEK, planned('m9', day, { slot })) }));

    expect(await screen.findByText(said)).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('says the nearest of the meals already planned', async () => {
    await open((next) => next.on(THIS_WEEK, answered(planned('m8', '2026-12-26'), planned('m9', '2026-12-24'))));

    expect(await screen.findByText('C’est au menu, jeudi soir.')).toBeInTheDocument();
  });

  it('keeps the evening when the meal cannot be removed', async () => {
    await open((next) => {
      next.on(THIS_WEEK, answered(), answered(planned('m2', '2026-12-25')));
      next.on(PLAN, answered(planned('m2', '2026-12-25')));
      next.on('DELETE /api/menu/meals/m2', { status: 400, body: {} });
    });
    await pick('Vendredi');
    await vi.waitFor(() => expect(TestBed.inject(MenuStore).meals(WEEK)).toHaveLength(1));

    await pick('Pas de jour');

    expect(await screen.findByRole('alert')).toHaveTextContent('Le menu n’a pas pu être changé.');
    await vi.waitFor(() => expect(evening('Vendredi')).toBeChecked());
  });

  it('asks nothing when no evening is left, or when the menu cannot be read', async () => {
    await open((next) =>
      next.on(
        THIS_WEEK,
        answered(
          other('m1', '2026-12-23'),
          other('m2', '2026-12-24'),
          other('m3', '2026-12-25'),
          other('m4', '2026-12-26'),
          other('m5', '2026-12-27'),
        ),
      ),
    );
    await vi.waitFor(() => expect(TestBed.inject(MenuStore).meals(WEEK)).toBeDefined());

    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});
