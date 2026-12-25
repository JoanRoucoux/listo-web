import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { ALEX, article, listApi, listItem, sessionStub, takenBy } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import { ListFeedbackStore } from '../feedback/list-feedback-store';
import { ListArticlesPage } from './list-articles-page';
import { tags } from './list-articles-page-harness';

const ADD = 'POST /api/list/items?storeId=s1';
const ARTICLES = 'GET /api/articles';
const UNREACHABLE = 'Listo ne répond pas. Réessayez dans un instant.';
const CREAM = article('cream', 'Crème entière', { unit: 'volume', usualQuantity: 40, uses: 31 });
const THICK = article('thick', 'Crème fraîche', { unit: 'volume', usualQuantity: 20, uses: 18 });
const CRESS = article('cress', 'Cresson', {
  aisle: 'fruits-vegetables',
  unit: 'pack',
  packWord: 'botte',
  uses: 2,
});
const ON_LIST = listItem('i1', {
  articleId: 'cream',
  name: 'Crème entière',
  unit: 'volume',
  quantity: 40,
});

describe('ListArticlesPage adding to the list', () => {
  let api: FakeApi;

  const renderPage = async (items: object[] = [], setup?: (next: FakeApi) => void): Promise<void> => {
    api = listApi(items);
    api.on(ARTICLES, { body: [CREAM, THICK, CRESS] });
    setup?.(api);
    await render(ListArticlesPage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french } })],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        provideTranslocoScope('list'),
        ListFeedbackStore,
        { provide: SessionStore, useValue: sessionStub() },
      ],
    });
    TestBed.tick();
  };

  const field = (): HTMLElement => screen.getByRole('textbox', { name: 'Ajouter ou chercher un article' });
  const type = async (text: string): Promise<void> => userEvent.type(field(), text);
  const click = async (name: string | RegExp): Promise<void> =>
    userEvent.click(await screen.findByRole('button', { name }));
  const added = (revision: number, item: object): { body: object } => ({ body: { listId: 'l1', revision, item } });
  const sent = (): { mutationId: string }[] =>
    api.calls.filter(({ route }) => route === ADD).map(({ body }) => body as { mutationId: string });

  afterEach(() => vi.unstubAllGlobals());

  it('should leave the only heading to a new article and to its confirmation', async () => {
    await renderPage();

    await type('houmous');
    await click(/Nouvel article/);
    expect(screen.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent)).toEqual(['Houmous']);
    await click('Frais');
    await click('Ajouter à la liste');

    expect(screen.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent?.trim())).toEqual([
      'Ajouté au rayon Frais, et rangé là pour les prochaines fois.',
    ]);
  });

  it('should suggest, highlight and tell what is already on the list', async () => {
    await renderPage([ON_LIST]);

    await type('crè');

    const names = await screen.findAllByRole('button', { expanded: false });
    expect(names.map((name) => name.textContent)).toEqual([
      expect.stringMatching(/^Crème entière.*Frais.*40 cl/),
      expect.stringMatching(/^Crème fraîche.*Frais/),
      expect.stringMatching(/^Cresson.*Fruits et légumes/),
    ]);
    expect(tags()).toEqual(['40 cl sur la liste']);
    expect(screen.queryByRole('button', { name: 'Ajouter Crème entière' })).not.toBeInTheDocument();
    expect(within(names[0]!).getByText('Crè')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nouvel article «\sCrè\s»/ })).toHaveTextContent(
      'Pas encore dans votre catalogue',
    );
    expect(screen.getByText(/Les articles que vous achetez souvent remontent en premier/)).toBeInTheDocument();
  });

  it('should not offer to create a name that exists', async () => {
    await renderPage();

    await type('creme entiere');

    await screen.findByRole('button', { name: 'Ajouter Crème entière' });
    expect(screen.queryByRole('button', { name: /Nouvel article/ })).not.toBeInTheDocument();
  });

  it('should add the usual quantity in one tap', async () => {
    await renderPage([], (next) =>
      next.on(ADD, added(2, listItem('i2', { articleId: 'thick', unit: 'volume', quantity: 20 }))),
    );
    await type('crè');

    await click('Ajouter Crème fraîche');

    expect(sent()).toEqual([{ articleId: 'thick', quantity: 20, mutationId: expect.any(String) }]);
    expect(tags()).toEqual(['20 cl sur la liste']);
    expect(document.querySelector('[data-row] ui-tag')).toHaveClass('slap');
    expect(screen.queryByRole('button', { name: 'Ajouter Crème fraîche' })).not.toBeInTheDocument();
    expect(field()).toHaveFocus();
  });

  it('should choose another quantity behind the name', async () => {
    await renderPage([], (next) => next.on(ADD, added(2, listItem('i2', { articleId: 'thick' }))));
    await type('crè');

    await click(/^Crème fraîche/);
    expect(
      screen.getByText('Comme d’habitude : 20 cl', { normalizer: (text) => text.replace(/\u202f/, ' ') }),
    ).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Quantités courantes' })).toHaveTextContent('20 cl 50 cl 1 L 1,5 L');
    await userEvent.click(screen.getByRole('radio', { name: '50 cl' }));
    await click('Ajouter 50 cl');

    expect(sent()).toEqual([{ articleId: 'thick', quantity: 50, mutationId: expect.any(String) }]);
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(field()).toHaveFocus();
  });

  it('should total with what is on the list and offer to edit it', async () => {
    await renderPage([ON_LIST], (next) =>
      next.on('DELETE /api/list/items/i1', { body: { listId: 'l1', revision: 2 } }),
    );
    await type('crè');

    await click(/^Crème entière/);
    expect(screen.getByText('Déjà 40 cl sur la liste')).toBeInTheDocument();
    await click('Plus');
    expect(screen.getByRole('button', { name: 'Ajouter, total 90 cl' })).toBeInTheDocument();
    await click('Modifier ou retirer de la liste');
    await click('Retirer de la liste');

    expect(await screen.findByText('Vous avez retiré Crème entière')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Fermer' }));
  });

  it('should close the sheet without a change', async () => {
    await renderPage([ON_LIST]);
    await type('crè');
    await click(/^Crème entière/);
    await click('Modifier ou retirer de la liste');

    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fermer' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should not add to the quantity of an item already taken', async () => {
    await renderPage([{ ...ON_LIST, ...takenBy(ALEX) }]);
    await type('crè');

    await click(/^Crème entière/);

    expect(screen.getByRole('button', { name: 'Ajouter 40 cl' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifier ou retirer de la liste' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter Crème entière' })).toBeInTheDocument();
  });

  it('should close the panel on a second tap and when the text changes', async () => {
    await renderPage();
    await type('crè');

    await click(/^Crème entière/);
    expect(screen.getByRole('button', { name: /^Crème entière/ })).toHaveAttribute('aria-expanded', 'true');
    await click(/^Crème entière/);
    expect(screen.queryByRole('button', { name: 'Ajouter 40 cl' })).not.toBeInTheDocument();
    await click(/^Crème entière/);
    await type('m');

    expect(screen.queryByRole('button', { name: 'Ajouter 40 cl' })).not.toBeInTheDocument();
  });

  it('should confirm at once and keep an addition that waits for the network', async () => {
    await renderPage([], (next) => next.on(ADD, 'offline'));
    await type('crè');

    await click('Ajouter Crème entière');

    expect(tags()).toEqual(['40 cl sur la liste']);
    expect(field()).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(sent()).toHaveLength(1);
  });

  it('should say that an addition was refused', async () => {
    await renderPage([], (next) => next.on(ADD, { status: 400 }));
    await type('crè');

    await click('Ajouter Crème entière');

    expect(await screen.findByText('Un changement n’a pas pu être enregistré.')).toBeInTheDocument();
  });

  it('should take a second addition while the first waits', async () => {
    await renderPage([], (next) => void next.hold(ADD));
    await type('crè');
    await click('Ajouter Crème entière');

    await click('Ajouter Crème fraîche');

    expect(screen.getAllByText('sur la liste')).toHaveLength(2);
  });

  it('should read the catalogue again when the article is gone', async () => {
    await renderPage([], (next) => next.on(ADD, { status: 404, body: { code: 'article-not-found' } }));
    await type('crè');
    const before = api.routes().filter((route) => route === ARTICLES).length;

    await click('Ajouter Crème entière');

    await vi.waitFor(() => expect(api.routes().filter((route) => route === ARTICLES).length).toBe(before + 1));
  });

  it('should wait for the list and the store before telling anything about them', async () => {
    await renderPage([], (next) => {
      next.hold('GET /api/list?storeId=s1');
      next.hold('GET /api/stores');
    });

    await type('crè');
    await click('Ajouter Crème entière');
    expect(
      screen.getByText('Comme d’habitude : 40 cl', { normalizer: (text) => text.replace(/\u202f/, ' ') }),
    ).toBeInTheDocument();
    screen.getByRole('button', { name: 'Ajouter 40 cl' }).click();
    screen.getByRole('button', { name: 'Ajouter 40 cl' }).click();
    TestBed.tick();
    expect(tags()).toEqual(['40 cl sur la liste']);
    await click(/^Crème entière/);
    await click('Ajouter, total 80 cl');
    expect(tags()).toEqual(['80 cl sur la liste']);
    await click(/Nouvel article/);

    expect(screen.getByRole('button', { name: 'Fruits et légumes' })).toBeInTheDocument();
  });

  describe('a new article', () => {
    const start = async (setup?: (next: FakeApi) => void): Promise<void> => {
      await renderPage([], setup);
      await type('  crémant d’Alsace');
      await click(/Nouvel article «\sCrémant d’Alsace\s»/);
    };

    it('should ask its aisle and its way of counting', async () => {
      await start();

      expect(screen.getByRole('heading', { level: 1, name: 'Crémant d’Alsace' })).toHaveFocus();
      expect(screen.getByRole('heading', { name: /Dans quel rayon/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Ajouter à la liste' })).toBeDisabled();
      expect(screen.getByRole('radiogroup', { name: 'Unité de comptage' })).toHaveTextContent(
        'À la pièce Au poids Au volume Au paquet',
      );
      await userEvent.click(screen.getByRole('radio', { name: 'Au poids' }));
      expect(screen.getByRole('radiogroup', { name: 'Quantités courantes' })).toHaveTextContent(
        '100 g 250 g 500 g 1 kg',
      );
      await click('Retour aux suggestions');
      expect(await screen.findByRole('button', { name: /Nouvel article/ })).toBeInTheDocument();
    });

    it('should add it, confirm, and start over', async () => {
      await start((next) => next.on(ADD, added(2, listItem('i3', { name: 'Crémant d’Alsace' }))));

      await click('Boissons');
      expect(screen.getByRole('button', { name: 'Boissons' })).toHaveAttribute('aria-pressed', 'true');
      await userEvent.click(screen.getByRole('radio', { name: 'Au paquet' }));
      await click('Plus');
      await click('Ajouter à la liste');

      expect(sent()).toEqual([
        {
          article: { name: 'Crémant d’Alsace', aisle: 'drinks', unit: 'pack' },
          quantity: 2,
          mutationId: expect.any(String),
        },
      ]);
      expect(await screen.findByText('Crémant d’Alsace 2 paquets')).toBeInTheDocument();
      expect(screen.getByText('Ajouté au rayon Boissons, et rangé là pour les prochaines fois.')).toBeInTheDocument();
      await click('Ajouter un autre article');
      expect(field()).toHaveValue('');
      expect(field()).toHaveFocus();
    });

    it('should add it once on a double touch', async () => {
      await start((next) => void next.hold(ADD));
      await click('Boissons');
      const confirm = screen.getByRole('button', { name: 'Ajouter à la liste' });

      confirm.click();
      confirm.click();

      expect(await screen.findByText('Crémant d’Alsace ×1')).toBeInTheDocument();
      expect(sent()).toHaveLength(1);
      expect(
        TestBed.inject(ShoppingListStore)
          .list()
          ?.items.map(({ quantity }) => quantity),
      ).toEqual([1]);
    });

    it('should confirm before the server answers', async () => {
      await start((next) => void next.hold(ADD));
      await click('Boissons');

      await click('Ajouter à la liste');

      expect(screen.getByRole('heading', { level: 1, name: /^Ajouté au rayon Boissons/ })).toBeInTheDocument();
    });

    it('should add the existing article when the name is taken', async () => {
      await start((next) =>
        next.on(ADD, { status: 422, body: { code: 'article-exists' } }, added(2, listItem('i3', { articleId: 'c' }))),
      );
      api.on(ARTICLES, { body: [article('c', 'Crémant d’Alsace')] });
      await click('Boissons');

      await click('Ajouter à la liste');

      await vi.waitFor(() => expect(sent()).toHaveLength(2));
      expect(sent()[1]).toEqual({ articleId: 'c', quantity: 1, mutationId: sent()[0]!.mutationId });
    });
  });

  it('should say that the catalogue did not come and read it again on demand', async () => {
    await renderPage([], (next) => next.on(ARTICLES, 'offline', { body: [CREAM] }));
    await type('crè');

    expect(await screen.findByRole('alert')).toHaveTextContent(UNREACHABLE);
    expect(screen.queryByRole('button', { name: /Nouvel article/ })).not.toBeInTheDocument();
    await click('Réessayer');

    expect(await screen.findByRole('button', { name: 'Ajouter Crème entière' })).toBeInTheDocument();
  });
});
