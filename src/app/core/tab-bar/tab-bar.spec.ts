import { provideRouter } from '@angular/router';

import { render, screen } from '@testing-library/angular';
import { vi } from 'vitest';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../public/i18n/fr.json';
import { TabBar } from './tab-bar';

describe('TabBar', () => {
  it.each<['list' | 'articles' | 'recipes' | 'menu', string]>([
    ['list', 'Liste'],
    ['articles', 'Articles'],
    ['recipes', 'Recettes'],
    ['menu', 'Menu'],
  ])(
    'should lead to the list, the articles, the recipes and the menu, %s being the current one',
    async (current, here) => {
      await render(TabBar, {
        imports: [getTranslocoTestingModule({ langs: { fr: french } })],
        providers: [provideRouter([])],
        inputs: { current },
      });

      expect(screen.getByRole('navigation', { name: 'Sections' })).toBeInTheDocument();
      expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
        '/',
        '/articles',
        '/recipes',
        '/menu',
      ]);
      expect(screen.getByRole('link', { name: here })).toHaveAttribute('aria-current', 'page');
      expect(screen.getAllByRole('link', { current: 'page' })).toHaveLength(1);
    },
  );

  it.each([
    [true, 'opacity-100'],
    [false, 'opacity-0'],
  ])('should follow the scroll of the page: %s', async (follows, shown) => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const main = document.body.appendChild(document.createElement('main'));
    main.id = 'main-content';
    Object.defineProperties(main, {
      scrollHeight: { value: 2000 },
      clientHeight: { value: 800 },
      scrollTop: { value: 0, writable: true },
    });
    const view = await render(TabBar, {
      imports: [getTranslocoTestingModule({ langs: { fr: french } })],
      providers: [provideRouter([])],
      inputs: { current: 'menu', follows },
    });

    await view.fixture.whenStable();

    main.scrollTop = 500;
    main.dispatchEvent(new Event('scroll'));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await view.fixture.whenStable();

    expect(view.container.querySelector('[data-tab-bar-round]')!.classList).toContain(shown);
    main.remove();
    vi.unstubAllGlobals();
  });
});
