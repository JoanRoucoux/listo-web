import { provideRouter } from '@angular/router';

import { render, screen } from '@testing-library/angular';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../public/i18n/fr.json';
import { TabBar } from './tab-bar';

describe('TabBar', () => {
  it.each<['list' | 'recipes' | 'menu', string]>([
    ['list', 'Liste'],
    ['recipes', 'Recettes'],
    ['menu', 'Menu'],
  ])('should lead to the list, the recipes and the menu, %s being the current one', async (current, here) => {
    await render(TabBar, {
      imports: [getTranslocoTestingModule({ langs: { fr: french } })],
      providers: [provideRouter([])],
      inputs: { current },
    });

    expect(screen.getByRole('navigation', { name: 'Sections' })).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/', '/recipes', '/menu']);
    expect(screen.getByRole('link', { name: here })).toHaveAttribute('aria-current', 'page');
    expect(screen.getAllByRole('link', { current: 'page' })).toHaveLength(1);
  });
});
