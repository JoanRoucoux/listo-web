import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { type Notebook, type Sticker, StickerCode } from '@core/api-client/listoAPI.schemas';
import { SessionStore } from '@core/session/session-store';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { sessionStub } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../public/i18n/notebook/fr.json';
import { NotebookPage } from './notebook-page';

const NOTEBOOK = 'GET /api/notebook';
const EARNED: Partial<Record<string, string>> = { 'first-list': '2026-11-15T12:00:00Z' };

const book = (streak = 5, extra: object[] = []): Notebook => ({
  streak,
  weekListDone: false,
  weekMenuDone: false,
  stickers: [
    ...Object.values(StickerCode).map((code) => ({ code, earnedAt: EARNED[code], progress: 3, goal: 10 }) as Sticker),
    ...(extra as Sticker[]),
  ],
});

describe('NotebookPage', () => {
  let api: FakeApi;

  const open = async (setup: (next: FakeApi) => void): Promise<void> => {
    api = fakeApi();
    setup(api);
    await render(NotebookPage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'notebook/fr': french } })],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        provideTranslocoScope('notebook'),
        { provide: SessionStore, useValue: sessionStub() },
      ],
    });
    TestBed.tick();
  };

  const stickers = (): HTMLElement[] =>
    within(screen.getByRole('list', { name: 'Autocollants' })).getAllByRole('button');

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should show the 24 stickers in the order of the server, earned or not, and the streak', async () => {
    await open((next) => next.on(NOTEBOOK, { body: book(5, [{ code: 'from-the-future', progress: 0, goal: 1 }]) }));

    expect(await screen.findByText('1 autocollant sur 24')).toBeInTheDocument();
    expect(stickers()).toHaveLength(24);
    expect(stickers()[0]).toHaveTextContent('Première liste 15 nov. obtenu');
    expect(stickers()[1]).toHaveTextContent('Foyer réuni 3 sur 10 personnes à débloquer');
    expect(screen.getByText('semaines bouclées d’affilée')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour au compte' })).toHaveAttribute('href', '/account');
  });

  it('should count the earned ones in the plural and one week in the singular', async () => {
    EARNED['together'] = '2026-11-16T12:00:00Z';
    await open((next) => next.on(NOTEBOOK, { body: book(1) }));
    delete EARNED['together'];

    expect(await screen.findByText('2 autocollants sur 24')).toBeInTheDocument();
    expect(screen.getByText('semaine bouclée')).toBeInTheDocument();
  });

  it('should encourage without a zero nor a reproach when there is no streak', async () => {
    await open((next) => next.on(NOTEBOOK, { body: book(0) }));

    expect(await screen.findByText(/lancent votre série/)).toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it.each([
    [/^Première liste/, 'Première liste', 'Le foyer a terminé sa première liste de courses.', 'Obtenu le 15 novembre'],
    [/^Foyer réuni/, 'Foyer réuni (à débloquer)', 'Invitez une deuxième personne dans le foyer.', '3 sur 10 personnes'],
  ])('should explain the sticker %s in a sheet', async (name, title, rule, when) => {
    await open((next) => next.on(NOTEBOOK, { body: book() }));
    const sticker = await screen.findByRole('button', { name });
    await userEvent.click(sticker);

    const sheet = screen.getByRole('dialog', { name: title });
    expect(within(sheet).getByText(rule)).toBeInTheDocument();
    expect(within(sheet).getByText(when)).toBeInTheDocument();
    await userEvent.click(within(sheet).getAllByRole('button', { name: 'Fermer' }).at(-1)!);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await vi.waitFor(() => expect(sticker).toHaveFocus());
  });

  it('should say when the server does not answer and read again when asked', async () => {
    await open((next) => next.on(NOTEBOOK, 'offline'));
    expect(await screen.findByText('Listo ne répond pas. Réessayez dans un instant.')).toBeInTheDocument();
    api.on(NOTEBOOK, { body: book() });

    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByRole('list', { name: 'Autocollants' })).toBeInTheDocument();
  });

  it('should say that the notebook waits for the network', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await open((next) => next.on(NOTEBOOK, 'offline'));

    expect(await screen.findByText(/le carnet s’affichera dès que le réseau reviendra/)).toBeInTheDocument();
  });

  it('should count no earned sticker in the singular', async () => {
    const first = EARNED['first-list'];
    delete EARNED['first-list'];
    await open((next) => next.on(NOTEBOOK, { body: book() }));
    EARNED['first-list'] = first;

    expect(await screen.findByText('0 autocollant sur 24')).toBeInTheDocument();
  });
});
