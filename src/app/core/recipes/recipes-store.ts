import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { filter, firstValueFrom } from 'rxjs';

import { ErrorCode, type Recipe, type RecipeDraft } from '@core/api-client/listoAPI.schemas';
import { RecipeService } from '@core/api-client/recipe/recipe.service';
import { problemCode, problemStatus } from '@core/api-problem/problem-code';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { UpdateHold } from '@core/pwa/update-hold';
import { SessionStore } from '@core/session/session-store';
import { ListEvents } from '@core/shopping-list/list-events';
import { answerMayBeLost } from '@core/shopping-list/server-list';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';

export type RecipeFailure = 'offline' | 'unreachable' | 'limit' | 'article' | 'gone' | 'refused';

export type Saved = { recipe: Recipe } | { failure: RecipeFailure };

const REQUEST = { timeout: 10_000 };

const byName = (left: Recipe, right: Recipe): number => left.name.localeCompare(right.name, 'fr');

@Injectable({ providedIn: 'root' })
export class RecipesStore {
  #recipeService = inject(RecipeService);
  #sessionStore = inject(SessionStore);
  #catalogue = inject(CatalogueStore);
  #updateHold = inject(UpdateHold);
  #owner = inject(DeviceOwner);
  #storage = inject(DeviceStorage);
  #document = inject(DOCUMENT);

  readonly #kept = signal<Recipe[] | undefined>(undefined);
  readonly #failed = signal(false);

  #running: Promise<void> | undefined;
  #waiting: Promise<void> | undefined;
  #changes = 0;
  #generation = 0;
  #member: string | undefined;

  readonly loaded = computed(() => this.#kept() !== undefined);
  readonly failed = computed(() => !this.loaded() && this.#failed());
  readonly recipes = computed<Recipe[]>(() => this.#kept() ?? []);

  constructor() {
    effect(() => {
      const ready = this.#sessionStore.status() === 'ready';
      const member = this.#owner.id();
      const doubted = this.#owner.doubted();
      untracked(() => this.#follow(ready, member, doubted));
    });

    inject(ListEvents)
      .signals.pipe(
        filter(
          (heard) => heard.kind === 'opened' || (heard.kind === 'message' && heard.event.type === 'recipes-changed'),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(() => void this.load());
  }

  find(recipeId: string): Recipe | undefined {
    return this.recipes().find(({ id }) => id === recipeId);
  }

  put(recipe: Recipe): void {
    this.#change((recipes) => [...recipes.filter(({ id }) => id !== recipe.id), recipe].sort(byName));
  }

  load(): Promise<void> {
    if (this.#sessionStore.status() !== 'ready' || this.#owner.doubted()) {
      return Promise.resolve();
    }
    if (!this.#running) {
      this.#running = this.#fetch().finally(() => (this.#running = undefined));
      return this.#running;
    }
    this.#waiting ??= this.#running.then(() => {
      this.#waiting = undefined;
      return this.load();
    });
    return this.#waiting;
  }

  async save(draft: RecipeDraft, recipeId?: string): Promise<Saved> {
    try {
      const recipe = await this.#updateHold.during(() =>
        firstValueFrom(
          recipeId
            ? this.#recipeService.replaceRecipe(recipeId, draft, REQUEST)
            : this.#recipeService.createRecipe(draft, REQUEST),
        ),
      );
      this.put(recipe);
      if (draft.ingredients.some(({ article }) => article)) {
        this.#catalogue.reload();
      }
      return { recipe };
    } catch (error) {
      return { failure: this.#refused(error, recipeId) };
    }
  }

  async remove(recipeId: string): Promise<RecipeFailure | undefined> {
    try {
      await this.#updateHold.during(() => firstValueFrom(this.#recipeService.removeRecipe(recipeId, REQUEST)));
    } catch (error) {
      if (problemStatus(error) !== 404) {
        return this.#refused(error, recipeId);
      }
    }
    this.#forget(recipeId);
    return undefined;
  }

  #refused(error: unknown, recipeId: string | undefined): RecipeFailure {
    if (answerMayBeLost(error)) {
      void this.load();
      return this.#document.defaultView!.navigator.onLine ? 'unreachable' : 'offline';
    }
    const code = problemCode(error);
    if (code === ErrorCode['recipe-not-found']) {
      this.#forget(recipeId!);
      return 'gone';
    }
    if (code === ErrorCode['recipe-limit']) {
      return 'limit';
    }
    return code === ErrorCode['article-not-found'] ? 'article' : 'refused';
  }

  #forget(recipeId: string): void {
    this.#change((recipes) => recipes.filter(({ id }) => id !== recipeId));
  }

  #change(change: (recipes: Recipe[]) => Recipe[]): void {
    this.#changes += 1;
    const recipes = this.#kept();
    if (recipes) {
      this.#set(change(recipes));
    } else {
      void this.load();
    }
  }

  #set(recipes: Recipe[]): void {
    this.#kept.set(recipes);
    const owner = this.#owner.id();
    if (owner) {
      void this.#storage.write(owner, 'recipes', recipes);
    }
  }

  async #fetch(): Promise<void> {
    const generation = this.#generation;
    const changes = this.#changes;
    try {
      const recipes = await firstValueFrom(this.#recipeService.listRecipes(REQUEST));
      if (generation !== this.#generation) {
        return;
      }
      if (changes !== this.#changes) {
        void this.load();
        return;
      }
      this.#set(recipes);
      this.#failed.set(false);
    } catch {
      if (generation === this.#generation) {
        this.#failed.set(true);
      }
    }
  }

  async #restore(member: string): Promise<void> {
    const generation = this.#generation;
    const recipes = await this.#storage.read(member, 'recipes');
    if (generation === this.#generation && !this.loaded() && Array.isArray(recipes)) {
      this.#kept.set(recipes);
    }
  }

  #follow(ready: boolean, member: string | undefined, doubted: boolean): void {
    if (!ready || (this.#member && this.#member !== member)) {
      this.#clear();
    }
    if (!ready) {
      return;
    }
    if (!this.#member && member) {
      this.#member = member;
      void this.#restore(member);
    }
    if (!doubted) {
      void this.load();
    }
  }

  #clear(): void {
    this.#generation += 1;
    this.#member = undefined;
    this.#kept.set(undefined);
    this.#failed.set(false);
  }
}
