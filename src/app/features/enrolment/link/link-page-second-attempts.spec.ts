import { screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import type { PasskeyOutcome } from '@core/webauthn/passkey-ceremony';

import {
  COMPLETION,
  type LinkPageHarness,
  OFFLINE_TEXT,
  PREVIEW,
  UNUSABLE,
  linkPageHarness,
} from './link-page-harness';

const EXISTS = 'Cet appareil a déjà votre clé d’accès.';
const CONTINUE = 'Continuer avec ma clé d’accès';
const LEAVE = 'Revenir à la connexion';

describe('LinkPage second attempts', () => {
  let page: LinkPageHarness;

  const limited = (passkeyCreated = false): void => {
    page.status.set('enrolling');
    page.enrolment.set({ kind: 'founder', passkeyCreated });
  };
  const click = async (name: string): Promise<void> => userEvent.click(await screen.findByRole('button', { name }));

  beforeEach(() => {
    page = linkPageHarness();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('should keep the first name for the passkey after the network drops', async () => {
    limited();
    page.register.mockResolvedValue('failed');
    page.refresh.mockImplementation(() => {
      page.member.set(undefined);
      return Promise.resolve('unreachable');
    });
    await page.render(null);

    await userEvent.click(await page.createButton());
    await screen.findByRole('alert');
    await userEvent.click(await page.createButton());

    expect(await page.firstName()).toHaveValue('Sam');
    expect(page.register.mock.calls).toEqual([['iPhone de Sam'], ['iPhone de Sam']]);
  });

  it.each(['ready', 'without-household'] as const)(
    'should go home when a lost completion had gone through (%s)',
    async (status) => {
      limited(true);
      page.api.on(COMPLETION, 'offline', { status: 403 });
      await page.render(null);
      page.refresh.mockResolvedValue(status);

      await click('Réessayer');

      const home = status === 'ready' ? '/' : '/welcome';
      await vi.waitFor(() => expect(page.navigate).toHaveBeenCalledWith(home));
      expect(screen.queryByRole('heading', { name: 'Ce lien ne sert plus' })).not.toBeInTheDocument();
    },
  );

  it('should go home when a lost completion of a link had gone through', async () => {
    page.api.on(PREVIEW, { body: { kind: 'invitation' } }, UNUSABLE);
    page.api.on(COMPLETION, { status: 401 });
    await page.render();

    await page.submit();

    await vi.waitFor(() => expect(page.navigate).toHaveBeenCalledWith('/'));
  });

  it.each<PasskeyOutcome>(['failed', 'refused'])(
    'should say that continuing with Face ID %s, and keep offering it',
    async (outcome) => {
      page.register.mockResolvedValue('exists');
      page.authenticate.mockResolvedValue(outcome);
      await page.render();
      await page.submit();

      await click(CONTINUE);

      expect(await screen.findByText('La clé d’accès n’a pas pu être créée. Réessayez.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: CONTINUE })).toBeEnabled();
    },
  );

  it('should stay quiet when continuing with Face ID is cancelled', async () => {
    page.register.mockResolvedValue('exists');
    page.authenticate.mockResolvedValue('cancelled');
    await page.render();
    await page.submit();

    await click(CONTINUE);

    expect(screen.getByRole('alert')).toHaveTextContent(EXISTS);
  });

  it('should let the phone that has a passkey go back to the sign-in screen', async () => {
    page.register.mockResolvedValue('exists');
    page.signOut.mockResolvedValueOnce(false);
    await page.render();
    await page.submit();

    await click(LEAVE);
    expect(await screen.findByText(OFFLINE_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: CONTINUE })).toBeInTheDocument();
    await click(LEAVE);

    await vi.waitFor(() => expect(page.navigate).toHaveBeenCalledWith('/sign-in'));
  });

  it('should reload for another link pasted over a dead one', async () => {
    await page.render(null);
    await page.expired();

    window.dispatchEvent(new HashChangeEvent('hashchange'));

    expect(page.reload).toHaveBeenCalledOnce();
  });

  it('should not reload while the link is in use', async () => {
    await page.render();
    await page.createButton();

    window.dispatchEvent(new HashChangeEvent('hashchange'));

    expect(page.reload).not.toHaveBeenCalled();
  });
});
