import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { WakeLock } from '@core/wake-lock/wake-lock';

import type { FakeApi } from '@shared/testing/fake-api';
import { type FakeStreams, fakeEventSource } from '@shared/testing/fake-events';
import { SAM, listApi, listItem, sessionStub, shoppingList, storeOverview } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import formFrench from '../../../../../public/i18n/stores/fr.json';
import { ListFeedbackStore } from '../feedback/list-feedback-store';
import { ListPage } from './list-page';

const STORES = 'GET /api/stores';
const CREATE = 'POST /api/stores';
const LIDL = storeOverview('s1', 'Lidl', { left: 1 });
const AUCHAN = storeOverview('s2', 'Auchan', { left: 1 });
const STARTED = { startedAt: '2026-12-22T09:00:00Z' };
const EGGS = listItem('eggs', { name: 'Œufs' });

describe('ListPage, several stores', () => {
  let api: FakeApi;
  let streams: FakeStreams;

  const click = async (name: string | RegExp): Promise<void> =>
    userEvent.click(await screen.findByRole('button', { name }));
  const hear = (type: string, storeId: string, extra: object = {}): void => {
    streams.last().send({ type, storeId, listId: 'l1', revision: 2, author: SAM, ...extra });
    TestBed.tick();
  };
  const switchTo = async (from: string, to: RegExp): Promise<void> => {
    await click(from);
    await click(to);
  };

  const open = async (setup?: (next: FakeApi) => void): Promise<void> => {
    streams = fakeEventSource();
    api = listApi([listItem('milk', { name: 'Lait' })], STARTED);
    api.on(STORES, { body: [LIDL, AUCHAN] });
    api.on('GET /api/list?storeId=s2', {
      body: shoppingList([{ ...EGGS, id: 'eggs-2', quantity: 4 }], { id: 'l2' }),
    });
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
    await screen.findAllByRole('button', { name: /Lait/ });
  };

  beforeEach(() => vi.spyOn(WakeLock.prototype, 'hold').mockReturnValue(() => undefined));

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ['the member switches', async (): Promise<void> => switchTo('Lidl', /^Auchan/)],
    [
      'the store is removed elsewhere',
      async (): Promise<void> => {
        api.on(STORES, { body: [AUCHAN] });
        hear('store-changed', 's1');
      },
    ],
  ])('should drop the news of a store when %s', async (_case, leave) => {
    await open();
    hear('item-added', 's1', { item: listItem('rice', { name: 'Riz' }), ...STARTED });
    expect(await screen.findByText('Sam a ajouté Riz')).toBeInTheDocument();

    await leave();

    expect(await screen.findByRole('button', { name: /^Œufs/ })).toBeInTheDocument();
    expect(screen.queryByText('Sam a ajouté Riz')).not.toBeInTheDocument();
  });

  it('should close the sheet of an article when its store is gone, whatever the next list holds', async () => {
    await open((next) =>
      next.on('POST /api/list/items?storeId=s1', { body: { listId: 'l1', revision: 2, item: EGGS } }),
    );
    TestBed.inject(ShoppingListStore).add({ articleId: 'a-eggs', quantity: 1 }, EGGS as never);
    await click(/^Œufs/);
    expect(screen.getByRole('dialog', { name: 'Œufs' })).toBeInTheDocument();
    api.on(STORES, { body: [AUCHAN] });

    hear('store-changed', 's1');

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('Ce magasin a été supprimé sur un autre appareil.')).toBeInTheDocument();
  });

  it('should keep the sheet of the stores while a new one is being created', async () => {
    await open();
    const release = api.hold(CREATE);
    await click('Lidl');
    await click('Ajouter un magasin');
    await userEvent.type(screen.getByRole('textbox', { name: 'Nom du magasin' }), 'Monoprix{Enter}');

    expect(screen.queryByRole('button', { name: 'Fermer' })).not.toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: /^Auchan/ })).toBeDisabled();
    release({ status: 422, body: { code: 'store-limit' } });

    expect(await screen.findByRole('button', { name: 'Fermer' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Auchan/ })).toBeEnabled();
  });

  it.each([
    [
      'the chosen store is gone: the next one is copied',
      { status: 404, body: { code: 'store-not-found' } },
      'Les rayons reprennent l’ordre d’Auchan. Vous pourrez l’ajuster ensuite.',
    ],
    [
      'the answer is lost: it may have been created',
      'offline' as const,
      'Listo ne répond pas. Réessayez dans un instant.',
    ],
  ])('should read the stores again when %s', async (_case, reply, text) => {
    await open((next) => next.on(CREATE, reply));
    await click('Lidl');
    await click('Ajouter un magasin');
    api.on(STORES, { body: [AUCHAN, storeOverview('s3', 'Pharmacie')] });

    await userEvent.type(screen.getByRole('textbox', { name: 'Nom du magasin' }), 'Monoprix{Enter}');

    expect(await screen.findByRole('button', { name: /^Pharmacie/ })).toBeInTheDocument();
    expect(await screen.findByText(text, { selector: ':not([aria-live])' })).toBeInTheDocument();
  });

  it('should leave a finish sheet when its store is gone', async () => {
    await open((next) => {
      const taken = listItem('milk', { name: 'Lait', takenBy: SAM, takenAt: STARTED.startedAt });
      next.on('GET /api/list?storeId=s1', { body: shoppingList([taken], STARTED) });
      next.on('POST /api/list/completion', { status: 404, body: { code: 'store-not-found' } });
    });
    await click('Terminer les courses');
    api.on(STORES, { body: [AUCHAN] });
    api.on('GET /api/list?storeId=s1', { status: 404, body: { code: 'store-not-found' } });

    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Terminer les courses' }));

    expect(await screen.findByRole('button', { name: /^Œufs/ })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Auchan' })).toBeInTheDocument();
  });
});
