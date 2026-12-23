import type { Article, Recipe } from '@core/api-client/listoAPI.schemas';
import { type CupboardLine, cupboardLines } from '@core/shopping-list/cupboard';

export const recipeLines = (
  { id, servings, ingredients }: Recipe,
  asked: number,
  articles: readonly Article[],
): CupboardLine[] =>
  cupboardLines(
    [{ recipeId: id, from: servings, to: asked, ingredients }],
    (articleId) => articles.find((article) => article.id === articleId)?.usualQuantity,
  );
