import type { Article } from '@core/api-client/listoAPI.schemas';

export type ArticleMatch = { article: Article; before: string; match: string; after: string };

type Folded = { text: string; starts: number[]; ends: number[] };

const LIMIT = 5;
const LIGATURES: Record<string, string> = { œ: 'oe', æ: 'ae', '’': "'" };
const WORD_BREAK = /[\s'-]/;

const foldCharacter = (character: string): string => {
  const plain = character
    .normalize('NFD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .toLowerCase();
  return LIGATURES[plain] ?? plain;
};

const trace = (original: string): Folded => {
  const folded: Folded = { text: '', starts: [], ends: [] };
  let at = 0;

  for (const character of original) {
    const plain = foldCharacter(character);
    const end = at + character.length;
    if (!plain && folded.ends.length) {
      folded.ends[folded.ends.length - 1] = end;
    }
    folded.starts.push(...Array<number>(plain.length).fill(at));
    folded.ends.push(...Array<number>(plain.length).fill(end));
    folded.text += plain;
    at = end;
  }

  return folded;
};

const decomposed = (name: string): string => trace(name).text.replace(/\s+/g, ' ').trim();

export const foldName = (name: string): string => decomposed(name).normalize('NFC');

const wordStart = (text: string, query: string): number => {
  for (let at = text.indexOf(query); at >= 0; at = text.indexOf(query, at + 1)) {
    if (at === 0 || WORD_BREAK.test(text.charAt(at - 1))) {
      return at;
    }
  }
  return -1;
};

const matchOf = (article: Article, query: string): ArticleMatch[] => {
  const folded = trace(article.name);
  const at = wordStart(folded.text, query);
  if (at < 0) {
    return [];
  }
  const start = folded.starts[at];
  const end = folded.ends[at + query.length - 1];

  return [
    {
      article,
      before: article.name.slice(0, start),
      match: article.name.slice(start, end),
      after: article.name.slice(end),
    },
  ];
};

export const byUses = (left: Article, right: Article): number => right.uses - left.uses;

const byFoldedName = (left: Article, right: Article): number => (foldName(left.name) < foldName(right.name) ? -1 : 1);

export const searchArticles = (articles: readonly Article[], query: string): ArticleMatch[] => {
  const folded = decomposed(query);
  if (!folded) {
    return [];
  }

  return [...articles]
    .sort((left, right) => byUses(left, right) || byFoldedName(left, right))
    .flatMap((article) => matchOf(article, folded))
    .slice(0, LIMIT);
};

export const findByName = (articles: readonly Article[], name: string): Article | undefined => {
  const folded = foldName(name);
  return articles.find((article) => foldName(article.name) === folded);
};

export const tidyName = (typed: string): string => {
  const name = typed.replace(/\s+/g, ' ').trim();
  return name.charAt(0).toLocaleUpperCase('fr') + name.slice(1);
};

export const newArticleName = (articles: readonly Article[], typed: string): string | undefined =>
  findByName(articles, typed) ? undefined : tidyName(typed) || undefined;
