import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { render, screen } from '@testing-library/angular';

import { AppTitleStrategy } from '@core/i18n/title-strategy';
import { type SessionStatus, SessionStore } from '@core/session/session-store';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import { App } from './app';

describe('App', () => {
  const status = signal<SessionStatus>('loading');

  beforeEach(() => status.set('loading'));

  const renderApp = (): Promise<unknown> =>
    render(App, {
      imports: [getTranslocoTestingModule()],
      providers: [provideZonelessChangeDetection(), provideRouter([]), { provide: SessionStore, useValue: { status } }],
    });

  it('should render the main content area', async () => {
    await renderApp();

    expect(screen.getByRole('main')).toBeInTheDocument();
  });

  it('should show the logo while the first answer is awaited', async () => {
    await renderApp();

    expect(screen.getByTestId('splash')).toHaveTextContent('Listo');

    status.set('signed-out');
    TestBed.tick();

    expect(screen.queryByTestId('splash')).not.toBeInTheDocument();
  });

  it('should announce the current page in a live region', async () => {
    await renderApp();

    TestBed.inject(AppTitleStrategy).pageTitle.set('Sample');

    expect(await screen.findByTestId('route-announcer')).toHaveTextContent('Sample');
  });
});
