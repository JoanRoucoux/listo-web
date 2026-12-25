import { SpyLocation } from '@angular/common/testing';

import { fireEvent, screen } from '@testing-library/angular';
import { vi } from 'vitest';

import {
  ARTICLES,
  CREAM,
  UNREACHABLE,
  click,
  renderPage,
  reset,
  restore,
  rows,
  shown,
} from './list-articles-page-harness';

describe('ListArticlesPage', () => {
  beforeEach(reset);

  afterEach(restore);

  it('should lead back to the list under its title', async () => {
    await shown();

    expect(screen.getByRole('heading', { level: 1, name: 'Vos articles' })).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Retour à la liste' })).toHaveAttribute('href', '/');
    expect(screen.getByText(/Ceux que Listo vous propose/)).toBeInTheDocument();
  });

  it('should lead back to the add page when it was opened from there', async () => {
    vi.spyOn(SpyLocation.prototype, 'getState').mockReturnValue({ fromAdd: true });
    await shown();

    expect(screen.getByRole('link', { name: 'Retour à l’ajout' })).toHaveAttribute('href', '/add');
  });

  it('should group the articles by aisle in the order of the store, alphabetical in French', async () => {
    await shown();

    await vi.waitFor(() =>
      expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent?.trim())).toEqual([
        'Frais',
        'Fruits et légumes',
        'Boulangerie',
      ]),
    );
    expect(rows()).toEqual(['Beurre doux', 'Crème entière', 'Épinards', 'Farine', 'Œufs', 'Bananes', 'Pain']);
  });

  it('should search without case or accents, and say when nothing has that name', async () => {
    await shown();
    const field = screen.getByRole('textbox', { name: 'Chercher un article' });

    fireEvent.input(field, { target: { value: 'CREME' } });
    await vi.waitFor(() => expect(rows()).toEqual(['Crème entière']));

    fireEvent.input(field, { target: { value: 'oeu' } });
    await vi.waitFor(() => expect(rows()).toEqual(['Œufs']));

    fireEvent.input(field, { target: { value: 'kiwi' } });
    expect(await screen.findByText('Aucun article à ce nom.')).toBeInTheDocument();
    expect(screen.getByText(/Il rejoindra vos articles/)).toBeInTheDocument();
  });

  it('should say that the articles are coming', async () => {
    await renderPage((next) => next.hold(ARTICLES));

    expect(screen.getByRole('status')).toHaveTextContent('Chargement de vos articles…');
  });

  it('should say when there is no article at all, without a search field', async () => {
    await renderPage((next) => next.on(ARTICLES, { body: [] }));

    expect(await screen.findByText('Aucun article pour l’instant.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByText('Aucun article à ce nom.')).not.toBeInTheDocument();
  });

  it('should offer to read the articles again, and take the focus to the title', async () => {
    await renderPage((next) => next.on(ARTICLES, 'offline', { body: [CREAM] }));
    expect(await screen.findByRole('alert')).toHaveTextContent(UNREACHABLE);

    await click('Réessayer');

    expect(await screen.findByRole('button', { name: 'Crème entière' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });
});
