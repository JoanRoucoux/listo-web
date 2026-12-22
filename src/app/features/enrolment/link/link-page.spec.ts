import { screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { iconOfButton } from '@shared/testing/button-icon';

import { COMPLETION, type LinkPageHarness, PREVIEW, START, linkPageHarness } from './link-page-harness';

describe('LinkPage', () => {
  let page: LinkPageHarness;

  beforeEach(() => {
    page = linkPageHarness();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('should present the invitation behind the link', async () => {
    await page.render();

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Alex vous invite dans le foyer Maison' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Ce lien ne sert qu’une fois.')).toBeInTheDocument();
    expect(await page.createButton()).toBeDisabled();
    expect(page.api.calls).toEqual([{ route: PREVIEW, body: { token: 'secret' } }]);
  });

  it('should draw the passkey of the device on every button of the link', async () => {
    page.passkeyIcon = 'face-id';
    page.register.mockResolvedValue('exists');
    const fixture = await page.render();

    expect(await iconOfButton(fixture, 'Créer ma clé d’accès')).toBe('face-id');
    await page.submit();
    expect(await iconOfButton(fixture, 'Continuer avec ma clé d’accès')).toBe('face-id');
  });

  it('should draw the passkey of the device on a dead link', async () => {
    page.passkeyIcon = 'face-id';
    const fixture = await page.render(null);

    expect(await iconOfButton(fixture, 'Se connecter avec ma clé d’accès')).toBe('face-id');
  });

  it('should present the foundation of a household', async () => {
    page.api.on(PREVIEW, { body: { kind: 'founder' } });
    await page.render();

    expect(await screen.findByRole('heading', { level: 2, name: 'Créez votre foyer' })).toBeInTheDocument();
    expect(screen.getByText('Une clé d’accès remplace le mot de passe.')).toBeInTheDocument();
  });

  it('should explain what a passkey is', async () => {
    await page.render();

    await userEvent.click(await screen.findByRole('button', { name: 'Qu’est-ce qu’une clé d’accès ?' }));

    expect(await screen.findByRole('dialog', { name: 'Une clé d’accès' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should prefill the first name already given on the link', async () => {
    page.api.on(PREVIEW, { body: { kind: 'founder', firstName: 'Sam' } });
    await page.render();

    await vi.waitFor(async () => expect(await page.firstName()).toHaveValue('Sam'));
    expect(await page.createButton()).toBeEnabled();
  });

  it('should create the passkey, show the recovery code once and move on', async () => {
    await page.render();

    await page.submit(' Sam ');

    expect(await page.code()).toBeInTheDocument();
    expect(page.api.calls[1]).toEqual({ route: START, body: { token: 'secret', firstName: 'Sam' } });
    expect(page.register).toHaveBeenCalledWith('iPhone de Sam');
    expect(page.api.routes()).toEqual([PREVIEW, START, COMPLETION]);

    await userEvent.click(screen.getByRole('button', { name: 'Copier le code' }));
    expect(page.copy).toHaveBeenCalledWith('4F7K-2QMD-9XHT');
    expect(await screen.findByRole('button', { name: 'Code copié' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'C’est noté' }));
    await vi.waitFor(() => expect(page.navigate).toHaveBeenCalledWith('/'));
    expect(page.refresh).toHaveBeenCalled();
  });

  it('should keep the copy button as it is when the code cannot be copied', async () => {
    page.copy.mockResolvedValue(false);
    await page.render();
    await page.submit();

    await userEvent.click(await screen.findByRole('button', { name: 'Copier le code' }));

    expect(screen.getByRole('button', { name: 'Copier le code' })).toBeInTheDocument();
  });

  it.each([
    ['founder', false, '/welcome'],
    ['founder', true, '/welcome'],
    ['invitation', true, '/install'],
    ['invitation', false, '/'],
  ])('should send a %s, iOS tab %s, to %s after the code', async (kind, ios, url) => {
    page.iosBrowser = ios;
    page.api.on(PREVIEW, { body: { kind } });
    await page.render();
    await page.submit();

    await userEvent.click(await screen.findByRole('button', { name: 'C’est noté' }));

    await vi.waitFor(() => expect(page.navigate).toHaveBeenCalledWith(url));
  });

  it('should stay quiet when Face ID is cancelled and try again without a second start', async () => {
    page.register.mockResolvedValueOnce('cancelled');
    await page.render();

    await page.submit();
    await vi.waitFor(async () => expect(await page.createButton()).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.click(await page.createButton());

    expect(await page.code()).toBeInTheDocument();
    expect(page.api.routes()).toEqual([PREVIEW, START, COMPLETION]);
  });

  it('should send the start again when the first name changed', async () => {
    page.register.mockResolvedValueOnce('cancelled');
    await page.render();
    await page.submit();

    await page.submit('Samuel');

    await vi.waitFor(() => expect(page.api.routes()).toEqual([PREVIEW, START, START, COMPLETION]));
  });

  it('should complete at once when the authenticator already has the passkey', async () => {
    page.register.mockResolvedValue('exists');
    page.refresh.mockImplementation(() => {
      page.enrolment.set({ kind: 'invitation', passkeyCreated: true });
      return Promise.resolve('enrolling');
    });
    await page.render();

    await page.submit();

    expect(await page.code()).toBeInTheDocument();
  });

  it('should not run twice on a double tap', async () => {
    page.register.mockReturnValue(new Promise(() => undefined));
    await page.render();
    await page.typeName('Sam');

    await userEvent.dblClick(await page.createButton());

    await vi.waitFor(() => expect(page.register).toHaveBeenCalledOnce());
    expect(page.api.routes()).toEqual([PREVIEW, START]);
    expect(await page.createButton()).toBeDisabled();
  });

  it('should submit with the keyboard, but never an empty name', async () => {
    await page.render();
    await userEvent.type(await page.firstName(), '   {Enter}');
    expect(page.api.routes()).toEqual([PREVIEW]);

    await userEvent.type(await page.firstName(), 'Sam{Enter}');

    expect(await page.code()).toBeInTheDocument();
  });

  it('should say that a browser without passkeys cannot create one', async () => {
    await page.render('secret', false);
    await page.typeName('Sam');

    expect(await screen.findByRole('alert')).toHaveTextContent('Ce navigateur ne gère pas les clés d’accès.');
    expect(await page.createButton()).toBeDisabled();
  });

  it('should not create a passkey with the keyboard without support for it', async () => {
    await page.render('secret', false);

    await userEvent.type(await page.firstName(), 'Sam{Enter}');

    expect(page.api.routes()).toEqual([PREVIEW]);
  });
});
