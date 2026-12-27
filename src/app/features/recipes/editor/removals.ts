import { signal } from '@angular/core';

import { foldName } from '@core/catalogue/article-search';

import { type DraftIngredient, type DraftStep, MAX_INGREDIENTS, MAX_STEPS, type RecipeForm } from '../recipe-draft';

export type Rows = 'ingredient' | 'step';

export type Removal = { at: number } & (
  { kind: 'ingredient'; item: DraftIngredient } | { kind: 'step'; item: DraftStep }
);

const putAt = <Item>(items: readonly Item[], at: number, item: Item): Item[] => [
  ...items.slice(0, at),
  item,
  ...items.slice(at),
];

export class Removals {
  readonly #last = signal<Removal | undefined>(undefined);
  readonly last = this.#last.asReadonly();

  takeIngredient({ ingredients }: RecipeForm, key: string): Partial<RecipeForm> {
    const at = ingredients.findIndex((ingredient) => ingredient.key === key);
    this.#last.set({ kind: 'ingredient', item: ingredients[at]!, at });
    return { ingredients: ingredients.filter((_, index) => index !== at) };
  }

  takeStep({ steps }: RecipeForm, at: number): Partial<RecipeForm> {
    this.#last.set({ kind: 'step', item: steps[at]!, at });
    return { steps: steps.filter((_, index) => index !== at) };
  }

  putBack({ ingredients, steps }: RecipeForm, removal: Removal): Partial<RecipeForm> {
    this.forget();
    return removal.kind === 'ingredient'
      ? { ingredients: putAt(ingredients, removal.at, removal.item) }
      : { steps: putAt(steps, removal.at, removal.item) };
  }

  fits({ ingredients, steps }: RecipeForm, { kind, item }: Removal): boolean {
    if (kind === 'step') {
      return steps.length < MAX_STEPS;
    }
    const name = foldName(item.name);
    return (
      ingredients.length < MAX_INGREDIENTS && !ingredients.some((ingredient) => foldName(ingredient.name) === name)
    );
  }

  forget(): void {
    this.#last.set(undefined);
  }
}
