import { TestBed } from '@angular/core/testing';

import { fireEvent, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { DeviceOwner } from '@core/storage/device-owner';

import type { FakeApi } from '@shared/testing/fake-api';
import { fakeEventSource } from '@shared/testing/fake-events';

import { ListFeedbackStore } from '../feedback/list-feedback-store';
import {
  ARTICLES,
  BUTTER,
  CREAM,
  UNREACHABLE,
  click,
  correct,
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
const REMOVE = 'DELETE /api/articles/cream';
const TAKEN = 'Un autre article porte déjà ce nom.';
const GONE = 'Cet article a été supprimé par un autre membre du foyer.';
const OFFLINE = 'Hors connexion';
const MAIN = 'Crème entière';
const CONFIRM = 'Supprimer «\u202fCrème entière\u202f»\u202f?';

describe('ListArticlesPage editing', () => {
  let api: FakeApi;

  const rendered = async (): ReturnType<typeof shown> => {
    const next = await shown();
    api = next.api;
    return next;
  };
  const sheet = (name = 'Nom et rayon'): HTMLElement => screen.getByRole('dialog', { name });
  const name = (): HTMLInputElement => screen.getByRole('textbox', { name: 'Nom de l’article' });
  const rename = (value: string): boolean => fireEvent.input(name(), { target: { value } });
  const save = (): HTMLElement => within(sheet()).getByRole('button', { name: 'Enregistrer' });
  const sent = (route = EDIT): unknown[] => api.calls.filter((call) => call.route === route).map(({ body }) => body);
  const saved = async (): Promise<void> =>
    vi.waitFor(() => expect(screen.queryByRole('textbox', { name: 'Nom de l’article' })).not.toBeInTheDocument());
  const close = async (): Promise<void> =>
    userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fermer' }));
  const open = async (article = 'Crème entière'): Promise<void> => {
    await rendered();
    await correct(article);
  };
  const online = (value: boolean): void => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(value);
    window.dispatchEvent(new Event(value ? 'online' : 'offline'));
    TestBed.tick();
  };

  beforeEach(reset);

  afterEach(restore);

  it('should open an article with its name and aisle', async () => {
    await open();

    expect(name()).toHaveValue('Crème entière');
    expect(name()).toHaveAttribute('maxlength', '60');
    expect(within(sheet()).getByRole('button', { name: 'Frais' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(sheet()).getByText('Le changement vaut aussi pour vos listes et vos recettes.')).toBeInTheDocument();
    expect(save()).toBeEnabled();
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
    expect(sheet(MAIN)).toBeInTheDocument();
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

  it('should send only the corrected name, and show what the server answers at once', async () => {
    await open();
    api.on(EDIT, edited({ name: 'Crème liquide' }));

    rename('crème liquide');
    await userEvent.click(save());

    expect(sent()).toEqual([{ name: 'Crème liquide' }]);
    await vi.waitFor(() => expect(rows()).toContain('Crème liquide'));
    await saved();
    expect(sheet('Crème liquide')).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^Nom et rayon/ })).toHaveFocus());
    await close();
    await vi.waitFor(() => expect(line('Crème liquide')).toHaveFocus());
    expect(screen.getByText('Crème liquide est enregistré')).toBeInTheDocument();
    expect(api.routes().filter((route) => route === ARTICLES)).toHaveLength(1);
  });

  it('should send only the changed aisle, and follow the row to its new band', async () => {
    await open();
    api.on(EDIT, edited({ aisle: 'bakery' }));

    await click('Boulangerie');
    await userEvent.click(save());

    expect(sent()).toEqual([{ aisle: 'bakery' }]);
    await vi.waitFor(() =>
      expect(rows()).toEqual(['Beurre doux', 'Épinards', 'Farine', 'Œufs', 'Bananes', 'Crème entière', 'Pain']),
    );
    await close();
    await vi.waitFor(() => expect(line('Crème entière')).toHaveFocus());
  });

  it('should save from the keyboard', async () => {
    await open();
    api.on(EDIT, edited({ name: 'Crème' }));

    rename('Crème');
    TestBed.tick();
    fireEvent.submit(name().closest('form')!);

    await vi.waitFor(() => expect(sent()).toEqual([{ name: 'Crème' }]));
  });

  it('should save once, and keep the view until the answer', async () => {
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
    await saved();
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
  ])('should keep what was typed when saving fails with %o', async (reply, message) => {
    await open();
    api.on(EDIT, reply);

    rename('Crème');
    await userEvent.click(save());

    expect(await within(sheet()).findByRole('alert')).toHaveTextContent(message);
    expect(name()).toHaveValue('Crème');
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

    await userEvent.click(within(sheet()).getByRole('button', { name: 'Fermer' }));
    expect(screen.getByRole('dialog', { name: MAIN })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Ajouter .+ à la liste$/ })).toBeDisabled();
    await close();
    await vi.waitFor(() => expect(line('Beurre doux')).toBeInTheDocument());
  });

  it('should keep what was typed through a refresh, and follow the server in what was not', async () => {
    const events = fakeEventSource();
    await open();
    rename('Crémant');
    api.on(ARTICLES, { body: [{ ...CREAM, name: 'Crème', aisle: 'bakery' }, BUTTER] });

    events.last().open();

    await vi.waitFor(() =>
      expect(within(sheet()).getByRole('button', { name: 'Boulangerie' })).toHaveAttribute('aria-pressed', 'true'),
    );
    expect(name()).toHaveValue('Crémant');
  });

  it('should ask before removing, and leave the article when cancelled', async () => {
    await open();

    await click('Supprimer l’article');

    const confirm = sheet(CONFIRM);
    expect(confirm).toHaveTextContent('Listo ne le proposera plus, pour tout le foyer.');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Annuler' }));
    expect(sheet(MAIN)).toBeInTheDocument();
    expect(sent(REMOVE)).toEqual([]);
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

    await correct('Crème entière');
    await click('Supprimer l’article');
    await click('Supprimer');
    await vi.waitFor(() => expect(line('Beurre doux')).toHaveFocus());

    await correct('Beurre doux');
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

  it('should read without network, and close the views that write', async () => {
    await rendered();
    await vi.waitFor(() => expect(TestBed.inject(ShoppingListStore).list()).toBeDefined());
    online(false);

    await openSheet('Crème entière');

    expect(screen.getByRole('button', { name: /^Unité/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Nom et rayon/ })).toBeDisabled();
    expect(screen.getByText(/^Hors connexion\s: l’unité, le nom et le rayon/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter 40 cl à la liste' })).toBeEnabled();

    online(true);
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /^Unité/ })).toBeEnabled());
  });

  it('should disable the name view, then the confirmation, when the network goes', async () => {
    await open();
    online(false);

    expect(within(sheet()).getByText(OFFLINE)).toBeInTheDocument();
    expect(save()).toBeDisabled();
    expect(within(sheet()).getByRole('button', { name: 'Supprimer l’article' })).toBeDisabled();
    online(true);
    await click('Supprimer l’article');
    online(false);

    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeDisabled();
    expect(screen.getByText(OFFLINE)).toBeInTheDocument();
    await userEvent.click(within(sheet(CONFIRM)).getByRole('button', { name: 'Fermer' }));
    expect(sheet(MAIN)).toBeInTheDocument();
  });

  it('should drop its toast and the removal of a line when leaving', async () => {
    const { view } = await rendered();
    api.on(REMOVE, { status: 204 });
    await correct('Crème entière');
    await click('Supprimer l’article');
    await click('Supprimer');
    await screen.findByText('Crème entière ne sera plus proposé');
    const feedback = TestBed.inject(ListFeedbackStore);

    view.fixture.destroy();

    expect(feedback.forgotten()).toBeUndefined();
  });

  it('should still write to the catalogue when the page is left before the answer', async () => {
    const { view } = await rendered();
    const answer = api.hold(EDIT);
    await correct('Crème entière');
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
    expect(screen.getByRole('button', { name: /^Nom et rayon/ })).toBeDisabled();
  });

  it('should offer every aisle while the stores are unknown', async () => {
    ({ api } = await shown((next) => next.on('GET /api/stores', 'offline')));

    await correct('Crème entière');

    expect(within(sheet()).getAllByRole('button', { pressed: false })).toHaveLength(7);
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
