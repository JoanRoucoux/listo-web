import type { Article, ImportedRecipe } from '@core/api-client/listoAPI.schemas';
import { ingredient, recipe } from '@core/recipes/recipe-fixtures';

import { differs, draftOf, emptyForm, formOfImport, formOfRecipe, isComplete, webAddress } from './recipe-draft';

const IMPORTED: ImportedRecipe = {
  name: 'R'.repeat(100),
  site: 'recettes.example',
  sourceUrl: 'https://recettes.example/risotto',
  servings: 4,
  minutes: 40,
  steps: ['Couper.', '   ', 'S'.repeat(1200)],
  ingredients: [
    { name: 'Coriandre', articleId: 'a1', aisle: 'fruits-vegetables', unit: 'pack', measure: 'pack', amount: 1 },
    { name: `Vin ${'x'.repeat(70)}`, unit: 'volume', measure: 'volume', amount: 10 },
  ],
};
const ARTICLES = [{ id: 'a1', packWord: 'botte' }] as Article[];

describe('recipe draft', () => {
  it('should start empty, for four', () => {
    expect(emptyForm()).toEqual({
      mutationId: expect.any(String),
      name: '',
      servings: 4,
      minutes: 0,
      labels: [],
      ingredients: [],
      steps: [],
    });
    expect(emptyForm(' Tarte ').name).toBe(' Tarte ');
  });

  it('should send a saved recipe back as it is', () => {
    const saved = recipe('r1', 'Curry', {
      minutes: 35,
      labels: ['vegetarian'],
      sourceUrl: 'https://recettes.example/curry',
      steps: ['Couper.'],
      ingredients: [ingredient('Sel', { amount: undefined }), ingredient('Riz', { measure: 'weight', amount: 300 })],
    });

    expect(draftOf(formOfRecipe(saved))).toEqual({
      name: 'Curry',
      servings: 4,
      minutes: 35,
      labels: ['vegetarian'],
      sourceUrl: 'https://recettes.example/curry',
      steps: ['Couper.'],
      ingredients: [
        { articleId: 'a-Sel', measure: 'piece' },
        { articleId: 'a-Riz', measure: 'weight', amount: 300 },
      ],
    });
  });

  it('should leave out a duration of nothing and trim the name and the steps', () => {
    const form = { ...emptyForm('  Tarte  '), steps: [{ key: 's', text: '  Cuire.  ' }] };

    expect(draftOf(form)).toEqual({
      mutationId: form.mutationId,
      name: 'Tarte',
      servings: 4,
      labels: [],
      ingredients: [],
      steps: ['Cuire.'],
    });
  });

  it('should fit an imported page into what a recipe may hold', () => {
    const form = formOfImport(IMPORTED, ARTICLES);

    expect(form.name).toHaveLength(80);
    expect(form.minutes).toBe(40);
    expect(form.sourceUrl).toBe('https://recettes.example/risotto');
    expect(form.steps.map(({ text }) => text.length)).toEqual([7, 1000]);
    expect(form.ingredients[0]).toMatchObject({ articleId: 'a1', packWord: 'botte', aisle: 'fruits-vegetables' });
    expect(form.ingredients[1]!.name).toHaveLength(60);
    expect(form.ingredients[1]!.aisle).toBeUndefined();
    expect(new Set(form.ingredients.map(({ key }) => key)).size).toBe(2);
  });

  it('should drop an address that is not a web one', () => {
    expect(formOfImport({ ...IMPORTED, sourceUrl: 'javascript:alert(1)' }, []).sourceUrl).toBeUndefined();
    expect(webAddress(undefined)).toBeUndefined();
    expect(webAddress('http://a.example')).toBe('http://a.example');
    expect(webAddress('ftp://a.example')).toBeUndefined();
    expect(webAddress(`https://a.example/${'a'.repeat(2000)}`)).toBeUndefined();
  });

  it('should send the word of a new article sold in packs only', () => {
    const form = formOfImport(IMPORTED, ARTICLES);
    const fresh = { ...form.ingredients[1]!, aisle: 'grocery' as const, unit: 'pack' as const };

    const drafts = draftOf({
      ...form,
      ingredients: [
        { ...fresh, packWord: 'pot' },
        { ...fresh, packWord: undefined },
      ],
    });

    expect(drafts.ingredients.map(({ article }) => article)).toEqual([
      { name: fresh.name, aisle: 'grocery', unit: 'pack', packWord: 'pot' },
      { name: fresh.name, aisle: 'grocery', unit: 'pack' },
    ]);
  });

  it('should describe a new article and ask for its aisle before it can be saved', () => {
    const form = formOfImport(IMPORTED, ARTICLES);

    expect(isComplete(form)).toBe(false);
    form.ingredients[1]!.aisle = 'drinks';

    expect(isComplete(form)).toBe(true);
    expect(draftOf(form).ingredients[1]).toEqual({
      article: { name: `Vin ${'x'.repeat(56)}`, aisle: 'drinks', unit: 'volume' },
      measure: 'volume',
      amount: 10,
    });
  });

  it('should want a name and an ingredient', () => {
    const form = formOfRecipe(recipe('r1', 'Curry'));

    expect(isComplete({ ...form, name: '  ' })).toBe(false);
    expect(isComplete({ ...form, ingredients: [] })).toBe(false);
    expect(isComplete(form)).toBe(true);
  });

  it('should tell a real change from none', () => {
    const form = formOfRecipe(recipe('r1', 'Curry'));

    expect(differs(form, formOfRecipe(recipe('r1', 'Curry')))).toBe(false);
    expect(differs({ ...form, name: 'Curry ' }, form)).toBe(false);
    expect(differs({ ...form, servings: 2 }, form)).toBe(true);
  });

  it('should give each draft its own id, send it, and not count it as a change', () => {
    const first = emptyForm('Tarte');
    const second = emptyForm('Tarte');

    expect(first.mutationId).toMatch(/^[\da-f-]{36}$/);
    expect(formOfImport(IMPORTED, ARTICLES).mutationId).not.toBe(first.mutationId);
    expect(draftOf(first).mutationId).toBe(first.mutationId);
    expect(draftOf(formOfRecipe(recipe('r1', 'Curry')))).not.toHaveProperty('mutationId');
    expect(differs(first, second)).toBe(false);
  });
});
