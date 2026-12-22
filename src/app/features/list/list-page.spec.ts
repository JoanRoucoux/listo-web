import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';

import { type SessionStatus, SessionStore } from '@core/session/session-store';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../public/i18n/list/fr.json';
import { ListPage } from './list-page';

describe('ListPage', () => {
  const status = signal<SessionStatus>('loading');

  const renderPage = async (current: SessionStatus): Promise<void> => {
    status.set(current);
    await render(ListPage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french } })],
      providers: [
        provideZonelessChangeDetection(),
        provideTranslocoScope('list'),
        { provide: SessionStore, useValue: { status } },
      ],
    });
    TestBed.tick();
  };

  it.each<SessionStatus>(['loading', 'signed-out', 'signed-in', 'unreachable'])(
    'should show the logo as the heading when %s',
    async (current) => {
      await renderPage(current);

      expect(screen.getByRole('heading', { level: 1, name: 'Listo' })).toBeInTheDocument();
    },
  );

  it.each<SessionStatus>(['loading', 'signed-out', 'signed-in'])(
    'should show nothing else when %s',
    async (current) => {
      await renderPage(current);

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    },
  );

  it('should say that Listo does not answer when unreachable', async () => {
    await renderPage('unreachable');

    expect(await screen.findByText('Listo ne répond pas. Réessayez dans un instant.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Listo ne répond pas. Réessayez dans un instant.');
  });
});
