import { provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { Platform, type ShareOutcome } from '@core/platform/platform';
import { UpdateHold } from '@core/pwa/update-hold';
import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { ThemeStore } from '@core/theme/theme-store';
import { DeviceLabel } from '@core/webauthn/device-label';
import { PasskeyCeremony } from '@core/webauthn/passkey-ceremony';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../public/i18n/account/fr.json';
import notebook from '../../../../public/i18n/notebook/fr.json';
import { AccountPage } from './account-page';

const MEMBERS = 'GET /api/household/members';
const PASSKEYS = 'GET /api/passkeys';
const INVITATION = 'POST /api/household/invitations';
const OFFLINE_TEXT = 'Listo ne répond pas. Réessayez dans un instant.';

describe('AccountPage', () => {
  const signOut = vi.fn<() => Promise<boolean>>();
  const share = vi.fn<(url: string) => Promise<ShareOutcome>>();
  const copy = vi.fn<(text: string) => Promise<boolean>>();
  const preference = signal<'system' | 'light' | 'dark'>('system');
  const set = vi.fn((value: 'system' | 'light' | 'dark') => preference.set(value));
  let navigate: ReturnType<typeof vi.spyOn>;
  const status = signal<SessionStatus>('ready');
  const unanswered = signal(false);
  const reload = vi.fn();
  let api: FakeApi;

  const renderPage = async (): Promise<void> => {
    await render(AccountPage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'account/fr': french, 'notebook/fr': notebook } })],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideRouter([]),
        provideTranslocoScope('account', 'notebook'),
        { provide: Platform, useValue: { share, copy } },
        { provide: ThemeStore, useValue: { preference, set } },
        { provide: PasskeyCeremony, useValue: { isSupported: () => true } },
        { provide: DeviceLabel, useValue: { for: () => 'Mac de Alex' } },
        {
          provide: SessionStore,
          useValue: {
            signOut,
            status,
            unanswered,
            reload,
            enrolment: signal(undefined),
            member: signal({ id: 'm1', firstName: 'Alex' }),
            household: signal({ id: 'h1', name: 'Maison' }),
          },
        },
      ],
      configureTestBed: (testBed) => {
        navigate = vi.spyOn(testBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      },
    });
  };

  const click = async (name: string): Promise<void> => userEvent.click(await screen.findByRole('button', { name }));
  const invitation = { status: 201, body: { token: 'tok', expiresAt: '2026-12-29T10:00:00Z' } };

  beforeEach(() => {
    preference.set('system');
    status.set('ready');
    unanswered.set(false);
    reload.mockClear();
    set.mockClear();
    signOut.mockReset().mockResolvedValue(true);
    share.mockReset().mockResolvedValue('shared');
    copy.mockReset().mockResolvedValue(true);
    api = fakeApi();
    api.on(MEMBERS, {
      body: [
        { id: 'm1', firstName: 'Alex', self: true, joinedAt: '2026-11-15T10:00:00Z' },
        { id: 'm2', firstName: 'Sam', self: false, joinedAt: '2026-11-16T10:00:00Z' },
      ],
    });
    api.on(PASSKEYS, { body: [] });
    api.on(INVITATION, invitation);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('should show the profile and the household', async () => {
    await renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: 'Compte' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour à la liste' })).toHaveAttribute('href', '/');
    expect(screen.getByText('Foyer Maison')).toBeInTheDocument();
    expect(await screen.findByText('a rejoint le 16 nov.')).toBeInTheDocument();
    expect(screen.getByText('vous')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should say what it cannot show while the session could not be confirmed, and ask again', async () => {
    unanswered.set(true);
    await renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);
    await click('Réessayer');

    expect(reload).toHaveBeenCalledOnce();
  });

  it('should leave for the sign-in once the session turns out to be closed', async () => {
    await renderPage();

    status.set('signed-out');
    TestBed.tick();

    expect(navigate).toHaveBeenCalledWith('/sign-in');
  });

  it('should offer to load again when the members do not come', async () => {
    api.on(MEMBERS, 'offline', { body: [] });
    await renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);

    await click('Réessayer');

    await vi.waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  const trophies = (earned: Record<string, string>, streak: number): object => ({
    streak,
    weekListDone: false,
    weekMenuDone: false,
    stickers: ['first-list', 'together', 'menu-kept', 'express', 'from-the-future'].map((code) => ({
      code,
      earnedAt: earned[code],
      progress: 0,
      goal: 1,
    })),
  });

  it('should show the last three trophies, their count and the streak', async () => {
    api.on('GET /api/notebook', {
      body: trophies(
        {
          'first-list': '2026-11-15T10:00:00Z',
          together: '2026-11-16T10:00:00Z',
          'menu-kept': '2026-12-06T10:00:00Z',
          express: '2026-12-13T10:00:00Z',
        },
        5,
      ),
    });
    await renderPage();

    const link = await screen.findByRole('link', { name: /4 trophées sur 4/ });
    expect(link).toHaveAttribute('href', '/notebook');
    expect(link).toHaveTextContent('5 semaines bouclées d’affilée');
    expect(screen.getByText('Express')).toBeInTheDocument();
    expect(screen.queryByText('Première liste')).not.toBeInTheDocument();
  });

  it.each([
    [1, true],
    [0, false],
  ])('should count one trophy in the singular with a streak of %i', async (streak, told) => {
    api.on('GET /api/notebook', { body: trophies({ together: '2026-11-16T10:00:00Z' }, streak) });
    await renderPage();

    const link = await screen.findByRole('link', { name: /1 trophée sur 4/ });
    expect(link.textContent!.includes('1 semaine bouclée')).toBe(told);
  });

  it('should lead to the trophies before they are read, with no badge', async () => {
    api.on('GET /api/notebook', 'offline');
    await renderPage();

    expect(await screen.findByRole('link', { name: 'Voir les trophées' })).toHaveAttribute('href', '/notebook');
  });

  it('should change the appearance', async () => {
    await renderPage();

    await userEvent.click(await screen.findByRole('radio', { name: 'Sombre' }));

    expect(set).toHaveBeenCalledWith('dark');
    expect(screen.getByRole('radio', { name: 'Sombre' })).toBeChecked();
  });

  it('should sign out and go to the sign-in screen', async () => {
    await renderPage();

    await click('Se déconnecter');

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/sign-in'));
  });

  it('should stay and say so when the sign-out fails', async () => {
    signOut.mockResolvedValue(false);
    await renderPage();

    await click('Se déconnecter');

    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('should not sign out twice', async () => {
    signOut.mockReturnValue(new Promise(() => undefined));
    await renderPage();

    await userEvent.dblClick(await screen.findByRole('button', { name: 'Se déconnecter' }));

    expect(signOut).toHaveBeenCalledOnce();
  });

  describe('invitation', () => {
    const open = async (): Promise<void> => {
      await renderPage();
      await click('Inviter quelqu’un');
    };
    const link = (): Promise<HTMLElement> => screen.findByText(`${location.host}/i#tok`);

    it('should create a link and share it, then close', async () => {
      await open();
      expect(await link()).toBeInTheDocument();

      await click('Partager le lien');

      expect(share).toHaveBeenCalledWith(`${location.origin}/i#tok`);
      await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it.each<ShareOutcome>(['cancelled', 'copied', 'failed'])('should stay open when sharing is %s', async (outcome) => {
      share.mockResolvedValue(outcome);
      await open();

      await click('Partager le lien');

      expect(screen.getByRole('dialog', { name: 'Inviter quelqu’un' })).toBeInTheDocument();
      expect(screen.queryAllByRole('button', { name: 'Lien copié' })).toHaveLength(outcome === 'copied' ? 1 : 0);
      expect(screen.queryAllByRole('alert')).toHaveLength(outcome === 'failed' ? 1 : 0);
    });

    it('should copy the link', async () => {
      await open();

      await click('Copier le lien');

      expect(copy).toHaveBeenCalledWith(`${location.origin}/i#tok`);
      expect(await screen.findByRole('button', { name: 'Lien copié' })).toBeInTheDocument();
    });

    it('should say when the link cannot be copied', async () => {
      copy.mockResolvedValue(false);
      await open();

      await click('Copier le lien');

      expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de copier. Sélectionnez le lien.');
    });

    it('should ask for the link again', async () => {
      api.on(INVITATION, 'offline', invitation);
      await open();
      expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);

      await click('Réessayer');

      expect(await link()).toBeInTheDocument();
    });

    it('should close', async () => {
      await open();

      await click('Fermer');

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('should not ask for the invitation twice, and show it pending', async () => {
    api.on(INVITATION, 'offline');
    await renderPage();
    await click('Inviter quelqu’un');
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    const release = api.hold(INVITATION);

    await userEvent.dblClick(retry);

    expect(retry).toBeDisabled();
    expect(api.routes().filter((route) => route === INVITATION)).toHaveLength(2);
    release(invitation);
    expect(await screen.findByRole('button', { name: 'Partager le lien' })).toBeInTheDocument();
  });

  it('should hold updates while the invitation is open', async () => {
    await renderPage();
    const hold = TestBed.inject(UpdateHold);
    await click('Inviter quelqu’un');
    await screen.findByRole('button', { name: 'Partager le lien' });
    expect(hold.held()).toBe(true);

    await click('Fermer');

    await vi.waitFor(() => expect(hold.held()).toBe(false));
  });

  it('should hold updates while signing out', async () => {
    let release: () => void = () => undefined;
    signOut.mockReturnValue(new Promise((resolve) => (release = () => resolve(true))));
    await renderPage();

    await click('Se déconnecter');

    expect(TestBed.inject(UpdateHold).held()).toBe(true);
    release();
    await vi.waitFor(() => expect(TestBed.inject(UpdateHold).held()).toBe(false));
  });

  it('should move the focus to the heading', async () => {
    await renderPage();

    await vi.waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Compte' })).toHaveFocus());
  });
});
