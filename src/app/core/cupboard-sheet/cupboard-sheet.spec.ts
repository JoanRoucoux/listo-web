import { TestBed } from '@angular/core/testing';

import { screen, waitFor, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { listItem, shoppingList, storeOverview } from '@shared/testing/list-fixtures';

import french from '../../../../public/i18n/cupboard/fr.json';
import {
  ADDITION,
  CURRY,
  LIME,
  RICE,
  api,
  closed,
  cta,
  line,
  open,
  posted,
  round,
  row,
  servingsChanged,
  sheet,
} from './cupboard-sheet-harness';

describe('CupboardSheet', () => {
  beforeEach(() => {
    closed.mockReset();
    servingsChanged.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows each line with its quantity, ticked or already in the cupboard', async () => {
    await open();

    expect(screen.getByRole('dialog', { name: 'Curry' })).toHaveTextContent('Vérifier le placard');
    expect(round('Riz')).toHaveAttribute('aria-pressed', 'true');
    expect(row('Riz')).toHaveTextContent('300 g');
    expect(round('Huile')).toHaveAttribute('aria-pressed', 'false');
    expect(row('Huile')).toHaveTextContent('Déjà au placard');
    expect(row('Riz')).toHaveAttribute('aria-expanded', 'false');
    expect(cta()).toHaveTextContent('Ajouter 2 articles à la liste');
    expect(screen.queryByRole('group', { name: 'Portions' })).not.toBeInTheDocument();
  });

  it('sends the ticked lines and counts the others, then says what happened', async () => {
    await open({ items: [listItem('Riz', { quantity: 200, unit: 'weight' })] });

    expect(row('Riz')).toHaveTextContent('Déjà 200 g sur la liste, total 500 g');
    expect(row('Riz')).toHaveTextContent('300 g');

    await userEvent.click(cta());

    await screen.findByRole('dialog', { name: 'Sur la liste Lidl' });
    expect(posted()).toEqual([
      {
        mutationId: expect.any(String),
        recipes: CURRY,
        lines: [
          { articleId: 'a-Riz', quantity: 300, recipeId: 'curry' },
          { articleId: 'a-Citron', quantity: 2, recipeId: 'curry' },
        ],
        skipped: 1,
      },
    ]);
    expect(sheet()).toHaveTextContent('1 nouvel article, 1 quantité complétée. La recette se retire');
    await vi.waitFor(() => expect(within(sheet()).getByText(/nouvel article/)).toHaveFocus());
    expect(within(sheet()).getByRole('link', { name: 'Voir la liste' })).toHaveAttribute('href', '/');
    await userEvent.click(within(sheet()).getAllByRole('button', { name: 'Fermer' }).at(-1)!);
    expect(closed).toHaveBeenCalled();
  });

  it('says that the share of a recipe already on the list is replaced, without adding it up', async () => {
    await open({
      items: [listItem('Riz', { quantity: 400, unit: 'weight', recipeIds: ['curry'] })],
      listed: [{ recipeId: 'curry', name: 'Curry', servings: 6 }],
      lines: [RICE],
    });

    expect(sheet()).toHaveTextContent('Ce que la recette avait ajouté à la liste sera remplacé.');
    expect(row('Riz')).toHaveTextContent(/Sur la liste\s: 400 g\. La part de la recette est remplacée\./);
    expect(row('Riz')).toHaveTextContent('300 g');

    await userEvent.click(cta());

    await screen.findByRole('dialog', { name: 'Sur la liste Lidl' });
    expect(sheet()).toHaveTextContent('La liste est à jour.');
  });

  it('changes a quantity, and shares it between the recipes that need it', async () => {
    await open({
      recipes: [...CURRY, { recipeId: 'gratin', servings: 2 }],
      lines: [
        line('Riz', {
          unit: 'weight',
          quantity: 300,
          needs: [
            { recipeId: 'curry', quantity: 200 },
            { recipeId: 'gratin', quantity: 100 },
          ],
        }),
      ],
    });

    await userEvent.click(row('Riz'));
    expect(row('Riz')).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(within(sheet()).getByRole('button', { name: 'Plus' }));
    expect(row('Riz')).toHaveTextContent('350 g');
    await userEvent.click(cta());

    await screen.findByRole('dialog', { name: 'Sur la liste Lidl' });
    expect(posted()[0]).toMatchObject({
      lines: [
        { articleId: 'a-Riz', quantity: 233, recipeId: 'curry' },
        { articleId: 'a-Riz', quantity: 117, recipeId: 'gratin' },
      ],
    });
    expect(sheet()).toHaveTextContent('Chaque recette se retire');
  });

  it('sends a line without recipe as it is', async () => {
    await open({ recipes: [], lines: [line('Sel', { needs: [{ quantity: 1 }] })] });

    await userEvent.click(cta());

    await screen.findByRole('dialog', { name: 'Sur la liste Lidl' });
    expect(posted()[0]).toMatchObject({ recipes: [], lines: [{ articleId: 'a-Sel', quantity: 1 }] });
    expect(sheet()).toHaveTextContent('Ils rejoignent la liste en cours, sans doublon.');
  });

  it('ticks and unticks, forgetting the open quantity, and sends nothing when nothing is ticked', async () => {
    await open({ lines: [LIME] });

    await userEvent.click(row('Citron'));
    await userEvent.click(round('Citron'));

    expect(round('Citron')).toHaveAttribute('aria-pressed', 'false');
    expect(within(sheet()).queryByRole('button', { name: 'Plus' })).not.toBeInTheDocument();
    expect(cta('Ajouter 0 articles à la liste')).toBeDisabled();

    await userEvent.click(row('Citron'));
    expect(round('Citron')).toHaveAttribute('aria-pressed', 'true');
    expect(row('Citron')).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(row('Citron'));
    expect(row('Citron')).toHaveAttribute('aria-expanded', 'false');
    expect(cta('Ajouter 1 article à la liste')).toBeEnabled();
  });

  it('counts one portion in the singular', async () => {
    await open({ servings: 1, lines: [RICE] });

    expect(within(sheet()).getByRole('group', { name: 'Portions' })).toHaveTextContent(/1\s*portion(?!s)/);
  });

  it('offers the portions, and forgets a quantity made for other ones', async () => {
    const view = await open({ servings: 4, lines: [RICE] });

    await userEvent.click(row('Riz'));
    await userEvent.click(within(sheet()).getByRole('button', { name: 'Plus' }));
    await userEvent.click(within(sheet()).getByRole('button', { name: 'Une portion de plus' }));
    expect(servingsChanged).toHaveBeenCalledWith(5);

    view.fixture.componentRef.setInput('lines', [{ ...RICE, quantity: 380 }]);
    view.fixture.detectChanges();

    expect(row('Riz')).toHaveTextContent('380 g');
  });

  it('holds what is on screen while sending, and sends once however often it is pressed', async () => {
    let answer!: ReturnType<FakeApi['hold']>;
    const view = await open({ servings: 4, lines: [RICE], before: (next) => (answer = next.hold(ADDITION)) });

    await userEvent.dblClick(cta());
    view.fixture.componentRef.setInput('lines', [{ ...RICE, quantity: 900 }]);
    view.fixture.detectChanges();

    expect(row('Riz')).toHaveTextContent('300 g');
    expect(cta()).toBeDisabled();
    expect(within(sheet()).queryByRole('button', { name: 'Fermer' })).not.toBeInTheDocument();
    expect(sheet().querySelector('[inert]')).toContainElement(row('Riz'));

    answer({ body: shoppingList([], { revision: 2 }) });
    await screen.findByRole('dialog', { name: 'Sur la liste Lidl' });
    expect(posted()).toHaveLength(1);
  });

  it('shows its failure and sends the same request again with the same mutation id', async () => {
    await open({ before: (next) => next.on(ADDITION, { status: 503 }, { body: shoppingList([], { revision: 2 }) }) });

    await userEvent.click(cta());

    expect(await screen.findByRole('alert')).toHaveTextContent('Listo ne répond pas. Réessayez dans un instant.');
    await vi.waitFor(() => expect(cta('Réessayer')).toHaveFocus());
    await userEvent.click(cta('Réessayer'));

    await screen.findByRole('dialog', { name: 'Sur la liste Lidl' });
    const [first, second] = posted() as unknown as [{ mutationId: string }, { mutationId: string }];
    expect(second.mutationId).toBe(first.mutationId);
  });

  it('gives a changed request of recipes a new mutation id, since it replaces the first one', async () => {
    await open({ before: (next) => next.on(ADDITION, { status: 503 }, { body: shoppingList([], { revision: 2 }) }) });

    await userEvent.click(cta());
    await screen.findByRole('alert');
    await userEvent.click(round('Citron'));
    await userEvent.click(cta('Réessayer'));

    await screen.findByRole('dialog', { name: 'Sur la liste Lidl' });
    const [first, second] = posted() as unknown as [{ mutationId: string }, { mutationId: string }];
    expect(second.mutationId).not.toBe(first.mutationId);
  });

  it('holds a request that would add twice until it is answered', async () => {
    await open({
      recipes: [],
      lines: [line('Sel', { needs: [{ quantity: 1 }] })],
      before: (next) => next.on(ADDITION, { status: 503 }),
    });

    await userEvent.click(cta());
    await screen.findByRole('alert');

    expect(sheet().querySelector('[inert]')).toContainElement(row('Sel'));
    expect(cta('Réessayer')).toBeEnabled();
  });

  it('waits for the network, and says so on the button', async () => {
    await open();
    window.dispatchEvent(new Event('offline'));
    await vi.waitFor(() => expect(cta('Hors connexion, réessayez plus tard')).toBeDisabled());
    expect(posted()).toEqual([]);
  });

  it('follows the store shown when it changes underneath', async () => {
    await open({ lines: [RICE] });
    api.on('GET /api/stores', { body: [storeOverview('s2', 'Auchan')] });
    api.on('GET /api/list?storeId=s2', {
      body: shoppingList([listItem('Riz', { quantity: 100, unit: 'weight' })], { id: 'l2' }),
    });
    api.on('POST /api/list/additions?storeId=s2', { body: shoppingList([], { id: 'l2', revision: 2 }) });

    await TestBed.inject(ShoppingListStore).load();

    await vi.waitFor(() => expect(row('Riz')).toHaveTextContent('Déjà 100 g sur la liste, total 400 g'));
    await userEvent.click(cta());
    await screen.findByRole('dialog', { name: 'Sur la liste Auchan' });
  });

  it('gives the same request a new mutation id once another store is shown', async () => {
    await open({
      recipes: [],
      lines: [line('Sel', { needs: [{ quantity: 1 }] })],
      before: (next) => next.on(ADDITION, { status: 503 }),
    });
    await userEvent.click(cta());
    await screen.findByRole('alert');
    api.on('GET /api/stores', { body: [storeOverview('s2', 'Auchan')] });
    api.on('GET /api/list?storeId=s2', { body: shoppingList([], { id: 'l2' }) });
    api.on('POST /api/list/additions?storeId=s2', { body: shoppingList([], { id: 'l2', revision: 2 }) });
    await TestBed.inject(ShoppingListStore).load();

    await userEvent.click(cta('Réessayer'));

    await screen.findByRole('dialog', { name: 'Sur la liste Auchan' });
    const sent = api.calls.filter(({ route }) => route.startsWith('POST /api/list/additions'));
    expect(sent).toHaveLength(2);
    expect((sent[1]!.body as { mutationId: string }).mutationId).not.toBe(
      (sent[0]!.body as { mutationId: string }).mutationId,
    );
  });

  it('closes on request while nothing is being sent', async () => {
    await open();

    await userEvent.click(within(sheet()).getByRole('button', { name: 'Fermer' }));

    expect(closed).toHaveBeenCalled();
  });

  it('says it replaces several recipes, and keeps the focus in itself', async () => {
    const view = await open({
      recipes: [...CURRY, { recipeId: 'soup', servings: 2 }],
      listed: [
        { recipeId: 'curry', name: 'Curry', servings: 4 },
        { recipeId: 'soup', name: 'Soupe', servings: 2 },
      ],
      items: [listItem('a', { recipeIds: ['curry', 'soup'] })],
    });

    expect(sheet()).toHaveTextContent(french.replacesMany);
    (document.activeElement as HTMLElement).blur();
    view.fixture.componentRef.setInput('lines', [LIME]);
    view.fixture.detectChanges();
    TestBed.tick();

    await waitFor(() => expect(sheet()).toHaveFocus());
  });

  it('leaves the button to speak for a network lost while sending', async () => {
    let release: (reply: 'offline') => void = () => undefined;
    await open({ before: (next) => (release = next.hold(ADDITION)) });

    await userEvent.click(cta());
    await waitFor(() => expect(posted()).toHaveLength(1));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    release('offline');

    await waitFor(() => expect(cta(french.retry)).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
