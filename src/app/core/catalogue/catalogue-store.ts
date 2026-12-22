import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { firstValueFrom, tap } from 'rxjs';

import { CatalogueService } from '@core/api-client/catalogue/catalogue.service';
import type { Article } from '@core/api-client/listoAPI.schemas';
import { SessionStore } from '@core/session/session-store';

import { type ArticleMatch, searchArticles } from './article-search';

@Injectable({ providedIn: 'root' })
export class CatalogueStore {
  #catalogueService = inject(CatalogueService);
  #sessionStore = inject(SessionStore);

  readonly #kept = signal<Article[] | undefined>(undefined);

  #articles = rxResource({
    params: () => (this.#sessionStore.status() === 'ready' ? true : undefined),
    stream: () => this.#catalogueService.listArticles().pipe(tap((articles) => this.#kept.set(articles))),
  });

  readonly loaded = computed(() => this.#kept() !== undefined);
  readonly failed = computed(() => !this.loaded() && !!this.#articles.error());
  readonly articles = computed<Article[]>(() => this.#kept() ?? []);

  constructor() {
    effect(() => {
      if (this.#sessionStore.status() !== 'ready') {
        untracked(() => this.#kept.set(undefined));
      }
    });
  }

  search(query: string): ArticleMatch[] {
    return searchArticles(this.articles(), query);
  }

  reload(): void {
    this.#articles.reload();
  }

  async refresh(): Promise<Article[]> {
    const articles = await firstValueFrom(this.#catalogueService.listArticles({ timeout: 10_000 }));
    this.#kept.set(articles);
    return articles;
  }
}
