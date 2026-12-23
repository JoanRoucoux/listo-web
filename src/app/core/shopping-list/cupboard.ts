import type { Aisle, Ingredient, ListItem, Measure, Unit } from '@core/api-client/listoAPI.schemas';
import { defaultQuantity } from '@core/catalogue/quantity-format';

export const MOST = 99_999;

export type Need = { recipeId?: string; quantity: number };

export type CupboardLine = {
  articleId: string;
  name: string;
  aisle: Aisle;
  unit: Unit;
  packWord?: string;
  quantity: number;
  ticked: boolean;
  needs: Need[];
};

export type CupboardSource = { recipeId?: string; from: number; to: number; ingredients: readonly Ingredient[] };

type Part = { ingredient: Ingredient; recipeId?: string; exact?: number; loose: number; ticked: boolean };

const BUYING_STEPS: Record<Unit, number> = { piece: 1, weight: 10, volume: 5, pack: 1 };
const SPOONS: Partial<Record<Measure, Partial<Record<Unit, number>>>> = {
  tablespoon: { weight: 15, volume: 1.5 },
  teaspoon: { weight: 5, volume: 0.5 },
};
const CLOVES_A_PACK = 10;
const UNTICKED: readonly Measure[] = ['tablespoon', 'teaspoon', 'pinch'];

const bought = (quantity: number, unit: Unit): number => {
  const step = BUYING_STEPS[unit];
  return Math.min(MOST, Math.max(1, Math.ceil(Math.round((quantity / step) * 1000) / 1000)) * step);
};

const factorOf = ({ measure, unit }: Ingredient): number | undefined => {
  if (measure === unit) {
    return 1;
  }
  if (measure === 'clove' && (unit === 'pack' || unit === 'piece')) {
    return 1 / CLOVES_A_PACK;
  }
  return SPOONS[measure]?.[unit];
};

const partOf = (ingredient: Ingredient, source: CupboardSource, usual: number | undefined): Part => {
  const { amount, measure, unit } = ingredient;
  const factor = factorOf(ingredient);
  const counted = unit === 'piece' || unit === 'pack';

  return {
    ingredient,
    recipeId: source.recipeId,
    exact: amount === undefined || factor === undefined ? undefined : ((amount * source.to) / source.from) * factor,
    loose: counted ? 1 : (usual ?? defaultQuantity(unit)),
    ticked: amount !== undefined && !UNTICKED.includes(measure),
  };
};

const needsOf = (parts: readonly Part[], measured: boolean): Need[] => {
  const needs = new Map<string | undefined, number>();
  for (const { recipeId, exact, loose } of parts) {
    needs.set(recipeId, (needs.get(recipeId) ?? 0) + (measured ? (exact ?? 0) : loose));
  }
  return [...needs].map(([recipeId, quantity]) => ({ recipeId, quantity }));
};

const lineOf = (parts: readonly Part[]): CupboardLine => {
  const { articleId, name, aisle, unit, packWord } = parts[0]!.ingredient;
  const measured = parts.filter(({ exact }) => exact !== undefined);

  return {
    articleId,
    name,
    aisle,
    unit,
    packWord,
    quantity: measured.length
      ? bought(
          measured.reduce((sum, { exact }) => sum + exact!, 0),
          unit,
        )
      : Math.max(...parts.map(({ loose }) => loose)),
    ticked: parts.some(({ ticked }) => ticked),
    needs: needsOf(parts, measured.length > 0),
  };
};

export const cupboardLines = (
  sources: readonly CupboardSource[],
  usualOf: (articleId: string) => number | undefined,
): CupboardLine[] => {
  const articles = new Map<string, Part[]>();
  for (const source of sources) {
    for (const ingredient of source.ingredients) {
      const part = partOf(ingredient, source, usualOf(ingredient.articleId));
      articles.set(ingredient.articleId, [...(articles.get(ingredient.articleId) ?? []), part]);
    }
  }
  return [...articles.values()].map(lineOf);
};

export const splitQuantity = (quantity: number, needs: readonly Need[]): Need[] => {
  const total = needs.reduce((sum, need) => sum + need.quantity, 0);
  const shares = needs.map(({ recipeId, quantity: need }) => {
    const exact = total ? (quantity * need) / total : quantity / needs.length;
    return { recipeId, quantity: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });
  const left = quantity - shares.reduce((sum, share) => sum + share.quantity, 0);
  [...shares]
    .sort((one, other) => other.remainder - one.remainder)
    .slice(0, left)
    .forEach((share) => (share.quantity += 1));
  for (const empty of shares.filter((share) => !share.quantity)) {
    const largest = shares.reduce((most, share) => (share.quantity > most.quantity ? share : most));
    if (largest.quantity > 1) {
      largest.quantity -= 1;
      empty.quantity = 1;
    }
  }
  return shares.flatMap(({ recipeId, quantity: share }) => (share ? [{ recipeId, quantity: share }] : []));
};

export const alreadyOn = (
  items: readonly Pick<ListItem, 'articleId' | 'quantity' | 'takenAt' | 'recipeIds'>[],
  articleId: string,
  recipeIds: readonly string[],
): { quantity: number; replaced: boolean; taken: boolean } | undefined => {
  const item =
    items.find((other) => other.articleId === articleId && !other.takenAt) ??
    items.find((other) => other.articleId === articleId);
  if (!item) {
    return undefined;
  }
  const taken = !!item.takenAt;
  const replaced = !taken && !!item.recipeIds?.some((recipeId) => recipeIds.includes(recipeId));
  return { quantity: item.quantity, replaced, taken };
};
