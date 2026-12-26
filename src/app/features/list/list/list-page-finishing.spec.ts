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

    it('should tell what is in the trolley and what is left', async () => {
      const sheet = await open();

      expect(within(sheet).getByText('2 articles')).toBeInTheDocument();
      expect(within(sheet).getByText('Pris par Sam et vous.')).toBeInTheDocument();
      expect(within(sheet).getByRole('heading', { name: '2 restent à prendre' })).toBeInTheDocument();
      expect(within(sheet).getByRole('button', { name: /Pommes.*Prochaine liste.*1,2 kg/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });

    it('should leave the unticked items behind and count what the new list holds', async () => {
      const sheet = await open((next) =>
        next.on('POST /api/list/completion', { body: shoppingList([APPLES], { id: 'l2', revision: 0 }) }),
      );
      const soap = within(sheet).getByRole('button', { name: /Savon/ });
      await userEvent.click(soap);
      expect(soap).toHaveAttribute('aria-pressed', 'false');
      expect(soap).toHaveTextContent('Oublié');
      await userEvent.click(soap);
      await userEvent.click(soap);

      await click('Terminer et archiver');

      const archived = await screen.findByRole('dialog', { name: 'Liste archivée' });
      expect(within(archived).getByText('1 article reporté sur la nouvelle liste.')).toBeInTheDocument();
      expect(body('POST /api/list/completion')).toEqual({ listId: 'l1', forgottenItemIds: ['soap'] });
      await click('Voir la nouvelle liste');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Pommes\s*1,2 kg$/ })).toBeInTheDocument();
    });

    it('should offer the recap of the list just finished', async () => {
      await open((next) => next.on('POST /api/list/completion', { body: shoppingList([], { id: 'l2', revision: 0 }) }));
      await click('Terminer et archiver');
      const archived = await screen.findByRole('dialog', { name: 'Liste archivée' });

      expect(within(archived).getByRole('link', { name: 'Voir le récap' })).toHaveAttribute('href', '/past-lists/l1');
      expect(within(archived).queryByRole('button', { name: /Annuler/ })).not.toBeInTheDocument();
    });

    it('should open the recap as that of a list just finished', async () => {
      await open((next) => next.on('POST /api/list/completion', { body: shoppingList([], { id: 'l2', revision: 0 }) }));
      await click('Terminer et archiver');
      const archived = await screen.findByRole('dialog', { name: 'Liste archivée' });
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

      await userEvent.click(within(archived).getByRole('link', { name: 'Voir le récap' }));

      expect(navigate.mock.calls[0]![1]).toMatchObject({ state: { finished: true } });
    });

    it('should lead to the past lists and the notebook while the list is prepared', async () => {
      await renderPage(items);

      expect(screen.getByRole('link', { name: 'Listes passées' })).toHaveAttribute('href', '/past-lists');
      expect(screen.getByRole('link', { name: 'Carnet' })).toHaveAttribute('href', '/notebook');
    });

    it('should close the archived sheet from its cross', async () => {
      await open((next) => next.on('POST /api/list/completion', { body: shoppingList([], { id: 'l2', revision: 0 }) }));
      await click('Terminer et archiver');
      const archived = await screen.findByRole('dialog', { name: 'Liste archivée' });

      await userEvent.click(within(archived).getByRole('button', { name: 'Fermer' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it.each([
      [[], 'Rien n’est reporté, la prochaine liste part de zéro.'],
      [[APPLES, YOGHURT], '2 articles reportés sur la nouvelle liste.'],
    ])('should word the carried items %#', async (carried, text) => {
      await open((next) =>
        next.on('POST /api/list/completion', { body: shoppingList(carried, { id: 'l2', revision: 0 }) }),
      );

      await click('Terminer et archiver');

      expect(await screen.findByText(text, {}, AFTER_TROUBLE)).toBeInTheDocument();
    });

    it('should speak of one article, one left and nothing left', async () => {
      const sheet = await open(undefined, [items[1]!, APPLES]);

      expect(within(sheet).getByText('1 article')).toBeInTheDocument();
      expect(within(sheet).getByText('Pris par vous.')).toBeInTheDocument();
      expect(within(sheet).getByRole('heading', { name: '1 reste à prendre' })).toBeInTheDocument();
      await click('Continuer les courses');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('should skip what is left when everything is taken', async () => {
      const sheet = await open(undefined, [items[0]!]);

      expect(within(sheet).getByText('Pris par Sam.')).toBeInTheDocument();
      expect(within(sheet).queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
    });

    it('should stay open when the server does not answer', async () => {
      const sheet = await open((next) => next.on('POST /api/list/completion', 'offline'));

      await click('Terminer et archiver');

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
      expect(within(sheet).getByRole('button', { name: 'Terminer et archiver' })).toBeDisabled();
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
      expect(screen.getByRole('link', { name: /^Ajouter une recette/ })).toHaveAttribute('href', '/recipes');
      expect(screen.getByRole('link', { name: /^Prévoir le menu/ })).toHaveAttribute('href', '/menu');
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
