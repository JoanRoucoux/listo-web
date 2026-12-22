import { provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import type { SessionEnrolment, SessionMember } from '@core/api-client/listoAPI.schemas';
import { Platform } from '@core/platform/platform';
import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { DeviceLabel } from '@core/webauthn/device-label';
import { PasskeyCeremony, type PasskeyOutcome } from '@core/webauthn/passkey-ceremony';

import { iconOfButton } from '@shared/testing/button-icon';
import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/enrolment/fr.json';
import { RecoveryPage } from './recovery-page';

const START = 'POST /api/recovery';
const COMPLETION = 'POST /api/enrolments/completion';
const REFUSED = 'Ce code ne fonctionne pas.';
const OFFLINE_TEXT = 'Listo ne répond pas. Réessayez dans un instant.';
const OVER = 'Cela a pris trop de temps. Entrez à nouveau le code.';
const NOT_CREATED = 'La clé d’accès n’a pas pu être créée. Réessayez.';

describe('RecoveryPage', () => {
  const register = vi.fn<(label: string) => Promise<PasskeyOutcome>>();
  const refresh = vi.fn<() => Promise<SessionStatus>>();
  const signOut = vi.fn<() => Promise<boolean>>();
  const enrolment = signal<SessionEnrolment | undefined>(undefined);
  const member = signal<SessionMember | undefined>({ id: 'm1', firstName: 'Sam' });
  let navigate: ReturnType<typeof vi.spyOn>;
  let api: FakeApi;

  let passkeyIcon: 'face-id' | 'key';

  const renderPage = async (supported = true): Promise<ComponentFixture<RecoveryPage>> => {
    const { fixture } = await render(RecoveryPage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'enrolment/fr': french } })],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideRouter([]),
        provideTranslocoScope('enrolment'),
        { provide: PasskeyCeremony, useValue: { register, isSupported: () => supported } },
        { provide: DeviceLabel, useValue: { for: (name: string) => `iPhone de ${name}` } },
        { provide: Platform, useValue: { copy: () => Promise.resolve(true), passkeyIcon: () => passkeyIcon } },
        { provide: SessionStore, useValue: { enrolment, member, refresh, signOut } },
      ],
      configureTestBed: (testBed) => {
        navigate = vi.spyOn(testBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      },
    });
    return fixture;
  };

  const field = (): Promise<HTMLElement> => screen.findByRole('textbox', { name: 'Code de secours' });
  const next = (): Promise<HTMLElement> => screen.findByRole('button', { name: 'Continuer' });
  const create = (): Promise<HTMLElement> => screen.findByRole('button', { name: 'Créer ma clé d’accès' });
  const enter = async (code: string): Promise<void> => {
    await userEvent.clear(await field());
    await userEvent.type(await field(), code);
    await userEvent.click(await next());
  };
  const resume = (passkeyCreated = false): void => enrolment.set({ kind: 'recovery', passkeyCreated });

  beforeEach(() => {
    enrolment.set(undefined);
    passkeyIcon = 'key';
    member.set({ id: 'm1', firstName: 'Sam' });
    register.mockReset().mockResolvedValue('ok');
    refresh.mockReset().mockResolvedValue('enrolling');
    signOut.mockReset().mockResolvedValue(true);
    api = fakeApi();
    api.on(START, { status: 204 });
    api.on(COMPLETION, { body: { code: 'AAAA-BBBB-CCCC' } });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('should ask for the code, then for a new passkey, then give the new code', async () => {
    await renderPage();
    expect(await next()).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Revenir à la clé d’accès' })).toHaveAttribute('href', '/sign-in');

    await enter('4f7k 2qmd9xht');

    expect(await screen.findByRole('heading', { name: 'Créez une nouvelle clé d’accès' })).toBeInTheDocument();
    expect(api.calls).toEqual([{ route: START, body: { code: '4f7k 2qmd9xht' } }]);
    await userEvent.click(await create());
    expect(register).toHaveBeenCalledWith('iPhone de Sam');
    expect(await screen.findByText('AAAA-BBBB-CCCC')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'C’est noté' }));
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/'));
  });

  it('should refuse a code that has not twelve characters without asking the server', async () => {
    await renderPage();

    await enter('4F7K-2QMD');

    expect(await screen.findByRole('alert')).toHaveTextContent(REFUSED);
    expect(api.calls).toEqual([]);
    await userEvent.type(await field(), '9');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should not send an empty code with the keyboard', async () => {
    await renderPage();

    await userEvent.type(await field(), '{Enter}');

    expect(api.calls).toEqual([]);
  });

  it('should stay when the limited session cannot be ended', async () => {
    resume();
    register.mockResolvedValue('exists');
    signOut.mockResolvedValue(false);
    await renderPage();
    await userEvent.click(await create());

    await userEvent.click(await screen.findByRole('button', { name: 'Se connecter avec ma clé d’accès' }));

    await vi.waitFor(() => expect(signOut).toHaveBeenCalledOnce());
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    ['refused', { status: 422, body: { code: 'recovery-code-refused' } }, REFUSED],
    ['throttled', { status: 429 }, 'Trop de tentatives. Attendez quelques minutes avant de réessayer.'],
    ['unreachable', 'offline' as const, OFFLINE_TEXT],
  ])('should explain a %s code', async (_, reply, message) => {
    api.on(START, reply);
    await renderPage();

    await enter('4F7K-2QMD-9XHT');

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(await next()).toBeEnabled();
  });

  it('should not send the code twice', async () => {
    const release = api.hold(START);
    await renderPage();

    await enter('4F7K-2QMD-9XHT');
    await userEvent.type(await field(), '{Enter}');

    expect(api.routes()).toEqual([START]);
    expect(await next()).toBeDisabled();
    release({ status: 204 });
    expect(await create()).toBeInTheDocument();
  });

  it('should stay on the code when the session cannot be read back', async () => {
    refresh.mockResolvedValue('unreachable');
    await renderPage();

    await enter('4F7K-2QMD-9XHT');

    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);
  });

  it('should resume a recovery at the passkey', async () => {
    resume();
    await renderPage();

    expect(await create()).toBeEnabled();
    expect(api.calls).toEqual([]);
  });

  it('should complete at once when the passkey already exists', async () => {
    resume(true);
    await renderPage();

    expect(await screen.findByText('AAAA-BBBB-CCCC')).toBeInTheDocument();
  });

  it('should stay quiet when Face ID is cancelled', async () => {
    resume();
    register.mockResolvedValue('cancelled');
    await renderPage();

    await userEvent.click(await create());

    await vi.waitFor(async () => expect(await create()).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should send a phone that already has a passkey to Face ID', async () => {
    resume();
    register.mockResolvedValue('exists');
    await renderPage();

    await userEvent.click(await create());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cet appareil a déjà une clé d’accès. Connectez-vous avec elle.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Se connecter avec ma clé d’accès' }));
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/sign-in'));
    expect(signOut).toHaveBeenCalledOnce();
  });

  it('should draw the passkey of the device on every button of the new passkey', async () => {
    passkeyIcon = 'face-id';
    resume();
    register.mockResolvedValue('exists');
    const fixture = await renderPage();

    expect(await iconOfButton(fixture, 'Créer ma clé d’accès')).toBe('face-id');
    await userEvent.click(await create());
    expect(await iconOfButton(fixture, 'Se connecter avec ma clé d’accès')).toBe('face-id');
  });

  it('should explain a failed passkey', async () => {
    resume();
    register.mockResolvedValue('failed');
    await renderPage();

    await userEvent.click(await create());

    expect(await screen.findByRole('alert')).toHaveTextContent(NOT_CREATED);
    expect(await create()).toBeEnabled();
  });

  it('should ask for the code again when the session is over', async () => {
    resume();
    register.mockResolvedValue('failed');
    refresh.mockResolvedValue('signed-out');
    await renderPage();

    await userEvent.click(await create());

    expect(await field()).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(OVER);
  });

  it.each([
    ['the session is refused', { status: 401 }, OVER],
    ['no passkey is found', { status: 422, body: { code: 'passkey-missing' } }, NOT_CREATED],
  ])('should step back when %s at completion', async (_, reply, message) => {
    resume();
    api.on(COMPLETION, reply);
    await renderPage();

    await userEvent.click(await create());

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('should offer to finish again when the completion cannot be reached', async () => {
    resume(true);
    api.on(COMPLETION, 'offline', { body: { code: 'AAAA-BBBB-CCCC' } });
    await renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByText('AAAA-BBBB-CCCC')).toBeInTheDocument();
  });

  it('should say that a browser without passkeys cannot create one', async () => {
    resume();
    await renderPage(false);

    expect(await screen.findByRole('alert')).toHaveTextContent('Ce navigateur ne gère pas les clés d’accès.');
    expect(await create()).toBeDisabled();
  });

  it.each<PasskeyOutcome>(['failed', 'exists'])(
    'should complete when a %s creation did reach the server',
    async (outcome) => {
      resume();
      register.mockResolvedValue(outcome);
      refresh.mockImplementation(() => {
        resume(true);
        return Promise.resolve('enrolling');
      });
      await renderPage();

      await userEvent.click(await create());

      expect(await screen.findByText('AAAA-BBBB-CCCC')).toBeInTheDocument();
    },
  );

  it.each([false, true])('should let the session be left (finish: %s)', async (finishing) => {
    resume(finishing);
    api.on(COMPLETION, 'offline');
    await renderPage();

    await userEvent.click(await screen.findByRole('button', { name: 'Revenir à la connexion' }));

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/sign-in'));
    expect(signOut).toHaveBeenCalledOnce();
  });

  it('should say when the session cannot be left', async () => {
    resume();
    signOut.mockResolvedValue(false);
    await renderPage();

    await userEvent.click(await screen.findByRole('button', { name: 'Revenir à la connexion' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('should refresh the session before starting over on a refused completion', async () => {
    resume(true);
    api.on(COMPLETION, { status: 401 });
    await renderPage();

    expect(await field()).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('should keep the first name for the passkey after the network drops', async () => {
    resume();
    register.mockResolvedValue('failed');
    refresh.mockImplementation(() => {
      member.set(undefined);
      return Promise.resolve('unreachable');
    });
    await renderPage();

    await userEvent.click(await create());
    await screen.findByRole('alert');
    await userEvent.click(await create());

    expect(register.mock.calls).toEqual([['iPhone de Sam'], ['iPhone de Sam']]);
  });

  it.each([
    [401, 'ready', '/'],
    [403, 'without-household', '/welcome'],
  ] as const)('should go home when a lost completion had gone through (%s)', async (code, status, home) => {
    resume(true);
    api.on(COMPLETION, 'offline', { status: code });
    await renderPage();
    refresh.mockResolvedValue(status);

    await userEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(home));
    expect(screen.queryByText(OVER)).not.toBeInTheDocument();
  });

  it('should still name the device when the session has no member yet', async () => {
    resume();
    member.set(undefined);
    await renderPage();

    await userEvent.click(await create());

    expect(register).toHaveBeenCalledWith('iPhone de ');
  });
});
