import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { Aisle as AisleTone } from '@joanroucoux/listo-ui/aisle-tag';
import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { ListItem } from '@core/api-client/listoAPI.schemas';
import { aisleName, aisleTone } from '@core/catalogue/aisle-tones';
import { findByName, tidyName } from '@core/catalogue/article-search';
import { formatQuantity } from '@core/catalogue/quantity-format';
import type { AddOutcome, AddRequest } from '@core/shopping-list/shopping-list-store';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { LIST_PATHS } from '../contract/list-paths';
import { ListEditDialog } from '../edit-dialog/list-edit-dialog';
import { ListFeedback } from '../feedback/list-feedback';
import { ListFeedbackStore, type Removal } from '../feedback/list-feedback-store';
import { ListUnreachable } from '../unreachable/list-unreachable';
import { ListAddStore } from './list-add-store';
import { ListNewArticle, type NewArticle } from './new-article/list-new-article';
import { type Addition, ListSuggestions } from './suggestions/list-suggestions';

type Confirmation = { tone: AisleTone; aisle: string; label: string };

@Component({
  selector: 'app-list-add-page',
  imports: [
    HeadingFocus,
    ListEditDialog,
    ListFeedback,
    ListNewArticle,
    ListSuggestions,
    ListUnreachable,
    RouterLink,
    TranslocoPipe,
    UiAlert,
    UiButton,
    UiField,
    UiInput,
    UiTag,
  ],
  providers: [ListAddStore],
  templateUrl: './list-add-page.html',
  host: { class: 'mx-auto block max-w-md pb-9' },
})
export class ListAddPage {
  #store = inject(ListAddStore);
  #feedback = inject(ListFeedbackStore);
  #injector = inject(Injector);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #destroyRef = inject(DestroyRef);
  #translocoService = inject(TranslocoService);

  protected readonly listPath = LIST_PATHS.home;
  protected readonly loaded = this.#store.loaded;
  protected readonly catalogueFailed = this.#store.catalogueFailed;
  protected readonly pending = this.#store.pending;
  protected readonly lost = this.#store.lost;
  protected readonly items = computed(() => this.#store.list()?.items ?? []);
  protected readonly aisleOrder = computed(() => this.#store.aisles()?.aisles ?? []);

  protected readonly query = signal('');
  protected readonly creating = signal(false);
  protected readonly confirmation = signal<Confirmation | undefined>(undefined);
  protected readonly added = signal<ReadonlyMap<string, number>>(new Map());
  protected readonly editing = signal<ListItem | undefined>(undefined);
  protected readonly announced = signal('');

  protected readonly typed = computed(() => this.query().trim());
  protected readonly name = computed(() => tidyName(this.query()));
  protected readonly matches = computed(() => this.#store.search(this.query()));
  protected readonly newName = computed(() =>
    this.loaded() && !findByName(this.#store.articles(), this.query()) ? this.name() : undefined,
  );

  constructor() {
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

  protected add({ article, quantity }: Addition): Promise<void> {
    return this.send({ articleId: article.id, quantity });
  }

  protected create({ aisle, unit, quantity }: NewArticle): Promise<void> {
    return this.send({ article: { name: this.name(), aisle, unit }, quantity });
  }

  protected async send(request: AddRequest, retry?: () => Promise<AddOutcome>): Promise<void> {
    const query = this.query();
    const outcome = await this.#store.add(request, retry);
    if (this.#destroyRef.destroyed) {
      this.#feedback.report(outcome);
      return;
    }
    if (outcome.outcome === 'article-exists') {
      this.backToSuggestions();
    }
    if (outcome.outcome !== 'done') {
      return;
    }
    const current = query === this.query();
    const { article, articleId, quantity } = request;
    if (article) {
      const aisle = aisleName(article.aisle);
      this.#announce(article.name, 'list.add.done', { aisle });
      if (current) {
        this.creating.set(false);
        this.confirmation.set({
          tone: aisleTone(article.aisle),
          aisle,
          label: `${article.name} ${formatQuantity(quantity, article.unit)}`,
        });
      }
    } else {
      const known = this.#store.articles().find(({ id }) => id === articleId)!;
      this.added.update((added) => new Map(added).set(known.id, quantity));
      this.#announce(known.name, 'list.add.added', {
        quantity: formatQuantity(quantity, known.unit, known.packWord),
      });
      if (current) {
        this.#focusField();
      }
    }
  }

  protected again(): void {
    this.type('');
    this.#focusField();
  }

  protected removed(removal: Removal): void {
    this.#feedback.itemRemoved(removal);
  }

  #announce(name: string, key: string, params: object): void {
    this.announced.set(`${name}. ${this.#translocoService.translate(key, params)}`);
  }

  #focusField(): void {
    afterNextRender(() => this.#element.nativeElement.querySelector('input')!.focus(), { injector: this.#injector });
  }
}
