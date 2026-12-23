import { TestBed } from '@angular/core/testing';

import { fireEvent, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import { type FakeStreams, fakeEventSource } from '@shared/testing/fake-events';
import { SAM, listItem, takenBy } from '@shared/testing/list-fixtures';

import { ADD, APPLES, MILK, PENDING, listPageHarness } from './list-page-harness';

const TAKE_APPLES = 'PUT /api/list/items/apples/taken';
const CHANGE = 'PATCH /api/list/items/milk';
const REMOVE = 'DELETE /api/list/items/milk';
const REMOVED = 'Vous avez retiré Lait';
const GONE = 'Cet article n’est plus sur la liste.';

describe('ListPage, under the finger and over time', () => {
  const harness = listPageHarness();
  const { renderPage, click } = harness;
  let streams: FakeStreams;
  let revision: number;

  const hear = (type: string, extra: object): void => {
    revision += 1;
    streams.last().send({ type, storeId: 's1', listId: 'l1', revision, author: SAM, ...extra });
    TestBed.tick();
  };
  const row = (name: RegExp): HTMLElement => screen.getByRole('button', { name });
  const written = (): string[] =>
    harness
      .api()
      .routes()
      .filter((route) => !route.startsWith('GET'));
  const pass = async (milliseconds: number): Promise<void> => {
    await vi.advanceTimersByTimeAsync(milliseconds);
    TestBed.tick();
  };

  beforeEach(() => {
    revision = 1;
    streams = fakeEventSource();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ['a row', [MILK, APPLES], /^Lait/, /^Pommes/],
    ['a row action', [MILK, APPLES], /^Lait/, /^Retirer Pommes/],
    [
      'a sticker',
      [
        { ...MILK, ...takenBy(SAM) },
        { ...APPLES, ...takenBy(SAM) },
      ],
      /Lait/,
      /Pommes/,
    ],
  ])('should write nothing when the click lands on another item than the press, on %s', async (_c, items, from, to) => {
    await renderPage(items, { startedAt: '2026-12-22T09:00:00Z' });

    fireEvent.pointerDown(screen.getAllByRole('button', { name: from })[0]!);
    fireEvent.click(screen.getByRole('button', { name: to }), { detail: 1 });
    TestBed.tick();

    expect(written()).toEqual([]);
  });

  it('should write nothing when the press was outside the rows', async () => {
    await renderPage([MILK, APPLES]);

    fireEvent.pointerDown(screen.getByRole('heading', { level: 1 }));
    fireEvent.click(row(/^Pommes/), { detail: 1 });

    expect(written()).toEqual([]);
  });

  it('should take on a click that comes without a press, whatever was pressed before', async () => {
    await renderPage([MILK, APPLES]);

    fireEvent.pointerDown(row(/^Lait/));
    fireEvent.click(row(/^Pommes/), { detail: 0 });

    await vi.waitFor(() => expect(written()).toEqual([TAKE_APPLES]));
  });

  it('should save the quantity the button says when the line changed under the sheet', async () => {
    await renderPage([MILK, APPLES]);
    await click('Modifier Lait');
    hear('item-changed', { item: { ...MILK, quantity: 50 } });

    await click('Enregistrer 1,5 L');

    await vi.waitFor(() => expect(harness.body(CHANGE)).toEqual({ quantity: 150 }));
  });

  it('should keep the sheet of a line added without network when it merges with another', async () => {
    await renderPage([MILK], {}, (api) => api.on(ADD, 'offline'));
    TestBed.inject(ShoppingListStore).add({ article: { name: 'Riz', aisle: 'grocery', unit: 'piece' }, quantity: 2 });
    TestBed.tick();
    await click('Modifier Riz');

    hear('item-added', { item: listItem('rice', { name: 'Riz', aisle: 'grocery', addedBy: SAM }) });

    expect(screen.queryByText(GONE)).not.toBeInTheDocument();
    await click('Retirer de la liste');
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: /^Riz/ })).not.toBeInTheDocument());
  });

  it('should give the focus to a row when the focused news leaves by itself', async () => {
    await renderPage([MILK, APPLES], { startedAt: '2026-12-22T09:00:00Z' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    hear('item-added', { startedAt: '2026-12-22T09:00:00Z', item: listItem('rice', { name: 'Riz' }) });
    screen.getByRole('button', { name: 'Fermer' }).focus();

    await pass(4_000);

    expect(document.body).not.toHaveFocus();
  });

  it('should leave the focus alone when news that never had it leaves', async () => {
    await renderPage([MILK, APPLES], { startedAt: '2026-12-22T09:00:00Z' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    hear('item-added', { startedAt: '2026-12-22T09:00:00Z', item: listItem('rice', { name: 'Riz' }) });
    (document.activeElement as HTMLElement).blur();

    await pass(4_000);

    expect(document.body).toHaveFocus();
  });

  it.each([/^Lait/, /^Pommes/])('should keep the focus on a row that a new aisle order moves: %s', async (name) => {
    await renderPage([MILK, APPLES]);
    row(name).focus();
    harness.api().on('GET /api/stores', { body: [{ id: 's1', name: 'Lidl', aisles: ['fresh', 'fruits-vegetables'] }] });

    await TestBed.inject(ShoppingListStore).load();
    TestBed.tick();

    await vi.waitFor(() => expect(row(name)).toHaveFocus());
  });

  const removeMilk = async (): Promise<void> => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await renderPage([MILK, APPLES], {}, (api) => api.on(REMOVE, { body: { listId: 'l1', revision: 2 } }));
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Lait' }));
    TestBed.tick();
  };

  it('should let an undo leave after 20 seconds', async () => {
    await removeMilk();

    await pass(19_999);
    expect(screen.getByText(REMOVED)).toBeInTheDocument();
    await pass(1);

    expect(screen.queryByText(REMOVED)).not.toBeInTheDocument();
  });

  it.each([
    ['focus', (on: HTMLElement) => on.focus(), (on: HTMLElement) => on.blur()],
    ['pointer', (on: HTMLElement) => fireEvent.pointerEnter(on), (on: HTMLElement) => fireEvent.pointerLeave(on)],
  ])('should keep the undo while the %s is on it', async (_case, enter, leave) => {
    await removeMilk();
    const toast = screen.getByRole('button', { name: 'Annuler' });
    const target = _case === 'pointer' ? toast.closest<HTMLElement>('ui-toast')! : toast;
    enter(target);
    TestBed.tick();

    await pass(60_000);
    expect(screen.getByText(REMOVED)).toBeInTheDocument();
    leave(target);
    TestBed.tick();
    await pass(20_000);

    expect(screen.queryByText(REMOVED)).not.toBeInTheDocument();
  });

  it('should keep the undo while the focus moves inside it', async () => {
    await removeMilk();
    screen.getByRole('button', { name: 'Annuler' }).focus();
    screen.getByRole('button', { name: 'Fermer' }).focus();
    TestBed.tick();

    await pass(60_000);

    expect(screen.getByText(REMOVED)).toBeInTheDocument();
  });

  it('should age a take timed ahead of the phone from the moment it is seen', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-22T07:00:00Z'), shouldAdvanceTime: true });
    await renderPage([{ ...MILK, ...takenBy(SAM) }, APPLES]);
    expect(screen.getByText(', il y a 1 min')).toBeInTheDocument();

    await pass(5 * 60_000);
    expect(screen.getByText(', il y a 5 min')).toBeInTheDocument();
    await pass(26 * 60_000);

    expect(screen.queryByText('Sam fait les courses')).not.toBeInTheDocument();
  });

  it('should keep presence and hold the offline tag back for 2 seconds of trouble', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-22T09:00:30Z'), shouldAdvanceTime: true });
    await renderPage([{ ...MILK, ...takenBy(SAM) }, APPLES], {}, (api) => api.on(TAKE_APPLES, 'offline'));

    await userEvent.click(row(/^Pommes/));
    await pass(500);
    expect(screen.queryByText(PENDING)).not.toBeInTheDocument();
    expect(screen.getByText('Sam fait les courses')).toBeInTheDocument();
    await pass(2_000);

    expect(screen.getByText(PENDING)).toBeInTheDocument();
    expect(screen.queryByText('Sam fait les courses')).not.toBeInTheDocument();
  });
});
