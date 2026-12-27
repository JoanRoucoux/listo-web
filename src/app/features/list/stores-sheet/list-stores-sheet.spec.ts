import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { fireEvent, render, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { FakeApi } from '@shared/testing/fake-api';
import { listApi, listItem, sessionStub, shoppingList, storeOverview } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import formFrench from '../../../../../public/i18n/stores/fr.json';
import { ListFeedbackStore } from '../feedback/list-feedback-store';
import { ListPage } from '../list/list-page';

const STORES = 'GET /api/stores';
const CREATE = 'POST /api/stores';

const LIDL = storeOverview('s1', 'Lidl', { left: 1 });
const AUCHAN = storeOverview('s2', 'Auchan', { left: 13 });
const PHARMACY = storeOverview('s3', 'Pharmacie');
const MADE = { status: 201, body: { id: 's4', name: 'Monoprix', aisles: ['fresh'] } };

describe('the sheet of the stores', () => {
  let api: FakeApi;

  const sent = (): unknown[] => api.calls.filter(({ route }) => route === CREATE).map(({ body }) => body);
  const click = async (name: string | RegExp): Promise<void> =>
    userEvent.click(await screen.findByRole('button', { name }));
  const field = (): HTMLElement => screen.getByRole('textbox', { name: 'Nom du magasin' });
  const message = (text: string): Promise<HTMLElement> => screen.findByText(text, { selector: ':not([aria-live])' });

  const open = async (setup?: (next: FakeApi) => void, chip = 'Lidl'): Promise<void> => {
    api = listApi([listItem('milk', { name: 'Lait' })], { first: false });
    api.on(STORES, { body: [LIDL, AUCHAN, PHARMACY] });
    api.on('GET /api/list?storeId=s2', { body: shoppingList([listItem('bread', { name: 'Pain' })], { id: 'l2' }) });
    setup?.(api);
    await render(ListPage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french, 'stores/fr': formFrench } })],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        provideTranslocoScope('list'),
        provideTranslocoScope('stores'),
        ListFeedbackStore,
        { provide: SessionStore, useValue: sessionStub() },
      ],
    });
    TestBed.tick();
    await screen.findByRole('button', { name: /^Lait/ });
    await click(chip);
  };

  const sheet = (): HTMLElement => screen.getByRole('dialog', { name: 'Vos magasins' });
  const choices = (): (string | null)[] =>
    within(sheet())
      .getAllByRole('button')
      .filter((button) => button.hasAttribute('aria-pressed') && !button.hasAttribute('ui-chip'))
      .map((button) => button.textContent!.replace(/\s+/g, ' ').trim());

  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('should show each store with what is left, and the way to its settings', async () => {
    await open();

    expect(choices()).toEqual(['Lidl1 article à prendre', 'Auchan13 articles à prendre', 'PharmacieListe vide']);
    expect(within(sheet()).getByRole('button', { name: /^Lidl/ })).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(sheet())
        .getAllByRole('link')
        .map((link) => [link.getAttribute('aria-label'), link.getAttribute('href')]),
    ).toEqual([
      ['Réglages de Lidl', '/stores/s1'],
      ['Réglages d’Auchan', '/stores/s2'],
      ['Réglages de Pharmacie', '/stores/s3'],
    ]);
    await click('Fermer');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should count what the stores say until the list on screen is there', async () => {
    api = listApi([]);
    api.on(STORES, { body: [LIDL, AUCHAN] });
    api.on('GET /api/list?storeId=s1', 'offline');
    await render(ListPage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french, 'stores/fr': formFrench } })],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        provideTranslocoScope('list'),
        provideTranslocoScope('stores'),
        ListFeedbackStore,
        { provide: SessionStore, useValue: sessionStub() },
      ],
    });
    TestBed.tick();

    await click('Lidl');

    expect(choices()).toEqual(['Lidl1 article à prendre', 'Auchan13 articles à prendre']);
  });

  it('should switch to the tapped store and close', async () => {
    await open();

    await click(/^Auchan/);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /^Pain/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Auchan' })).toBeInTheDocument();
  });

  it('should only close on the current store', async () => {
    await open();
    const reads = api.calls.length;

    await click(/^Lidl\s*1/);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.calls).toHaveLength(reads);
  });

  it('should tick the current store among several only', async () => {
    await open();

    expect(sheet().querySelectorAll('[ui-check]')).toHaveLength(1);
  });

  it('should offer to edit a single store, without tick nor removal', async () => {
    await open((next) => next.on(STORES, { body: [LIDL] }));

    expect(sheet().querySelectorAll('[ui-check]')).toHaveLength(0);
    expect(sheet()).toHaveTextContent('Un autre magasin aura sa propre liste, partagée avec le foyer.');
    expect(within(sheet()).getByRole('button', { name: 'Modifier Lidl' })).toBeInTheDocument();
    expect(within(sheet()).queryByRole('button', { name: 'Supprimer Lidl' })).not.toBeInTheDocument();
  });

  it('should go to the page of the store from its row', async () => {
    await open();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    fireEvent.click(within(sheet()).getByRole('button', { name: 'Modifier Auchan' }));

    expect(navigate).toHaveBeenCalledWith('/stores/s2');
    expect(TestBed.inject(ShoppingListStore).storeId()).toBe('s1');
  });

  describe('removing a store from its row', () => {
    const remove = async (name = 'Auchan'): Promise<void> => {
      fireEvent.click(within(sheet()).getByRole('button', { name: `Supprimer ${name}` }));
      await screen.findByRole('dialog', { name: `Supprimer ${name}\u202f?` });
    };

    it('should ask in the place of the sheet, and come back to it on cancel', async () => {
      await open();

      await remove();

      expect(screen.getAllByRole('dialog')).toHaveLength(1);
      expect(screen.getByRole('dialog')).toHaveTextContent('ses 13 articles à prendre');
      await click('Annuler');
      expect(sheet()).toBeInTheDocument();
      expect(api.routes()).not.toContain('DELETE /api/stores/s2');
    });

    it('should drop the store and show the sheet again', async () => {
      await open((next) => next.on('DELETE /api/stores/s2', { status: 204 }));
      await remove();
      api.on(STORES, { body: [LIDL, PHARMACY] });

      await click('Supprimer');

      await vi.waitFor(() => expect(choices()).toEqual(['Lidl1 article à prendre', 'PharmacieListe vide']));
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
    });
  });

  describe('a new store', () => {
    const form = async (setup?: (next: FakeApi) => void, chip?: string): Promise<void> => {
      await open(setup, chip);
      await click('Ajouter un magasin');
    };

    it('should suggest the usual names that are not taken and say what is copied', async () => {
      await form();

      expect(screen.getByRole('heading', { name: 'Nouveau magasin' })).toBeInTheDocument();
      expect(field()).toHaveFocus();
      expect(
        screen.getByText('Les rayons reprennent l’ordre de Lidl. Vous pourrez l’ajuster ensuite.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Carrefour' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Lidl$/, pressed: false })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Créer le magasin' })).toBeDisabled();
      await click('Carrefour');
      expect(field()).toHaveValue('Carrefour');
      await click('Carrefour');
      expect(field()).toHaveValue('');
      await userEvent.type(field(), '{Enter}');
      expect(sent()).toEqual([]);
      await userEvent.type(field(), ' lidl {Enter}');
      expect(await message('Vous avez déjà un magasin de ce nom.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Créer le magasin' })).toBeDisabled();
      expect(sent()).toEqual([]);
      await userEvent.clear(field());
      await click('Annuler');
      expect(screen.getByRole('button', { name: 'Ajouter un magasin' })).toHaveFocus();
    });

    it('should elide before a vowel', async () => {
      await form((next) => next.on(STORES, { body: [storeOverview('s1', 'Auchan')] }), 'Auchan');

      expect(screen.queryByRole('dialog')).toBeInTheDocument();
      expect(
        screen.getByText('Les rayons reprennent l’ordre d’Auchan. Vous pourrez l’ajuster ensuite.'),
      ).toBeInTheDocument();
    });

    it('should suggest nothing once every usual name is taken', async () => {
      const all = ['Carrefour', 'E.Leclerc', 'Lidl', 'Intermarché', 'Monoprix', 'Marché'];
      await form(
        (next) => next.on(STORES, { body: all.map((name, at) => storeOverview(`s${at + 1}`, name)) }),
        'Carrefour',
      );

      expect(screen.queryByRole('button', { name: 'Monoprix', pressed: false })).not.toBeInTheDocument();
    });

    it('should copy the current store, become the current one and close', async () => {
      await form((next) => {
        next.on(CREATE, MADE);
        next.on('GET /api/list?storeId=s4', { body: shoppingList([], { id: 'l4', first: false }) });
      });
      api.on(STORES, { body: [LIDL, storeOverview('s4', 'Monoprix')] });

      await userEvent.type(field(), ' Monoprix {Enter}');

      await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(sent()).toEqual([{ name: 'Monoprix', copyFrom: 's1' }]);
      expect(await screen.findByRole('button', { name: 'Monoprix' })).toBeInTheDocument();
      expect(TestBed.inject(ShoppingListStore).storeId()).toBe('s4');
    });

    it('should offer no way to the settings while the store is being created', async () => {
      await form((next) => void next.hold(CREATE));

      await userEvent.type(field(), 'Monoprix{Enter}');

      await vi.waitFor(() => expect(screen.queryByRole('link', { name: /^Réglages de/ })).not.toBeInTheDocument());
    });

    it('should send one request at a time', async () => {
      await form((next) => void next.hold(CREATE));

      await userEvent.type(field(), 'Monoprix');
      fireEvent.submit(field().closest('form')!);
      fireEvent.submit(field().closest('form')!);

      expect(sent()).toHaveLength(1);
      expect(screen.getByRole('button', { name: 'Créer le magasin' })).toBeDisabled();
    });

    it.each([
      [{ status: 422, body: { code: 'store-exists' } }, 'Vous avez déjà un magasin de ce nom.'],
      [{ status: 422, body: { code: 'store-limit' } }, 'Vous avez déjà 20 magasins.'],
      ['offline' as const, 'Listo ne répond pas. Réessayez dans un instant.'],
    ])('should say why it was not created: %o', async (reply, text) => {
      await form((next) => next.on(CREATE, reply));

      await userEvent.type(field(), 'Monoprix{Enter}');

      expect(await message(text)).toBeInTheDocument();
      await userEvent.type(field(), 's');
      expect(screen.queryByText(text, { selector: ':not([aria-live])' })).not.toBeInTheDocument();
    });
  });
});
