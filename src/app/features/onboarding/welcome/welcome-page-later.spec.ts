import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { Platform } from '@core/platform/platform';
import { SessionStore } from '@core/session/session-store';
import { AISLES_LATER_KEY } from '@core/shopping-list/aisles-later';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/onboarding/fr.json';
import { WelcomePage } from './welcome-page';

const HOUSEHOLD = 'POST /api/household';

describe('WelcomePage, the aisles left for later', () => {
  let api: FakeApi;

  const click = async (name: string | RegExp): Promise<void> =>
    userEvent.click(await screen.findByRole('button', { name }));
  const title = (name: string): Promise<HTMLElement> => screen.findByRole('heading', { level: 1, name });
  const toAisles = async (): Promise<void> => {
    await render(WelcomePage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'onboarding/fr': french } })],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        provideTranslocoScope('onboarding'),
        { provide: Platform, useValue: { share: () => Promise.resolve('shared') } },
        { provide: SessionStore, useValue: { member: signal({ id: 'm1', firstName: 'Alex' }) } },
      ],
    });
    await click(/^Continuer/);
    await click('Lidl');
    await click(/^Continuer/);
    await title('Vos rayons');
  };

  beforeEach(() => {
    api = fakeApi();
    api.on(HOUSEHOLD, { status: 201, body: { id: 'h1', name: 'Maison' } });
    api.on('POST /api/household/invitations', {
      status: 201,
      body: { token: 'tok', expiresAt: '2026-12-29T10:00:00Z' },
    });
  });

  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('should keep the default order, and remember it on the device', async () => {
    api.on('GET /api/stores', { body: [{ id: 's1', name: 'Lidl', aisles: [], left: 0 }] });
    await toAisles();
    await click('Retirer Hygiène');

    await click('Plus tard');

    await title('Inviter le foyer');
    expect(api.calls[0]).toEqual({
      route: HOUSEHOLD,
      body: {
        name: 'Maison',
        storeName: 'Lidl',
        aisles: ['fruits-vegetables', 'fresh', 'grocery', 'frozen', 'hygiene'],
      },
    });
    expect(localStorage.getItem(AISLES_LATER_KEY)).toBe('s1');
    await click('Partager le lien');
    expect(
      await screen.findByText(
        'Le foyer Maison et le magasin Lidl sont réglés. Listo vous proposera de ranger les rayons après vos premières courses.',
      ),
    ).toBeInTheDocument();
  });

  it('should move on when the store to remember cannot be read', async () => {
    api.on('GET /api/stores', 'offline');
    await toAisles();

    await click('Plus tard');

    expect(await title('Inviter le foyer')).toBeInTheDocument();
    expect(localStorage.getItem(AISLES_LATER_KEY)).toBeNull();
  });

  it('should remember nothing when the aisles are ordered', async () => {
    await toAisles();

    await click(/^Continuer/);

    expect(await title('Inviter le foyer')).toBeInTheDocument();
    expect(localStorage.getItem(AISLES_LATER_KEY)).toBeNull();
    expect(api.routes()).not.toContain('GET /api/stores');
  });
});
