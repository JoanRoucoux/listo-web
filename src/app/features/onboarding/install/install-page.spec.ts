import { provideZonelessChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import { vi } from 'vitest';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/onboarding/fr.json';
import { InstallPage } from './install-page';

describe('InstallPage', () => {
  it('should show the three gestures and a way to stay in the browser', async () => {
    await render(InstallPage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'onboarding/fr': french } })],
      providers: [provideZonelessChangeDetection(), provideRouter([]), provideTranslocoScope('onboarding')],
    });

    const heading = await screen.findByRole('heading', { level: 1, name: 'Gardez Listo sous la main' });
    await vi.waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByText('Touchez Partager')).toBeInTheDocument();
    expect(screen.getByText('Choisissez « Sur l’écran d’accueil »')).toBeInTheDocument();
    expect(screen.getByText('Ouvrez Listo depuis son icône')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continuer dans Safari' })).toHaveAttribute('href', '/');
  });
});
