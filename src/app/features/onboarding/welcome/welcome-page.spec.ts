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
import { SessionStore } from '@core/session/session-store';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/onboarding/fr.json';
import { WelcomePage } from './welcome-page';

const HOUSEHOLD = 'POST /api/household';
const INVITATION = 'POST /api/household/invitations';
const OFFLINE_TEXT = 'Listo ne répond pas. Réessayez dans un instant.';

describe('WelcomePage', () => {
  const share = vi.fn<(url: string) => Promise<ShareOutcome>>();
  const copy = vi.fn<(text: string) => Promise<boolean>>();
  const refresh = vi.fn(() => Promise.resolve('ready'));
  let navigate: ReturnType<typeof vi.spyOn>;
  let api: FakeApi;
  let iosBrowser: boolean;

  const renderPage = async (): Promise<void> => {
    await render(WelcomePage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'onboarding/fr': french } })],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideRouter([]),
        provideTranslocoScope('onboarding'),
        { provide: Platform, useValue: { share, copy, isIosBrowser: () => iosBrowser } },
        { provide: SessionStore, useValue: { refresh, member: signal({ id: 'm1', firstName: 'Alex' }) } },
      ],
      configureTestBed: (testBed) => {
        navigate = vi.spyOn(testBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      },
    });
  };

  const click = async (name: string | RegExp): Promise<void> =>
    userEvent.click(await screen.findByRole('button', { name }));
  const move = async (way: 'Monter' | 'Descendre', name: string): Promise<void> => {
    if (!screen.queryByRole('button', { name: `${way} ${name}` })) {
      await click(new RegExp(`^Déplacer ${name}, position`));
    }
    await click(`${way} ${name}`);
  };
  const next = (): Promise<void> => click(/^Continuer/);
  const title = (name: string): Promise<HTMLElement> => screen.findByRole('heading', { level: 1, name });
  const toAisles = async (): Promise<void> => {
    await next();
    await click('Lidl');
    await next();
    await title('Vos rayons');
  };
  const toInvite = async (): Promise<void> => {
    await toAisles();
    await next();
    await title('Inviter le foyer');
  };
  const link = (): string => `${location.host}/i#tok`;

  beforeEach(() => {
    iosBrowser = false;
    share.mockReset().mockResolvedValue('shared');
    copy.mockReset().mockResolvedValue(true);
    api = fakeApi();
    api.on(HOUSEHOLD, { status: 201, body: { id: 'h1', name: 'Maison' } });
    api.on(INVITATION, { status: 201, body: { token: 'tok', expiresAt: '2026-12-29T10:00:00Z' } });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('should name the household, then the store, with a way back', async () => {
    await renderPage();

    expect(await title('Votre foyer')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Étape 1 sur 4' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retour' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Nom du foyer' })).toHaveValue('Maison');
    await userEvent.clear(screen.getByRole('textbox', { name: 'Nom du foyer' }));
    expect(screen.getByRole('button', { name: /^Continuer/ })).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: 'Nom du foyer' }), 'Coloc{Enter}');

    expect(await title('Votre magasin')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Continuer/ })).toBeDisabled();
    await click('Retour');
    expect(screen.getByRole('textbox', { name: 'Nom du foyer' })).toHaveValue('Coloc');
  });

  it('should not move on from an empty name with the keyboard', async () => {
    await renderPage();

    await userEvent.clear(screen.getByRole('textbox', { name: 'Nom du foyer' }));
    await userEvent.keyboard('{Enter}');

    expect(screen.getByRole('heading', { level: 1, name: 'Votre foyer' })).toBeInTheDocument();
  });

  it('should move on from the store with the keyboard', async () => {
    await renderPage();
    await next();

    await userEvent.type(await screen.findByRole('textbox', { name: 'Nom du magasin' }), 'Lidl{Enter}');

    expect(await title('Vos rayons')).toBeInTheDocument();
  });

  it('should fill the store from a suggestion, and empty it on a second tap', async () => {
    await renderPage();
    await next();

    await click('Lidl');
    expect(screen.getByRole('textbox', { name: 'Nom du magasin' })).toHaveValue('Lidl');
    expect(screen.getByRole('button', { name: 'Lidl' })).toHaveAttribute('aria-pressed', 'true');

    await click('Lidl');
    expect(screen.getByRole('textbox', { name: 'Nom du magasin' })).toHaveValue('');
  });

  it('should check and order the aisles of the store', async () => {
    await renderPage();
    await toAisles();

    expect(screen.getAllByRole('button', { name: /^Retirer / })).toHaveLength(5);
    expect(screen.getByRole('heading', { name: 'Pas dans ce magasin' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Continuer/ })).toHaveTextContent('5 rayons');

    await move('Monter', 'Frais');
    await move('Descendre', 'Épicerie');
    await click('Boulangerie');
    await userEvent.click(screen.getByRole('button', { name: 'Retirer Hygiène' }));
    await next();

    await title('Inviter le foyer');
    expect(api.calls[0]).toEqual({
      route: HOUSEHOLD,
      body: {
        name: 'Maison',
        storeName: 'Lidl',
        aisles: ['fresh', 'fruits-vegetables', 'frozen', 'grocery', 'bakery'],
      },
    });
  });

  it('should drop the aisles left out once all are in', async () => {
    await renderPage();
    await toAisles();

    for (const name of ['Boulangerie', 'Boissons', 'Entretien']) {
      await click(name);
    }

    expect(screen.queryByRole('heading', { name: 'Pas dans ce magasin' })).not.toBeInTheDocument();
  });

  it('should keep one aisle at least, and count a single one', async () => {
    await renderPage();
    await toAisles();
    for (const name of ['Fruits et légumes', 'Frais', 'Épicerie', 'Surgelés']) {
      await click(`Retirer ${name}`);
    }

    expect(screen.getByRole('button', { name: /^Continuer/ })).toHaveTextContent('1 rayon');
    expect(screen.getByRole('button', { name: /^Continuer/ })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /^Retirer / })).not.toBeInTheDocument();
  });

  it('should create the household once, even on a double tap', async () => {
    const release = api.hold(HOUSEHOLD);
    await renderPage();
    await toAisles();

    await userEvent.dblClick(screen.getByRole('button', { name: /^Continuer/ }));

    expect(api.routes()).toEqual([HOUSEHOLD]);
    expect(screen.getByRole('button', { name: /^Continuer/ })).toBeDisabled();
    release({ status: 201, body: { id: 'h1', name: 'Maison' } });
    expect(await title('Inviter le foyer')).toBeInTheDocument();
  });

  it('should stay on the aisles when the household cannot be created', async () => {
    api.on(HOUSEHOLD, 'offline', { status: 201, body: { id: 'h1', name: 'Maison' } });
    await renderPage();
    await toAisles();

    await next();
    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);
    await next();

    expect(await title('Inviter le foyer')).toBeInTheDocument();
  });

  it('should move on when the household already exists', async () => {
    api.on(HOUSEHOLD, { status: 422, body: { code: 'household-exists' } });
    await renderPage();
    await toAisles();

    await next();

    expect(await title('Inviter le foyer')).toBeInTheDocument();
  });

  it('should show the invitation link, with no way back', async () => {
    await renderPage();
    await toInvite();

    expect(await screen.findByText(link())).toBeInTheDocument();
    expect(screen.getByText('Lien d’invitation, foyer Maison')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retour' })).not.toBeInTheDocument();
  });

  it('should share the link and finish', async () => {
    await renderPage();
    await toInvite();

    await click('Partager le lien');

    expect(share).toHaveBeenCalledWith(`${location.origin}/i#tok`);
    expect(await screen.findByText('C’est prêt')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Étapes terminées' })).toBeInTheDocument();
    expect(
      screen.getByText('Le foyer Maison et le magasin Lidl sont réglés, avec 5 rayons dans votre ordre.'),
    ).toBeInTheDocument();
    await next();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/'));
    expect(refresh).toHaveBeenCalled();
  });

  it('should go to the installation steps from an iOS browser tab', async () => {
    iosBrowser = true;
    await renderPage();
    await toInvite();

    await click('Plus tard');
    await next();

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/install'));
  });

  it('should stay when the share sheet is closed', async () => {
    share.mockResolvedValue('cancelled');
    await renderPage();
    await toInvite();

    await click('Partager le lien');

    expect(screen.getByRole('heading', { name: 'Inviter le foyer' })).toBeInTheDocument();
  });

  it('should say the link was copied where there is no share sheet', async () => {
    share.mockResolvedValue('copied');
    await renderPage();
    await toInvite();

    await click('Partager le lien');

    expect(await screen.findByRole('button', { name: 'Lien copié' })).toBeInTheDocument();
  });

  it('should copy the link', async () => {
    await renderPage();
    await toInvite();

    await click('Copier');

    expect(copy).toHaveBeenCalledWith(`${location.origin}/i#tok`);
    expect(await screen.findByRole('button', { name: 'Lien copié' })).toBeInTheDocument();
  });

  it.each(['Partager le lien', 'Copier'])('should say when the link cannot leave the screen (%s)', async (name) => {
    share.mockResolvedValue('failed');
    copy.mockResolvedValue(false);
    await renderPage();
    await toInvite();

    await click(name);

    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de copier. Sélectionnez le lien.');
  });

  it('should ask for the link again when it cannot be created', async () => {
    api.on(INVITATION, 'offline', { status: 201, body: { token: 'tok', expiresAt: '2026-12-29T10:00:00Z' } });
    await renderPage();
    await toInvite();

    expect(await screen.findByRole('alert')).toHaveTextContent(OFFLINE_TEXT);
    expect(screen.queryByRole('button', { name: 'Partager le lien' })).not.toBeInTheDocument();
    await click('Réessayer');

    expect(await screen.findByText(link())).toBeInTheDocument();
  });

  it('should keep the focus on the aisle that moves and say where it went', async () => {
    await renderPage();
    await toAisles();

    await move('Monter', 'Frais');

    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Descendre Frais' })).toHaveFocus());
    expect(screen.getByText('Frais, position 1 sur 5')).toHaveAttribute('aria-live', 'polite');
    await move('Descendre', 'Frais');
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Descendre Frais' })).toHaveFocus());
    expect(screen.getByText('Frais, position 2 sur 5')).toBeInTheDocument();
    await move('Monter', 'Surgelés');
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Monter Surgelés' })).toHaveFocus());
  });

  it('should turn to the upward arrow at the bottom', async () => {
    await renderPage();
    await toAisles();

    await move('Descendre', 'Surgelés');

    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Monter Surgelés' })).toHaveFocus());
  });

  it('should move the focus to a neighbour of a removed aisle, then to the one added back', async () => {
    await renderPage();
    await toAisles();
    const grip = (name: string): HTMLElement => screen.getByRole('button', { name: new RegExp(`^Déplacer ${name},`) });

    await click('Retirer Frais');
    await vi.waitFor(() => expect(grip('Épicerie')).toHaveFocus());
    await click('Retirer Hygiène');
    await vi.waitFor(() => expect(grip('Surgelés')).toHaveFocus());
    await click('Frais');

    await vi.waitFor(() => expect(grip('Frais')).toHaveFocus());
  });

  it('should move the focus to the heading of each step', async () => {
    await renderPage();
    const first = await title('Votre foyer');
    await vi.waitFor(() => expect(first).toHaveFocus());

    await next();

    const second = await title('Votre magasin');
    await vi.waitFor(() => expect(second).toHaveFocus());
  });

  it('should set the invitation link in a face that keeps its case', async () => {
    await renderPage();

    await toInvite();

    expect(await screen.findByText(link())).toHaveClass('type-section');
  });

  it('should not ask for the invitation twice, and show it pending', async () => {
    api.on(INVITATION, 'offline');
    await renderPage();
    await toInvite();
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    const release = api.hold(INVITATION);

    await userEvent.dblClick(retry);

    expect(retry).toBeDisabled();
    expect(api.routes().filter((route) => route === INVITATION)).toHaveLength(2);
    release({ status: 201, body: { token: 'tok', expiresAt: '2026-12-29T10:00:00Z' } });
    expect(await screen.findByText(link())).toBeInTheDocument();
  });

  it('should hold updates while the household is being created', async () => {
    api.hold(HOUSEHOLD);
    await renderPage();
    await toAisles();

    await next();

    expect(TestBed.inject(UpdateHold).held()).toBe(true);
  });

  it('should show that the first link is being prepared', async () => {
    const release = api.hold(INVITATION);
    await renderPage();

    await toInvite();

    expect(screen.getByRole('button', { name: 'Préparation du lien…' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Partager le lien' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copier' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Plus tard' })).toBeEnabled();
    release({ status: 201, body: { token: 'tok', expiresAt: '2026-12-29T10:00:00Z' } });
    expect(await screen.findByRole('button', { name: 'Partager le lien' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Préparation du lien…' })).not.toBeInTheDocument();
  });
});
