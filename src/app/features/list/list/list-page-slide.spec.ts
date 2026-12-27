import { TestBed } from '@angular/core/testing';

import { fireEvent, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SwipeLesson } from '@shared/swipe-lesson/swipe-lesson';
import { SAM, article, takenBy } from '@shared/testing/list-fixtures';

import { ADD, APPLES, MILK, listPageHarness } from './list-page-harness';

const DELETE = 'DELETE /api/list/items/milk';
const REMOVED = 'Retiré de la liste';
const HINT = 'Glissez un article vers la gauche pour le modifier ou le retirer.';
const STARTED = { startedAt: '2026-12-22T09:00:00Z' };

describe('ListPage, rows that slide', () => {
  const harness = listPageHarness();
  const { renderPage, click, change, body } = harness;

  const row = (id: string): HTMLElement => document.querySelector(`ui-swipe-row[data-row="${id}"]`)!;

  beforeEach(() => localStorage.clear());

  afterEach(() => vi.unstubAllGlobals());

  it('should remove at once, keep the focus on a neighbour and undo', async () => {
    await renderPage([APPLES, MILK], {}, (next) => {
      next.on(DELETE, change(2));
      next.on(ADD, change(3, MILK));
    });
    const removed = row('milk');

    await click('Retirer Lait');

    expect(removed).toHaveAttribute('data-at-once');
    expect(await screen.findByText(REMOVED)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^Pommes/ })).toHaveFocus());
    await click('Annuler');

    expect(await screen.findByRole('button', { name: /^Lait\s*1,5 L$/ })).toBeInTheDocument();
    expect(body(ADD)).toEqual({ articleId: 'a-milk', quantity: 150, mutationId: expect.any(String) });
  });

  it('should open the sheet of the article, and give the focus back to its name', async () => {
    await renderPage([APPLES, MILK]);

    await click('Modifier Lait');
    const sheet = screen.getByRole('dialog', { name: 'Modifier' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Fermer' }));

    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^Lait\s*1,5 L$/ })).toHaveFocus());
  });

  it('should slide while shopping too', async () => {
    await renderPage([MILK, { ...APPLES, ...takenBy(SAM) }], STARTED, (next) => next.on(DELETE, change(2)));

    await click('Retirer Lait');

    expect(await screen.findByText(REMOVED)).toBeInTheDocument();
  });

  it('should fold at once a row removed from its sheet', async () => {
    await renderPage([APPLES, MILK], {}, (next) => next.on(DELETE, change(2)));
    await click(/^Lait/);
    const removed = row('milk');

    await click('Retirer de la liste');

    expect(removed).toHaveAttribute('data-at-once');
  });

  it('should tell how a row slides on a first list, until one was opened', async () => {
    await renderPage([MILK], { first: true });
    expect(screen.getByText(HINT)).toBeInTheDocument();

    TestBed.inject(SwipeLesson).learn();
    TestBed.tick();

    await vi.waitFor(() => expect(screen.queryByText(HINT)).not.toBeInTheDocument());
  });

  it.each([
    ['a later list', {}],
    ['a list being shopped', { first: true, ...STARTED }],
  ])('should not tell how a row slides on %s', async (_case, list) => {
    await renderPage([MILK], list);

    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
  });

  describe('the proposals', () => {
    const open = (usualQuantity = 150): Promise<unknown> =>
      renderPage([], { first: true }, (next) => {
        next.on('GET /api/articles', { body: [article('a-milk', 'Lait', { unit: 'volume', usualQuantity })] });
        next.on(ADD, change(2, MILK));
        next.on(DELETE, change(3));
      });
    const pill = (): HTMLElement => screen.getByRole('button', { name: 'Lait', pressed: false });

    it('should keep its blocks in place around a first article, and take it off again', async () => {
      await open();
      await screen.findByRole('button', { name: 'Lait' });
      expect(screen.getByRole('heading', { level: 1, name: 'Courses' })).toBeInTheDocument();
      expect(screen.getByText('Rien à prendre pour l’instant')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Recette' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Prévoir la semaine' })).toHaveAttribute('href', '/menu');
      expect(screen.queryByRole('link', { name: 'Listes passées' })?.closest('.hidden')).not.toBeNull();

      await userEvent.click(pill());

      expect(await screen.findByRole('button', { name: 'Lait', pressed: true })).toHaveFocus();
      expect(screen.getByText('1 article au total')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Prendre Lait' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Prévoir la semaine' })).toBeInTheDocument();
      expect(screen.queryByText(HINT)).not.toBeInTheDocument();
      const added = document.querySelector('ui-swipe-row')!;

      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1_000);
      await userEvent.click(screen.getByRole('button', { name: 'Lait', pressed: true }));

      expect(added).toHaveAttribute('data-at-once');
      expect(await screen.findByRole('button', { name: 'Lait', pressed: false })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Prendre Lait' })).not.toBeInTheDocument();
      expect(screen.queryByText(REMOVED)).not.toBeInTheDocument();
      vi.restoreAllMocks();
    });

    it('should offer to undo when the quantity taken off is not the usual one', async () => {
      await open(100);
      await userEvent.click(await screen.findByRole('button', { name: 'Lait' }));
      await screen.findByRole('button', { name: 'Prendre Lait' });

      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1_000);
      await userEvent.click(screen.getByRole('button', { name: 'Lait', pressed: true }));

      expect(await screen.findByText(REMOVED)).toBeInTheDocument();
      vi.restoreAllMocks();
      await click('Annuler');
      await vi.waitFor(() =>
        expect(harness.api().calls.at(-1)?.body).toMatchObject({ articleId: 'a-milk', quantity: 150 }),
      );
    });

    it('should leave when the member comes back to a list that has articles', async () => {
      await open();
      const returns = (): void => {
        document.dispatchEvent(new Event('visibilitychange'));
        TestBed.tick();
      };
      await screen.findByRole('button', { name: 'Lait' });
      returns();
      expect(pill()).toBeInTheDocument();
      await userEvent.click(pill());
      await screen.findByRole('button', { name: 'Prendre Lait' });
      expect(screen.getByRole('button', { name: 'Lait', pressed: true })).toBeInTheDocument();

      returns();

      expect(screen.queryByRole('button', { name: 'Lait', pressed: true })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Prendre Lait' })).toBeInTheDocument();
    });

    it('should not take an article off on a second tap right away', async () => {
      await open();
      await screen.findByRole('button', { name: 'Lait' });

      await userEvent.click(pill());
      await userEvent.click(screen.getByRole('button', { name: 'Lait', pressed: true }));

      expect(screen.getByRole('button', { name: 'Prendre Lait' })).toBeInTheDocument();
    });

    it('should not come with a list that has articles', async () => {
      await renderPage([MILK], { first: true }, (next) =>
        next.on('GET /api/articles', { body: [article('a-milk', 'Lait')] }),
      );

      expect(screen.queryByRole('heading', { name: 'Pour commencer' })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Prévoir la semaine' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Recette' })).toBeInTheDocument();
    });

    it('should come when the last article leaves', async () => {
      await renderPage([MILK], {}, (next) => next.on(DELETE, change(2)));

      fireEvent.click(screen.getByRole('button', { name: 'Retirer Lait' }));
      TestBed.tick();

      expect(await screen.findByRole('link', { name: 'Prévoir la semaine' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
    });
  });
});
