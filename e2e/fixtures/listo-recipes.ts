import { type Route } from '@playwright/test';

import { type Article, ME, SAM, type ShoppingList } from './listo-list';

type Ingredient = Pick<Article, 'name' | 'aisle' | 'unit' | 'packWord'> & {
  articleId: string;
  measure: string;
  amount?: number;
};

export type Recipe = {
  id: string;
  name: string;
  servings: number;
  minutes?: number;
  labels: string[];
  sourceUrl?: string;
  author: { id: string; firstName: string };
  createdAt: string;
  ingredients: Ingredient[];
  steps: string[];
  cookedCount: number;
  lastCookedAt?: string;
};

export type Imported = { status: number; code?: string } | { status?: undefined; recipe: object };

export type RecipeState = {
  articles: Article[];
  list: ShoppingList;
  recipes: Recipe[];
  imports: Imported[];
  sequence: number;
  losesCreation: boolean;
  creations: Record<string, string>;
};

const ingredient = (
  articleId: string,
  name: string,
  aisle: string,
  unit: Article['unit'],
  measure: string,
  amount?: number,
): Ingredient => ({ articleId, name, aisle, unit, measure, amount });

export const cookbook = (): Recipe[] => [
  {
    id: 'curry',
    name: 'Curry de pois chiches',
    servings: 4,
    minutes: 35,
    labels: ['vegetarian'],
    sourceUrl: 'https://cuisine.example/curry',
    author: SAM,
    createdAt: '2026-12-01T10:00:00Z',
    ingredients: [
      ingredient('coriander', 'Coriandre', 'fruits-vegetables', 'pack', 'pack', 1),
      ingredient('cream', 'Crème entière', 'fresh', 'volume', 'volume', 20),
      ingredient('pasta', 'Pâtes', 'grocery', 'weight', 'weight', 300),
      ingredient('coffee', 'Café', 'grocery', 'weight', 'pinch'),
    ],
    steps: ['Faire revenir les oignons.', 'Ajouter les pois chiches et laisser mijoter vingt minutes.'],
    cookedCount: 3,
    lastCookedAt: new Date(Date.now() - 14 * 86_400_000).toISOString(),
  },
  {
    id: 'gratin',
    name: 'Gratin dauphinois',
    servings: 6,
    minutes: 90,
    labels: ['oven'],
    author: ME,
    createdAt: '2026-12-02T10:00:00Z',
    ingredients: [ingredient('milk', 'Lait', 'fresh', 'volume', 'volume', 50)],
    steps: [],
    cookedCount: 0,
  },
];

type Body = ReturnType<ReturnType<Route['request']>['postDataJSON']>;

const problem = (route: Route, status: number, code?: string): Promise<void> =>
  route.fulfill({ status, contentType: 'application/problem+json', body: JSON.stringify({ status, code }) });

const ingredientsOf = (state: RecipeState, body: Body): Ingredient[] =>
  body.ingredients.map(({ articleId, article, measure, amount }: Body) => {
    let known = state.articles.find(({ id }) => id === articleId);
    if (!known) {
      known = { ...article, id: `new-${(state.sequence += 1)}`, usualQuantity: 1, uses: 0 } as Article;
      state.articles.push(known);
    }
    const { id, name, aisle, unit, packWord } = known;
    return { articleId: id, name, aisle, unit, packWord, measure, amount };
  });

const written = (state: RecipeState, id: string, body: Body, known?: Recipe): Recipe => ({
  author: ME,
  createdAt: new Date().toISOString(),
  cookedCount: 0,
  ...known,
  id,
  name: body.name,
  servings: body.servings,
  minutes: body.minutes,
  labels: body.labels,
  sourceUrl: body.sourceUrl,
  ingredients: ingredientsOf(state, body),
  steps: body.steps,
});

const create = (state: RecipeState, route: Route, body: Body): Promise<void> => {
  const sent = state.creations[body.mutationId];
  if (sent) {
    const known = state.recipes.find((recipe) => recipe.id === sent);
    return known ? route.fulfill({ status: 201, json: known }) : problem(route, 404, 'recipe-not-found');
  }
  const recipe = written(state, `recipe-${(state.sequence += 1)}`, body);
  state.recipes.push(recipe);
  state.creations[body.mutationId] = recipe.id;
  if (state.losesCreation) {
    state.losesCreation = false;
    return route.abort('connectionfailed');
  }
  return route.fulfill({ status: 201, json: recipe });
};

export const answerRecipes = (state: RecipeState, route: Route, key: string, body: Body): Promise<void> | undefined => {
  if (key === 'GET /recipes') {
    return route.fulfill({ json: state.recipes });
  }
  if (key === 'POST /recipes') {
    return create(state, route, body);
  }
  if (key === 'POST /recipes/imports') {
    const imported = state.imports.shift()!;
    return imported.status === undefined
      ? route.fulfill({ json: imported.recipe })
      : problem(route, imported.status, imported.code);
  }
  const [, method, id] = /^(PUT|DELETE) \/recipes\/([^/]+)$/.exec(key) ?? [];
  if (!id) {
    return undefined;
  }
  const known = state.recipes.find((recipe) => recipe.id === id);
  if (method === 'DELETE') {
    state.recipes = state.recipes.filter((recipe) => recipe !== known);
    return route.fulfill({ status: 204 });
  }
  if (!known) {
    return problem(route, 404, 'recipe-not-found');
  }
  const recipe = written(state, id, body, known);
  state.recipes = state.recipes.map((other) => (other === known ? recipe : other));
  return route.fulfill({ json: recipe });
};
