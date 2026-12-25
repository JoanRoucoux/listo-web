import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { fireEvent, render, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { article, listApi, sessionStub } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import { ListFeedbackStore } from '../feedback/list-feedback-store';
import { ListArticlesPage } from './list-articles-page';

const EDIT = 'PATCH /api/articles/cream';
const CORRECT = 'Corriger le nom ou le rayon';
const REMOVED = 'Crème entière ne sera plus proposé';
const CREAM = article('cream', 'Crème entière', { unit: 'volume', usualQuantity: 40, uses: 31 });

describe('ListArticlesPage correcting a suggestion', () => {
  let api: FakeApi;

  const renderPage = async (): Promise<void> => {
    api = listApi([]);
    api.on('GET /api/articles', { body: [CREAM] });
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
  const click = async (name: string | RegExp): Promise<void> =>
    userEvent.click(await screen.findByRole('button', { name }));
  const openCream = async (): Promise<void> => {
    await userEvent.type(field(), 'crè');
    await click(/^Crème entière/);
  };
  const rename = (value: string): boolean =>
    fireEvent.input(screen.getByRole('textbox', { name: 'Nom de l’article' }), { target: { value } });

  afterEach(() => vi.unstubAllGlobals());

  it('should correct a suggested article in place, and show it corrected', async () => {
    await renderPage();
    api.on(EDIT, { body: { ...CREAM, name: 'Crème liquide' } });
    await openCream();

    await click(CORRECT);
    rename('Crème liquide');
    await click('Enregistrer');

    expect(await screen.findByRole('button', { name: 'Ajouter Crème liquide' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('article-announcer')).toHaveTextContent('Crème liquide est enregistré');
    await vi.waitFor(() => expect(screen.getByRole('button', { name: CORRECT })).toHaveFocus());
  });

  it('should search for the new name when the corrected article no longer matches', async () => {
    await renderPage();
    api.on(EDIT, { body: { ...CREAM, name: 'Mascarpone' } });
    await openCream();

    await click(CORRECT);
    rename('Mascarpone');
    await click('Enregistrer');

    await vi.waitFor(() => expect(field()).toHaveValue('Mascarpone'));
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^Mascarpone/ })).toHaveFocus());
  });

  it('should go back to the field once the article is removed, and say it', async () => {
    await renderPage();
    api.on('DELETE /api/articles/cream', { status: 204 });
    await openCream();

    await click(CORRECT);
    await click('Supprimer l’article');
    await click('Supprimer');

    expect(await screen.findByText(REMOVED)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajouter Crème entière' })).not.toBeInTheDocument();
    await vi.waitFor(() => expect(field()).toHaveFocus());
    const toast = screen.getByText(REMOVED).closest('ui-toast') as HTMLElement;
    await userEvent.click(within(toast).getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByText(REMOVED)).not.toBeInTheDocument();
  });

  it('should return to the suggestion when the correction is given up', async () => {
    await renderPage();
    await openCream();

    await click(CORRECT);
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fermer' }));

    await vi.waitFor(() => expect(screen.getByRole('button', { name: CORRECT })).toHaveFocus());
  });

  it('should offer no correction for an article that does not exist yet', async () => {
    await renderPage();

    await userEvent.type(field(), 'houmous');
    await screen.findByRole('button', { name: /Nouvel article/ });

    expect(screen.queryByRole('button', { name: CORRECT })).not.toBeInTheDocument();
  });
});
