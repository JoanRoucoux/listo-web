import { InjectionToken, inject } from '@angular/core';

import type {
  Article,
  Household,
  Meal,
  Notebook,
  PastList,
  Recipe,
  SessionMember,
  ShoppingList,
  StoreOverview,
  UnplannedRecipe,
} from '@core/api-client/listoAPI.schemas';
import type { Cooking } from '@core/recipes/cooking-outbox';
import type { PendingWrite } from '@core/shopping-list/pending-writes';

import { IndexedDbStorage } from './indexed-db-storage';

export type KeptSession = { member: SessionMember; household?: Household };

export type KeptList = {
  list: ShoppingList;
  retired: string[];
  aliases: [string, string][];
  merged: [string, string][];
};

export type KeptDraft = { recipeId?: string; form: unknown; base?: unknown; site?: string };

export type Kept = {
  stores: StoreOverview[];
  lists: Record<string, KeptList>;
  catalogue: Article[];
  recipes: Recipe[];
  menu: Readonly<Record<string, { meals: readonly Meal[]; unplanned: readonly UnplannedRecipe[] }>>;
  past: Readonly<Record<string, readonly PastList[]>>;
  usual: Readonly<Record<string, readonly Article[]>>;
  notebook: Notebook;
  draft: KeptDraft | null;
  queue: readonly PendingWrite[];
  cookings: readonly Cooking[];
};

export type DeviceStorage = {
  session(): Promise<KeptSession | undefined>;
  claim(session: KeptSession): Promise<void>;
  read<Name extends keyof Kept>(owner: string, name: Name): Promise<Kept[Name] | undefined>;
  write<Name extends keyof Kept>(owner: string, name: Name, value: Kept[Name]): Promise<void>;
  wipe(): Promise<void>;
};

export const DeviceStorage = new InjectionToken<DeviceStorage>('DeviceStorage', {
  providedIn: 'root',
  factory: () => inject(IndexedDbStorage),
});
