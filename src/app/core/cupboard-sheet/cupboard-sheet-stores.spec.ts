import { TestBed } from '@angular/core/testing';

import { screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { listItem, shoppingList, storeOverview } from '@shared/testing/list-fixtures';

import { RICE, api, closed, cta, open, row, sheet } from './cupboard-sheet-harness';

const OTHER = 'GET /api/list?storeId=s2';
const ADD_OTHER = 'POST /api/list/additions?storeId=s2';

const twoStores = (next: FakeApi): void => {
  next.on('GET /api/stores', { body: [storeOverview('s1', 'Lidl'), storeOverview('s2', 'Auchan')] });
  next.on(OTHER, { body: shoppingList([listItem('Riz', { quantity: 100, unit: 'weight' })], { id: 'l2' }) });
  next.on(ADD_OTHER, { body: shoppingList([], { id: 'l2', revision: 2 }) });
};

const pick = (name: string): Promise<void> => userEvent.click(within(sheet()).getByRole('radio', { name }));

describe('CupboardSheet with several stores', () => {
  beforeEach(() => {
    closed.mockReset();
    localStorage.clear();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('does not ask which list with one store', async () => {
    await open();

    expect(within(sheet()).queryByRole('radio')).not.toBeInTheDocument();
  });

  it('reads the list of the store chosen, fills it, and only shows it on request', async () => {
    await open({ lines: [RICE], before: twoStores });

    expect(within(sheet()).getByRole('radiogroup', { name: /Sur quelle liste/ })).toBeInTheDocument();
    expect(within(sheet()).getByRole('radio', { name: 'Lidl' })).toBeChecked();
    expect(row('Riz')).not.toHaveTextContent('sur la liste');

    await pick('Auchan');
    await vi.waitFor(() => expect(row('Riz')).toHaveTextContent('Déjà 100 g sur la liste, total 400 g'));
    await userEvent.click(cta());

    await screen.findByRole('dialog', { name: 'Sur la liste Auchan' });
    expect(api.routes()).toContain(ADD_OTHER);
    expect(TestBed.inject(ShoppingListStore).storeId()).toBe('s1');

    await userEvent.click(within(sheet()).getByRole('link', { name: 'Voir la liste' }));

    expect(TestBed.inject(ShoppingListStore).storeId()).toBe('s2');
    expect(closed).toHaveBeenCalled();
  });

  it('comes back to the store shown without reading it again', async () => {
    await open({ lines: [RICE], before: twoStores });

    await pick('Auchan');
    await vi.waitFor(() => expect(row('Riz')).toHaveTextContent('sur la liste'));
    await pick('Lidl');

    expect(row('Riz')).not.toHaveTextContent('sur la liste');
    api.on('POST /api/list/additions?storeId=s1', { body: shoppingList([], { revision: 2 }) });
    await userEvent.click(cta());
    await userEvent.click(await screen.findByRole('link', { name: 'Voir la liste' }));
    expect(TestBed.inject(ShoppingListStore).storeId()).toBe('s1');
  });

  it('says that the other list cannot be read, and reads it again on demand', async () => {
    await open({
      lines: [RICE],
      before: (next) => {
        twoStores(next);
        next.on(
          OTHER,
          { status: 503 },
          { body: shoppingList([listItem('Riz', { quantity: 100, unit: 'weight' })], { id: 'l2' }) },
        );
      },
    });

    await pick('Auchan');
    expect(await screen.findByRole('alert')).toHaveTextContent('Listo ne répond pas. Réessayez dans un instant.');
    await userEvent.click(cta('Réessayer'));

    await vi.waitFor(() => expect(row('Riz')).toHaveTextContent('Déjà 100 g sur la liste'));
    expect(api.routes()).not.toContain(ADD_OTHER);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('forgets the failure of a store left behind', async () => {
    let answer!: ReturnType<FakeApi['hold']>;
    await open({
      lines: [RICE],
      before: (next) => {
        twoStores(next);
        answer = next.hold(OTHER);
      },
    });

    await pick('Auchan');
    expect(cta()).toBeDisabled();
    await pick('Lidl');
    answer({ status: 503 });

    await vi.waitFor(() => expect(cta()).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
