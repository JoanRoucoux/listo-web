import type { Article } from '@core/api-client/listoAPI.schemas';

import { findByName, foldName, newArticleName, searchArticles, tidyName } from './article-search';

const article = (name: string, uses = 0): Article => ({
  id: name,
  name,
  aisle: 'fresh',
  unit: 'piece',
  usualQuantity: 1,
  uses,
});

const parts = (names: string[], query: string): string[] =>
  searchArticles(
    names.map((name) => article(name)),
    query,
  ).map(({ before, match, after }) => `${before}[${match}]${after}`);

describe('foldName', () => {
  it.each([
    ['Œufs', 'oeufs'],
    ['Crème  entière', 'creme entiere'],
    ['CRÈME ', 'creme'],
    ['Pommes d’Alsace', "pommes d'alsace"],
    ['Ex æquo', 'ex aequo'],
    ['  Bœuf\thaché  ', 'boeuf hache'],
    ['A\u20ddil', 'ail'],
    ['Cr\u00e8\u200bme\u00ad fra\u00eeche\ufeff', 'creme fraiche'],
    ['\u1112\u1161\u11ab', '\ud55c'],
  ])('should fold %j as the API does', (name, folded) => {
    expect(foldName(name)).toBe(folded);
  });
});

describe('searchArticles', () => {
  it.each([
    ['oeufs', 'Œufs', '[Œufs]'],
    ['Œufs', 'Œufs', '[Œufs]'],
    ['oe', 'Œufs', '[Œ]ufs'],
    ['o', 'Œufs', '[Œ]ufs'],
    ['creme', 'Crème entière', '[Crème] entière'],
    ['CRÈME', 'Crème entière', '[Crème] entière'],
    ['crème ', 'Crème entière', '[Crème] entière'],
    ['ent', 'Crème entière', 'Crème [ent]ière'],
    ['boeuf  h', 'Bœuf haché', '[Bœuf h]aché'],
    ['als', 'Crémant d’Alsace', 'Crémant d’[Als]ace'],
    ["d'als", 'Crémant d’Alsace', 'Crémant [d’Als]ace'],
    ['chou', 'Choux-fleurs', '[Chou]x-fleurs'],
    ['fle', 'Choux-fleurs', 'Choux-[fle]urs'],
    ['crè', 'Cre\u0300me', '[Cre\u0300]me'],
  ])('should find %j in %s', (query, name, highlighted) => {
    expect(parts([name], query)).toEqual([highlighted]);
  });

  it.each(['', '   ', 'rème', 'z'])('should find nothing for %j', (query) => {
    expect(parts(['Crème entière'], query)).toEqual([]);
  });

  it('should sort ties by folded name, as the API does', () => {
    const found = searchArticles([article('Sel-a'), article('Sel’a')], 'sel').map((hit) => hit.article.name);

    expect(found).toEqual(['Sel’a', 'Sel-a']);
  });

  it('should put the most used first, then sort by name, five at most', () => {
    const articles = [
      article('Crêpes', 1),
      article('Cresson', 1),
      article('Crème', 9),
      article('Crevettes', 3),
      article('Cracottes'),
      article('Croûtons'),
      article('Courge'),
    ];

    expect(searchArticles(articles, 'c').map(({ article: { name } }) => name)).toEqual([
      'Crème',
      'Crevettes',
      'Crêpes',
      'Cresson',
      'Courge',
    ]);
  });
});

describe('findByName', () => {
  it('should find the article whose folded name is the same', () => {
    expect(findByName([article('Œufs')], ' OEUFS ')?.name).toBe('Œufs');
    expect(findByName([article('Œufs')], 'oeuf')).toBeUndefined();
  });
});

describe('tidyName', () => {
  it.each([
    ['  crémant   d’Alsace ', 'Crémant d’Alsace'],
    ['œufs bio', 'Œufs bio'],
    ['   ', ''],
  ])('should write %j as %j', (typed, name) => {
    expect(tidyName(typed)).toBe(name);
  });
});

describe('newArticleName', () => {
  const articles = [{ id: '1', name: 'Crème', aisle: 'fresh', unit: 'volume', usualQuantity: 1, uses: 0 }] as const;

  it.each<[string, string | undefined]>([
    ['  feta  grecque ', 'Feta grecque'],
    ['creme', undefined],
    ['   ', undefined],
  ])('should offer to create %j', (typed, name) => {
    expect(newArticleName(articles, typed)).toBe(name);
  });
});
