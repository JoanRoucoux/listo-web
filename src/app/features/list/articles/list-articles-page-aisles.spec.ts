import { TestBed } from '@angular/core/testing';

import { fireEvent, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import type { FakeApi } from '@shared/testing/fake-api';
import { SAM, listItem, shoppingList, takenBy } from '@shared/testing/list-fixtures';

import {
  CREAM,
  click,
  edited,
  line,
  open,
  plus,
  renderPage,
  reset,
  restore,
  round,
  rows,
  shown,
} from './list-articles-page-harness';
import { OPEN_AISLES_KEY } from './list-articles-store';

const LIST = 'GET /api/list?storeId=s1';
const EDIT = 'PATCH /api/articles/cream';
const REMOVE = 'DELETE /api/articles/cream';
const FRESH = ['Beurre doux', 'Crème entière', 'Épinards', 'Farine', 'Œufs'];

describe('ListArticlesPage aisles and sliding rows', () => {
  let api: FakeApi;

  const rendered = async (setup?: (next: FakeApi) => void): ReturnType<typeof shown> => {
    const next = await shown(setup);
    api = next.api;
    return next;
  };
  const band = (name: string): HTMLElement => screen.getByRole('region', { name });
  const folder = (name: string): HTMLElement => within(band(name)).getByRole('button', { name: new RegExp(name) });
  const slide = (action: string, name: string): boolean =>
    fireEvent.click(screen.getByRole('button', { name: `${action} ${name}` }));
  const kept = (): unknown => JSON.parse(localStorage.getItem(OPEN_AISLES_KEY)!);

  beforeEach(() => {
    reset();
    localStorage.clear();
  });

  afterEach(restore);

  it('should open the first aisle shown alone, and render no row of the others', async () => {
    await rendered();

    await vi.waitFor(() => expect(folder('Frais')).toHaveAttribute('aria-expanded', 'true'));
    expect(folder('Fruits et légumes')).toHaveAttribute('aria-expanded', 'false');
    expect(rows()).toEqual(FRESH);
    expect(kept()).toBeNull();
  });

  it('should open one aisle without closing another, keep the rows of a closed one, and remember', async () => {
    await rendered();
    await vi.waitFor(() => expect(folder('Frais')).toHaveAttribute('aria-expanded', 'true'));

    await userEvent.click(folder('Boulangerie'));

    expect(folder('Frais')).toHaveAttribute('aria-expanded', 'true');
    expect(rows()).toContain('Pain');
    expect(kept()).toEqual(['fresh', 'bakery']);

    await userEvent.click(folder('Frais'));

    expect(folder('Frais')).toHaveAttribute('aria-expanded', 'false');
    expect(rows()).toContain('Beurre doux');
    expect(kept()).toEqual(['bakery']);
  });

  it('should open what was left open', async () => {
    localStorage.setItem(OPEN_AISLES_KEY, JSON.stringify(['bakery', 'nowhere']));

    await renderPage();

    await vi.waitFor(() => expect(rows()).toEqual(['Pain']));
  });

  it.each(['{', '"fresh"'])('should ignore a kept value it cannot read: %s', async (value) => {
    localStorage.setItem(OPEN_AISLES_KEY, value);

    await rendered();

    await vi.waitFor(() => expect(rows()).toEqual(FRESH));
  });

  it('should fold all the same when the device keeps nothing', async () => {
    await rendered();
    await vi.waitFor(() => expect(folder('Frais')).toHaveAttribute('aria-expanded', 'true'));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });

    await userEvent.click(folder('Frais'));

    expect(folder('Frais')).toHaveAttribute('aria-expanded', 'false');
  });

  it('should count what is still to take in each aisle', async () => {
    await rendered((next) =>
      next.on(LIST, {
        body: shoppingList([
          listItem('i1', { articleId: 'cream', name: 'Crème entière' }),
          listItem('i2', { articleId: 'butter', name: 'Beurre doux' }),
          listItem('i3', { articleId: 'bread', name: 'Pain', aisle: 'bakery', ...takenBy(SAM) }),
        ]),
      }),
    );

    await vi.waitFor(() => expect(folder('Frais')).toHaveTextContent('2'));
    expect(folder('Boulangerie')).not.toHaveTextContent(/\d/);
  });

  it('should open the form of the article from its slide, and take nothing', async () => {
    await rendered();
    await screen.findByRole('button', { name: 'Modifier Beurre doux' });

    slide('Modifier', 'Beurre doux');

    expect(await screen.findByRole('textbox', { name: 'Nom' })).toHaveValue('Beurre doux');
    expect(plus('Beurre doux')).toBeInTheDocument();
  });

  it('should ask from the slide, and close on cancel', async () => {
    await rendered();
    await screen.findByRole('button', { name: 'Supprimer Crème entière' });

    slide('Supprimer', 'Crème entière');
    expect(await screen.findByRole('dialog', { name: 'Supprimer Crème entière\u202f?' })).toBeInTheDocument();
    await click('Annuler');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await vi.waitFor(() => expect(line('Crème entière')).toHaveFocus());
  });

  it('should skip the folded rows when the focus looks for a neighbour', async () => {
    await rendered();
    api.on(REMOVE, { status: 204 });
    await userEvent.click(folder('Boulangerie'));
    await userEvent.click(folder('Boulangerie'));

    slide('Supprimer', 'Crème entière');
    await click('Supprimer');

    await vi.waitFor(() => expect(line('Épinards')).toHaveFocus());
  });

  it('should open the aisle an article was moved to', async () => {
    await rendered();
    await vi.waitFor(() => expect(rows()).toEqual(FRESH));
    api.on(EDIT, edited({ aisle: 'bakery' }));

    await open('Crème entière');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Rayon' }), 'bakery');
    await click('Enregistrer');

    await vi.waitFor(() => expect(folder('Boulangerie')).toHaveAttribute('aria-expanded', 'true'));
    expect(kept()).toEqual(['fresh', 'bakery']);
    await vi.waitFor(() => expect(line('Crème entière')).toHaveFocus());
  });

  it('should forget the quantity planned in another unit', async () => {
    await rendered();
    await vi.waitFor(() => expect(rows()).toEqual(FRESH));
    await open('Crème entière');
    await click('Plus');
    await click('Enregistrer');
    expect(screen.getByText('50 cl')).toBeInTheDocument();
    api.on(EDIT, edited({ unit: 'weight', usualQuantity: 250 }));
    await open('Crème entière');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Se compte' }), 'weight');
    await click('Enregistrer');

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    TestBed.tick();

    expect(screen.getByRole('button', { name: round('Crème entière') })).toBeInTheDocument();
    expect(screen.queryByText('50 cl')).not.toBeInTheDocument();
  });

  it('should slide the rows of the usual articles and of the search too', async () => {
    await rendered((next) => next.on('GET /api/articles/usual?storeId=s1', { body: [CREAM] }));
    const usual = await screen.findByRole('region', { name: 'Vos habituels' });

    fireEvent.click(within(usual).getByRole('button', { name: 'Modifier Crème entière' }));
    expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveValue('Crème entière');
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fermer' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Ajouter ou chercher un article' }), 'beu');
    slide('Supprimer', 'Beurre doux');

    expect(await screen.findByRole('dialog', { name: 'Supprimer Beurre doux\u202f?' })).toBeInTheDocument();
  });
});
