import { provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { Router, provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { PasskeyCeremony, type PasskeyOutcome } from '@core/webauthn/passkey-ceremony';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/enrolment/fr.json';
import { SignInPage } from './sign-in-page';

const FAILED = 'Face ID n’a pas fonctionné.';

describe('SignInPage', () => {
  const authenticate = vi.fn<() => Promise<PasskeyOutcome>>();
  const refresh = vi.fn<() => Promise<SessionStatus>>();
  let navigate: ReturnType<typeof vi.spyOn>;

  const renderPage = async (supported = true): Promise<void> => {
    await render(SignInPage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'enrolment/fr': french } })],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideRouter([]),
        provideTranslocoScope('enrolment'),
        { provide: PasskeyCeremony, useValue: { authenticate, isSupported: () => supported } },
        { provide: SessionStore, useValue: { refresh, enrolment: signal(undefined) } },
      ],
      configureTestBed: (testBed) => {
        navigate = vi.spyOn(testBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      },
    });
  };

  const button = (name = 'Se connecter avec Face ID'): Promise<HTMLElement> => screen.findByRole('button', { name });

  beforeEach(() => {
    authenticate.mockReset().mockResolvedValue('ok');
    refresh.mockReset().mockResolvedValue('ready');
  });

  it('should offer Face ID and the recovery code', async () => {
    await renderPage();

    expect(await button()).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Utiliser le code de secours' })).toHaveAttribute('href', '/recovery');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should open the screen of the session once signed in', async () => {
    refresh.mockResolvedValue('without-household');
    await renderPage();

    await userEvent.click(await button());

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/welcome'));
  });

  it.each<PasskeyOutcome>(['refused', 'failed'])('should allow a retry when Face ID is %s', async (outcome) => {
    authenticate.mockResolvedValueOnce(outcome);
    await renderPage();

    await userEvent.click(await button());

    expect(await screen.findByRole('alert')).toHaveTextContent(FAILED);
    await userEvent.click(await button('Réessayer avec Face ID'));
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should show nothing when Face ID is cancelled', async () => {
    authenticate.mockResolvedValue('cancelled');
    await renderPage();

    await userEvent.click(await button());

    expect(await button()).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('should not start twice on a double tap', async () => {
    authenticate.mockReturnValue(new Promise(() => undefined));
    await renderPage();

    await userEvent.dblClick(await button());

    expect(authenticate).toHaveBeenCalledOnce();
    expect(await button()).toBeDisabled();
  });

  it('should say that a browser without passkeys cannot sign in', async () => {
    await renderPage(false);

    expect(await screen.findByRole('alert')).toHaveTextContent('Ce navigateur ne gère pas les clés d’accès.');
    expect(await button()).toBeDisabled();
  });
});
