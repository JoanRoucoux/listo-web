import { TestBed } from '@angular/core/testing';

import { screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import { SAM, article, shoppingList, takenBy } from '@shared/testing/list-fixtures';

import { ADD, APPLES, LIST, MILK, REFUSED, listPageHarness } from './list-page-harness';

const DELETE = 'DELETE /api/list/items/milk';
const PATCH = 'PATCH /api/list/items/milk';
const TAKE = 'PUT /api/list/items/milk/taken';
const FINISHED = 'Les courses ont été terminées sur un autre appareil.';
const STARTED = { startedAt: '2026-12-22T09:00:00Z' };

describe('ListPage, messages and focus', () => {
  const harness = listPageHarness();
  const { renderPage, click, body, change } = harness;

  const heading = (): HTMLElement => screen.getByRole('heading', { level: 1, name: 'Courses' });
  const newList = async (): Promise<void> => {
    harness.api().on(LIST, { body: shoppingList([], { id: 'l2', revision: 0 }) });
    await TestBed.inject(ShoppingListStore).load();
    TestBed.tick();
  };

  afterEach(() => vi.unstubAllGlobals());

  it('should close the sheet without writing when the quantity did not change', async () => {
    await renderPage([MILK]);
    await click('Modifier Lait');

    await click(/^Enregistrer/);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(harness.api().routes()).not.toContain(PATCH);
  });

  it.each([
    ['Retirer de la liste', DELETE],
    ['Enregistrer 1 L', PATCH],
  ])('should close on "%s" and send it behind the write that waits', async (action, route) => {
    let release!: () => void;
    await renderPage([MILK, APPLES], {}, (next) => {
      const held = next.hold(TAKE);
      release = () => held(change(2, { ...MILK, ...takenBy(SAM) }, STARTED.startedAt));
      next.on(route, change(3, { ...MILK, quantity: 100 }));
    });
    await click(/^Pommes/).catch(() => undefined);
    await click('Modifier Lait');
    await userEvent.click(screen.getByRole('radio', { name: '1 L' }));

    await click(action);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    release();
  });

  it('should drop the undo and say that the list was finished elsewhere', async () => {
    await renderPage([MILK], {}, (next) => next.on(DELETE, change(2)));
    await click('Retirer Lait');
    await screen.findByText('Vous avez retiré Lait');

    await newList();

    expect(screen.getByText(FINISHED)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument();
  });

  it('should replace the notice with the message of a later refusal', async () => {
    await renderPage([MILK]);
    await newList();
    harness.api().on(LIST, { body: shoppingList([MILK], { id: 'l2', revision: 1 }) });
    await TestBed.inject(ShoppingListStore).load();
    harness.api().on(DELETE, { status: 400 });

    await click('Retirer Lait');

    expect(await screen.findByText(REFUSED)).toBeInTheDocument();
    expect(screen.queryByText(FINISHED)).not.toBeInTheDocument();
  });

  it('should forget a refusal at the next write', async () => {
    await renderPage([MILK, APPLES], {}, (next) => {
      next.on(DELETE, { status: 400 });
      next.on('PUT /api/list/items/apples/taken', change(2, { ...APPLES, ...takenBy(SAM) }, STARTED.startedAt));
    });
    await click('Retirer Lait');
    await screen.findByText(REFUSED);

    await click(/^Pommes/);

    await screen.findByRole('button', { name: /Remettre\s*Pommes/ });
    expect(screen.queryByText(REFUSED)).not.toBeInTheDocument();
  });

  it('should unpick a chip that waits for the network, and add once', async () => {
    await renderPage([], { first: true }, (next) => {
      next.on('GET /api/articles', { body: [article('a1', 'Lait')] });
      next.on(ADD, 'offline');
    });
    await click('Lait');
    const chip = screen.getByRole('button', { name: 'Lait' });
    expect(chip).toHaveAttribute('aria-pressed', 'true');

    await click('Lait');

    expect(chip).toHaveAttribute('aria-pressed', 'false');
    expect(
      harness
        .api()
        .routes()
        .filter((route) => route === ADD),
    ).toHaveLength(1);
    expect(body(ADD)).toBeDefined();
  });

  it('should offer to try again when the chips have no catalogue', async () => {
    await renderPage([], { first: true }, (next) =>
      next.on('GET /api/articles', 'offline', { body: [article('a1', 'Lait')] }),
    );

    await click('Réessayer');

    expect(await screen.findByRole('button', { name: 'Lait' })).toBeInTheDocument();
  });

  it('should close the finish sheet when the trolley empties under it', async () => {
    await renderPage([{ ...MILK, ...takenBy(SAM) }], STARTED);
    await click('Terminer les courses');
    harness.api().on(LIST, { body: shoppingList([MILK], { revision: 2 }) });

    await TestBed.inject(ShoppingListStore).load();
    TestBed.tick();

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it.each([
    ['taking a row', TAKE, async (): Promise<void> => click(/^Lait\s*1,5 L$/)],
    [
      'removing from the sheet',
      DELETE,
      async (): Promise<void> => {
        await click('Modifier Lait');
        await click('Retirer de la liste');
      },
    ],
  ])('should keep a refusal that arrives after leaving while %s', async (_case, route, act) => {
    let release!: (reply: { status: number }) => void;
    const leave = await renderPage([MILK], {}, (next) => (release = next.hold(route)));
    await act();

    leave();
    release({ status: 400 });

    await vi.waitFor(() => expect(TestBed.inject(ShoppingListStore).notice()).toBe('failed'));
  });

  it('should not look for a row once left', async () => {
    let release!: () => void;
    const leave = await renderPage([MILK], {}, (next) => {
      const held = next.hold(TAKE);
      release = () => held(change(2, { ...MILK, ...takenBy(SAM) }));
    });
    await click(/^Lait\s*1,5 L$/);

    leave();
    release();

    await vi.waitFor(() => expect(TestBed.inject(ShoppingListStore).left()).toBe(0));
  });

  it('should keep saying that the list is gone rather than offer to undo a removal made on it', async () => {
    await renderPage([MILK], {}, (next) => next.on(DELETE, { body: { listId: 'l2', revision: 1 } }));
    harness.api().on(LIST, { body: shoppingList([], { id: 'l2', revision: 1 }) });

    await click('Retirer Lait');

    expect(await screen.findByText(FINISHED)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument();
  });

  it('should offer to undo a removal made on the new list over that notice', async () => {
    await renderPage([MILK], {}, (next) => next.on(DELETE, { body: { listId: 'l2', revision: 1 } }));
    harness.api().on(LIST, { body: shoppingList([MILK], { id: 'l2', revision: 0 }) });
    await TestBed.inject(ShoppingListStore).load();
    TestBed.tick();
    expect(screen.getByText(FINISHED)).toBeInTheDocument();

    await click('Retirer Lait');

    expect(await screen.findByRole('button', { name: 'Annuler' })).toBeInTheDocument();
    expect(screen.queryByText(FINISHED)).not.toBeInTheDocument();
  });

  it('should not look for a row when a reload ends after leaving', async () => {
    const leave = await renderPage([MILK]);
    harness.api().on(LIST, 'offline');
    await TestBed.inject(ShoppingListStore).load();
    const release = harness.api().hold(LIST);
    await click('Réessayer');

    leave();
    release({ body: shoppingList([MILK]) });

    await vi.waitFor(() => expect(TestBed.inject(ShoppingListStore).failure()).toBe(false));
  });

  it('should drop the undo once the article is on the list again', async () => {
    await renderPage([MILK], {}, (next) => next.on(DELETE, change(2)));
    await click('Retirer Lait');
    await screen.findByRole('button', { name: 'Annuler' });
    harness.api().on(LIST, { body: shoppingList([MILK], { revision: 3 }) });

    await TestBed.inject(ShoppingListStore).load();
    TestBed.tick();

    await vi.waitFor(() => expect(screen.queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument());
  });

  describe('keeping the focus somewhere', () => {
    it('should go to the heading once the last item is taken', async () => {
      await renderPage([MILK], {}, (next) => next.on(TAKE, change(2, { ...MILK, ...takenBy(SAM) }, STARTED.startedAt)));

      await click(/^Lait\s*1,5 L$/);

      await vi.waitFor(() => expect(heading()).toHaveFocus());
    });

    it('should go to the heading once the sheet removed the last item', async () => {
      await renderPage([MILK], {}, (next) => next.on(DELETE, change(2)));
      await click('Modifier Lait');

      await click('Retirer de la liste');

      await vi.waitFor(() => expect(heading()).toHaveFocus());
    });

    it('should not be lost after "Annuler"', async () => {
      await renderPage([MILK], {}, (next) => {
        next.on(DELETE, change(2));
        next.on(ADD, change(3, MILK));
      });
      await click('Retirer Lait');

      await click('Annuler');

      await vi.waitFor(() => expect(document.body).not.toHaveFocus());
    });

    it('should not be lost when the message is closed', async () => {
      await renderPage([MILK], {}, (next) => next.on(DELETE, change(2)));
      await click('Retirer Lait');
      const toast = (await screen.findByText('Vous avez retiré Lait')).closest('ui-toast') as HTMLElement;

      await userEvent.click(within(toast).getByRole('button', { name: 'Fermer' }));

      await vi.waitFor(() => expect(heading()).toHaveFocus());
    });

    it('should go to the heading after the archived sheet', async () => {
      await renderPage([{ ...MILK, ...takenBy(SAM) }], STARTED, (next) =>
        next.on('POST /api/list/completion', { body: shoppingList([], { id: 'l2', revision: 0 }) }),
      );
      await click('Terminer les courses');
      await click('Terminer et archiver');

      await click('Voir la nouvelle liste');

      await vi.waitFor(() => expect(heading()).toHaveFocus());
    });

    it('should go to the first row when the list is asked for', async () => {
      await renderPage([], { first: true }, (next) => {
        next.on('GET /api/articles', { body: [article('a-milk', 'Lait')] });
        next.on(ADD, change(2, MILK));
      });
      await click('Lait');

      await click('Voir la liste');

      await vi.waitFor(() => expect(screen.getByRole('button', { name: /^Lait\s*1,5 L$/ })).toHaveFocus());
    });
  });
});
