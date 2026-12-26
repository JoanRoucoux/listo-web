import { TestBed } from '@angular/core/testing';

import { screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import type { PastItem, PastList } from '@core/api-client/listoAPI.schemas';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import { ALEX, listItem, shoppingList } from '@shared/testing/list-fixtures';

import { type HistoryScreen, openHistory } from '../history-page-harness';

const LISTS = 'GET /api/lists?storeId=s1';
const ADDITION = 'POST /api/list/additions?storeId=s1';

const item = (name: string, overrides: Partial<PastItem> = {}): PastItem => ({
  articleId: `a-${name}`,
  name,
  aisle: 'grocery',
  unit: 'piece',
  quantity: 2,
  ...overrides,
});

const past = (id: string, finishedAt: string, items: PastItem[], minutes?: number): PastList => ({
  id,
  storeId: 's1',
  finishedAt,
  minutes,
  items,
});

const BIG = past(
  'p1',
  '2026-12-19T12:00:00Z',
  ['Riz', 'Café', 'Pâtes', 'Lentilles', 'Sucre', 'Sel'].map((name) => item(name)),
  26,
);
const SMALL = past('p2', '2026-12-12T12:00:00Z', [item('Lait', { aisle: 'fresh' })]);

const open = (lists: PastList[], options: { items?: object[] } = {}): Promise<HistoryScreen> =>
  openHistory({
    url: '/past-lists',
    ...options,
    before: (api) => {
      api.on(LISTS, { body: lists });
      api.on(ADDITION, { body: shoppingList(options.items ?? [], { revision: 2 }) });
    },
  });

const card = async (name: string): Promise<HTMLElement> =>
  (await screen.findByRole('heading', { name })).closest('section')!;

describe('PastListListPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('should show each finished list with its day, size, duration and first items by aisle', async () => {
    await open([BIG, SMALL]);

    const first = await card('Samedi 19 décembre');
    expect(within(first).getByText('6 articles · 26 min')).toBeInTheDocument();
    expect(within(first).getByText('Riz')).toBeInTheDocument();
    expect(within(first).queryByText('Sucre')).not.toBeInTheDocument();
    expect(within(first).getByText('+2')).toBeInTheDocument();
    expect(within(first).getByRole('link', { name: 'Samedi 19 décembre' })).toHaveAttribute('href', '/past-lists/p1');

    const second = await card('Samedi 12 décembre');
    expect(within(second).getByText('1 article')).toBeInTheDocument();
    expect(within(second).queryByText(/^\+/)).not.toBeInTheDocument();
    expect(screen.getByText('Lidl')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour à la liste' })).toHaveAttribute('href', '/');
  });

  it('should offer nothing to do again for a list where nothing was taken', async () => {
    await open([past('p3', '2026-12-05T12:00:00Z', [])]);

    const only = await card('Samedi 5 décembre');
    expect(within(only).getByText('Rien n’a été pris.')).toBeInTheDocument();
    expect(within(only).queryByRole('button')).not.toBeInTheDocument();
  });

  it('should have its own empty state', async () => {
    await open([]);

    expect(await screen.findByText('Aucune liste passée pour l’instant.')).toBeInTheDocument();
    expect(screen.queryByText(/se refait en un geste/)).not.toBeInTheDocument();
  });

  it('should say when the server does not answer and read again when asked', async () => {
    const { api } = await openHistory({ url: '/past-lists', before: (next) => next.on(LISTS, 'offline') });
    expect(await screen.findByText('Listo ne répond pas. Réessayez dans un instant.')).toBeInTheDocument();
    api.on(LISTS, { body: [SMALL] });

    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByRole('heading', { name: 'Samedi 12 décembre' })).toBeInTheDocument();
  });

  it('should say that the lists wait for the network', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await openHistory({ url: '/past-lists', before: (next) => next.on(LISTS, 'offline') });

    expect(
      await screen.findByText('Hors connexion : vos listes passées s’afficheront dès que le réseau reviendra.'),
    ).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('should show the lists kept on the device without network', async () => {
    await openHistory({
      url: '/past-lists',
      before: async (next, disk) => {
        await disk.open().storage.write(ALEX.id, 'past', { s1: [SMALL] });
        next.on(LISTS, 'offline');
      },
    });

    expect(await screen.findByRole('heading', { name: 'Samedi 12 décembre' })).toBeInTheDocument();
  });

  it('should put a past list on the list again through the cupboard sheet', async () => {
    const { api } = await open([past('p1', '2026-12-19T12:00:00Z', [item('Riz'), item('Lait', { aisle: 'fresh' })])], {
      items: [listItem('i1', { articleId: 'a-Riz', name: 'Riz', quantity: 1 })],
    });
    await vi.waitFor(() => expect(TestBed.inject(ShoppingListStore).list()).toBeDefined());

    await userEvent.click(await screen.findByRole('button', { name: 'Refaire cette liste\u202f: Samedi 19 décembre' }));
    const sheet = await screen.findByRole('dialog', { name: 'Liste du 19 décembre' });
    expect(within(sheet).getByText('Déjà ×1 sur la liste, total ×3')).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Ajouter 2 articles à la liste' }));

    expect(await screen.findByRole('dialog', { name: 'Sur la liste Lidl' })).toBeInTheDocument();
    expect(api.calls.find(({ route }) => route === ADDITION)?.body).toEqual({
      mutationId: expect.any(String),
      recipes: [],
      lines: [
        { articleId: 'a-Riz', quantity: 2 },
        { articleId: 'a-Lait', quantity: 2 },
      ],
      skipped: 0,
    });
  });

  it('should come back to the list it was opened from when the sheet closes', async () => {
    await open([SMALL]);
    const redo = await screen.findByRole('button', { name: 'Refaire cette liste\u202f: Samedi 12 décembre' });
    await userEvent.click(redo);

    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Fermer' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await vi.waitFor(() => expect(redo).toHaveFocus());
  });

  it('should give the focus to the title when the list done again is gone once the sheet closes', async () => {
    const { api, streams } = await open([SMALL]);
    await userEvent.click(await screen.findByRole('button', { name: 'Refaire cette liste\u202f: Samedi 12 décembre' }));
    const sheet = await screen.findByRole('dialog');
    api.on(LISTS, { body: [BIG] });
    streams.last().open();
    await screen.findByRole('heading', { name: 'Samedi 19 décembre' });

    await userEvent.click(within(sheet).getByRole('button', { name: 'Fermer' }));

    await vi.waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('should announce what was done again as articles, not as ingredients', async () => {
    await open([SMALL]);
    await userEvent.click(await screen.findByRole('button', { name: 'Refaire cette liste\u202f: Samedi 12 décembre' }));
    const sheet = await screen.findByRole('dialog');

    await userEvent.click(within(sheet).getByRole('button', { name: 'Ajouter 1 article à la liste' }));

    expect(await within(sheet).findByText('Liste du 12 décembre, 1 article à prendre')).toBeInTheDocument();
    expect(within(sheet).getByText('Liste du 12 décembre').closest('[ui-recipe-pill]')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });

  it('should count several articles done again', async () => {
    await open([BIG]);
    await userEvent.click(await screen.findByRole('button', { name: 'Refaire cette liste\u202f: Samedi 19 décembre' }));
    const sheet = await screen.findByRole('dialog');

    await userEvent.click(within(sheet).getByRole('button', { name: 'Ajouter 6 articles à la liste' }));

    expect(await within(sheet).findByText('Liste du 19 décembre, 6 articles à prendre')).toBeInTheDocument();
  });
});
