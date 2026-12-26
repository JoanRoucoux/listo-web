import type {
  Aisle,
  Article,
  ImportedRecipe,
  IngredientDraft,
  Measure,
  PackWord,
  Recipe,
  RecipeDraft,
  RecipeLabel,
  Unit,
} from '@core/api-client/listoAPI.schemas';

export const MAX_NAME = 80;
export const MAX_ARTICLE_NAME = 60;
export const MAX_STEP = 1_000;
export const MAX_INGREDIENTS = 60;
export const MAX_STEPS = 40;
export const MAX_SERVINGS = 20;

const MAX_ADDRESS = 2_000;
const SERVINGS = 4;

export type DraftIngredient = {
  key: string;
  articleId?: string;
  name: string;
  aisle?: Aisle;
  unit: Unit;
  packWord?: string;
  measure: Measure;
  amount?: number;
};

export type DraftStep = { key: string; text: string };

export type RecipeForm = {
  mutationId?: string;
  sent?: boolean;
  name: string;
  servings: number;
  minutes: number;
  labels: RecipeLabel[];
  sourceUrl?: string;
  ingredients: DraftIngredient[];
  steps: DraftStep[];
};

export const newKey = (): string => crypto.randomUUID();

export const webAddress = (address: string | undefined): string | undefined =>
  address && address.length <= MAX_ADDRESS && /^https?:\/\//i.test(address) ? address : undefined;

export const emptyForm = (name = ''): RecipeForm => ({
  mutationId: newKey(),
  name,
  servings: SERVINGS,
  minutes: 0,
  labels: [],
  ingredients: [],
  steps: [],
});

const stepOf = (text: string): DraftStep => ({ key: newKey(), text });

export const formOfRecipe = ({
  name,
  servings,
  minutes = 0,
  labels,
  sourceUrl,
  ingredients,
  steps,
}: Recipe): RecipeForm => ({
  name,
  servings,
  minutes,
  labels,
  sourceUrl,
  ingredients: ingredients.map((ingredient) => ({ ...ingredient, key: newKey() })),
  steps: steps.map(stepOf),
});

export const formOfImport = (imported: ImportedRecipe, articles: readonly Article[]): RecipeForm => ({
  mutationId: newKey(),
  name: imported.name.slice(0, MAX_NAME),
  servings: imported.servings,
  minutes: imported.minutes ?? 0,
  labels: [],
  sourceUrl: webAddress(imported.sourceUrl),
  ingredients: imported.ingredients.slice(0, MAX_INGREDIENTS).map((ingredient) => ({
    ...ingredient,
    name: ingredient.name.slice(0, MAX_ARTICLE_NAME),
    packWord: articles.find(({ id }) => id === ingredient.articleId)?.packWord ?? ingredient.packWord,
    key: newKey(),
  })),
  steps: imported.steps
    .filter((step) => step.trim())
    .slice(0, MAX_STEPS)
    .map((step) => stepOf(step.slice(0, MAX_STEP))),
});

const ingredientDraft = ({
  articleId,
  name,
  aisle,
  unit,
  packWord,
  measure,
  amount,
}: DraftIngredient): IngredientDraft => ({
  ...(articleId
    ? { articleId }
    : {
        article: { name, aisle: aisle!, unit, ...(unit === 'pack' && packWord && { packWord: packWord as PackWord }) },
      }),
  measure,
  ...(amount === undefined ? {} : { amount }),
});

export const draftOf = ({
  mutationId,
  name,
  servings,
  minutes,
  labels,
  sourceUrl,
  ingredients,
  steps,
}: RecipeForm): RecipeDraft => ({
  ...(mutationId ? { mutationId } : {}),
  name: name.trim(),
  servings,
  ...(minutes ? { minutes } : {}),
  labels,
  ...(sourceUrl ? { sourceUrl } : {}),
  ingredients: ingredients.map(ingredientDraft),
  steps: steps.map(({ text }) => text.trim()).filter(Boolean),
});

export const isComplete = ({ name, ingredients }: RecipeForm): boolean =>
  !!name.trim() && ingredients.length > 0 && ingredients.every(({ aisle }) => aisle);

const contentOf = (form: RecipeForm): string => JSON.stringify(draftOf({ ...form, mutationId: undefined }));

export const differs = (left: RecipeForm, right: RecipeForm): boolean => contentOf(left) !== contentOf(right);
