import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { ALEX, SAM, article, listItem, shoppingList, takenBy } from '@shared/testing/list-fixtures';

import {
  ADD,
  AFTER_TROUBLE,
  APPLES,
  LIST,
  MILK,
  PENDING,
  UNREACHABLE,
  YOGHURT,
  listPageHarness,
} from './list-page-harness';

describe('ListPage, finishing and starting', () => {
  const harness = listPageHarness();
  const { renderPage, click, body, change } = harness;

  afterEach(() => vi.unstubAllGlobals());

  describe('finishing', () => {
    const COURSE = { startedAt: '2026-12-22T09:00:00Z' };
    const items = [
      { ...MILK, ...takenBy(SAM) },
      { ...YOGHURT, ...takenBy(ALEX) },
      APPLES,
      listItem('soap', { name: 'Savon', aisle: 'hygiene' }),
    ];

    const open = async (setup?: (next: FakeApi) => void, shown = items): Promise<HTMLElement> => {
      await renderPage(shown, COURSE, setup);
      await click('Terminer les courses');
      return screen.getByRole('dialog', { name: 'Terminer les courses ?' });
    };

    const completion = (next: FakeApi, carried: object[] = [APPLES]): void =>
      next.on('POST /api/list/completion', { body: shoppingList(carried, { id: 'l2', revision: 0 }) });
    const spyNavigation = (): ReturnType<typeof vi.spyOn> =>
      vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const confirm = async (sheet: HTMLElement): Promise<void> =>
      userEvent.click(within(sheet).getByRole('button', { name: 'Terminer les courses' }));
    const keep = (sheet: HTMLElement, name: string): HTMLElement =>
      within(sheet).getByRole('button', { name: `Garder ${name} pour la prochaine fois` });

    it('should tell what is in the trolley and what goes to the next list', async () => {
      const sheet = await open();

      expect(within(sheet).getByText('2 articles')).toBeInTheDocument();
      expect(within(sheet).getByText('Pris par Sam et vous.')).toBeInTheDocument();
      expect(within(sheet).getByRole('heading', { name: '2 articles pour la prochaine fois' })).toBeInTheDocument();
      expect(keep(sheet, 'Pommes')).toHaveAttribute('aria-pressed', 'true');
      expect(within(sheet).getByText('1,2 kg')).toBeInTheDocument();
    });

    it('should drop the rows that are crossed out and follow in the title', async () => {
      const sheet = await open((next) => completion(next));

      await userEvent.click(keep(sheet, 'Savon'));
      expect(keep(sheet, 'Savon')).toHaveAttribute('aria-pressed', 'false');
      expect(within(sheet).getByRole('heading', { name: '1 article pour la prochaine fois' })).toBeInTheDocument();
      await userEvent.click(keep(sheet, 'Pommes'));
      expect(within(sheet).getByRole('heading', { name: 'Rien ne passe à la prochaine fois' })).toBeInTheDocument();
      await userEvent.click(keep(sheet, 'Pommes'));
      spyNavigation();
      await confirm(sheet);

      expect(body('POST /api/list/completion')).toEqual({ listId: 'l1', forgottenItemIds: ['soap'] });
    });

    it('should go straight to the recap, as that of a list just finished', async () => {
      const sheet = await open((next) => completion(next, []));
      const navigate = spyNavigation();

      await confirm(sheet);

      await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/past-lists/l1', { state: { finished: true } }));
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(within(sheet).getByRole('button', { name: 'Terminer les courses' })).toBeDisabled();
    });

    it('should lead to the past lists and the trophies while the list is prepared', async () => {
      await renderPage(items);

      expect(screen.getByRole('link', { name: 'Listes passées' })).toHaveAttribute('href', '/past-lists');
      expect(screen.getByRole('link', { name: 'Trophées' })).toHaveAttribute('href', '/notebook');
    });

    it('should lead to the past lists under the way to finish during the shopping', async () => {
      await renderPage(items, COURSE);

      const past = screen.getAllByRole('link', { name: 'Listes passées' }).filter((link) => !link.closest('.hidden'));
      expect(past).toHaveLength(1);
      expect(past[0]!.closest('app-list-trolley')).not.toBeNull();
    });

    it('should offer to finish right under the message once everything is taken, and only there', async () => {
      await renderPage([items[0]!, items[1]!], COURSE);

      expect(screen.getByText('Tout est dans le caddie.')).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: 'Terminer les courses' })).toHaveLength(1);
      expect(screen.getByRole('button', { name: 'Terminer les courses' }).closest('app-list-sections')).not.toBeNull();
      expect(screen.queryByText('Ce qui reste à prendre peut passer sur la prochaine liste.')).not.toBeInTheDocument();
      await click('Terminer les courses');
      expect(screen.getByRole('dialog', { name: 'Terminer les courses ?' })).toBeInTheDocument();
    });

    it('should speak of one article taken and show no row when nothing is left', async () => {
      const sheet = await open(undefined, [items[1]!]);

      expect(within(sheet).getByText('1 article')).toBeInTheDocument();
      expect(within(sheet).getByText('Pris par vous.')).toBeInTheDocument();
      expect(within(sheet).queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
      await userEvent.click(within(sheet).getByRole('button', { name: 'Pas encore' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('should stay open when the server does not answer', async () => {
      const sheet = await open((next) => next.on('POST /api/list/completion', 'offline'));

      await confirm(sheet);

      expect(await within(sheet).findByRole('alert')).toHaveTextContent(UNREACHABLE);
      await userEvent.click(within(sheet).getByRole('button', { name: 'Fermer' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('should not finish without network, and say why', async () => {
      const sheet = await open();
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      window.dispatchEvent(new Event('offline'));

      expect(
        await within(sheet).findByText('Hors connexion : la liste se terminera quand le réseau reviendra.'),
      ).toBeInTheDocument();
      expect(within(sheet).getByRole('button', { name: 'Terminer les courses' })).toBeDisabled();
      vi.restoreAllMocks();
      window.dispatchEvent(new Event('online'));
    });

    it('should close and say so when someone else finishes meanwhile', async () => {
      await open();
      harness.api().on(LIST, { body: shoppingList([APPLES], { id: 'l2', revision: 0 }) });

      await TestBed.inject(ShoppingListStore).load();

      expect(await screen.findByText('Les courses ont été terminées sur un autre appareil.')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('the first list', () => {
    const starters = Array.from({ length: 11 }, (_, index) =>
      article(`s${index}`, `Article ${index}`, { uses: index < 10 ? 1 : 0, usualQuantity: 2 }),
    );
    const open = (setup?: (next: FakeApi) => void): Promise<unknown> =>
      renderPage([], { first: true }, (next) => {
        next.on('GET /api/articles', { body: starters });
        setup?.(next);
      });
    const picked = listItem('i0', { articleId: 's0', name: 'Article 0', quantity: 2 });
    const USUAL = 'GET /api/articles/usual?storeId=s1';
    const pills = (): (string | undefined)[] =>
      screen.queryAllByRole('button', { name: /^Article \d+$/ }).map((pill) => pill.textContent?.trim());

    it('should offer ten articles to start, until one is on the list', async () => {
      await open((next) => next.on(ADD, change(2, picked)));
      const pill = await screen.findByRole('button', { name: 'Article 0' });

      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Rien à prendre pour l’instant');
      expect(screen.getByRole('heading', { name: 'Pour commencer' })).toBeInTheDocument();
      expect(screen.getByText('Touchez ceux qu’il vous faut.')).toBeInTheDocument();
      expect(screen.getByText('Cliquez sur ceux qu’il vous faut.')).toBeInTheDocument();
      expect(screen.getByText('Listo apprend vos habitudes au fil des courses.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Choisir une recette/ })).toHaveTextContent(
        'Ses ingrédients vont sur la liste.',
      );
      expect(screen.getByRole('link', { name: /^Prévoir la semaine/ })).toHaveAttribute('href', '/menu');
      expect(pills()).toHaveLength(10);
      await userEvent.click(pill);

      expect(body(ADD)).toEqual({ articleId: 's0', quantity: 2, mutationId: expect.any(String) });
      const row = await screen.findByRole('button', { name: 'Prendre Article 0' });
      await vi.waitFor(() => expect(row).toHaveFocus());
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Courses');
      expect(screen.queryByRole('heading', { name: 'Pour commencer' })).not.toBeInTheDocument();
      expect(pills()).toEqual([]);
    });

    it('should let no second tap reach the list that takes the place of the pills', async () => {
      await open((next) => next.on(ADD, change(2, picked)));
      await click('Article 0');
      const list = document.querySelector('app-list-sections')!;

      expect(list).toHaveClass('pointer-events-none');
      await vi.waitFor(() => expect(list).not.toHaveClass('pointer-events-none'));
    });

    it('should propose what the household takes most once it is known', async () => {
      await open((next) => next.on(USUAL, { body: [10, 3, 7, 1, 5].map((index) => starters[index]) }));

      expect(await screen.findByRole('heading', { name: 'Vos habituels' })).toBeInTheDocument();
      expect(pills()).toEqual(['Article 10', 'Article 3', 'Article 7', 'Article 1', 'Article 5']);
      expect(screen.queryByText(/Listo apprend vos habitudes/)).not.toBeInTheDocument();
    });

    it('should put the few usual ones first and complete them', async () => {
      await open((next) => next.on(USUAL, { body: [starters[10]] }));

      expect(await screen.findByRole('heading', { name: 'Pour commencer' })).toBeInTheDocument();
      expect(pills().slice(0, 2)).toEqual(['Article 10', 'Article 0']);
      expect(pills()).toHaveLength(10);
    });

    it('should not move the pills when the catalogue is read again', async () => {
      await open();
      await screen.findByRole('button', { name: 'Article 0' });
      harness.api().on('GET /api/articles', { body: [article('z', 'Autre', { uses: 9 })] });

      TestBed.inject(CatalogueStore).reload();
      await vi.waitFor(() => expect(TestBed.inject(CatalogueStore).articles()).toHaveLength(1));
      TestBed.tick();

      expect(screen.getByRole('button', { name: 'Article 0' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Autre' })).not.toBeInTheDocument();
    });

    it('should keep a pick that waits for the network', async () => {
      await open((next) => next.on(ADD, 'offline'));

      await click('Article 0');

      expect(await screen.findByText(PENDING, {}, AFTER_TROUBLE)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Article 0\s*×2$/ })).toBeInTheDocument();
    });
  });
});
