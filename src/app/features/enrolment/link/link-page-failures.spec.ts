import { screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import type { SessionStatus } from '@core/session/session-store';

import {
  COMPLETION,
  type LinkPageHarness,
  OFFLINE_TEXT,
  PREVIEW,
  START,
  UNUSABLE,
  linkPageHarness,
} from './link-page-harness';

describe('LinkPage failures', () => {
  let page: LinkPageHarness;

  beforeEach(() => {
    page = linkPageHarness();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('should complete at once when the session already has its passkey', async () => {
    page.enrolment.set({ kind: 'founder', passkeyCreated: true });
    await page.render(null);

    expect(await page.code()).toBeInTheDocument();
    expect(page.api.routes()).toEqual([COMPLETION]);
    await userEvent.click(screen.getByRole('button', { name: 'C’est noté' }));
    await vi.waitFor(() => expect(page.navigate).toHaveBeenCalledWith('/welcome'));
  });

  it('should offer to finish again when the completion cannot be reached', async () => {
    page.enrolment.set({ kind: 'invitation', passkeyCreated: true });
    page.api.on(COMPLETION, 'offline', { body: { code: '4F7K-2QMD-9XHT' } });
    await page.render(null);

    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await page.code()).toBeInTheDocument();
  });

  it('should drop a resumed enrolment the server no longer accepts', async () => {
    page.enrolment.set({ kind: 'invitation', passkeyCreated: true });
    page.api.on(COMPLETION, { status: 401 });
    page.refresh.mockResolvedValue('enrolling');
    await page.render(null);

    expect(await page.expired()).toBeInTheDocument();
  });

  it.each([null, ''])('should say the link is dead without a token (%s)', async (fragment) => {
    await page.render(fragment);

    expect(await page.expired()).toBeInTheDocument();
    expect(page.api.calls).toEqual([]);
  });

  it('should say the link is dead when the preview refuses it', async () => {
    page.api.on(PREVIEW, UNUSABLE);
    await page.render();

    expect(await page.expired()).toBeInTheDocument();
  });

  it('should say the link is dead when the start refuses it', async () => {
    page.api.on(START, UNUSABLE);
    await page.render();

    await page.submit();

    expect(await page.expired()).toBeInTheDocument();
    expect(page.register).not.toHaveBeenCalled();
  });

  it.each([{ status: 401 }, { status: 403 }, UNUSABLE])(
    'should say the link is dead when somebody else used it first (%o)',
    async (reply) => {
      page.api.on(PREVIEW, { body: { kind: 'invitation' } }, UNUSABLE);
      page.api.on(COMPLETION, reply);
      page.refresh.mockResolvedValue('enrolling');
      await page.render();

      await page.submit();

      expect(await page.expired()).toBeInTheDocument();
    },
  );

  it('should say the link is dead when the passkey is refused because somebody else used it', async () => {
    page.api.on(PREVIEW, { body: { kind: 'invitation' } }, UNUSABLE);
    page.register.mockResolvedValue('failed');
    await page.render();

    await page.submit();

    expect(await page.expired()).toBeInTheDocument();
  });

  it('should explain a failed passkey and start over on the next tap', async () => {
    page.register.mockResolvedValueOnce('failed');
    await page.render();

    await page.submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('La clé d’accès n’a pas pu être créée. Réessayez.');
    await userEvent.click(await page.createButton());

    expect(await page.code()).toBeInTheDocument();
    expect(page.api.routes()).toEqual([PREVIEW, START, PREVIEW, START, COMPLETION]);
  });

  it('should explain a start that cannot be reached', async () => {
    page.api.on(START, 'offline', { status: 204 });
    await page.render();

    await page.submit();

    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);
    expect(page.register).not.toHaveBeenCalled();
    await userEvent.click(await page.createButton());
    expect(await page.code()).toBeInTheDocument();
  });

  it('should keep the form when the completion finds no passkey', async () => {
    page.api.on(COMPLETION, { status: 422, body: { code: 'passkey-missing' } });
    await page.render();

    await page.submit();

    expect(await screen.findByRole('alert')).toHaveTextContent('La clé d’accès n’a pas pu être créée. Réessayez.');
    expect(await page.createButton()).toBeEnabled();
  });

  it('should only finish again after a completion that could not be reached', async () => {
    page.api.on(COMPLETION, 'offline', { body: { code: '4F7K-2QMD-9XHT' } });
    await page.render();

    await page.submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await page.code()).toBeInTheDocument();
    expect(page.register).toHaveBeenCalledOnce();
    expect(page.api.routes()).toEqual([PREVIEW, START, COMPLETION, COMPLETION]);
  });

  it('should ask again when the preview cannot be reached', async () => {
    page.api.on(PREVIEW, 'offline', { body: { kind: 'founder' } });
    await page.render();

    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await page.createButton()).toBeInTheDocument();
  });

  it('should keep the invitation on screen when no passkey is found and the preview cannot be reached', async () => {
    page.api.on(PREVIEW, { body: { kind: 'founder' } }, 'offline');
    page.api.on(COMPLETION, { status: 422, body: { code: 'passkey-missing' } });
    await page.render();

    await page.submit();

    expect(await screen.findByRole('alert')).toHaveTextContent('La clé d’accès n’a pas pu être créée. Réessayez.');
    expect(await page.createButton()).toBeEnabled();
  });

  it('should offer to finish when a resumed link cannot be read either', async () => {
    page.enrolment.set({ kind: 'founder', passkeyCreated: true });
    page.api.on(PREVIEW, 'offline');
    page.api.on(COMPLETION, 'offline');
    await page.render();

    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeEnabled();
    expect(screen.getByRole('alert')).toHaveTextContent(OFFLINE_TEXT);
  });

  describe('from a dead link', () => {
    const signIn = (): Promise<HTMLElement> =>
      screen.findByRole('button', { name: 'Se connecter avec ma clé d’accès' });

    it('should sign in with the passkey of the device', async () => {
      await page.render(null);

      await userEvent.click(await signIn());

      await vi.waitFor(() => expect(page.navigate).toHaveBeenCalledWith('/'));
    });

    it('should stay when Face ID is cancelled', async () => {
      page.authenticate.mockResolvedValue('cancelled');
      await page.render(null);

      await userEvent.click(await signIn());

      await vi.waitFor(async () => expect(await signIn()).toBeEnabled());
      expect(page.navigate).not.toHaveBeenCalled();
    });

    it.each<[SessionStatus, number]>([
      ['signed-out', 0],
      ['enrolling', 1],
    ])('should fall back to the sign-in screen from a %s session', async (current, signOuts) => {
      page.status.set(current);
      page.authenticate.mockResolvedValue('failed');
      await page.render(null);

      await userEvent.click(await signIn());

      await vi.waitFor(() => expect(page.navigate).toHaveBeenCalledWith('/sign-in'));
      expect(page.signOut).toHaveBeenCalledTimes(signOuts);
    });
  });
});
