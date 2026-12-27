import { provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { UpdateHold } from '@core/pwa/update-hold';
import { SessionStore } from '@core/session/session-store';
import { DeviceLabel } from '@core/webauthn/device-label';
import { PasskeyCeremony, type PasskeyOutcome } from '@core/webauthn/passkey-ceremony';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/account/fr.json';
import { AccountPasskeys } from './account-passkeys';

const PASSKEYS = 'GET /api/passkeys';
const DELETE = 'DELETE /api/passkeys/k2';
const NEW_CODE = 'POST /api/recovery-code';
const OFFLINE_TEXT = 'Listo ne répond pas. Réessayez dans un instant.';
const ADD = 'Ajouter une clé d’accès';
const BIN = 'Supprimer iPad d’Alex';
const ROW = /^iPad d’Alex\s*Clé créée le 16 nov\.$/;
const CONFIRM = { name: 'Supprimer' };

const current = { id: 'k1', label: 'iPhone d’Alex', createdAt: '2026-11-15T10:00:00Z', current: true };
const other = { id: 'k2', label: 'iPad d’Alex', createdAt: '2026-11-16T10:00:00Z', current: false };

describe('AccountPasskeys', () => {
  const register = vi.fn<(label: string) => Promise<PasskeyOutcome>>();
  let api: FakeApi;
  let supported: boolean;

  const renderSection = async (): Promise<void> => {
    await render(AccountPasskeys, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'account/fr': french } })],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideTranslocoScope('account'),
        { provide: PasskeyCeremony, useValue: { register, isSupported: () => supported } },
        { provide: DeviceLabel, useValue: { for: (name: string) => `Mac de ${name}` } },
        { provide: SessionStore, useValue: { member: signal({ id: 'm1', firstName: 'Alex' }) } },
      ],
    });
  };

  const click = async (name: string | RegExp): Promise<void> =>
    userEvent.click(await screen.findByRole('button', { name }));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T12:00:00Z') });
    supported = true;
    register.mockReset().mockResolvedValue('ok');
    api = fakeApi();
    api.on(PASSKEYS, { body: [current, other] });
    api.on(DELETE, { status: 204 });
    api.on(NEW_CODE, { body: { code: 'AAAA-BBBB-CCCC' } });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('should list the passkeys, the current one without a way to delete it', async () => {
    api.on(PASSKEYS, {
      body: [current, other, { ...other, id: 'k3', label: 'Mac', lastUsedAt: '2026-12-19T10:00:00Z' }],
    });
    await renderSection();

    expect(await screen.findByText('Cet appareil, clé créée le 15 nov.')).toBeInTheDocument();
    expect(screen.getByText('Clé créée le 16 nov.')).toBeInTheDocument();
    expect(screen.getByText('Dernière connexion il y a 3 jours')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer iPhone d’Alex' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: BIN })).toBeInTheDocument();
  });

  it('should keep the only passkey', async () => {
    api.on(PASSKEYS, { body: [{ ...other, current: false }] });
    await renderSection();

    await screen.findByText('iPad d’Alex');
    expect(screen.queryByRole('button', { name: BIN })).not.toBeInTheDocument();
  });

  it('should offer to load the passkeys again', async () => {
    api.on(PASSKEYS, 'offline', { body: [current] });
    await renderSection();
    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);

    await click('Réessayer');

    expect(await screen.findByText('iPhone d’Alex')).toBeInTheDocument();
  });

  it('should add a passkey and list it', async () => {
    api.on(PASSKEYS, { body: [current] }, { body: [current, other] });
    await renderSection();

    await click(ADD);

    expect(register).toHaveBeenCalledWith('Mac de Alex');
    expect(await screen.findByRole('button', { name: ROW })).toBeInTheDocument();
  });

  it.each<[PasskeyOutcome, string | undefined]>([
    ['cancelled', undefined],
    ['exists', 'Cet appareil a déjà une clé d’accès.'],
    ['failed', 'La clé d’accès n’a pas pu être créée. Réessayez.'],
  ])('should handle a passkey that is %s', async (outcome, message) => {
    register.mockResolvedValue(outcome);
    await renderSection();

    await click(ADD);

    expect(await screen.findByRole('button', { name: ADD })).toBeEnabled();
    if (message) {
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
    } else {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    }
  });

  it('should not add twice', async () => {
    register.mockReturnValue(new Promise(() => undefined));
    await renderSection();

    await userEvent.dblClick(await screen.findByRole('button', { name: ADD }));

    expect(register).toHaveBeenCalledOnce();
  });

  it('should not offer to add one without passkey support', async () => {
    supported = false;
    await renderSection();

    expect(await screen.findByRole('button', { name: ADD })).toBeDisabled();
  });

  it('should ask before deleting, and keep the passkey on the way out', async () => {
    await renderSection();

    await click(BIN);
    expect(screen.getByRole('dialog', { name: 'Supprimer iPad d’Alex\u202f?' })).toHaveTextContent(
      'Sans cette clé, l’appareil qui l’utilise devra en créer une nouvelle pour rouvrir Listo.',
    );
    await click('Annuler');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.routes()).toEqual([PASSKEYS]);
  });

  it('should ask the same from a touch on the row', async () => {
    await renderSection();

    await click(ROW);

    expect(screen.getByRole('dialog', { name: 'Supprimer iPad d’Alex\u202f?' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^iPhone/ })).not.toBeInTheDocument();
  });

  it('should close the confirmation', async () => {
    await renderSection();
    await click(BIN);

    await click('Fermer');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([{ status: 204 }, { status: 404 }])('should delete and list again (%o)', async (reply) => {
    api.on(PASSKEYS, { body: [current, other] }, { body: [current] });
    api.on(DELETE, reply);
    await renderSection();
    await click(BIN);

    await click('Supprimer');

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: ROW })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: ADD })).toHaveFocus();
  });

  it.each([
    [{ status: 422, body: { code: 'last-passkey' } }, 'C’est la dernière clé d’accès, elle reste.'],
    ['offline' as const, OFFLINE_TEXT],
  ])('should say why a passkey stays (%o)', async (reply, message) => {
    api.on(DELETE, reply);
    await renderSection();
    await click(BIN);

    await click('Supprimer');

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', CONFIRM)).toBeEnabled();
  });

  it('should not delete twice, nor close meanwhile', async () => {
    const release = api.hold(DELETE);
    await renderSection();
    await click(BIN);

    await userEvent.dblClick(screen.getByRole('button', CONFIRM));
    await userEvent.keyboard('{Escape}');

    expect(api.routes()).toEqual([PASSKEYS, DELETE]);
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled();
    release({ status: 204 });
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('should replace the recovery code and show it', async () => {
    await renderSection();

    await click('Générer un nouveau code');

    expect(await screen.findByText('AAAA-BBBB-CCCC')).toBeInTheDocument();
    expect(screen.getByText('Notez-le en lieu sûr. L’ancien ne fonctionne plus.')).toBeInTheDocument();
  });

  it('should say when the code cannot be replaced', async () => {
    api.on(NEW_CODE, 'offline');
    await renderSection();

    await click('Générer un nouveau code');

    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);
    expect(screen.getByRole('button', { name: 'Générer un nouveau code' })).toBeEnabled();
  });

  it('should not replace the code twice', async () => {
    api.hold(NEW_CODE);
    await renderSection();

    await userEvent.dblClick(await screen.findByRole('button', { name: 'Générer un nouveau code' }));

    expect(api.routes()).toEqual([PASSKEYS, NEW_CODE]);
  });

  it('should take the old code off the screen before asking for a new one', async () => {
    await renderSection();
    await click('Générer un nouveau code');
    await screen.findByText('AAAA-BBBB-CCCC');
    const release = api.hold(NEW_CODE);

    await click('Générer un nouveau code');

    expect(screen.queryByText('AAAA-BBBB-CCCC')).not.toBeInTheDocument();
    release({ body: { code: 'DDDD-EEEE-FFFF' } });
    expect(await screen.findByText('DDDD-EEEE-FFFF')).toBeInTheDocument();
  });

  it('should hold updates while a code is displayed', async () => {
    await renderSection();
    expect(TestBed.inject(UpdateHold).held()).toBe(false);

    await click('Générer un nouveau code');
    await screen.findByText('AAAA-BBBB-CCCC');

    await vi.waitFor(() => expect(TestBed.inject(UpdateHold).held()).toBe(true));
  });

  it('should hold updates while the deletion is being asked', async () => {
    await renderSection();

    await click(BIN);
    expect(TestBed.inject(UpdateHold).held()).toBe(true);
    await click('Annuler');

    expect(TestBed.inject(UpdateHold).held()).toBe(false);
  });

  it('should hold updates while a passkey is being added', async () => {
    register.mockReturnValue(new Promise(() => undefined));
    await renderSection();

    await click(ADD);

    expect(TestBed.inject(UpdateHold).held()).toBe(true);
  });
});
