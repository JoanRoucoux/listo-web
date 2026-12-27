import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../../public/i18n/recipes/fr.json';
import type { DraftIngredient } from '../../recipe-draft';
import { RecipeEditorIngredients } from './recipe-editor-ingredients';

const NORI: DraftIngredient = { key: 'nori', name: 'Nori', unit: 'piece', measure: 'piece', amount: 2 };
const MISO: DraftIngredient = { ...NORI, key: 'miso', name: 'Miso' };

describe('RecipeEditorIngredients', () => {
  it('should open an ingredient that has no aisle yet by its name', async () => {
    const picked = vi.fn();
    await render(RecipeEditorIngredients, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'recipes/fr': french } })],
      providers: [provideTranslocoScope('recipes')],
      inputs: { ingredients: [NORI, MISO], aisles: [] },
      on: { picked },
    });

    await userEvent.click(screen.getByRole('button', { name: /^Nori/ }));

    expect(picked).toHaveBeenCalledExactlyOnceWith(NORI);
  });

  it('should hand over what a slide asks for', async () => {
    const picked = vi.fn();
    const dropped = vi.fn();
    await render(RecipeEditorIngredients, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'recipes/fr': french } })],
      providers: [provideTranslocoScope('recipes')],
      inputs: { ingredients: [NORI, MISO], aisles: [] },
      on: { picked, dropped },
    });

    await userEvent.click(screen.getByRole('button', { name: 'Modifier Nori' }));
    await userEvent.click(screen.getByRole('button', { name: 'Retirer Miso' }));

    expect(picked).toHaveBeenCalledExactlyOnceWith(NORI);
    expect(dropped).toHaveBeenCalledExactlyOnceWith(MISO);
  });
});
