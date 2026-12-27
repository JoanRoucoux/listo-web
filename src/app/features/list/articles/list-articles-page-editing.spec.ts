import { TestBed } from '@angular/core/testing';

import { fireEvent, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { DeviceOwner } from '@core/storage/device-owner';

import type { FakeApi } from '@shared/testing/fake-api';
import { fakeEventSource } from '@shared/testing/fake-events';

import {
  ARTICLES,
  BUTTER,
  CREAM,
  UNREACHABLE,
  edited,
  line,
  open as openSheet,
  problem,
  reset,
  restore,
  rows,
  shown,
} from './list-articles-page-harness';

const EDIT = 'PATCH /api/articles/cream';
const TAKEN = 'Un autre article porte déjà ce nom.';
const GONE = 'Cet article a été supprimé par un autre membre du foyer.';
const MAIN = 'Modifier';

describe('ListArticlesPage editing', () => {
  let api: FakeApi;

  const rendered = async (): ReturnType<typeof shown> => {
    const next = await shown();
    api = next.api;
    return next;
  };
  const sheet = (name = MAIN): HTMLElement => screen.getByRole('dialog', { name });
  const name = (): HTMLInputElement => screen.getByRole('textbox', { name: 'Nom' });
  const aisle = (): HTMLSelectElement => screen.getByRole('combobox', { name: 'Rayon' });
  const counted = (): HTMLSelectElement => screen.getByRole('combobox', { name: 'Se compte' });
  const rename = (value: string): boolean => fireEvent.input(name(), { target: { value } });
  const save = (): HTMLElement => within(sheet()).getByRole('button', { name: 'Enregistrer' });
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

  it('should open an article on one form: quantity, name, aisle and unit', async () => {
    await open();

    expect(within(sheet()).getByRole('group', { name: 'Quantité' })).toBeInTheDocument();
    expect(name()).toHaveValue('Crème entière');
    expect(name()).toHaveAttribute('maxlength', '60');
    expect(aisle()).toHaveValue('fresh');
    expect(counted()).toHaveValue('volume');
    expect(save()).toBeEnabled();
    expect(within(sheet()).getByRole('button', { name: 'Supprimer l’article' })).toBeEnabled();
  });

  it('should not save an empty name, and write nothing for the same one written otherwise', async () => {
    await open();

    rename('  ');
    TestBed.tick();
    expect(save()).toBeDisabled();

    rename(' Crème   entière ');
    TestBed.tick();
    await userEvent.click(save());

    expect(sent()).toEqual([]);
    await closed();
  });

  it('should say under the field that another article has that name, before sending', async () => {
    await open();

    rename('beurre DOUX');

    expect((await within(sheet()).findAllByText(TAKEN)).length).toBeGreaterThan(0);
    expect(name()).toHaveAttribute('aria-invalid', 'true');
    expect(save()).toBeDisabled();
    fireEvent.submit(name().closest('form')!);
    expect(sent()).toEqual([]);
  });

  it('should send only the corrected name, close, and show what the server answers', async () => {
    await open();
    api.on(EDIT, edited({ name: 'Crème liquide' }));

    rename('crème liquide');
    await userEvent.click(save());

    expect(sent()).toEqual([{ name: 'Crème liquide' }]);
    await closed();
    expect(rows()).toContain('Crème liquide');
    await vi.waitFor(() => expect(line('Crème liquide')).toHaveFocus());
    expect(screen.getByText('Crème liquide est enregistré')).toBeInTheDocument();
    expect(api.routes().filter((route) => route === ARTICLES)).toHaveLength(1);
  });

  it('should send the changed aisle, and follow the row to its new band', async () => {
    await open();
    api.on(EDIT, edited({ aisle: 'bakery' }));

    await userEvent.selectOptions(aisle(), 'bakery');
    await userEvent.click(save());

    expect(sent()).toEqual([{ aisle: 'bakery' }]);
    await vi.waitFor(() =>
      expect(rows()).toEqual(['Beurre doux', 'Épinards', 'Farine', 'Œufs', 'Bananes', 'Crème entière', 'Pain']),
    );
    await vi.waitFor(() => expect(line('Crème entière')).toHaveFocus());
  });

  it('should send the name, the aisle and the unit in one change', async () => {
    await open();
    api.on(EDIT, edited({ name: 'Crème', aisle: 'bakery', unit: 'pack', packWord: 'pot', usualQuantity: 1 }));

    rename('Crème');
    await userEvent.selectOptions(aisle(), 'bakery');
    await userEvent.selectOptions(counted(), 'pot');
    await userEvent.click(save());

    await closed();
    expect(sent()).toEqual([{ name: 'Crème', aisle: 'bakery', unit: 'pack', packWord: 'pot' }]);
  });

  it('should save from the keyboard', async () => {
    await open();
    api.on(EDIT, edited({ name: 'Crème' }));

    rename('Crème');
    TestBed.tick();
    fireEvent.submit(name().closest('form')!);

    await vi.waitFor(() => expect(sent()).toEqual([{ name: 'Crème' }]));
  });

  it('should save once, and keep the sheet until the answer', async () => {
    await open();
    const answer = api.hold(EDIT);

    rename('Crème');
    await userEvent.click(save());
    fireEvent.submit(name().closest('form')!);

    expect(save()).toBeDisabled();
    expect(within(sheet()).getByRole('button', { name: 'Supprimer l’article' })).toBeDisabled();
    expect(within(sheet()).queryByRole('button', { name: 'Fermer' })).not.toBeInTheDocument();
    expect(sent()).toHaveLength(1);
    answer(edited({ name: 'Crème' }));
    await closed();
  });

  it('should say under the field what the server refuses as taken, and keep what was typed', async () => {
    await open();
    api.on(EDIT, problem(422, 'article-exists'));

    rename('Crémant');
    await userEvent.click(save());

    expect((await within(sheet()).findAllByText(TAKEN)).length).toBeGreaterThan(0);
    expect(name()).toHaveValue('Crémant');
    expect(save()).toBeDisabled();

    rename('Crémant doux');
    await vi.waitFor(() => expect(within(sheet()).queryByText(TAKEN)).not.toBeInTheDocument());
    expect(save()).toBeEnabled();
  });

  it.each([
    ['offline' as const, UNREACHABLE],
    [{ status: 500 }, UNREACHABLE],
    [{ status: 400 }, 'Le changement n’a pas pu être enregistré.'],
  ])('should keep all that was typed when saving fails with %o', async (reply, message) => {
    await open();
    api.on(EDIT, reply);

    rename('Crème');
    await userEvent.selectOptions(counted(), 'weight');
    await userEvent.click(save());

    expect(await within(sheet()).findByRole('alert')).toHaveTextContent(message);
    expect(name()).toHaveValue('Crème');
    expect(counted()).toHaveValue('weight');
    expect(within(sheet()).getByRole('group', { name: 'Quantité' })).toHaveTextContent('250 g');
    expect(save()).toBeEnabled();
  });

  it('should say that another member removed the article, and read the articles again', async () => {
    await open();
    api.on(EDIT, problem(404, 'article-not-found'));
    api.on(ARTICLES, { body: [BUTTER] });

    rename('Crémant');
    await userEvent.click(save());

    expect(await within(sheet()).findByRole('alert')).toHaveTextContent(GONE);
    expect(name()).toHaveValue('Crémant');
    expect(save()).toBeDisabled();
    expect(within(sheet()).getByRole('button', { name: 'Supprimer l’article' })).toBeDisabled();
    await vi.waitFor(() => expect(rows()).toEqual(['Beurre doux']));

    await close();
    await vi.waitFor(() => expect(line('Beurre doux')).toBeInTheDocument());
  });

  it('should keep what was typed through a refresh, and follow the server in what was not', async () => {
    const events = fakeEventSource();
    await open();
    rename('Crémant');
    api.on(ARTICLES, { body: [{ ...CREAM, name: 'Crème', aisle: 'bakery' }, BUTTER] });

    events.last().open();

    await vi.waitFor(() => expect(aisle()).toHaveValue('bakery'));
    expect(name()).toHaveValue('Crémant');
  });

  it('should read without network: the quantity saves, the rest is closed', async () => {
    await rendered();
    await vi.waitFor(() => expect(TestBed.inject(ShoppingListStore).list()).toBeDefined());
    online(false);

    await openSheet('Crème entière');

    expect(name()).toBeDisabled();
    expect(aisle()).toBeDisabled();
    expect(counted()).toBeDisabled();
    expect(screen.getByText(/^Hors connexion\s: l’unité, le nom et le rayon/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Supprimer l’article' })).toBeDisabled();
    expect(save()).toBeEnabled();

    online(true);
    await vi.waitFor(() => expect(name()).toBeEnabled());
  });

  it('should still write to the catalogue when the page is left before the answer', async () => {
    const { view } = await rendered();
    const answer = api.hold(EDIT);
    await openSheet('Crème entière');
    rename('Crème');
    await userEvent.click(save());
    const catalogue = TestBed.inject(CatalogueStore);

    view.fixture.destroy();
    answer(edited({ name: 'Crème' }));

    await vi.waitFor(() => expect(catalogue.articles().map((other) => other.name)).toContain('Crème'));
  });

  it('should write nothing for a member whose session is in doubt', async () => {
    await rendered();
    await vi.waitFor(() => expect(TestBed.inject(ShoppingListStore).list()).toBeDefined());
    TestBed.tick();
    TestBed.inject(DeviceOwner).doubted.set(true);
    TestBed.tick();

    await vi.waitFor(() => expect(TestBed.inject(ShoppingListStore).offline()).toBe(true));
    await openSheet('Crème entière');
    expect(name()).toBeDisabled();
  });

  it('should hold back a name typed before the network went', async () => {
    await rendered();
    await openSheet('Crème entière');
    expect(save()).toBeEnabled();
    await userEvent.type(name(), ' fraîche');

    TestBed.inject(DeviceOwner).doubted.set(true);
    TestBed.tick();

    await vi.waitFor(() => expect(name()).toBeDisabled());
    expect(save()).toBeDisabled();
  });

  it('should offer every aisle while the stores are unknown', async () => {
    ({ api } = await shown((next) => next.on('GET /api/stores', 'offline')));

    await openSheet('Crème entière');

    expect(within(aisle()).getAllByRole('option')).toHaveLength(8);
  });
});
