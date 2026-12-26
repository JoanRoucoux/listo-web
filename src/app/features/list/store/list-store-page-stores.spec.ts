import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { listApi, listItem, sessionStub, storeOverview } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import formFrench from '../../../../../public/i18n/stores/fr.json';
import { ListStorePage } from './list-store-page';

const STORES = 'GET /api/stores';
const PUT = 'PUT /api/store/aisles?storeId=s1';
const RENAME = 'PATCH /api/stores/s1';
const REMOVE = 'DELETE /api/stores/s1';
const lidl = (aisles: string[], left = 0): object => storeOverview('s1', 'Lidl', { aisles, left });
const MARKET = storeOverview('s2', 'Marché', { left: 3 });
const stores = (...list: object[]): { body: object } => ({ body: list });

describe('ListStorePage, a store that goes or waits', () => {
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
    await screen.findByRole('button', { name: 'Retirer Frais de ce magasin' });
  };

  const two = (next: FakeApi, left = 3): void => {
    next.on(STORES, stores(lidl(['fresh', 'grocery'], left), MARKET));
    const items = Array.from({ length: left }, (_, index) => listItem(`i${index}`));
    next.on('GET /api/list?storeId=s1', { body: { id: 'l1', revision: 1, first: false, items } });
  };

  const move = async (way: 'Monter' | 'Descendre', name: string): Promise<void> => {
    if (!screen.queryByRole('button', { name: `${way} ${name}` })) {
      await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^Déplacer ${name}, position`) }));
    }
    await click(`${way} ${name}`);
  };
  const click = async (name: string | RegExp): Promise<void> =>
    userEvent.click(await screen.findByRole('button', { name }));

  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  const GONE = { status: 404, body: { code: 'store-not-found' } };
  const rename = async (setup: (next: FakeApi) => void): Promise<void> => {
    await shown((next) => {
      const both = stores(lidl(['fresh']), MARKET);
      next.on(STORES, both, both, stores(MARKET));
      setup(next);
    });
    await click('Changer le nom du magasin');
    await userEvent.type(screen.getByRole('textbox', { name: 'Nom du magasin' }), 's{Enter}');
  };

  it.each([
    ['s1', null],
    ['s2', 's2'],
  ])('should keep the aisles put off for %s only while its page is not opened', async (later, kept) => {
    localStorage.setItem('listo.aisles-later', later);

    await shown();

    expect(localStorage.getItem('listo.aisles-later')).toBe(kept);
  });

  it('should keep the sheet of the name while it is being saved', async () => {
    let release!: (reply: never) => void;
    await rename((next) => (release = next.hold(RENAME) as never));

    expect(screen.queryByRole('button', { name: 'Fermer' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled();
    release({ status: 422, body: { code: 'store-exists' } } as never);

    expect(await screen.findByRole('button', { name: 'Fermer' })).toBeInTheDocument();
  });

  it('should leave when a rename says that the store is gone', async () => {
    await rename((next) => next.on(RENAME, GONE));

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/', { replaceUrl: true }));
  });

  it('should leave when an aisle order says that the store is gone', async () => {
    await shown((next) => {
      next.on(STORES, stores(lidl(['fresh', 'grocery']), MARKET));
      next.on(PUT, GONE);
    });
    api.on(STORES, stores(MARKET));

    await move('Descendre', 'Frais');

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/', { replaceUrl: true }));
  });

  it('should not blame another phone for its own removal whose answer was lost', async () => {
    await renderPage((next) => {
      two(next);
      next.on(REMOVE, 'offline');
    });
    await click('Supprimer ce magasin');
    await click('Supprimer');
    await screen.findByRole('alert');
    api.on(STORES, stores(MARKET));
    const shoppingList = TestBed.inject(ShoppingListStore);

    await shoppingList.refreshStores();

    expect(shoppingList.notice()).toBeUndefined();
  });
});
