import { TestBed } from '@angular/core/testing';

import { screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { WakeLock } from '@core/wake-lock/wake-lock';

import { type FakeStreams, fakeEventSource } from '@shared/testing/fake-events';
import { ALEX, SAM, listItem, shoppingList, takenBy } from '@shared/testing/list-fixtures';

import { APPLES, LIST, MILK, YOGHURT, listPageHarness } from './list-page-harness';
import { ListNews } from './news/list-news';

const STARTED = { startedAt: '2026-12-22T09:00:00Z' };

describe('ListPage, live', () => {
  const harness = listPageHarness();
  const { renderPage, click } = harness;
  let streams: FakeStreams;
  let release: ReturnType<typeof vi.fn>;
  let hold: ReturnType<typeof vi.fn>;
  let revision: number;

  const hear = (type: string, extra: object): void => {
    revision += 1;
    streams.last().send({ type, storeId: 's1', listId: 'l1', revision, author: SAM, ...STARTED, ...extra });
    TestBed.tick();
  };
  const render = (items: object[] = [MILK, APPLES], overrides: object = STARTED): Promise<() => void> =>
    renderPage(items, overrides);
  const row = (name: RegExp): HTMLElement => screen.getByRole('button', { name });

  beforeEach(() => {
    revision = 1;
    streams = fakeEventSource();
    release = vi.fn();
    hold = vi.fn(() => release);
    vi.spyOn(WakeLock.prototype, 'hold').mockImplementation(hold as unknown as () => () => void);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ['item-taken', 'Sam a pris Lait', { item: { ...MILK, ...takenBy(SAM) } }],
    ['item-added', 'Sam a ajouté Yaourts', { item: YOGHURT }],
  ])('should say what someone else did on %s, for 4 seconds', async (type, title, extra) => {
    await render();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    hear(type, extra);

    expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.getByText('à l’instant', { exact: false })).toBeInTheDocument();
    vi.advanceTimersByTime(3_999);
    TestBed.tick();
    expect(screen.getByText(title)).toBeInTheDocument();
    vi.advanceTimersByTime(1);
    TestBed.tick();
    expect(screen.queryByText(title)).not.toBeInTheDocument();
  });

  it('should keep only the latest news, and let it be closed', async () => {
    await render();

    hear('item-added', { item: YOGHURT });
    hear('item-added', { item: listItem('rice', { name: 'Riz' }) });

    expect(screen.queryByText('Sam a ajouté Yaourts')).not.toBeInTheDocument();
    expect(await screen.findByText('Sam a ajouté Riz')).toBeInTheDocument();
    await click('Fermer');
    expect(screen.queryByText('Sam a ajouté Riz')).not.toBeInTheDocument();
  });

  it('should not cover a message about what the member just did', async () => {
    await renderPage([MILK, APPLES], STARTED, (next) => next.on('DELETE /api/list/items/milk', 'offline'));
    await click('Retirer Lait');

    hear('item-added', { item: YOGHURT });

    expect(screen.getByText('Vous avez retiré Lait')).toBeInTheDocument();
    expect(screen.queryByText('Sam a ajouté Yaourts')).not.toBeInTheDocument();
  });

  it('should not speak over an open sheet', async () => {
    await render();
    await click('Modifier Lait');

    hear('item-added', { item: YOGHURT });

    expect(screen.queryByText('Sam a ajouté Yaourts')).not.toBeInTheDocument();
  });

  it('should not tell again what happened before the screen was opened', async () => {
    const leave = await render();
    hear('item-added', { item: YOGHURT });
    leave();

    const later = TestBed.createComponent(ListNews);
    await later.whenStable();

    expect(later.nativeElement).toBeEmptyDOMElement();
  });

  it('should show who shops with the latest item of someone else, moving each minute', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-22T09:00:30Z'), shouldAdvanceTime: true });
    await render([{ ...MILK, ...takenBy(SAM) }, { ...APPLES, ...takenBy(ALEX, '2026-12-22T09:00:10Z') }, YOGHURT]);

    expect(screen.getByText('Sam fait les courses')).toBeInTheDocument();
    expect(screen.getByText(', il y a 1 min')).toBeInTheDocument();
    expect(screen.getByText('Sam fait les courses').closest('ui-presence')).toHaveTextContent(/Lait au rayon Frais/);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    TestBed.tick();
    expect(screen.getByText(', il y a 5 min')).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(25 * 60_000);
    TestBed.tick();
    expect(screen.queryByText('Sam fait les courses')).not.toBeInTheDocument();
  });

  it('should show no presence when nothing was taken by someone else', async () => {
    await render([{ ...MILK, ...takenBy(ALEX, new Date().toISOString()) }]);

    expect(screen.queryByText(/fait les courses/)).not.toBeInTheDocument();
  });

  it('should keep the screen on during a shop only, and on this screen only', async () => {
    const leave = await render([MILK], {});
    expect(hold).not.toHaveBeenCalled();

    hear('item-taken', { item: { ...MILK, ...takenBy(SAM) } });
    expect(hold).toHaveBeenCalledOnce();
    hear('item-changed', { item: { ...MILK, ...takenBy(SAM), quantity: 100 } });
    expect(hold).toHaveBeenCalledOnce();
    leave();

    expect(release).toHaveBeenCalledOnce();
  });

  it('should close the sheet of an item that someone else removes, and say so', async () => {
    await render();
    await click('Modifier Lait');

    hear('item-removed', { itemId: 'milk' });

    expect(await screen.findByText('Cet article n’est plus sur la liste.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should keep the chosen quantity when someone else touches the item', async () => {
    await render();
    await click('Modifier Lait');
    await userEvent.click(screen.getByRole('radio', { name: '1 L' }));

    hear('item-taken', { item: { ...MILK, ...takenBy(SAM) } });

    expect(screen.getByRole('button', { name: 'Enregistrer 1 L' })).toBeInTheDocument();
  });

  it.each([
    ['removed', 'item-removed', { itemId: 'milk' }],
    ['taken', 'item-taken', { item: { ...MILK, ...takenBy(SAM) } }],
  ])('should give the focus to the next row when the focused one is %s by someone else', async (_c, type, extra) => {
    await render([MILK, APPLES, YOGHURT]);
    row(/^Lait\s*1,5 L$/).focus();

    hear(type, extra);

    await vi.waitFor(() => expect(row(/^Yaourts/)).toHaveFocus());
  });

  it('should leave the focus where it is when another row goes', async () => {
    await render();
    row(/^Lait\s*1,5 L$/).focus();

    hear('item-removed', { itemId: 'apples' });
    await new Promise((resolve) => setTimeout(resolve));

    expect(row(/^Lait\s*1,5 L$/)).toHaveFocus();
  });

  it('should give the focus to the heading when the list is finished under it', async () => {
    await render();
    row(/^Lait\s*1,5 L$/).focus();
    harness.api().on(LIST, { body: shoppingList([], { id: 'l2', revision: 0 }) });

    await TestBed.inject(ShoppingListStore).load();
    TestBed.tick();

    await vi.waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('should say "Hors connexion" as soon as the browser does', async () => {
    await render();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    window.dispatchEvent(new Event('offline'));
    TestBed.tick();

    expect(screen.getByText('Hors connexion').closest('[role="status"]')).toBeInTheDocument();
    window.dispatchEvent(new Event('online'));
    TestBed.tick();
    expect(screen.queryByText('Hors connexion')).not.toBeInTheDocument();
  });

  it('should show no unreachable alert while offline', async () => {
    await render();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    harness.api().on(LIST, 'offline');

    await TestBed.inject(ShoppingListStore).load();
    TestBed.tick();

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    window.dispatchEvent(new Event('online'));
  });
});
