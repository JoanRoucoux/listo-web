import { TestBed } from '@angular/core/testing';

import { screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { UpdateHold } from '@core/pwa/update-hold';
import type { PasskeyOutcome } from '@core/webauthn/passkey-ceremony';

import { iconOfButton } from '@shared/testing/button-icon';

import {
  COMPLETION,
  type LinkPageHarness,
  OFFLINE_TEXT,
  PREVIEW,
  START,
  UNUSABLE,
  linkPageHarness,
} from './link-page-harness';

const EXISTS = 'Cet appareil a déjà votre clé d’accès.';
const CONTINUE = 'Continuer avec ma clé d’accès';
const LEAVE = 'Revenir à la connexion';
const SIGN_IN = 'Se connecter avec ma clé d’accès';

describe('LinkPage interrupted', () => {
  let page: LinkPageHarness;

  const limited = (passkeyCreated = false): void => {
    page.status.set('enrolling');
    page.enrolment.set({ kind: 'founder', passkeyCreated });
  };
  const serverHasThePasskey = (): void => {
    page.refresh.mockImplementation(() => {
      limited(true);
      return Promise.resolve('enrolling');
    });
  };
  const click = async (name: string): Promise<void> => userEvent.click(await screen.findByRole('button', { name }));

  beforeEach(() => {
    page = linkPageHarness();
  });

  afterEach(() => vi.unstubAllGlobals());

  describe('reopened without the token and without a passkey', () => {
    beforeEach(() => limited());

    it('should draw the passkey of the device on every button of a resumed enrolment', async () => {
      page.passkeyIcon = 'face-id';
      page.register.mockResolvedValue('exists');
      const fixture = await page.render(null);

      expect(await iconOfButton(fixture, 'Créer ma clé d’accès')).toBe('face-id');
      await click('Créer ma clé d’accès');
      expect(await iconOfButton(fixture, CONTINUE)).toBe('face-id');
    });

    it('should offer to resume, then register and complete without a new start', async () => {
      await page.render(null);

      expect(await screen.findByRole('heading', { name: 'Reprenez votre inscription' })).toBeInTheDocument();
      expect(screen.getByText('Votre clé d’accès n’est pas encore créée.')).toBeInTheDocument();
      expect(await page.firstName()).toHaveValue('Sam');
      await userEvent.click(await page.createButton());

      expect(await page.code()).toBeInTheDocument();
      expect(page.register).toHaveBeenCalledWith('iPhone de Sam');
      expect(page.api.routes()).toEqual([COMPLETION]);
    });

    it('should stay when the passkey fails', async () => {
      page.register.mockResolvedValue('failed');
      page.refresh.mockResolvedValue('enrolling');
      await page.render(null);

      await userEvent.click(await page.createButton());

      expect(await screen.findByRole('alert')).toHaveTextContent('La clé d’accès n’a pas pu être créée.');
      expect(screen.getByRole('heading', { name: 'Reprenez votre inscription' })).toBeInTheDocument();
    });

    it('should leave for the sign-in screen when the session is over', async () => {
      page.register.mockResolvedValue('failed');
      page.refresh.mockResolvedValue('signed-out');
      await page.render(null);

      await userEvent.click(await page.createButton());

      await vi.waitFor(() => expect(page.navigate).toHaveBeenCalledWith('/sign-in'));
    });

    it('should stay on the form when the completion finds no passkey', async () => {
      page.api.on(COMPLETION, { status: 422, body: { code: 'passkey-missing' } });
      await page.render(null);

      await userEvent.click(await page.createButton());

      expect(await screen.findByRole('alert')).toHaveTextContent('La clé d’accès n’a pas pu être créée.');
      expect(await page.createButton()).toBeEnabled();
    });

    it('should go back to the sign-in screen on demand', async () => {
      await page.render(null);

      await click(LEAVE);

      await vi.waitFor(() => expect(page.navigate).toHaveBeenCalledWith('/sign-in'));
      expect(page.signOut).toHaveBeenCalledOnce();
    });

    it('should say when it cannot leave', async () => {
      page.signOut.mockResolvedValue(false);
      await page.render(null);

      await click(LEAVE);

      expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);
      expect(page.navigate).not.toHaveBeenCalled();
    });
  });

  it('should also let the finish view leave', async () => {
    limited(true);
    page.api.on(COMPLETION, 'offline');
    await page.render(null);

    await click(LEAVE);

    await vi.waitFor(() => expect(page.navigate).toHaveBeenCalledWith('/sign-in'));
  });

  it('should complete when a failed creation did reach the server', async () => {
    page.register.mockResolvedValue('failed');
    serverHasThePasskey();
    await page.render();

    await page.submit();

    expect(await page.code()).toBeInTheDocument();
  });

  it('should offer to continue with the passkey of an earlier attempt, on its own tap', async () => {
    page.register.mockResolvedValue('exists');
    await page.render();

    await page.submit();

    expect(await screen.findByRole('alert')).toHaveTextContent(EXISTS);
    expect(page.authenticate).not.toHaveBeenCalled();
    serverHasThePasskey();
    await click(CONTINUE);

    expect(await page.code()).toBeInTheDocument();
    expect(page.authenticate).toHaveBeenCalledOnce();
  });

  it.each<PasskeyOutcome>(['cancelled', 'failed'])(
    'should keep the link when continuing with Face ID is %s',
    async (outcome) => {
      page.register.mockResolvedValue('exists');
      page.authenticate.mockResolvedValue(outcome);
      await page.render();
      await page.submit();

      await click(CONTINUE);

      await vi.waitFor(() => expect(screen.getByRole('button', { name: CONTINUE })).toBeEnabled());
      expect(page.signOut).not.toHaveBeenCalled();
      expect(page.navigate).not.toHaveBeenCalled();
    },
  );

  it.each([{ status: 401 }, UNUSABLE])(
    'should say the link is dead when the completion says someone finished first (%o)',
    async (reply) => {
      page.api.on(PREVIEW, { body: { kind: 'invitation' } }, UNUSABLE);
      page.api.on(COMPLETION, reply);
      page.refresh.mockResolvedValue('enrolling');
      await page.render();

      await page.submit();

      expect(await page.expired()).toBeInTheDocument();
      expect(page.refresh).toHaveBeenCalledOnce();
      expect(page.api.routes()).toEqual([PREVIEW, START, COMPLETION, PREVIEW]);
    },
  );

  it('should keep the link while Listo cannot be reached, then ask again', async () => {
    page.status.set('unreachable');
    page.refresh.mockImplementation(() => {
      page.status.set('signed-out');
      return Promise.resolve('signed-out');
    });
    await page.render();

    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);
    expect(page.api.calls).toEqual([]);
    await click('Réessayer');

    expect(await page.createButton()).toBeInTheDocument();
    expect(page.api.calls[0]).toEqual({ route: PREVIEW, body: { token: 'secret' } });
  });

  it('should go home when the retry finds a member', async () => {
    page.status.set('unreachable');
    page.refresh.mockResolvedValue('ready');
    await page.render();

    await click('Réessayer');

    await vi.waitFor(() => expect(page.navigate).toHaveBeenCalledWith('/'));
  });

  it('should complete directly after signing in from a dead link to an unfinished enrolment', async () => {
    page.refresh.mockImplementation(() => {
      limited(true);
      return Promise.resolve('enrolling');
    });
    await page.render(null);

    await click(SIGN_IN);

    expect(await page.code()).toBeInTheDocument();
    expect(page.navigate).not.toHaveBeenCalled();
  });

  it('should refresh the session before starting over on a refused completion', async () => {
    limited(true);
    page.api.on(COMPLETION, { status: 401 });
    page.refresh.mockResolvedValue('signed-out');
    await page.render(null);

    await vi.waitFor(() => expect(page.navigate).toHaveBeenCalledWith('/sign-in'));
    expect(page.refresh).toHaveBeenCalledOnce();
  });

  it('should hold updates while the code is shown and while writing', async () => {
    let release: () => void = () => undefined;
    page.register.mockReturnValue(new Promise((resolve) => (release = () => resolve('ok'))));
    await page.render();
    await page.submit();
    const hold = TestBed.inject(UpdateHold);

    expect(hold.held()).toBe(true);
    release();
    await page.code();

    expect(hold.held()).toBe(true);
  });

  it('should say when the code cannot be copied', async () => {
    page.copy.mockResolvedValue(false);
    await page.render();
    await page.submit();

    await click('Copier le code');

    expect(await screen.findByRole('alert')).toHaveTextContent('La copie n’a pas fonctionné. Sélectionnez le texte.');
  });

  it('should move the focus to the heading of each view', async () => {
    await page.render();

    const form = await screen.findByRole('heading', { name: 'Alex vous invite dans le foyer Maison' });
    await vi.waitFor(() => expect(form).toHaveFocus());
    await page.submit();

    const code = await screen.findByRole('heading', { name: 'Votre code de secours' });
    await vi.waitFor(() => expect(code).toHaveFocus());
  });

  it('should continue from a resumed enrolment with the passkey of an earlier attempt', async () => {
    limited();
    page.register.mockResolvedValue('exists');
    page.refresh.mockResolvedValue('enrolling');
    await page.render(null);
    await userEvent.click(await page.createButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(EXISTS);
    serverHasThePasskey();

    await click(CONTINUE);

    expect(await page.code()).toBeInTheDocument();
  });

  it('should say the link is dead when a resumed completion finds somebody was first', async () => {
    limited(true);
    page.api.on(COMPLETION, UNUSABLE);
    page.refresh.mockResolvedValue('enrolling');

    await page.render(null);

    expect(await page.expired()).toBeInTheDocument();
  });

  it('should say that a browser without passkeys cannot resume', async () => {
    limited();
    page.member.set(undefined);

    await page.render(null, false);

    expect(await screen.findByRole('alert')).toHaveTextContent('Ce navigateur ne gère pas les clés d’accès.');
    expect(await page.createButton()).toBeDisabled();
  });

  it('should say the link is dead when somebody was first and the session is gone', async () => {
    limited(true);
    page.api.on(COMPLETION, UNUSABLE);
    page.refresh.mockResolvedValue('signed-out');

    await page.render(null);

    expect(await page.expired()).toBeInTheDocument();
  });

  it('should follow the session when continuing does not leave an enrolment to complete', async () => {
    page.register.mockResolvedValue('exists');
    await page.render();
    await page.submit();
    page.refresh.mockResolvedValue('ready');

    await click(CONTINUE);

    await vi.waitFor(() => expect(page.navigate).toHaveBeenCalledWith('/'));
  });
});
