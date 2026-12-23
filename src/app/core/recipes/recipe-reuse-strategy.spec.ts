import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RouteReuseStrategy, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { RecipeReuseStrategy } from './recipe-reuse-strategy';

@Component({ template: '' })
class Screen {}

describe('RecipeReuseStrategy', () => {
  it.each([
    ['the list', '/', '/?added=milk', true],
    ['the recipes', '/recipes', '/recipes?from=menu', true],
    ['the editor of a recipe', '/recipes/curry/edit', '/recipes/curry/edit?again=1', true],
    ['the editor of an item', '/items/milk', '/items/bread', true],
    ['the cooking of one recipe', '/recipes/curry/cook?servings=4', '/recipes/curry/cook?servings=6', true],
    ['the cooking of another recipe', '/recipes/curry/cook', '/recipes/gratin/cook', false],
    ['the page of another recipe', '/recipes/curry', '/recipes/gratin', false],
  ])('keeps %s on screen as before, or not', async (_case, from, to, kept) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          ['', 'recipes', 'recipes/:recipeId', 'recipes/:recipeId/edit', 'recipes/:recipeId/cook', 'items/:itemId'].map(
            (path) => ({ path, component: Screen }),
          ),
        ),
        { provide: RouteReuseStrategy, useClass: RecipeReuseStrategy },
      ],
    });
    const harness = await RouterTestingHarness.create(from);
    const first = harness.routeDebugElement!.componentInstance as Screen;

    await harness.navigateByUrl(to);

    expect(harness.routeDebugElement!.componentInstance === first).toBe(kept);
  });
});
