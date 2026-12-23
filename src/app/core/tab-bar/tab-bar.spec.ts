import { provideRouter } from '@angular/router';

import { render, screen } from '@testing-library/angular';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../public/i18n/fr.json';
import { TabBar } from './tab-bar';

describe('TabBar', () => {
  it.each<['list' | 'recipes', string, string]>([
    ['list', 'Liste', 'Recettes'],
    ['recipes', 'Recettes', 'Liste'],
  ])('should lead to the list and the recipes, %s being the current one', async (current, here, there) => {
    await render(TabBar, {
      imports: [getTranslocoTestingModule({ langs: { fr: french } })],
      providers: [provideRouter([])],
      inputs: { current },
    });

    expect(screen.getByRole('navigation', { name: 'Sections' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Liste' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Recettes' })).toHaveAttribute('href', '/recipes');
    expect(screen.getByRole('link', { name: here })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: there })).not.toHaveAttribute('aria-current');
  });
});
