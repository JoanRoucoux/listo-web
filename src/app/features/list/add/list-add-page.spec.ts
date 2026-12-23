import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { ALEX, article, listApi, listItem, sessionStub, takenBy } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import { ListFeedbackStore } from '../feedback/list-feedback-store';
import { ListAddPage } from './list-add-page';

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

describe('ListAddPage', () => {
  let api: FakeApi;

  const renderPage = async (items: object[] = [], setup?: (next: FakeApi) => void): Promise<void> => {
    api = listApi(items);
    api.on(ARTICLES, { body: [CREAM, THICK, CRESS] });
    setup?.(api);
    await render(ListAddPage, {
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

  const field = (): HTMLElement => screen.getByRole('textbox', { name: 'Ajouter un article' });
  const type = async (text: string): Promise<void> => userEvent.type(field(), text);
  const click = async (name: string | RegExp): Promise<void> =>
    userEvent.click(await screen.findByRole('button', { name }));
  const added = (revision: number, item: object): { body: object } => ({ body: { listId: 'l1', revision, item } });
  const sent = (): { mutationId: string }[] =>
    api.calls.filter(({ route }) => route === ADD).map(({ body }) => body as { mutationId: string });

  afterEach(() => vi.unstubAllGlobals());

  describe('the usual articles', () => {
    const USUAL = 'GET /api/articles/usual?storeId=s1';
    const ARTICLE_ROW = /^Cresson/;
    const usual = (next: FakeApi): void => {
      next.on(USUAL, { body: [CRESS, CREAM] });
      next.on(ADD, added(2, listItem('i2', { articleId: 'cress', name: 'Cresson', unit: 'pack', quantity: 1 })));
    };

    it('should offer those that are not on the list, with their usual quantity', async () => {
      await renderPage([ON_LIST], usual);

      expect(await screen.findByRole('heading', { name: 'Vos habituels' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: ARTICLE_ROW })).toHaveTextContent('1 botte');
      expect(screen.queryByRole('button', { name: /^Crème entière/ })).not.toBeInTheDocument();
      expect(screen.queryByText(/Écrivez le début/)).not.toBeInTheDocument();
    });

    it('should add one on a single touch, keep its row in place and never add it twice', async () => {
      await renderPage([ON_LIST], usual);
      const row = await screen.findByRole('button', { name: ARTICLE_ROW });

      await userEvent.click(row);
      await userEvent.click(row);
      await userEvent.click(row);

      expect(row).toBeInTheDocument();
      expect(row).toHaveAttribute('aria-pressed', 'true');
      expect(sent()).toEqual([{ articleId: 'cress', quantity: 1, mutationId: expect.any(String) }]);
      expect(screen.getByTestId('addition-announcer')).toHaveTextContent('Cresson. Ajouté 1 botte');
      expect(field()).not.toHaveValue('Cresson');
    });

    it('should not offer an article removed from the catalogue since', async () => {
      await renderPage([], (next) => next.on(USUAL, { body: [article('gone', 'Ancien'), CRESS] }));

      await screen.findByRole('button', { name: ARTICLE_ROW });
      expect(screen.queryByRole('button', { name: /^Ancien/ })).not.toBeInTheDocument();
    });

    it('should stay as before when there is none yet', async () => {
      await renderPage([], (next) => next.on(USUAL, { body: [] }));
      await vi.waitFor(() => expect(api.routes()).toContain(USUAL));

      expect(screen.getByText(/Écrivez le début/)).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Vos habituels' })).not.toBeInTheDocument();
    });
  });

  it('should offer the recipes while the field is empty', async () => {
    await renderPage();

    expect(screen.getByRole('link', { name: 'Recette' })).toHaveAttribute('href', '/recipes');

    await type('cr');

    expect(screen.queryByRole('link', { name: 'Recette' })).not.toBeInTheDocument();
  });

  it('should start in an empty field and lead back to the list', async () => {
    await renderPage();

    expect(field()).toHaveFocus();
    expect(screen.getByText(/Écrivez le début d’un nom, par exemple « lai »./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Fermer' })).toHaveAttribute('href', '/');
  });

  it('should name the screen without taking the focus from the field', async () => {
    await renderPage();

    const heading = screen.getByRole('heading', { level: 1, name: 'Ajouter un article' });
    expect(heading).toHaveClass('sr-only');
    expect(field()).toHaveFocus();
    await type('crè');
    expect(heading).toBeInTheDocument();
  });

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
      expect.stringMatching(/^Crème entière.*Frais.*· 40 cl déjà sur la liste/),
      expect.stringMatching(/^Crème fraîche.*Frais/),
      expect.stringMatching(/^Cresson.*Fruits et légumes/),
    ]);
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

  it('should add the usual quantity in two taps', async () => {
    await renderPage([], (next) => next.on(ADD, added(2, listItem('i2', { articleId: 'thick' }))));
    await type('crè');

    await click('Ajouter Crème fraîche');
    expect(
      screen.getByText('Comme d’habitude : 20 cl', { normalizer: (text) => text.replace(/\u202f/, ' ') }),
    ).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Quantités courantes' })).toHaveTextContent('20 cl 50 cl 1 L 1,5 L');
    await click('Ajouter 20 cl');

    expect(sent()).toEqual([{ articleId: 'thick', quantity: 20, mutationId: expect.any(String) }]);
    expect(await screen.findByText('Ajouté 20 cl')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajouter Crème fraîche' })).not.toBeInTheDocument();
    expect(field()).toHaveFocus();
  });

  it('should total with what is on the list and offer to edit it', async () => {
    await renderPage([ON_LIST], (next) =>
      next.on('DELETE /api/list/items/i1', { body: { listId: 'l1', revision: 2 } }),
    );
    await type('crè');

    await click('Ajouter Crème entière');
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
    await click('Ajouter Crème entière');
    await click('Modifier ou retirer de la liste');

    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fermer' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should not add to the quantity of an item already taken', async () => {
    await renderPage([{ ...ON_LIST, ...takenBy(ALEX) }]);
    await type('crè');

    await click('Ajouter Crème entière');

    expect(screen.getByRole('button', { name: 'Ajouter 40 cl' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifier ou retirer de la liste' })).not.toBeInTheDocument();
    expect(screen.queryByText(/déjà sur la liste/)).not.toBeInTheDocument();
  });

  it('should close the panel on a second tap and when the text changes', async () => {
    await renderPage();
    await type('crè');

    await click(/^Crème entière/);
    expect(screen.getByRole('button', { name: /^Crème entière/ })).toHaveAttribute('aria-expanded', 'true');
    await click(/^Crème entière/);
    expect(screen.queryByRole('button', { name: 'Ajouter 40 cl' })).not.toBeInTheDocument();
    await click('Ajouter Crème entière');
    await type('m');

    expect(screen.queryByRole('button', { name: 'Ajouter 40 cl' })).not.toBeInTheDocument();
  });

  it('should confirm at once and keep an addition that waits for the network', async () => {
    await renderPage([], (next) => next.on(ADD, 'offline'));
    await type('crè');
    await click('Ajouter Crème entière');

    await click('Ajouter 40 cl');

    expect(screen.getByText('Ajouté 40 cl')).toBeInTheDocument();
    expect(field()).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(sent()).toHaveLength(1);
  });

  it('should say that an addition was refused', async () => {
    await renderPage([], (next) => next.on(ADD, { status: 400 }));
    await type('crè');
    await click('Ajouter Crème entière');

    await click('Ajouter 40 cl');

    expect(await screen.findByText('Un changement n’a pas pu être enregistré.')).toBeInTheDocument();
  });

  it('should take a second addition while the first waits', async () => {
    await renderPage([], (next) => void next.hold(ADD));
    await type('crè');
    await click('Ajouter Crème entière');
    await click('Ajouter 40 cl');

    await click('Ajouter Crème fraîche');

    expect(screen.getByRole('button', { name: 'Ajouter 20 cl' })).toBeEnabled();
  });

  it('should read the catalogue again when the article is gone', async () => {
    await renderPage([], (next) => next.on(ADD, { status: 404, body: { code: 'article-not-found' } }));
    await type('crè');
    await click('Ajouter Crème entière');
    const before = api.routes().filter((route) => route === ARTICLES).length;

    await click('Ajouter 40 cl');

    await vi.waitFor(() => expect(api.routes().filter((route) => route === ARTICLES).length).toBe(before + 1));
  });

  it('should wait for the list and the store before telling anything about them', async () => {
    await renderPage([], (next) => {
      next.hold('GET /api/list?storeId=s1');
      next.hold('GET /api/stores');
    });

    await type('crè');
    expect(await screen.findByRole('button', { name: 'Ajouter Crème entière' })).toBeInTheDocument();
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
