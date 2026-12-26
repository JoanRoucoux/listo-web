import { Injectable, computed, inject, signal } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import { CatalogueService } from '@core/api-client/catalogue/catalogue.service';
import { type Article, type ArticleChange, ErrorCode } from '@core/api-client/listoAPI.schemas';
import { problemCode } from '@core/api-problem/problem-code';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { UpdateHold } from '@core/pwa/update-hold';
import { RecipesStore } from '@core/recipes/recipes-store';
import { SessionStore } from '@core/session/session-store';
import { answerMayBeLost } from '@core/shopping-list/server-list';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

export type ArticleFailure = 'exists' | 'unreachable' | 'refused';

const REQUEST = { timeout: 10_000 };

@Injectable()
export class ListArticleSheetStore {
  #catalogueService = inject(CatalogueService);
  #catalogue = inject(CatalogueStore);
  #shoppingList = inject(ShoppingListStore);
  #updateHold = inject(UpdateHold);
  #recipes = inject(RecipesStore);
  #sessionStore = inject(SessionStore);

  readonly articles = this.#catalogue.articles;
  readonly loaded = this.#catalogue.loaded;
  readonly offline = this.#shoppingList.offline;
  readonly list = this.#shoppingList.list;
  readonly storeId = this.#shoppingList.storeId;
  readonly member = this.#sessionStore.member;
  readonly aisleOrder = computed(() => this.#shoppingList.store()?.aisles ?? []);
  readonly pending = signal(false);
  readonly failure = signal<ArticleFailure | undefined>(undefined);

  find(articleId: string): Article | undefined {
    return this.#catalogue.find(articleId);
  }

  add(articleId: string, quantity: number): void {
    this.#shoppingList.add({ articleId, quantity });
  }

  change(itemId: string, quantity: number): void {
    this.#shoppingList.change(itemId, quantity);
  }

  takeOff(itemId: string): void {
    this.#shoppingList.remove(itemId);
  }

  reportGone(): void {
    this.#shoppingList.reportGone();
  }

  async edit(articleId: string, change: ArticleChange): Promise<Article | undefined> {
    return this.#write(articleId, async () => {
      const sentFrom = this.find(articleId);
      const article = await firstValueFrom(this.#catalogueService.editArticle(articleId, change, REQUEST));
      this.#catalogue.put(article, sentFrom);
      await this.spread(change);
      return article;
    });
  }

  async spread(change: ArticleChange): Promise<void> {
    void this.#recipes.load();
    const read = this.#shoppingList.readAgain();
    if (change.unit) {
      this.pending.set(true);
      await read;
      this.pending.set(false);
    }
  }

  async remove(articleId: string): Promise<boolean> {
    const removed = await this.#write(articleId, async () => {
      await firstValueFrom(this.#catalogueService.removeArticle(articleId, REQUEST));
      this.#catalogue.forget(articleId);
      return true;
    });
    return !!removed;
  }

  async #write<T>(articleId: string, write: () => Promise<T>): Promise<T | undefined> {
    this.pending.set(true);
    this.failure.set(undefined);
    try {
      return await this.#updateHold.during(write);
    } catch (error) {
      this.#refused(articleId, error);
      return undefined;
    } finally {
      this.pending.set(false);
    }
  }

  #refused(articleId: string, error: unknown): void {
    const code = problemCode(error);
    if (code === ErrorCode['article-not-found']) {
      this.#catalogue.forget(articleId);
      this.#catalogue.outdate();
    } else if (code === ErrorCode['article-exists']) {
      this.failure.set('exists');
      this.#catalogue.outdate();
    } else if (answerMayBeLost(error)) {
      this.failure.set('unreachable');
      this.#catalogue.outdate();
    } else {
      this.failure.set('refused');
    }
  }
}
