import { provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen, within } from '@testing-library/angular';
import { vi } from 'vitest';

import { type SessionStatus, SessionStore } from '@core/session/session-store';

import { listApi } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/list/fr.json';
import { ListFeedbackStore } from '../feedback/list-feedback-store';
import { ListPage } from './list-page';

describe('ListPage', () => {
  const status = signal<SessionStatus>('loading');
  const member = signal({ id: 'm1', firstName: 'Alex' });
  const enrolment = signal<{ kind: string; passkeyCreated: boolean } | undefined>(undefined);
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(() => void listApi([]));

  afterEach(() => vi.unstubAllGlobals());

  const renderPage = async (current: SessionStatus): Promise<void> => {
    status.set(current);
    await render(ListPage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french } })],
      providers: [
        provideZonelessChangeDetection(),
        provideTranslocoScope('list'),
        ListFeedbackStore,
        provideHttpClient(),
        { provide: SessionStore, useValue: { status, member, enrolment } },
        provideRouter([]),
      ],
      configureTestBed: (testBed) => {
        navigate = vi.spyOn(testBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      },
    });
    TestBed.tick();
  };

  it.each<SessionStatus>(['loading', 'signed-out', 'unreachable'])(
    'should show the logo as the heading when %s',
    async (current) => {
      await renderPage(current);

      expect(screen.getByRole('heading', { level: 1, name: 'Listo' })).toBeInTheDocument();
    },
  );

  it.each<SessionStatus>(['loading', 'signed-out'])('should show nothing else when %s', async (current) => {
    await renderPage(current);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should say that Listo does not answer when unreachable', async () => {
    await renderPage('unreachable');

    expect(await screen.findByText('Listo ne répond pas. Réessayez dans un instant.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Listo ne répond pas. Réessayez dans un instant.');
  });

  it('should offer the list and the recipes in the tab bar once ready', async () => {
    await renderPage('ready');

    const tabs = await screen.findByRole('navigation', { name: 'tabs.label' });

    expect(within(tabs).getByRole('link', { name: 'tabs.list' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs).getByRole('link', { name: 'tabs.recipes' })).toHaveAttribute('href', '/recipes');
  });

  it('should lead to the account of the member when ready', async () => {
    await renderPage('ready');

    expect(screen.getByRole('link', { name: 'Mon compte' })).toHaveAttribute('href', '/account');
    expect(screen.getByRole('link', { name: 'Mon compte' })).toHaveTextContent('A');
  });

  it.each<SessionStatus>(['loading', 'signed-out', 'unreachable'])('should lead nowhere when %s', async (current) => {
    await renderPage(current);

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(navigate).toHaveBeenCalledTimes(current === 'signed-out' ? 1 : 0);
  });

  it.each<[SessionStatus, string]>([
    ['signed-out', '/sign-in'],
    ['enrolling', '/i'],
    ['without-household', '/welcome'],
  ])('should move on to the screen of a %s session once Listo answers', async (next, url) => {
    await renderPage('unreachable');

    status.set(next);
    TestBed.tick();

    expect(navigate).toHaveBeenCalledWith(url);
  });
});
