import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { fireEvent, render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { listApi, listItem, sessionStub, storeOverview, takenBy } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import formFrench from '../../../../../public/i18n/stores/fr.json';
import { ListStorePage } from './list-store-page';

const STORES = 'GET /api/stores';
const PUT = 'PUT /api/store/aisles?storeId=s1';
const RENAME = 'PATCH /api/stores/s1';
const REMOVE = 'DELETE /api/stores/s1';
const FAILED = 'L’ordre n’a pas été enregistré. Réessayez dans un instant.';

const lidl = (aisles: string[], left = 0): object => storeOverview('s1', 'Lidl', { aisles, left });
const MARKET = storeOverview('s2', 'Marché', { left: 3 });
const stores = (...list: object[]): { body: object } => ({ body: list });
const saved = (aisles: string[]): { body: object } => ({ body: { id: 's1', name: 'Lidl', aisles } });

describe('ListStorePage', () => {
  let api: FakeApi;
  let navigate: ReturnType<typeof vi.spyOn>;

  const renderPage = async (
    setup?: (next: FakeApi) => void,
    { previous, storeId = 's1' }: { previous?: string; storeId?: string } = {},
  ): Promise<void> => {
    api = listApi([]);
    api.on(STORES, stores(lidl(['fruits-vegetables', 'fresh', 'grocery'])));
    setup?.(api);
    await render(ListStorePage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french, 'stores/fr': formFrench } })],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        provideTranslocoScope('list'),
        provideTranslocoScope('stores'),
        { provide: SessionStore, useValue: sessionStub() },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ storeId }) } } },
      ],
      configureTestBed: (testBed) => {
        const router = testBed.inject(Router);
        navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
        if (previous) {
          vi.spyOn(router, 'currentNavigation').mockReturnValue({
            previousNavigation: { finalUrl: router.parseUrl(previous) },
          } as never);
        }
      },
    });
    TestBed.tick();
  };

  const shown = async (setup?: (next: FakeApi) => void, options?: { previous?: string }): Promise<void> => {
    await renderPage(setup, options);
    await screen.findByRole('button', { name: /^Déplacer Frais, position/ });
  };

  const two = (next: FakeApi, left = 3): void => {
    next.on(STORES, stores(lidl(['fresh', 'grocery'], left), MARKET));
    const items = Array.from({ length: left }, (_, index) => listItem(`i${index}`));
    next.on('GET /api/list?storeId=s1', { body: { id: 'l1', revision: 1, first: false, items } });
  };

  const saves = (next: FakeApi, ...orders: string[][]): void => {
    next.on(
      STORES,
      stores(lidl(['fruits-vegetables', 'fresh', 'grocery'])),
      stores(lidl(['fruits-vegetables', 'fresh', 'grocery'])),
      ...orders.map((aisles) => stores(lidl(aisles))),
    );
    next.on(PUT, ...orders.map(saved));
  };

  const move = async (way: 'Monter' | 'Descendre', name: string): Promise<void> => {
    if (!screen.queryByRole('button', { name: `${way} ${name}` })) {
      await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^Déplacer ${name}, position`) }));
    }
    await click(`${way} ${name}`);
  };
  const click = async (name: string | RegExp): Promise<void> =>
    userEvent.click(await screen.findByRole('button', { name }));
  const order = (): (string | null)[] =>
    screen.getAllByRole('listitem').map((row) => row.querySelector('.type-item')!.textContent!.trim());
  const sent = (route = PUT): unknown[] => api.calls.filter((call) => call.route === route).map(({ body }) => body);
  const heading = (): HTMLElement => screen.getByRole('heading', { level: 1 });

  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('should lead back to the list', async () => {
    await shown();

    expect(screen.getByRole('link', { name: 'Retour à la liste' })).toHaveAttribute('href', '/');
  });

  it('should show the name of the store, its aisles in order and the others', async () => {
    await shown();

    expect(heading()).toHaveTextContent('Lidl');
    expect(heading()).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Changer le nom du magasin' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Ordre des rayons' })).toBeInTheDocument();
    expect(order()).toEqual(['Fruits et légumes', 'Frais', 'Épicerie']);
    expect(screen.getByRole('heading', { name: 'Pas dans ce magasin' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Surgelés' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Déplacer Frais, position 2 sur 3' })).toBeInTheDocument();
    expect(screen.getByText('Cliquez sur un rayon pour l’ajouter à la fin du parcours.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer ce magasin' })).not.toBeInTheDocument();
  });

  it('should save each move at once and keep the focus on the aisle', async () => {
    await shown((next) =>
      saves(next, ['fresh', 'fruits-vegetables', 'grocery'], ['fruits-vegetables', 'fresh', 'grocery']),
    );

    await move('Monter', 'Frais');

    await vi.waitFor(() => expect(order()).toEqual(['Frais', 'Fruits et légumes', 'Épicerie']));
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Descendre Frais' })).toHaveFocus());
    expect(screen.getByText('Frais, position 1 sur 3')).toBeInTheDocument();
    await vi.waitFor(() => expect(sent()).toEqual([{ aisles: ['fresh', 'fruits-vegetables', 'grocery'] }]));
    await move('Descendre', 'Frais');
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Descendre Frais' })).toHaveFocus());
  });

  it('should play the arrival of an aisle that is added, not of one that moves', async () => {
    await shown((next) => void next.hold(PUT));
    const row = (name: string): HTMLElement => screen.getByRole('button', { name: `Retirer ${name}` }).closest('li')!;

    await move('Monter', 'Frais');
    expect(row('Frais')).not.toHaveClass('rise');
    await click('Surgelés');
    await vi.waitFor(() => expect(row('Surgelés')).toHaveClass('rise'));
    fireEvent.animationEnd(row('Surgelés'));

    expect(row('Surgelés')).not.toHaveClass('rise');
  });

  it('should send together the moves made during a save', async () => {
    let release!: () => void;
    await shown((next) => {
      saves(next, ['grocery', 'fresh', 'fruits-vegetables']);
      const held = next.hold(PUT);
      release = () => held(saved(['fresh', 'fruits-vegetables', 'grocery']));
    });

    await move('Monter', 'Frais');
    await move('Monter', 'Épicerie');
    await move('Monter', 'Épicerie');
    expect(sent()).toHaveLength(1);
    release();

    await vi.waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1]).toEqual({ aisles: ['grocery', 'fresh', 'fruits-vegetables'] });
    await vi.waitFor(() => expect(order()).toEqual(['Épicerie', 'Frais', 'Fruits et légumes']));
  });

  it('should return to the saved order and say so when a save fails', async () => {
    await shown((next) => next.on(PUT, 'offline'));

    await move('Monter', 'Frais');

    expect(await screen.findByRole('alert')).toHaveTextContent(FAILED);
    await vi.waitFor(() => expect(order()).toEqual(['Fruits et légumes', 'Frais', 'Épicerie']));
  });

  it('should add an aisle at the end and remove one, but never the last', async () => {
    await shown((next) => void next.hold(PUT));

    await click('Surgelés');
    await vi.waitFor(() => expect(order()).toEqual(['Fruits et légumes', 'Frais', 'Épicerie', 'Surgelés']));
    await click('Retirer Épicerie');
    await click('Retirer Fruits et légumes');
    await click('Retirer Frais');

    await vi.waitFor(() => expect(order()).toEqual(['Surgelés']));
    expect(screen.queryByRole('button', { name: /^Retirer / })).not.toBeInTheDocument();
  });

  it('should move the focus to the new aisle, then to a neighbour of the one removed', async () => {
    await shown((next) => void next.hold(PUT));
    const grip = (name: string): HTMLElement => screen.getByRole('button', { name: new RegExp(`^Déplacer ${name},`) });
    await click('Surgelés');
    await vi.waitFor(() => expect(grip('Surgelés')).toHaveFocus());
    await click('Retirer Frais');
    await vi.waitFor(() => expect(grip('Épicerie')).toHaveFocus());
    await click('Retirer Surgelés');
    await vi.waitFor(() => expect(grip('Épicerie')).toHaveFocus());
  });

  it('should hide the other aisles when the store has them all', async () => {
    const all = ['fresh', 'fruits-vegetables', 'grocery', 'frozen', 'hygiene', 'bakery', 'drinks', 'cleaning'];
    await shown((next) => next.on(STORES, stores(lidl(all))));

    expect(screen.queryByRole('heading', { name: 'Pas dans ce magasin' })).not.toBeInTheDocument();
  });

  it('should say so and try again when the store did not come', async () => {
    await renderPage((next) => next.on(STORES, 'offline', 'offline', stores(lidl(['fresh']))));

    await userEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByRole('button', { name: /^Déplacer Frais, position/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should leave for the list when the store is not there', async () => {
    await renderPage(undefined, { storeId: 'gone' });

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/', { replaceUrl: true }));
    expect(navigate).toHaveBeenCalledOnce();
  });

  describe('its name', () => {
    const open = async (setup?: (next: FakeApi) => void): Promise<HTMLInputElement> => {
      await shown((next) => {
        next.on(STORES, stores(lidl(['fresh'])));
        setup?.(next);
      });
      await click('Changer le nom du magasin');
      return screen.getByRole('textbox', { name: 'Nom du magasin' });
    };

    it('should be emptied from its cross', async () => {
      const field = await open();

      await click('Effacer');

      expect(field).toHaveValue('');
      expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    });

    it('should be changed in a sheet', async () => {
      const field = await open((next) => {
        next.on(RENAME, { body: { id: 's1', name: 'Auchan', aisles: ['fresh'] } });
      });
      expect(field).toHaveValue('Lidl');
      api.on(STORES, stores(storeOverview('s1', 'Auchan', { aisles: ['fresh'] })));

      await userEvent.clear(field);
      expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
      await userEvent.type(field, ' Auchan {Enter}');

      await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(sent(RENAME)).toEqual([{ name: 'Auchan' }]);
      expect(heading()).toHaveTextContent('Auchan');
    });

    it.each([
      [{ status: 422, body: { code: 'store-exists' } }, 'Vous avez déjà un magasin de ce nom.'],
      ['offline' as const, 'Listo ne répond pas. Réessayez dans un instant.'],
    ])('should say why it stays: %o', async (reply, message) => {
      const field = await open((next) => next.on(RENAME, reply));

      await userEvent.clear(field);
      await userEvent.type(field, 'Marché');
      await click('Enregistrer');

      expect(await screen.findByText(message, { selector: ':not([aria-live])' })).toBeInTheDocument();
      await userEvent.type(field, 's');
      expect(screen.queryByText(message, { selector: ':not([aria-live])' })).not.toBeInTheDocument();
      await click('Annuler');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('should send one request at a time', async () => {
      const field = await open((next) => void next.hold(RENAME));

      await userEvent.type(field, 's{Enter}{Enter}');

      expect(sent(RENAME)).toHaveLength(1);
    });

    it('should be given up from its cross', async () => {
      await open();

      await click('Fermer');

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('its removal', () => {
    const open = async (setup?: (next: FakeApi) => void, left = 3): Promise<void> => {
      await renderPage(
        (next) => {
          two(next, left);
          setup?.(next);
        },
        { previous: '/account' },
      );
      await click('Supprimer ce magasin');
    };

    it.each([
      [3, 'Sa liste disparaît avec ses 3 articles à prendre, pour tout le foyer.'],
      [1, 'Sa liste disparaît avec son article à prendre, pour tout le foyer.'],
      [0, 'Il n’y a rien à prendre sur sa liste.'],
    ])('should say what leaves with it: %i left', async (left, text) => {
      await open(undefined, left);

      expect(screen.getByRole('dialog', { name: /^Supprimer Lidl\s\?$/ })).toBeInTheDocument();
      expect(screen.getByText(text)).toBeInTheDocument();
      await click('Annuler');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(sent(REMOVE)).toEqual([]);
    });

    it.each([
      ['removed', { status: 204 }],
      ['already removed', { status: 404, body: { code: 'store-not-found' } }],
    ])('should lead back once it is %s', async (_case, reply) => {
      await open((next) => next.on(REMOVE, reply));
      api.on(STORES, stores(MARKET));

      await click('Supprimer');

      await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/', { replaceUrl: true }));
      expect(navigate).toHaveBeenCalledOnce();
      const shoppingList = TestBed.inject(ShoppingListStore);
      expect(shoppingList.stores()).toHaveLength(1);
      expect(shoppingList.notice()).toBeUndefined();
    });

    it.each([
      [{ status: 422, body: { code: 'last-store' } }, 'C’est votre dernier magasin, il reste.'],
      ['offline' as const, 'Listo ne répond pas. Réessayez dans un instant.'],
    ])('should say why it stays: %o', async (reply, message) => {
      await open((next) => next.on(REMOVE, reply));

      await click('Supprimer');

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('should be given up from its cross', async () => {
      await open();

      await click('Fermer');

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('should send one request at a time', async () => {
      await open((next) => void next.hold(REMOVE));
      const confirm = screen.getByRole('button', { name: 'Supprimer' });

      fireEvent.click(confirm);
      fireEvent.click(confirm);

      expect(sent(REMOVE)).toHaveLength(1);
    });

    it('should wait for the answer to its own removal, then leave when another phone removed it', async () => {
      await open();
      api.on(STORES, stores(MARKET));
      const shoppingList = TestBed.inject(ShoppingListStore);

      await shoppingList.refreshStores();
      expect(navigate).not.toHaveBeenCalled();
      await click('Annuler');

      await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/', { replaceUrl: true }));
      expect(shoppingList.notice()).toBe('closed');
    });

    it('should count the items of the list on screen', async () => {
      await open((next) =>
        next.on('GET /api/list?storeId=s1', {
          body: {
            id: 'l1',
            revision: 1,
            first: false,
            items: [listItem('a'), listItem('b', takenBy({ id: 'm1', firstName: 'Alex' }))],
          },
        }),
      );

      expect(
        await screen.findByText('Sa liste disparaît avec son article à prendre, pour tout le foyer.'),
      ).toBeInTheDocument();
    });
  });
});
