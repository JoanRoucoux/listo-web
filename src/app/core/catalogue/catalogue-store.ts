import { Injectable, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { CatalogueService } from '@core/api-client/catalogue/catalogue.service';
import type { Article } from '@core/api-client/listoAPI.schemas';
import { SessionStore } from '@core/session/session-store';

import { type ArticleMatch, searchArticles } from './article-search';

@Injectable({ providedIn: 'root' })
export class CatalogueStore {
  #catalogueService = inject(CatalogueService);
  #sessionStore = inject(SessionStore);

  #articles = rxResource({
    params: () => (this.#sessionStore.status() === 'ready' ? true : undefined),
    stream: () => this.#catalogueService.listArticles(),
  });

  readonly loaded = computed(() => this.#articles.hasValue());
  readonly failed = computed(() => !!this.#articles.error());
  readonly articles = computed<Article[]>(() => (this.#articles.hasValue() ? this.#articles.value() : []));

  search(query: string): ArticleMatch[] {
    return searchArticles(this.articles(), query);
  }

  reload(): void {
    this.#articles.reload();
  }
}
