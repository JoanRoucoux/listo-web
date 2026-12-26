import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import type { ListRecap, Notebook, Sticker } from '@core/api-client/listoAPI.schemas';
import { UpdateHold } from '@core/pwa/update-hold';
import { SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';

import { type HistoryScreen, openHistory } from '../history-page-harness';

const RECAP = 'GET /api/lists/p1';
const NOTEBOOK = 'GET /api/notebook';
const AT = '2026-12-19T12:00:00Z';

const recap = (overrides: Partial<ListRecap> = {}): ListRecap => ({
  id: 'p1',
  storeId: 's1',
  finishedAt: AT,
  minutes: 24,
  recordMinutes: 21,
  carried: 3,
  completeRecipes: 2,
  items: [
    { articleId: 'a1', name: 'Riz', aisle: 'grocery', unit: 'piece', quantity: 1 },
    { articleId: 'a2', name: 'Lait', aisle: 'fresh', unit: 'piece', quantity: 1 },
  ],
  ...overrides,
});

const notebook = (overrides: Partial<Notebook> = {}): Notebook => ({
  streak: 5,
  weekListDone: true,
  weekMenuDone: false,
  stickers: [{ code: 'nothing-forgotten', earnedAt: AT, progress: 1, goal: 1 } as Sticker],
  ...overrides,
});

const open = (
  body: ListRecap,
  options: { book?: Notebook; state?: Record<string, boolean> } = {},
): Promise<HistoryScreen> =>
  openHistory({
    url: '/past-lists/p1',
    state: options.state,
    before: (api) => {
      api.on(RECAP, { body });
      api.on(NOTEBOOK, { body: options.book ?? notebook() });
    },
  });

const online = (value: boolean): void => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
};

describe('PastListDetailPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should tell the time, the record, the facts, the items and the streak, without naming anyone', async () => {
    await open(recap());

    expect(await screen.findByRole('heading', { level: 1, name: 'Courses terminées\u202f!' })).toBeInTheDocument();
    expect(screen.getByText('24 min')).toBeInTheDocument();
    expect(screen.queryByText(/record/i)).not.toBeInTheDocument();
    const facts = within(screen.getByRole('list', { name: 'En bref' })).getAllByRole('listitem');
    expect(
      facts.map((fact) => [...fact.querySelectorAll('span')].map((part) => part.textContent!.trim()).join(' ')),
    ).toEqual(['2 articles', '3 pour la prochaine fois', '2 recettes complètes']);
    const together = within(screen.getByRole('list', { name: 'Ensemble' })).getAllByRole('listitem');
    expect(together.map((tag) => tag.textContent?.trim())).toEqual(['Lait', 'Riz']);
    expect(await screen.findByText('Série : 5 semaines')).toBeInTheDocument();
    expect(screen.getByText('Il reste le menu à cuisiner pour boucler cette semaine.')).toBeInTheDocument();
    expect(screen.queryByText(/Sam|Alex/)).not.toBeInTheDocument();
  });

  it('should keep the same title with nothing carried and show only the facts above zero', async () => {
    await open(recap({ carried: 0, completeRecipes: 0, minutes: undefined, recordMinutes: undefined }), {
      book: notebook({ streak: 0, stickers: [] }),
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Courses terminées\u202f!' })).toBeInTheDocument();
    expect(screen.queryByText(/Courses faites en|Record du foyer|Série/)).not.toBeInTheDocument();
    expect(screen.queryByText(/prochaine fois|recette/)).not.toBeInTheDocument();
  });

  it.each([
    [5, 24, 'Record du foyer : 21 min'],
    [5, 19, 'Record du foyer : 21 min'],
    [5, 21, 'C’est le record du foyer !'],
  ])('should word the record of %i items taken in %i minutes', async (count, minutes, line) => {
    const items = Array.from({ length: count }, (_, index) => ({ ...recap().items[0]!, articleId: `a${index}` }));
    await open(recap({ items, minutes }));

    expect(await screen.findByText(line)).toBeInTheDocument();
    expect(screen.getAllByText(/record/i)).toHaveLength(1);
  });

  it.each([21, 7])('should say nothing of the record on a list of 4 items taken in %i minutes', async (minutes) => {
    const items = Array.from({ length: 4 }, (_, index) => ({ ...recap().items[0]!, articleId: `a${index}` }));
    await open(recap({ items, minutes }));

    expect(await screen.findByText(`${minutes} min`)).toBeInTheDocument();
    expect(screen.queryByText(/record/i)).not.toBeInTheDocument();
  });

  it('should speak of one of each and of a record just set', async () => {
    const items = Array.from({ length: 5 }, (_, index) => ({ ...recap().items[0]!, articleId: `a${index}` }));
    await open(recap({ carried: 1, completeRecipes: 1, minutes: 21, items }), {
      book: notebook({ streak: 1, weekMenuDone: true }),
    });

    const facts = within(await screen.findByRole('list', { name: 'En bref' })).getAllByRole('listitem');
    expect(
      facts.map((fact) => [...fact.querySelectorAll('span')].map((part) => part.textContent!.trim()).join(' ')),
    ).toEqual(['5 articles', '1 pour la prochaine fois', '1 recette complète']);
    expect(screen.getByText('C’est le record du foyer !')).toBeInTheDocument();
    expect(await screen.findByText('Série : 1 semaine')).toBeInTheDocument();
    expect(screen.getByText('La semaine est bouclée.')).toBeInTheDocument();
  });

  it.each([
    [{ weekListDone: false, weekMenuDone: true }, 'Il reste une liste à terminer pour boucler cette semaine.'],
    [
      { weekListDone: false, weekMenuDone: false },
      'Cette semaine, il reste une liste à terminer et le menu à cuisiner.',
    ],
  ])('should word what is left of the week %#', async (week, text) => {
    await open(recap(), { book: notebook(week) });

    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('should show neither a title of items nor a sticker when nothing was taken', async () => {
    await open(recap({ items: [] }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Courses terminées\u202f!' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Ensemble' })).not.toBeInTheDocument();
  });

  it('should show no fact when there is none above zero', async () => {
    await open(recap({ items: [], carried: 0, completeRecipes: 0 }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Courses terminées\u202f!' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'En bref' })).not.toBeInTheDocument();
  });

  it('should read again when the stream opens only after a failure', async () => {
    const { api, streams } = await openHistory({
      url: '/past-lists/p1',
      before: (next) => next.on(RECAP, { status: 500 }),
    });
    await screen.findByText('Listo ne répond pas. Réessayez dans un instant.');
    api.on(RECAP, { body: recap() });

    streams.last().open();
    expect(await screen.findByRole('heading', { level: 1, name: 'Courses terminées\u202f!' })).toBeInTheDocument();
    const reads = (): number => api.routes().filter((route) => route === RECAP).length;
    const before = reads();
    streams.last().open();
    await vi.waitFor(() => expect(api.routes().filter((route) => route === NOTEBOOK)).not.toHaveLength(0));

    expect(reads()).toBe(before);
  });

  it('should wait for a confirmed session before reading', async () => {
    const { api } = await openHistory({ url: '/past-lists', before: (next) => next.on(RECAP, { body: recap() }) });
    TestBed.inject(DeviceOwner).doubted.set(true);

    await TestBed.inject(Router).navigateByUrl('/past-lists/p1');

    expect(await screen.findByText('Listo ne répond pas. Réessayez dans un instant.')).toBeInTheDocument();
    expect(api.routes()).not.toContain(RECAP);
  });

  it('should announce the fresh stickers right after finishing, and offer the new list', async () => {
    await open(recap(), { state: { finished: true } });

    expect(await screen.findByText('Nouveau trophée')).toBeInTheDocument();
    expect(screen.getAllByText('Zéro oubli')).not.toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Voir la nouvelle liste' })).toHaveAttribute('href', '/');
  });

  it('should not announce them again when the recap is opened later', async () => {
    const { router } = await open(recap(), { state: { finished: true } });
    await screen.findByText('Nouveau trophée');

    await router.navigateByUrl('/');
    await router.navigateByUrl('/past-lists/p1');

    expect(await screen.findByText('Série : 5 semaines')).toBeInTheDocument();
    expect(screen.queryByText('Nouveau trophée')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir la liste' })).toBeInTheDocument();
  });

  it('should forget that the list was just finished once it has been shown', async () => {
    await open(recap(), { state: { finished: true } });
    await screen.findByText('Nouveau trophée');

    await vi.waitFor(() =>
      expect((TestBed.inject(Location).getState() as { finished?: boolean }).finished).toBeUndefined(),
    );
  });

  it('should say when there is no such list', async () => {
    await openHistory({
      url: '/past-lists/p1',
      before: (api) => api.on(RECAP, { status: 404, body: { status: 404, code: 'list-not-found' } }),
    });

    expect(await screen.findByRole('heading', { name: 'Ce récap n’existe pas.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir les listes passées' })).toHaveAttribute('href', '/past-lists');
  });

  it('should say without a dead link that the recap waits for the network, and show it once back', async () => {
    online(false);
    const { api } = await openHistory({
      url: '/past-lists/p1',
      state: { finished: true },
      before: (next) => next.on(RECAP, 'offline'),
    });

    expect(
      await screen.findByText('Hors connexion : le récap s’affichera dès que le réseau reviendra.'),
    ).toBeInTheDocument();
    api.on(RECAP, { body: recap() });
    api.on(NOTEBOOK, { body: notebook() });
    online(true);
    window.dispatchEvent(new Event('online'));

    expect(await screen.findByText('Nouveau trophée')).toBeInTheDocument();
  });

  it('should offer to try again when the server does not answer', async () => {
    const { api } = await openHistory({ url: '/past-lists/p1', before: (next) => next.on(RECAP, { status: 500 }) });
    expect(await screen.findByText('Listo ne répond pas. Réessayez dans un instant.')).toBeInTheDocument();
    api.on(RECAP, { body: recap() });

    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Courses terminées\u202f!' })).toBeInTheDocument();
  });

  it.each([
    [{ fromLists: true }, '/past-lists'],
    [{}, '/'],
  ])('should close back to where it came from %#', async (state, path) => {
    const { router } = await openHistory({
      url: '/past-lists',
      before: (api) => {
        api.on('GET /api/lists?storeId=s1', { body: [] });
        api.on(RECAP, { body: recap() });
      },
    });
    await router.navigateByUrl('/past-lists/p1', { state });

    await userEvent.click(await screen.findByRole('button', { name: 'Fermer' }));

    await vi.waitFor(() => expect(router.url).toBe(path));
  });

  it('should read the notebook once for one finish', async () => {
    const { api } = await open(recap(), { state: { finished: true } });
    await screen.findByText('Nouveau trophée');

    expect(api.routes().filter((route) => route === NOTEBOOK)).toHaveLength(1);
  });

  it('should hold the update while the list just finished is on screen, and only then', async () => {
    const { router } = await open(recap(), { state: { finished: true } });
    await screen.findByText('Nouveau trophée');
    expect(TestBed.inject(UpdateHold).held()).toBe(true);

    await router.navigateByUrl('/');
    await router.navigateByUrl('/past-lists/p1');
    await screen.findByText('Série : 5 semaines');

    expect(TestBed.inject(UpdateHold).held()).toBe(false);
  });

  it('should treat a malformed link as a recap that does not exist', async () => {
    await openHistory({
      url: '/past-lists/p1',
      before: (api) => api.on(RECAP, { status: 400, body: { status: 400 } }),
    });

    expect(await screen.findByRole('heading', { name: 'Ce récap n’existe pas.' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
  });

  it('should speak of the network on a start without it, and ask for the session again on retry', async () => {
    online(false);
    const { router } = await openHistory({ url: '/past-lists', before: (next) => next.on(RECAP, { body: recap() }) });
    TestBed.inject(DeviceOwner).doubted.set(true);
    await router.navigateByUrl('/past-lists/p1');
    const session = TestBed.inject(SessionStore);
    const again = vi.fn();
    Object.assign(session, { reload: again });

    expect(
      await screen.findByText('Hors connexion : le récap s’affichera dès que le réseau reviendra.'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(again).toHaveBeenCalled();
  });

  describe('the offer to order the aisles', () => {
    const offer = (): HTMLElement | null =>
      screen.queryByRole('heading', { name: 'Les rayons étaient dans le bon ordre\u202f?' });
    const finish = async (skipped: string | undefined, state: Record<string, boolean>): Promise<HistoryScreen> => {
      if (skipped) {
        localStorage.setItem('listo.aisles-later', skipped);
      }
      const view = await open(recap(), { state });
      await screen.findByText('Série : 5 semaines');
      return view;
    };

    afterEach(() => localStorage.clear());

    it('should offer it once, forgotten as soon as it shows, and keep it until the page is left', async () => {
      const { router } = await finish('s1', { finished: true });
      const link = await screen.findByRole('link', { name: 'Ranger les rayons de Lidl' });
      await vi.waitFor(() => expect(localStorage.getItem('listo.aisles-later')).toBeNull());
      TestBed.tick();
      expect(offer()).toBeInTheDocument();
      const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      await userEvent.click(link);

      expect(navigate.mock.calls[0]![0].toString()).toBe('/stores/s1');
    });

    it.each([
      ['a device that ordered them', undefined, { finished: true }],
      ['another store', 's2', { finished: true }],
      ['a recap read again', 's1', {}],
    ])('should not offer it for %s', async (_, skipped, state: Record<string, boolean>) => {
      await finish(skipped, state);

      expect(offer()).not.toBeInTheDocument();
      expect(localStorage.getItem('listo.aisles-later')).toBe(skipped ?? null);
    });
  });
});
