import { Location } from '@angular/common';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiAisleBand } from '@joanroucoux/listo-ui/aisle-band';
import { UiEmpty } from '@joanroucoux/listo-ui/empty';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Article } from '@core/api-client/listoAPI.schemas';
import { aisleName, aisleTone, orderedAisles } from '@core/catalogue/aisle-tones';
import { foldName } from '@core/catalogue/article-search';
import { followSession } from '@core/session/follow-session';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { ListArticleDialog } from '../article-dialog/list-article-dialog';
import { LIST_PATHS } from '../contract/list-paths';
import { ListFeedback } from '../feedback/list-feedback';
import { ListFeedbackStore } from '../feedback/list-feedback-store';
import { SameRowClick } from '../same-row/same-row-click';
import { ListUnreachable } from '../unreachable/list-unreachable';
import { ListArticlesStore } from './list-articles-store';

const FRENCH = new Intl.Collator('fr');

@Component({
  selector: 'app-list-articles-page',
  imports: [
    HeadingFocus,
    ListArticleDialog,
    ListFeedback,
    ListUnreachable,
    RouterLink,
    SameRowClick,
    TranslocoPipe,
    UiAisleBand,
    UiEmpty,
    UiField,
    UiIconButton,
    UiInput,
    UiListRow,
  ],
  providers: [ListArticlesStore],
  templateUrl: './list-articles-page.html',
  host: { class: 'mx-auto block max-w-(--column) pb-9' },
})
export class ListArticlesPage {
  #store = inject(ListArticlesStore);
  #feedback = inject(ListFeedbackStore);
  #translocoService = inject(TranslocoService);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);

  protected readonly back = (inject(Location).getState() as { fromAdd?: boolean } | null)?.fromAdd
    ? { path: LIST_PATHS.add, label: 'list.articles.backToAdd' }
    : { path: LIST_PATHS.home, label: 'list.articles.back' };
  protected readonly loaded = this.#store.loaded;
  protected readonly failed = this.#store.failed;
  protected readonly any = computed(() => this.#store.articles().length > 0);
  protected readonly query = signal('');
  protected readonly editing = signal<Article | undefined>(undefined);
  protected readonly announced = signal('');

  readonly #sorted = computed(() =>
    [...this.#store.articles()]
      .sort((left, right) => FRENCH.compare(left.name, right.name))
      .map((article) => ({ article, folded: foldName(article.name) })),
  );
  protected readonly bands = computed(() => {
    const query = foldName(this.query());
    const found = this.#sorted().filter(({ folded }) => folded.includes(query));
    return orderedAisles(this.#store.aisleOrder())
      .map((aisle) => ({
        aisle,
        tone: aisleTone(aisle),
        name: aisleName(aisle),
        articles: found.filter(({ article }) => article.aisle === aisle).map(({ article }) => article),
      }))
      .filter(({ articles }) => articles.length);
  });

  #neighbours: string[] = [];

  constructor() {
    this.#feedback.dismissRemoved();
    followSession();
    this.#store.reload();
    inject(DestroyRef).onDestroy(() => this.#feedback.dismissForgotten());
  }

  protected search(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected reload(): void {
    this.#store.reload();
    this.#focus(() => this.#heading());
  }

  protected edit(article: Article): void {
    const ids = this.bands().flatMap(({ articles }) => articles.map(({ id }) => id));
    const at = ids.indexOf(article.id);
    this.#neighbours = [article.id, ...ids.slice(at + 1), ...ids.slice(0, at).reverse()];
    this.announced.set('');
    this.editing.set(article);
  }

  protected saved({ id, name }: Article): void {
    if (!this.bands().some(({ articles }) => articles.some((article) => article.id === id))) {
      this.query.set(name);
    }
    this.announced.set(this.#translocoService.translate('list.articles.saved', { name }));
  }

  protected removed({ name }: Article): void {
    this.#feedback.articleForgotten(name);
  }

  protected closeSheet(): void {
    this.editing.set(undefined);
    this.#focus(() => this.#neighbours.map((id) => this.#row(id)).find(Boolean) ?? this.#heading());
  }

  #row(articleId: string): HTMLElement | null {
    return this.#element.nativeElement.querySelector<HTMLElement>(`[data-article="${articleId}"]`);
  }

  #heading(): HTMLElement {
    return this.#element.nativeElement.querySelector('h1')!;
  }

  #focus(target: () => HTMLElement): void {
    afterNextRender(() => target().focus(), { injector: this.#injector });
  }
}
