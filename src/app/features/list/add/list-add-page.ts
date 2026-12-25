import { Component, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { Aisle as AisleTone } from '@joanroucoux/listo-ui/aisle-tag';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiChip } from '@joanroucoux/listo-ui/chip';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Article, ListItem } from '@core/api-client/listoAPI.schemas';
import { aisleName, aisleTone } from '@core/catalogue/aisle-tones';
import { newArticleName, tidyName } from '@core/catalogue/article-search';
import { formatQuantity } from '@core/catalogue/quantity-format';
import { followSession } from '@core/session/follow-session';
import type { AddRequest } from '@core/shopping-list/pending-writes';

import { RECIPES_PATHS } from '@features/recipes/contract/recipes-paths';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { ListArticleDialog } from '../article-dialog/list-article-dialog';
import { LIST_PATHS } from '../contract/list-paths';
import { ListEditDialog } from '../edit-dialog/list-edit-dialog';
import { ListFeedback } from '../feedback/list-feedback';
import { ListFeedbackStore, type Removal } from '../feedback/list-feedback-store';
import { ListUnreachable } from '../unreachable/list-unreachable';
import { ListAddStore } from './list-add-store';
import { ListNewArticle, type NewArticle } from './new-article/list-new-article';
import { type Addition, ListSuggestions } from './suggestions/list-suggestions';
import { ListUsual } from './usual/list-usual';

type Confirmation = { tone: AisleTone; aisle: string; label: string };

@Component({
  selector: 'app-list-add-page',
  imports: [
    HeadingFocus,
    ListArticleDialog,
    ListEditDialog,
    ListFeedback,
    ListNewArticle,
    ListSuggestions,
    ListUnreachable,
    ListUsual,
    RouterLink,
    TranslocoPipe,
    UiButton,
    UiChip,
    UiField,
    UiInput,
    UiTag,
  ],
  providers: [ListAddStore],
  templateUrl: './list-add-page.html',
  host: { class: 'mx-auto block max-w-(--column) pb-9' },
})
export class ListAddPage {
  #store = inject(ListAddStore);
  #feedback = inject(ListFeedbackStore);
  #injector = inject(Injector);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #translocoService = inject(TranslocoService);

  protected readonly listPath = LIST_PATHS.home;
  protected readonly articlesPath = LIST_PATHS.articles;
  protected readonly recipesPath = RECIPES_PATHS.home;
  protected readonly loaded = this.#store.loaded;
  protected readonly catalogueFailed = this.#store.catalogueFailed;
  protected readonly items = computed(() => this.#store.list()?.items ?? []);
  protected readonly aisleOrder = computed(() => this.#store.aisles()?.aisles ?? []);

  protected readonly query = signal('');
  protected readonly creating = signal(false);
  protected readonly confirmation = signal<Confirmation | undefined>(undefined);
  protected readonly added = signal<ReadonlyMap<string, number>>(new Map());
  protected readonly editing = signal<ListItem | undefined>(undefined);
  protected readonly announced = signal('');
  protected readonly correcting = signal<Article | undefined>(undefined);

  readonly #listed = computed(() => new Set(this.items().map(({ articleId }) => articleId)));

  protected readonly usual = computed(() => {
    const listed = this.#listed();
    const offered = this.#store.list() ? this.#store.usual() : [];
    return offered
      .filter(({ id }) => this.added().has(id) || !listed.has(id))
      .map((article) => ({ article, added: listed.has(article.id) }));
  });

  protected readonly typed = computed(() => this.query().trim());
  protected readonly name = computed(() => tidyName(this.query()));
  protected readonly matches = computed(() => this.#store.search(this.query()));
  protected readonly newName = computed(() => newArticleName(this.#store.articles(), this.query()));

  constructor() {
    followSession();
    this.#feedback.dismissRemoved();
    this.#store.reload();
    this.#focusField();
  }

  protected typeFrom(event: Event): void {
    this.type((event.target as HTMLInputElement).value);
  }

  protected type(query: string): void {
    this.query.set(query);
    this.creating.set(false);
    this.confirmation.set(undefined);
  }

  protected reload(): void {
    this.#store.reload();
    this.#focusField();
  }

  protected backToSuggestions(): void {
    this.creating.set(false);
    this.#focusField();
  }

  protected closeSheet(): void {
    this.editing.set(undefined);
    this.refocus();
  }

  protected refocus(): void {
    afterNextRender(
      () => {
        const { activeElement, body } = this.#element.nativeElement.ownerDocument;
        if (activeElement === body) {
          this.#focusField();
        }
      },
      { injector: this.#injector },
    );
  }

  protected corrected({ id, name }: Article): void {
    this.announced.set(this.#translocoService.translate('list.articles.saved', { name }));
    if (!this.matches().some(({ article }) => article.id === id)) {
      this.type(name);
    }
  }

  protected forgotten({ name }: Article): void {
    this.#feedback.articleForgotten(name);
  }

  protected closeCorrection(articleId: string): void {
    this.correcting.set(undefined);
    afterNextRender(
      () => {
        const host = this.#element.nativeElement;
        const { activeElement, body } = host.ownerDocument;
        if (activeElement === body) {
          (host.querySelector<HTMLElement>(`[data-article="${articleId}"]`) ?? host.querySelector('input')!).focus();
        }
      },
      { injector: this.#injector },
    );
  }

  protected add(addition: Addition): void {
    this.#send(addition);
    this.#focusField();
  }

  protected addUsual(article: Article): void {
    if (!this.#listed().has(article.id)) {
      this.#send({ article, quantity: article.usualQuantity });
    }
  }

  protected create({ aisle, unit, quantity }: NewArticle): void {
    const request: AddRequest = { article: { name: this.name(), aisle, unit }, quantity };
    const name = this.name();
    const aisleLabel = aisleName(aisle);
    this.#store.add(request);
    this.#announce(name, 'list.add.done', { aisle: aisleLabel });
    this.creating.set(false);
    this.confirmation.set({
      tone: aisleTone(aisle),
      aisle: aisleLabel,
      label: `${name} ${formatQuantity(quantity, unit)}`,
    });
  }

  protected again(): void {
    this.type('');
    this.#focusField();
  }

  protected removed(removal: Removal): void {
    this.#feedback.itemRemoved(removal);
  }

  #send({ article, quantity }: Addition): void {
    this.#store.add({ articleId: article.id, quantity });
    this.added.update((added) => new Map(added).set(article.id, quantity));
    this.#announce(article.name, 'list.add.added', {
      quantity: formatQuantity(quantity, article.unit, article.packWord),
    });
  }

  #announce(name: string, key: string, params: object): void {
    this.announced.set(`${name}. ${this.#translocoService.translate(key, params)}`);
  }

  #focusField(): void {
    afterNextRender(() => this.#element.nativeElement.querySelector('input')!.focus(), { injector: this.#injector });
  }
}
