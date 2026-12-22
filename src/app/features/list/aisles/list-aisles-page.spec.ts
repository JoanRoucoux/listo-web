import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { fireEvent, render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { listApi, sessionStub } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import { ListAislesPage } from './list-aisles-page';

const PUT = 'PUT /api/store/aisles';
const store = (aisles: string[]): { body: object } => ({ body: { id: 's1', name: 'Lidl', aisles } });
const FAILED = 'L’ordre n’a pas été enregistré. Réessayez dans un instant.';

describe('ListAislesPage', () => {
  let api: FakeApi;

  const renderPage = async (setup?: (next: FakeApi) => void, previous?: string): Promise<void> => {
    api = listApi([]);
    setup?.(api);
    await render(ListAislesPage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french } })],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        provideTranslocoScope('list'),
        { provide: SessionStore, useValue: sessionStub() },
      ],
      configureTestBed: (testBed) => {
        if (previous) {
          vi.spyOn(testBed.inject(Router), 'currentNavigation').mockReturnValue({
            previousNavigation: { finalUrl: testBed.inject(Router).parseUrl(previous) },
          } as never);
        }
      },
    });
    TestBed.tick();
    await screen.findByRole('checkbox', { name: 'Retirer Frais de ce magasin' });
  };

  const saves = (next: FakeApi, ...orders: string[][]): void => {
    next.on('GET /api/store', store(['fruits-vegetables', 'fresh', 'grocery']), ...orders.map(store));
    next.on(PUT, ...orders.map(store));
  };

  const click = async (name: string): Promise<void> => userEvent.click(screen.getByRole('button', { name }));
  const order = (): (string | null)[] => screen.getAllByRole('listitem').map((row) => row.textContent?.trim() ?? null);
  const sent = (): unknown[] => api.calls.filter(({ route }) => route === PUT).map(({ body }) => body);

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [undefined, 'Retour à la liste', '/'],
    ['/account', 'Retour au compte', '/account'],
  ])('should lead back where the member came from: %s', async (previous, name, url) => {
    await renderPage(undefined, previous);

    expect(screen.getByRole('link', { name })).toHaveAttribute('href', url);
  });

  it('should show the store, its aisles in order and the others', async () => {
    await renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Ordre des rayons' })).toHaveFocus();
    expect(screen.getByText('Lidl')).toBeInTheDocument();
    await vi.waitFor(() => expect(order()).toEqual(['Fruits et légumes', 'Frais', 'Épicerie']));
    expect(screen.getByRole('heading', { name: 'Pas dans ce magasin' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Surgelés' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Monter Fruits et légumes' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Descendre Épicerie' })).toBeDisabled();
    expect(screen.getByText('Cliquez sur un rayon pour l’ajouter à la fin du parcours.')).toBeInTheDocument();
  });

  it('should save each move at once and keep the focus on the aisle', async () => {
    await renderPage((next) =>
      saves(next, ['fresh', 'fruits-vegetables', 'grocery'], ['fruits-vegetables', 'fresh', 'grocery']),
    );

    await click('Monter Frais');

    await vi.waitFor(() => expect(order()).toEqual(['Frais', 'Fruits et légumes', 'Épicerie']));
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Descendre Frais' })).toHaveFocus());
    expect(screen.getByText('Frais, position 1 sur 3')).toBeInTheDocument();
    await vi.waitFor(() => expect(sent()).toEqual([{ aisles: ['fresh', 'fruits-vegetables', 'grocery'] }]));
    await click('Descendre Frais');
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Descendre Frais' })).toHaveFocus());
  });

  it('should play the arrival of the aisle that moved, each time', async () => {
    await renderPage((next) => void next.hold(PUT));
    const row = (): HTMLElement => screen.getByRole('button', { name: 'Monter Frais' }).closest('li')!;
    const removed = vi.spyOn(DOMTokenList.prototype, 'remove');

    expect(row()).not.toHaveClass('rise');
    await click('Monter Frais');
    await vi.waitFor(() => expect(row()).toHaveClass('rise'));
    removed.mockClear();
    await click('Descendre Frais');

    await vi.waitFor(() => expect(removed).toHaveBeenCalledWith('rise'));
    expect(row()).toHaveClass('rise');
    fireEvent.animationEnd(row());
    expect(row()).not.toHaveClass('rise');
    removed.mockRestore();
  });

  it('should send together the moves made during a save', async () => {
    let release!: () => void;
    await renderPage((next) => {
      saves(next, ['grocery', 'fresh', 'fruits-vegetables']);
      const held = next.hold(PUT);
      release = () => held(store(['fresh', 'fruits-vegetables', 'grocery']));
    });

    await click('Monter Frais');
    await click('Monter Épicerie');
    await click('Monter Épicerie');
    expect(sent()).toHaveLength(1);
    release();

    await vi.waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1]).toEqual({ aisles: ['grocery', 'fresh', 'fruits-vegetables'] });
    await vi.waitFor(() => expect(order()).toEqual(['Épicerie', 'Frais', 'Fruits et légumes']));
  });

  it('should return to the saved order and say so when a save fails', async () => {
    await renderPage((next) => next.on(PUT, 'offline'));

    await click('Monter Frais');

    expect(await screen.findByRole('alert')).toHaveTextContent(FAILED);
    await vi.waitFor(() => expect(order()).toEqual(['Fruits et légumes', 'Frais', 'Épicerie']));
  });

  it('should add an aisle at the end and remove one, but never the last', async () => {
    await renderPage((next) => void next.hold(PUT));

    await click('Surgelés');
    await vi.waitFor(() => expect(order()).toEqual(['Fruits et légumes', 'Frais', 'Épicerie', 'Surgelés']));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Retirer Épicerie de ce magasin' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Retirer Fruits et légumes de ce magasin' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Retirer Frais de ce magasin' }));

    await vi.waitFor(() => expect(order()).toEqual(['Surgelés']));
    expect(screen.getByRole('checkbox', { name: 'Retirer Surgelés de ce magasin' })).toBeDisabled();
  });

  it('should hide the other aisles when the store has them all', async () => {
    const all = ['fresh', 'fruits-vegetables', 'grocery', 'frozen', 'hygiene', 'bakery', 'drinks', 'cleaning'];
    await renderPage((next) => next.on('GET /api/store', store(all)));

    expect(screen.queryByRole('heading', { name: 'Pas dans ce magasin' })).not.toBeInTheDocument();
  });

  it('should say so and try again when the store did not come', async () => {
    api = listApi([]);
    api.on('GET /api/store', 'offline', store(['fresh']));
    await render(ListAislesPage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french } })],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        provideTranslocoScope('list'),
        { provide: SessionStore, useValue: sessionStub() },
      ],
    });
    TestBed.tick();

    await userEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByRole('checkbox', { name: 'Retirer Frais de ce magasin' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
