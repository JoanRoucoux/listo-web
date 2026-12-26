import { TestBed } from '@angular/core/testing';

import { screen, waitFor, within } from '@testing-library/angular';
import { vi } from 'vitest';

import { ingredient, recipe } from '@core/recipes/recipe-fixtures';
import { RecipesStore } from '@core/recipes/recipes-store';

import { SAM } from '@shared/testing/list-fixtures';

import { RECIPES, click, renderScreen } from '../recipes-page-harness';
import { RecipeDetailPage } from './recipe-detail-page';

const CURRY = recipe('curry', 'Curry de pois chiches', {
  minutes: 35,
  labels: ['vegetarian', 'oven'],
  sourceUrl: 'https://recettes.example/curry',
  author: SAM,
  cookedCount: 3,
  lastCookedAt: '2026-12-08T19:00:00Z',
  steps: ['Émincer <b>l’ail</b>.', 'Mijoter 20 minutes.'],
  ingredients: [
    ingredient('Riz', { aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 300 }),
    ingredient('Ail', { aisle: 'fruits-vegetables', measure: 'clove', amount: 2 }),
    ingredient('Sel', { aisle: 'grocery', amount: undefined }),
  ],
});

const render = (recipes: object[] = [CURRY]): ReturnType<typeof renderScreen> =>
  renderScreen(RecipeDetailPage, { recipes, recipeId: 'curry' });

const rows = (aisle: string): string[] =>
  within(screen.getByRole('region', { name: aisle }))
    .getAllByText(/g$|gousses?$|goût|^Riz|^Ail|^Sel/)
    .map((element) => element.textContent.trim());

describe('RecipeDetailPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-23T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('should show the recipe, its aisles in the order of the store and its steps as text', async () => {
    await render();

    expect(await screen.findByRole('heading', { level: 1, name: 'Curry de pois chiches' })).toBeInTheDocument();
    for (const text of ['35 min', 'Végé', 'Au four', '3 ingrédients']) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.getByText(/Ajoutée par Sam · cuisinée 3 fois, la dernière il y a 2 semaines/)).toBeInTheDocument();
    expect(screen.getAllByRole('region').map((region) => within(region).getByRole('heading').textContent)).toEqual([
      'Fruits et légumes',
      'Épicerie',
    ]);
    expect(rows('Épicerie')).toEqual(['Riz', '300 g', 'Sel', 'à votre goût']);
    expect(screen.getByText('Émincer <b>l’ail</b>.')).toBeInTheDocument();
    const source = screen.getByRole('link', { name: 'Voir la page d’origine' });
    expect(source).toHaveAttribute('href', 'https://recettes.example/curry');
    expect(source).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('link', { name: 'Modifier la recette' })).toHaveAttribute('href', '/recipes/curry/edit');
    expect(screen.getByRole('link', { name: 'Retour aux recettes' })).toHaveAttribute('href', '/recipes');
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ajouter à la liste/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Cuisiner/ })).toBeInTheDocument();
  });

  it('should scale the quantities with the portions', async () => {
    await render();
    await screen.findByRole('heading', { level: 1 });

    await click('Une portion de moins');
    await click('Une portion de moins');

    expect(rows('Épicerie')).toEqual(['Riz', '150 g', 'Sel', 'à votre goût']);
    expect(rows('Fruits et légumes')).toEqual(['Ail', '1 gousse']);
  });

  it('should count one portion in the singular', async () => {
    await render([recipe('curry', 'Curry', { servings: 1 })]);

    expect(await screen.findByRole('group', { name: 'Portions' })).toHaveTextContent(/1\s*portion(?!s)/);
  });

  it('should show a recipe written by hand, never cooked, without link or step', async () => {
    await render([recipe('curry', 'Curry', { sourceUrl: 'javascript:alert(1)' })]);

    expect(await screen.findByText('Ajoutée par vous')).toBeInTheDocument();
    expect(screen.getByText('Aucune étape notée.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Voir la page d’origine' })).not.toBeInTheDocument();
    expect(screen.queryByText(/min$/)).not.toBeInTheDocument();
  });

  it('should follow no store while none is known', async () => {
    await renderScreen(RecipeDetailPage, {
      recipes: [CURRY],
      recipeId: 'curry',
      before: (api) => api.on('GET /api/stores', 'offline'),
    });

    await screen.findByRole('heading', { level: 1 });

    expect(rows('Épicerie')).toContain('300 g');
  });

  it('should keep the portions chosen when the recipes are read again', async () => {
    const view = await renderScreen(RecipeDetailPage, { recipes: [CURRY], recipeId: 'curry' });
    await click('Une portion de plus');
    expect(rows('Épicerie')).toContain('380 g');

    view.api.on(RECIPES, { body: [{ ...CURRY, cookedCount: 4 }] });
    await TestBed.inject(RecipesStore).load();
    await screen.findByText(/cuisinée 4 fois/);
    expect(rows('Épicerie')).toContain('380 g');

    view.api.on(RECIPES, { body: [{ ...CURRY, servings: 2 }] });
    await TestBed.inject(RecipesStore).load();
    await waitFor(() => expect(rows('Épicerie')).toContain('300 g'));
  });

  it('should show a recipe and a member named with braces', async () => {
    const braces = '{{name}}';
    await render([
      recipe('curry', braces, { author: { id: SAM.id, firstName: braces }, ingredients: [ingredient(braces)] }),
    ]);

    expect(await screen.findByRole('heading', { level: 1, name: braces })).toBeInTheDocument();
    expect(screen.getByText(/Ajoutée par \{\{name\}\}/)).toBeInTheDocument();
  });

  it('should word a recipe cooked once', async () => {
    await render([recipe('curry', 'Curry', { cookedCount: 1, lastCookedAt: '2026-12-22T19:00:00Z' })]);

    expect(await screen.findByText(/cuisinée 1 fois, hier/)).toBeInTheDocument();
  });

  it('should tell that a recipe is gone', async () => {
    await render([]);

    expect(await screen.findByRole('heading', { name: 'Cette recette n’existe plus.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour aux recettes' })).toHaveAttribute('href', '/recipes');
  });

  it('should say that Listo does not answer, and read again on demand', async () => {
    const { api } = await renderScreen(RecipeDetailPage, {
      recipeId: 'curry',
      before: (next) => next.on(RECIPES, 'offline'),
    });

    await screen.findByText('Listo ne répond pas. Réessayez dans un instant.');
    api.on(RECIPES, { body: [CURRY] });
    await click('Réessayer');

    expect(await screen.findByRole('heading', { level: 1, name: CURRY.name })).toBeInTheDocument();
  });
});
