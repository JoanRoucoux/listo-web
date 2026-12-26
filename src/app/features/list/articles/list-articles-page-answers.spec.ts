import { TestBed } from '@angular/core/testing';

import { fireEvent, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { CatalogueService } from '@core/api-client/catalogue/catalogue.service';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { UpdateHold } from '@core/pwa/update-hold';

import type { FakeApi } from '@shared/testing/fake-api';
import { fakeEventSource } from '@shared/testing/fake-events';
import { article, listItem } from '@shared/testing/list-fixtures';

import { ListFeedbackStore } from '../feedback/list-feedback-store';
import {
  ARTICLES,
  BUTTER,
  CREAM,
  UNREACHABLE,
  line,
  open as openSheet,
  plus,
  reset,
  restore,
  rows,
  shown,
} from './list-articles-page-harness';

const EDIT = 'PATCH /api/articles/cream';
const REMOVE = 'DELETE /api/articles/cream';
const LIST = 'GET /api/list?storeId=s1';
const RECIPES = 'GET /api/recipes';
const TAKEN = 'Un autre article porte déjà ce nom.';
const GONE = 'Cet article a été supprimé par un autre membre du foyer.';
const REMOVED = 'Crème entière ne sera plus proposé';

const edited = (overrides: object): { body: object } => ({ body: { ...CREAM, ...overrides } });

describe('ListArticlesPage and the answers of the server', () => {
  let api: FakeApi;
  let view: Awaited<ReturnType<typeof shown>>['view'];

  const open = async (): Promise<void> => {
    ({ api, view } = await shown());
    await openSheet('Crème entière');
  };
  const sheet = (): HTMLElement => screen.getByRole('dialog');
  const name = (): HTMLInputElement => screen.getByRole('textbox', { name: 'Nom' });
  const rename = (value: string): boolean => fireEvent.input(name(), { target: { value } });
  const save = (): HTMLElement => within(sheet()).getByRole('button', { name: 'Enregistrer' });
  const press = async (label: string): Promise<void> =>
    userEvent.click(within(sheet()).getByRole('button', { name: label }));
  const choose = async (field: string, value: string): Promise<void> =>
    userEvent.selectOptions(screen.getByRole('combobox', { name: field }), value);
  const times = (route: string): number => api.routes().filter((called) => called === route).length;
  const closed = async (): Promise<void> =>
    vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  const saved = async (): Promise<void> =>
    vi.waitFor(() => expect(screen.queryByRole('textbox', { name: 'Nom' })).not.toBeInTheDocument());

  beforeEach(reset);

  afterEach(restore);

  it('should let nothing change while the save is under way', async () => {
    await open();
    api.hold(EDIT);

    rename('Crème');
    await userEvent.click(save());

    expect(name().closest('[inert]')).not.toBeNull();
    expect(screen.getByRole('combobox', { name: 'Rayon' }).closest('[inert]')).not.toBeNull();
  });

  it('should give the focus back to the save button when a save fails', async () => {
    await open();
    const answer = api.hold(EDIT);
    rename('Crème');
    await userEvent.click(save());
    (document.activeElement as HTMLElement).blur();

    answer('offline');

    await vi.waitFor(() => expect(save()).toHaveFocus());
  });

  it('should give the focus back to the confirmation when a removal fails', async () => {
    await open();
    const answer = api.hold(REMOVE);
    await press('Supprimer l’article');
    await press('Supprimer');
    (document.activeElement as HTMLElement).blur();

    answer('offline');

    await vi.waitFor(() => expect(within(sheet()).getByRole('button', { name: 'Supprimer' })).toHaveFocus());
  });

  it('should end as saved once a lost correction shows in the articles', async () => {
    await open();
    api.on(EDIT, 'offline');
    api.on(ARTICLES, { body: [{ ...CREAM, name: 'Crème' }] });

    rename('Crème');
    await userEvent.click(save());

    await saved();
    expect(screen.getByText('Crème est enregistré')).toBeInTheDocument();
    expect(rows()).toContain('Crème');
    await vi.waitFor(() => expect(line('Crème')).toHaveFocus());
  });

  it('should keep asking when the articles show a lost correction was not applied', async () => {
    await open();
    api.on(EDIT, 'offline');

    rename('Crème');
    await userEvent.click(save());

    await vi.waitFor(() => expect(times(ARTICLES)).toBe(2));
    expect(within(sheet()).getByRole('alert')).toHaveTextContent(UNREACHABLE);
    expect(save()).toBeEnabled();
    rename('Crème entière');
    TestBed.tick();
    expect(sheet()).toBeInTheDocument();
  });

  it('should end as removed once a lost removal shows in the articles', async () => {
    await open();
    api.on(REMOVE, 'offline');
    api.on(ARTICLES, { body: [BUTTER] });

    await press('Supprimer l’article');
    await press('Supprimer');

    await closed();
    expect(screen.getByText(REMOVED)).toBeInTheDocument();
    expect(screen.queryByText(GONE)).not.toBeInTheDocument();
    await vi.waitFor(() => expect(line('Beurre doux')).toHaveFocus());
  });

  it('should blame nobody while the own removal is being answered', async () => {
    const events = fakeEventSource();
    await open();
    const answer = api.hold(REMOVE);
    await press('Supprimer l’article');
    await press('Supprimer');
    api.on(ARTICLES, { body: [BUTTER] });

    events.last().open();
    await vi.waitFor(() => expect(rows()).toEqual(['Beurre doux']));

    expect(screen.queryByText(GONE)).not.toBeInTheDocument();
    answer({ status: 204 });
    await closed();
  });

  it('should read the list and the recipes again after a correction, even without the stream', async () => {
    await open();
    await vi.waitFor(() => expect(times(LIST)).toBeGreaterThan(0));
    const lists = times(LIST);
    api.on(EDIT, edited({ name: 'Crème' }));

    rename('Crème');
    await userEvent.click(save());

    await vi.waitFor(() => expect(times(LIST)).toBe(lists + 1));
    expect(times(RECIPES)).toBeGreaterThan(0);
  });

  it('should search for the new name when the corrected article leaves the search', async () => {
    ({ api } = await shown());
    const field = screen.getByRole('textbox', { name: 'Ajouter ou chercher un article' });
    fireEvent.input(field, { target: { value: 'crem' } });
    await openSheet('Crème entière');
    api.on(EDIT, edited({ name: 'Mascarpone' }));

    rename('Mascarpone');
    await userEvent.click(save());

    await saved();
    expect(field).toHaveValue('Mascarpone');
    await vi.waitFor(() => expect(line('Mascarpone')).toHaveFocus());
  });

  it('should say a name is taken without minding accents nor spaces', async () => {
    ({ api } = await shown());
    await openSheet('Beurre doux');

    rename('creme   entiere');

    expect((await within(sheet()).findAllByText(TAKEN)).length).toBeGreaterThan(0);
  });

  it('should read the articles again after a refused name, and follow a later rename of the other one', async () => {
    const events = fakeEventSource();
    await open();
    const other = article('other', 'Crémant') as { id: string };
    api.on(EDIT, { status: 422, body: { code: 'article-exists' } });
    api.on(ARTICLES, { body: [CREAM, other] });
    rename('Crémant');
    await userEvent.click(save());
    await vi.waitFor(() => expect(rows()).toContain('Crémant'));
    api.on(ARTICLES, { body: [CREAM, { ...other, name: 'Mousseux' }] });

    events.last().open();

    await vi.waitFor(() => expect(save()).toBeEnabled());
    expect(within(sheet()).queryByText(TAKEN)).not.toBeInTheDocument();
  });

  it('should keep the chosen aisle through a refresh', async () => {
    const events = fakeEventSource();
    await open();
    await choose('Rayon', 'drinks');
    api.on(ARTICLES, { body: [{ ...CREAM, name: 'Crème', aisle: 'bakery' }] });

    events.last().open();

    await vi.waitFor(() => expect(name()).toHaveValue('Crème'));
    expect(screen.getByRole('combobox', { name: 'Rayon' })).toHaveValue('drinks');
  });

  it('should give up on an answer after ten seconds', async () => {
    await open();
    const catalogue = TestBed.inject(CatalogueService);
    const edit = vi.spyOn(catalogue, 'editArticle');
    const remove = vi.spyOn(catalogue, 'removeArticle');
    api.on(EDIT, { status: 400 });

    rename('Crème');
    await userEvent.click(save());
    await within(sheet()).findByRole('alert');
    await press('Supprimer l’article');
    await press('Supprimer');

    expect(edit).toHaveBeenCalledWith('cream', { name: 'Crème' }, { timeout: 10_000 });
    expect(remove).toHaveBeenCalledWith('cream', { timeout: 10_000 });
  });

  it('should hold the update while the write is under way, sheet or no sheet', async () => {
    await open();
    const answer = api.hold(EDIT);
    const hold = TestBed.inject(UpdateHold);
    rename('Crème');
    await userEvent.click(save());

    view.fixture.destroy();

    expect(hold.held()).toBe(true);
    answer(edited({ name: 'Crème' }));
    await vi.waitFor(() => expect(hold.held()).toBe(false));
  });

  it('should keep the confirmation open while removing', async () => {
    await open();
    api.hold(REMOVE);

    await press('Supprimer l’article');
    await press('Supprimer');

    expect(within(sheet()).queryByRole('button', { name: 'Fermer' })).not.toBeInTheDocument();
    expect(within(sheet()).getByRole('button', { name: 'Annuler' })).toBeDisabled();
  });

  it('should not carry the failure of a save into the confirmation', async () => {
    await open();
    api.on(EDIT, { status: 400 });
    rename('Crème');
    await userEvent.click(save());
    await within(sheet()).findByRole('alert');

    await press('Supprimer l’article');

    expect(within(sheet()).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should be able to announce the same name twice', async () => {
    await open();
    api.on(EDIT, edited({ aisle: 'bakery' }), edited({ aisle: 'fresh' }));
    await choose('Rayon', 'bakery');
    await userEvent.click(save());
    await saved();
    expect(screen.getByTestId('article-announcer')).toHaveTextContent('Crème entière est enregistré');

    await openSheet('Crème entière');

    expect(screen.getByTestId('article-announcer')).toHaveTextContent('');
  });

  it('should drop the toast of an article when a line is removed', async () => {
    await open();
    api.on(REMOVE, { status: 204 });
    await press('Supprimer l’article');
    await press('Supprimer');
    await screen.findByText(REMOVED);

    const feedback = TestBed.inject(ListFeedbackStore);
    feedback.itemRemoved({ item: listItem('milk') as never, listId: 'l1' });
    feedback.dismissRemoved();
    TestBed.tick();

    expect(screen.queryByText(REMOVED)).not.toBeInTheDocument();
    expect(feedback.forgotten()).toBeUndefined();
  });

  it('should not add the row that slid under the finger', async () => {
    ({ api } = await shown());

    fireEvent.pointerDown(plus('Beurre doux'));
    fireEvent.click(plus('Crème entière'), { detail: 1 });

    expect(plus('Crème entière')).toBeInTheDocument();
  });

  it('should end as saved once a lost change of aisle shows in the articles', async () => {
    await open();
    api.on(EDIT, 'offline');
    api.on(ARTICLES, { body: [{ ...CREAM, aisle: 'bakery' }] });

    await choose('Rayon', 'bakery');
    await userEvent.click(save());

    await saved();
    expect(screen.getByTestId('article-announcer')).toHaveTextContent('Crème entière est enregistré');
  });

  it('should forget a removed article without a toast when the page is left before the answer', async () => {
    await open();
    const answer = api.hold(REMOVE);
    const catalogue = TestBed.inject(CatalogueStore);
    const feedback = TestBed.inject(ListFeedbackStore);
    await press('Supprimer l’article');
    await press('Supprimer');

    view.fixture.destroy();
    answer({ status: 204 });

    await vi.waitFor(() => expect(catalogue.find('cream')).toBeUndefined());
    expect(feedback.forgotten()).toBeUndefined();
  });
});
