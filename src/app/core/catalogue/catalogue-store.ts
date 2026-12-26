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

const sameAs = (left: Article, right: Article): boolean =>
  left.name === right.name &&
  left.aisle === right.aisle &&
  left.unit === right.unit &&
  left.packWord === right.packWord;

@Injectable({ providedIn: 'root' })
export class CatalogueStore {
  #catalogueService = inject(CatalogueService);
  #sessionStore = inject(SessionStore);
  #owner = inject(DeviceOwner);
  #storage = inject(DeviceStorage);
  #member: string | undefined;
  #changes = 0;

  readonly #forgotten = signal<Article[]>([]);
  readonly #kept = signal<Article[] | undefined>(undefined);
  readonly #outdated = signal(false);

  #articles = rxResource({
    params: () =>
      this.#sessionStore.status() === 'ready' && !this.#owner.doubted() ? (this.#owner.id() ?? true) : undefined,
    stream: () => {
      const changes = this.#changes;
      return this.#catalogueService.listArticles().pipe(
        tap((articles) => {
          if (changes === this.#changes) {
            this.#set(articles);
          } else {
            this.#outdated.set(true);
          }
        }),
      );
    },
  });

  readonly loaded = computed(() => this.#kept() !== undefined);
  readonly failed = computed(() => !this.loaded() && !!this.#articles.error());
  readonly articles = computed<Article[]>(() => this.#kept() ?? []);
  readonly known = computed<Article[]>(() => [...this.articles(), ...this.#forgotten()]);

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
        untracked(() => {
          this.#kept.set(undefined);
          this.#forgotten.set([]);
        });
      }
      this.#member = ready ? member : undefined;
    });
  }

  find(articleId: string): Article | undefined {
    return this.articles().find(({ id }) => id === articleId);
  }

  put(article: Article, sentFrom?: Article): void {
    const held = this.find(article.id);
    if (held && sentFrom && !sameAs(held, sentFrom) && !sameAs(held, article)) {
      this.outdate();
      return;
    }
    this.#change((articles) => articles.map((other) => (other.id === article.id ? article : other)));
  }

  forget(articleId: string): void {
    this.#change((articles) => articles.filter(({ id }) => id !== articleId));
  }

  outdate(): void {
    this.#outdated.set(true);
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
    const changes = this.#changes;
    const articles = await firstValueFrom(this.#catalogueService.listArticles({ timeout: 10_000 }));
    if (changes !== this.#changes) {
      return this.refresh();
    }
    this.#set(articles);
    return articles;
  }

  #change(change: (articles: Article[]) => Article[]): void {
    this.#changes += 1;
    const articles = this.#kept();
    if (articles) {
      this.#set(change(articles));
    }
  }

  #set(articles: Article[]): void {
    const held = new Set(articles.map(({ id }) => id));
    const gone = (this.#kept() ?? []).filter(({ id }) => !held.has(id));
    this.#forgotten.update((forgotten) => [...forgotten, ...gone]);
    this.#kept.set(articles);
    const owner = this.#owner.id();
    if (owner) {
      void this.#storage.write(owner, 'catalogue', articles);
    }
  }
}
