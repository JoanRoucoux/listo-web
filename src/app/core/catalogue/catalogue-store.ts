import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { filter, firstValueFrom, tap } from 'rxjs';

import { CatalogueService } from '@core/api-client/catalogue/catalogue.service';
import type { Article } from '@core/api-client/listoAPI.schemas';
import { SessionStore } from '@core/session/session-store';
import { ListEvents } from '@core/shopping-list/list-events';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';

import { type ArticleMatch, searchArticles } from './article-search';

@Injectable({ providedIn: 'root' })
export class CatalogueStore {
  #catalogueService = inject(CatalogueService);
  #sessionStore = inject(SessionStore);
  #owner = inject(DeviceOwner);
  #storage = inject(DeviceStorage);
  #member: string | undefined;

  readonly #kept = signal<Article[] | undefined>(undefined);
  readonly #outdated = signal(false);

  #articles = rxResource({
    params: () =>
      this.#sessionStore.status() === 'ready' && !this.#owner.doubted() ? (this.#owner.id() ?? true) : undefined,
    stream: () => this.#catalogueService.listArticles().pipe(tap((articles) => this.#set(articles))),
  });

  readonly loaded = computed(() => this.#kept() !== undefined);
  readonly failed = computed(() => !this.loaded() && !!this.#articles.error());
  readonly articles = computed<Article[]>(() => this.#kept() ?? []);

  constructor() {
    inject(ListEvents)
      .signals.pipe(
        filter(
          (emitted) =>
            emitted.kind === 'opened' || (emitted.kind === 'message' && emitted.event.type === 'catalogue-changed'),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.#outdated.set(true));

    effect(() => {
      if (this.#outdated() && !this.#articles.isLoading()) {
        untracked(() => {
          this.#outdated.set(false);
          this.#articles.reload();
        });
      }
    });

    effect(() => {
      const ready = this.#sessionStore.status() === 'ready';
      const member = this.#owner.id();
      if (!ready || (this.#member && this.#member !== member)) {
        untracked(() => this.#kept.set(undefined));
      }
      this.#member = ready ? member : undefined;
    });
  }

  search(query: string): ArticleMatch[] {
    return searchArticles(this.articles(), query);
  }

  restore(articles: Article[]): void {
    if (!this.loaded()) {
      this.#kept.set(articles);
    }
  }

  reload(): void {
    this.#articles.reload();
  }

  async refresh(): Promise<Article[]> {
    const articles = await firstValueFrom(this.#catalogueService.listArticles({ timeout: 10_000 }));
    this.#set(articles);
    return articles;
  }

  #set(articles: Article[]): void {
    this.#kept.set(articles);
    const owner = this.#owner.id();
    if (owner) {
      void this.#storage.write(owner, 'catalogue', articles);
    }
  }
}
