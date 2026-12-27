import { TestBed } from '@angular/core/testing';

import { fireEvent, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import type { FakeApi } from '@shared/testing/fake-api';

import { ListFeedbackStore } from '../feedback/list-feedback-store';
import {
  ARTICLES,
  BUTTER,
  CREAM,
  UNREACHABLE,
  click,
  line,
  open as openSheet,
  problem,
  reset,
  restore,
  rows,
  shown,
} from './list-articles-page-harness';

const EDIT = 'PATCH /api/articles/cream';
const REMOVE = 'DELETE /api/articles/cream';
const GONE = 'Cet article a été supprimé par un autre membre du foyer.';
const OFFLINE = 'Hors connexion';
const MAIN = 'Modifier';
const CONFIRM = 'Supprimer Crème entière\u202f?';

describe('ListArticlesPage removing', () => {
  let api: FakeApi;

  const rendered = async (): ReturnType<typeof shown> => {
    const next = await shown();
    api = next.api;
    return next;
  };
  const sheet = (name = MAIN): HTMLElement => screen.getByRole('dialog', { name });
  const name = (): HTMLInputElement => screen.getByRole('textbox', { name: 'Nom' });
  const rename = (value: string): boolean => fireEvent.input(name(), { target: { value } });
  const sent = (route = EDIT): unknown[] => api.calls.filter((call) => call.route === route).map(({ body }) => body);
  const closed = async (): Promise<void> =>
    vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  const close = async (): Promise<void> =>
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fermer' }));
  const open = async (article = 'Crème entière'): Promise<void> => {
    await rendered();
    await openSheet(article);
  };
  const online = (value: boolean): void => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(value);
    window.dispatchEvent(new Event(value ? 'online' : 'offline'));
    TestBed.tick();
  };

  beforeEach(reset);

  afterEach(restore);

  it('should ask before removing, and keep what was typed when cancelled', async () => {
    await open();
    rename('Crémant');

    await click('Supprimer l’article');

    const confirm = sheet(CONFIRM);
    expect(confirm).toHaveTextContent(
      'Listo ne le proposera plus, pour tout le foyer. Il reste sur vos listes et dans vos recettes.',
    );
    await userEvent.click(within(confirm).getByRole('button', { name: 'Annuler' }));
    expect(name()).toHaveValue('Crémant');
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Supprimer l’article' })).toHaveFocus());
    expect(sent(REMOVE)).toEqual([]);
  });

  it('should go back to the form when the confirmation is closed, dropping the drag', async () => {
    await open();
    await click('Supprimer l’article');
    sheet(CONFIRM).style.translate = '0 300px';

    await close();

    expect(sheet().style.translate).toBe('');
    await close();
    await closed();
  });

  it('should remove the article, say so, and move to its neighbour', async () => {
    await open();
    api.on(REMOVE, { status: 204 });

    await click('Supprimer l’article');
    await click('Supprimer');

    expect(await screen.findByText('Crème entière ne sera plus proposé')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(rows()).toEqual(['Beurre doux', 'Épinards', 'Farine', 'Œufs', 'Bananes', 'Pain']);
    await vi.waitFor(() => expect(line('Épinards')).toHaveFocus());
    expect(screen.queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument();
  });

  it('should move to the previous article when the last one goes, then to the title', async () => {
    ({ api } = await shown((next) => next.on(ARTICLES, { body: [BUTTER, CREAM] })));
    api.on(REMOVE, { status: 204 });
    api.on('DELETE /api/articles/butter', { status: 204 });

    await openSheet('Crème entière');
    await click('Supprimer l’article');
    await click('Supprimer');
    await vi.waitFor(() => expect(line('Beurre doux')).toHaveFocus());

    await openSheet('Beurre doux');
    await click('Supprimer l’article');
    await click('Supprimer');
    await vi.waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
    expect(screen.getByText('Aucun article pour l’instant.')).toBeInTheDocument();
  });

  it.each([
    ['offline' as const, UNREACHABLE],
    [{ status: 400 }, 'Le changement n’a pas pu être enregistré.'],
  ])('should say in the confirmation that removing failed with %o', async (reply, message) => {
    await open();
    api.on(REMOVE, reply);

    await click('Supprimer l’article');
    await click('Supprimer');

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(sheet(CONFIRM)).toBeInTheDocument();
  });

  it('should treat an article the server does not know as removed', async () => {
    await open();
    api.on(REMOVE, problem(404, 'article-not-found'));
    api.on(ARTICLES, { body: [BUTTER] });

    await click('Supprimer l’article');
    await click('Supprimer');

    expect(await screen.findByRole('alert')).toHaveTextContent(GONE);
    await vi.waitFor(() => expect(rows()).toEqual(['Beurre doux']));
  });

  it('should disable the confirmation when the network goes', async () => {
    await open();
    await click('Supprimer l’article');
    online(false);

    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeDisabled();
    expect(screen.getByText(OFFLINE)).toBeInTheDocument();
  });

  it('should drop its toast and the removal of a line when leaving', async () => {
    const { view } = await rendered();
    api.on(REMOVE, { status: 204 });
    await openSheet('Crème entière');
    await click('Supprimer l’article');
    await click('Supprimer');
    await screen.findByText('Crème entière ne sera plus proposé');
    const feedback = TestBed.inject(ListFeedbackStore);

    view.fixture.destroy();

    expect(feedback.forgotten()).toBeUndefined();
  });

  it('should let its toast go after a while', async () => {
    await open();
    api.on(REMOVE, { status: 204 });
    await click('Supprimer l’article');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await click('Supprimer');
    await screen.findByText('Crème entière ne sera plus proposé');

    await vi.advanceTimersByTimeAsync(20_000);

    expect(screen.queryByText('Crème entière ne sera plus proposé')).not.toBeInTheDocument();
    vi.useRealTimers();
  });
});
