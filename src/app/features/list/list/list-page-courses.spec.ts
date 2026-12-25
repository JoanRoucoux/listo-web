import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';

import { ALEX, SAM, article, listApi, sessionStub, shoppingList, takenBy } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import { ListFeedbackStore } from '../feedback/list-feedback-store';
import { ListPage } from './list-page';
import {
  ADD,
  AFTER_TROUBLE,
  APPLES,
  LIST,
  MILK,
  PENDING,
  REFUSED,
  YOGHURT,
  listPageHarness,
} from './list-page-harness';

describe('ListPage, the courses', () => {
  const harness = listPageHarness();
  const { renderPage, click, body, change } = harness;

  afterEach(() => vi.unstubAllGlobals());

  describe('in preparation', () => {
    it('should show the aisles in the order of the store with their items', async () => {
      await renderPage([MILK, APPLES, YOGHURT]);

      expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
        'Fruits et légumes',
        'Frais',
      ]);
      expect(screen.getByText('3 articles au total')).toBeInTheDocument();
      expect(screen.getByText('à prendre').previousElementSibling).toHaveTextContent('3');
      expect(screen.getByRole('button', { name: /^Pommes\s*1,2 kg$/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Lait\s*1,5 L$/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Yaourts\s*Ajouté par Sam\s*×8/ })).toBeInTheDocument();
      expect(screen.queryByText('Ajouté par Alex')).not.toBeInTheDocument();
    });

    it('should lead to the store, the addition and the account', async () => {
      await renderPage([MILK]);

      expect(screen.getByRole('button', { name: 'Lidl' })).toHaveAttribute('aria-haspopup', 'dialog');
      expect(screen.getByRole('link', { name: 'Ajouter un article' })).toHaveAttribute('href', '/articles');
      expect(screen.getByRole('link', { name: 'Mon compte' })).toHaveAttribute('href', '/account');
    });

    it('should explain the gestures, with words for a pointer too', async () => {
      await renderPage([MILK]);

      expect(screen.getByText(/touchez un article pour le prendre. Glissez-le/)).toBeInTheDocument();
      expect(screen.getByText(/cliquez sur un article pour le prendre. Le bouton en bout/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Terminer les courses' })).not.toBeInTheDocument();
      expect(screen.queryByText('Dans le caddie')).not.toBeInTheDocument();
    });

    it('should count one article', async () => {
      await renderPage([MILK]);

      expect(screen.getByText('1 article au total')).toBeInTheDocument();
    });

    it('should say that a later empty list has nothing', async () => {
      await renderPage([]);

      expect(screen.getByRole('heading', { name: 'Rien à prendre pour l’instant' })).toBeInTheDocument();
      expect(screen.queryByText(/pour le prendre/)).not.toBeInTheDocument();
    });

    it('should still say who is shopping once nothing is left on the list', async () => {
      await renderPage([], { startedAt: '2026-12-22T09:00:00Z' });

      expect(screen.getByRole('heading', { name: 'Rien à prendre pour l’instant' })).toBeInTheDocument();
      expect(screen.getByText(/^En course depuis/)).toBeInTheDocument();
    });
  });

  describe('taking', () => {
    const taken = { ...MILK, ...takenBy(ALEX, new Date().toISOString()) };

    it('should move the taken item to the trolley and start the shopping', async () => {
      await renderPage([MILK, APPLES], {}, (next) =>
        next.on('PUT /api/list/items/milk/taken', change(2, taken, new Date().toISOString())),
      );

      await click(/^Lait\s*1,5 L$/);

      expect(body('PUT /api/list/items/milk/taken')).toEqual({ taken: true });
      expect(await screen.findByRole('heading', { name: 'Dans le caddie' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Remettre\s*Lait/ })).toBeInTheDocument();
      expect(screen.getByText('En course depuis 1 min')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Terminer les courses' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Pommes\s*1,2 kg$/ })).toHaveFocus();
    });

    it('should move the row before the server answers', async () => {
      await renderPage([MILK, APPLES], {}, (next) => void next.hold('PUT /api/list/items/milk/taken'));

      await click(/^Lait\s*1,5 L$/);

      expect(screen.getByRole('button', { name: /Remettre\s*Lait/ })).toBeEnabled();
      expect(screen.queryByRole('button', { name: /^Lait\s*1,5 L$/ })).not.toBeInTheDocument();
      expect(screen.queryByText(/Hors connexion/)).not.toBeInTheDocument();
    });

    it('should leave the focus where the member moved it meanwhile', async () => {
      let release!: () => void;
      await renderPage([MILK, APPLES], {}, (next) => {
        const held = next.hold('PUT /api/list/items/milk/taken');
        release = () => held(change(2, taken, new Date().toISOString()));
      });
      await click(/^Lait\s*1,5 L$/);
      const account = screen.getByRole('link', { name: 'Mon compte' });
      account.focus();

      release();

      await screen.findByRole('button', { name: /Remettre\s*Lait/ });
      expect(account).toHaveFocus();
    });

    it('should put an item back from the trolley', async () => {
      await renderPage([{ ...MILK, ...takenBy(SAM) }, APPLES], { startedAt: '2026-12-22T09:00:00Z' }, (next) =>
        next.on('PUT /api/list/items/milk/taken', change(2, MILK)),
      );

      expect(screen.getByRole('button', { name: /Remettre\s*Lait.*Pris par Sam/ })).toBeInTheDocument();
      expect(screen.getByText(/^Sam est en course depuis/)).toBeInTheDocument();
      await click(/Remettre\s*Lait/);

      expect(body('PUT /api/list/items/milk/taken')).toEqual({ taken: false });
      expect(await screen.findByRole('button', { name: /^Lait\s*1,5 L$/ })).toBeInTheDocument();
    });

    it('should keep a put back that waits for the network, and say so', async () => {
      await renderPage([{ ...MILK, ...takenBy(ALEX) }], { startedAt: '2026-12-22T09:00:00Z' }, (next) =>
        next.on('PUT /api/list/items/milk/taken', 'offline'),
      );

      expect(screen.getByText('Tout est dans le caddie.')).toBeInTheDocument();
      expect(screen.getByText(/^En course depuis/)).toBeInTheDocument();
      await click(/Remettre\s*Lait/);

      expect(await screen.findByText(PENDING, {}, AFTER_TROUBLE)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Lait\s*1,5 L$/ })).toBeInTheDocument();
    });

    it('should say that an item is gone', async () => {
      await renderPage([MILK], {}, (next) =>
        next.on('PUT /api/list/items/milk/taken', { status: 404, body: { code: 'item-not-found' } }),
      );
      harness.api().on(LIST, { body: shoppingList([], { revision: 2 }) });

      await click(/^Lait\s*1,5 L$/);

      expect(await screen.findByText('Cet article n’est plus sur la liste.')).toBeInTheDocument();
      await click('Fermer');
      expect(screen.queryByText('Cet article n’est plus sur la liste.')).not.toBeInTheDocument();
    });
  });

  describe('changing and removing', () => {
    it('should remove at once and offer to undo', async () => {
      await renderPage([APPLES, MILK], {}, (next) => {
        next.on('DELETE /api/list/items/milk', change(2));
        next.on(ADD, change(3, MILK));
      });

      await click('Retirer Lait');

      expect(await screen.findByText('Vous avez retiré Lait')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Lait\s*1,5 L$/ })).not.toBeInTheDocument();
      await click('Annuler');

      expect(await screen.findByRole('button', { name: /^Lait\s*1,5 L$/ })).toBeInTheDocument();
      expect(body(ADD)).toEqual({ articleId: 'a-milk', quantity: 150, mutationId: expect.any(String) });
      expect(screen.queryByText('Vous avez retiré Lait')).not.toBeInTheDocument();
    });

    it('should keep an undo that waits for the network', async () => {
      await renderPage([MILK], {}, (next) => {
        next.on('DELETE /api/list/items/milk', change(2));
        next.on('GET /api/articles', { body: [article('a-milk', 'Lait', { unit: 'volume' })] });
        next.on(ADD, 'offline');
      });
      await click('Retirer Lait');

      await click('Annuler');

      expect(await screen.findByText(PENDING, {}, AFTER_TROUBLE)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Lait\s*1,5 L$/ })).toBeInTheDocument();
    });

    it('should undo the removal of an article that the server does not know yet by its name', async () => {
      await renderPage([{ ...MILK, articleId: 'local:k1' }], {}, (next) => {
        next.on('DELETE /api/list/items/milk', change(2));
        next.on(ADD, change(3, MILK));
      });
      await click('Retirer Lait');

      await click('Annuler');

      expect(body(ADD)).toEqual({
        article: { name: 'Lait', aisle: 'fresh', unit: 'volume' },
        quantity: 150,
        mutationId: expect.any(String),
      });
    });

    it('should say that an undo was refused', async () => {
      await renderPage([MILK], {}, (next) => {
        next.on('DELETE /api/list/items/milk', change(2));
        next.on(ADD, { status: 400 });
      });
      await click('Retirer Lait');

      await click('Annuler');

      expect(await screen.findByText(REFUSED)).toBeInTheDocument();
      await click('Fermer');
      expect(screen.queryByText(REFUSED)).not.toBeInTheDocument();
    });

    it.each([
      [1, 'Hors connexion, 1 envoi en attente'],
      [2, 'Hors connexion, 2 envois en attente'],
    ])('should keep %i removals that wait for the network, and count them', async (count, text) => {
      await renderPage([MILK, APPLES], {}, (next) => next.on('DELETE /api/list/items/milk', 'offline'));

      await click('Retirer Lait');
      if (count === 2) {
        await click('Retirer Pommes');
      }

      expect(await screen.findByText(text, {}, AFTER_TROUBLE)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Lait\s*1,5 L$/ })).not.toBeInTheDocument();
    });

    it('should change the quantity in a sheet', async () => {
      await renderPage([YOGHURT], {}, (next) =>
        next.on('PATCH /api/list/items/yoghurt', change(2, { ...YOGHURT, quantity: 7 })),
      );

      await click('Modifier Yaourts');
      const sheet = screen.getByRole('dialog', { name: 'Yaourts' });
      expect(within(sheet).getByText('Ajouté par Sam')).toBeInTheDocument();
      expect(within(sheet).getByRole('radiogroup', { name: 'Quantités courantes' })).toHaveTextContent('×1 ×2 ×6 ×12');
      await userEvent.click(within(sheet).getByRole('button', { name: 'Moins' }));
      await click('Enregistrer ×7');

      expect(body('PATCH /api/list/items/yoghurt')).toEqual({ quantity: 7 });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(await screen.findByRole('button', { name: /Yaourts\s*Ajouté par Sam\s*×7/ })).toBeInTheDocument();
    });

    it('should raise the maximum to a quantity above it', async () => {
      await renderPage([{ ...MILK, unit: 'piece', quantity: 140 }]);

      await click('Modifier Lait');
      const sheet = screen.getByRole('dialog', { name: 'Lait' });
      expect(within(sheet).getByText('Ajouté par vous')).toBeInTheDocument();
      await userEvent.click(within(sheet).getByRole('button', { name: 'Moins' }));
      await userEvent.click(within(sheet).getByRole('button', { name: 'Plus' }));

      expect(within(sheet).getByRole('button', { name: 'Enregistrer ×140' })).toBeInTheDocument();
    });

    it('should pick a usual quantity in the sheet', async () => {
      await renderPage([MILK]);
      await click('Modifier Lait');

      await userEvent.click(screen.getByRole('radio', { name: '50 cl' }));

      expect(screen.getByRole('button', { name: 'Enregistrer 50 cl' })).toBeInTheDocument();
    });

    it('should remove from the sheet', async () => {
      await renderPage([MILK], {}, (next) => next.on('DELETE /api/list/items/milk', change(2)));
      await click('Modifier Lait');

      await click('Retirer de la liste');

      expect(await screen.findByText('Vous avez retiré Lait')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('should close the sheet at once without network', async () => {
      await renderPage([MILK], {}, (next) => next.on('PATCH /api/list/items/milk', 'offline'));
      await click('Modifier Lait');
      await userEvent.click(screen.getByRole('radio', { name: '1 L' }));

      await click(/^Enregistrer/);

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(await screen.findByRole('button', { name: /^Lait\s*1 L$/ })).toBeInTheDocument();
      expect(await screen.findByText(PENDING, {}, AFTER_TROUBLE)).toBeInTheDocument();
    });

    it('should close the sheet of an item removed by someone else', async () => {
      await renderPage([MILK], {}, (next) =>
        next.on('PATCH /api/list/items/milk', { status: 404, body: { code: 'item-not-found' } }),
      );
      await click('Modifier Lait');
      harness.api().on(LIST, { body: shoppingList([], { revision: 2 }) });

      await userEvent.click(screen.getByRole('radio', { name: '1 L' }));
      await click(/^Enregistrer/);

      expect(await screen.findByText('Cet article n’est plus sur la liste.')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('should say that the list did not come and read it again on demand', async () => {
    const api = listApi([MILK]);
    api.on(LIST, 'offline', { body: shoppingList([MILK]) });
    await render(ListPage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french } })],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        provideTranslocoScope('list'),
        ListFeedbackStore,
        { provide: SessionStore, useValue: sessionStub() },
      ],
    });

    await click('Réessayer');

    expect(await screen.findByRole('button', { name: /^Lait\s*1,5 L$/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
