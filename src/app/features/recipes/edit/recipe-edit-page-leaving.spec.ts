import { fireEvent, screen } from '@testing-library/angular';
import { vi } from 'vitest';

import { recipe } from '@core/recipes/recipe-fixtures';

import { renderScreen } from '../recipes-page-harness';
import { RecipeEditPage } from './recipe-edit-page';

type Leaving = { canLeave: () => boolean | Promise<boolean> };

describe('RecipeEditPage, leaving', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('should ask before leaving a change behind', async () => {
    const { instance } = await renderScreen(RecipeEditPage, {
      recipes: [recipe('curry', 'Curry')],
      recipeId: 'curry',
    });
    fireEvent.input(await screen.findByRole('textbox', { name: 'Nom de la recette' }), { target: { value: 'Autre' } });
    const canLeave = (): boolean | Promise<boolean> => (instance as Leaving).canLeave();
    const press = async (name: string): Promise<void> => {
      fireEvent.click(await screen.findByRole('button', { name }));
    };

    const stayed = canLeave();
    await press('Continuer à modifier');
    await expect(stayed).resolves.toBe(false);

    const first = canLeave();
    const second = canLeave();
    await expect(first).resolves.toBe(false);
    await press('Quitter');
    await expect(second).resolves.toBe(true);

    const closed = canLeave();
    await press('Fermer');
    await expect(closed).resolves.toBe(false);
  });
});
