import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormField, form, maxLength, pattern, required } from '@angular/forms/signals';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Aisle, Article, ArticleChange } from '@core/api-client/listoAPI.schemas';
import { AisleChoice } from '@core/catalogue/aisle-choice/aisle-choice';
import { foldName, tidyName } from '@core/catalogue/article-search';
import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';

import { ListArticleDialogStore } from './list-article-dialog-store';

const MAX_NAME = 60;

type Draft = { name: string; aisle: Aisle };

const followed = (live: Article, previous: { source: Article; value: Draft } | undefined): Draft => {
  const typed = (field: keyof Draft): boolean => !!previous && previous.value[field] !== previous.source[field];
  return {
    name: typed('name') ? previous!.value.name : live.name,
    aisle: typed('aisle') ? previous!.value.aisle : live.aisle,
  };
};

@Component({
  selector: 'app-list-article-dialog',
  imports: [
    AisleChoice,
    FormField,
    TranslocoPipe,
    UiAlert,
    UiButton,
    UiField,
    UiInput,
    UiSheet,
    UiSheetActions,
    UiTag,
    UpdateHoldDirective,
  ],
  providers: [ListArticleDialogStore],
  templateUrl: './list-article-dialog.html',
  host: { class: 'contents' },
})
export class ListArticleDialog {
  #store = inject(ListArticleDialogStore);
  #destroyRef = inject(DestroyRef);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);

  readonly article = input.required<Article>();
  readonly asking = input(false);
  readonly saved = output<Article>();
  readonly removed = output<Article>();
  readonly closed = output<void>();

  protected readonly pending = this.#store.pending;
  protected readonly offline = this.#store.offline;
  protected readonly failure = this.#store.failure;
  protected readonly aisleOrder = this.#store.aisleOrder;
  protected readonly removing = linkedSignal(() => this.asking());

  protected readonly live = linkedSignal<Article | undefined, Article>({
    source: () => this.#store.find(this.article().id),
    computation: (found, previous) => found ?? previous?.value ?? this.article(),
  });
  protected readonly gone = computed(() => this.#store.loaded() && !this.#store.find(this.article().id));
  readonly #lost = signal<ArticleChange | 'removal' | undefined>(undefined);
  protected readonly removedByOther = computed(() => this.gone() && !this.pending() && this.#lost() !== 'removal');

  readonly #model = linkedSignal<Article, Draft>({ source: this.live, computation: followed });
  protected readonly form = form(this.#model, (path) => {
    required(path.name);
    maxLength(path.name, MAX_NAME);
    pattern(path.name, /\S/);
  });
  protected readonly aisle = computed(() => this.#model().aisle);

  readonly #refusedName = signal<string | undefined>(undefined);
  protected readonly taken = computed(() => {
    const folded = foldName(this.#model().name);
    return folded === this.#refusedName() || this.#clashes(folded);
  });
  readonly #change = computed<ArticleChange>(() => {
    const { name, aisle } = this.#model();
    const live = this.live();
    const tidied = tidyName(name);
    return {
      ...(tidied !== live.name && { name: tidied }),
      ...(aisle !== live.aisle && { aisle }),
    };
  });
  protected readonly blocked = computed(() => this.pending() || this.offline() || this.gone());
  protected readonly unsavable = computed(
    () => this.blocked() || this.taken() || this.form().invalid() || !Object.keys(this.#change()).length,
  );

  constructor() {
    effect(() => {
      if (this.#clashes(this.#refusedName())) {
        this.#refusedName.set(undefined);
      }
    });
    effect(() => {
      const lost = this.#lost();
      if (lost && !this.pending() && this.#shows(lost)) {
        untracked(() => this.#settle(lost));
      }
    });
  }

  protected pick(aisle: Aisle | undefined): void {
    this.#model.update((draft) => ({ ...draft, aisle: aisle! }));
  }

  protected async save(event?: Event): Promise<void> {
    event?.preventDefault();
    if (this.unsavable()) {
      return;
    }
    const sent = foldName(this.#model().name);
    const change = this.#change();
    this.#lost.set(undefined);
    const article = await this.#store.save(this.article().id, change);
    if (this.#destroyRef.destroyed) {
      return;
    }
    if (article) {
      this.#saved(article);
      return;
    }
    if (this.failure() === 'exists') {
      this.#refusedName.set(sent);
    } else if (this.failure() === 'unreachable') {
      this.#lost.set(change);
    }
    this.#refocus('input');
  }

  protected ask(): void {
    this.failure.set(undefined);
    this.#lost.set(undefined);
    this.removing.set(true);
  }

  protected async remove(): Promise<void> {
    this.#lost.set(undefined);
    const removed = await this.#store.remove(this.article().id);
    if (this.#destroyRef.destroyed) {
      return;
    }
    if (removed) {
      this.#removed();
      return;
    }
    if (this.failure() === 'unreachable') {
      this.#lost.set('removal');
    }
    this.#refocus('[data-confirm]');
  }

  #clashes(folded: string | undefined): boolean {
    return this.#store.articles().some(({ id, name }) => id !== this.article().id && foldName(name) === folded);
  }

  #shows(lost: ArticleChange | 'removal'): boolean {
    if (lost === 'removal') {
      return this.gone();
    }
    const live = this.live();
    return (
      !this.gone() &&
      (lost.name ?? live.name) === live.name &&
      (lost.aisle ?? live.aisle) === live.aisle &&
      !Object.keys(this.#change()).length
    );
  }

  #settle(lost: ArticleChange | 'removal'): void {
    this.#lost.set(undefined);
    if (lost === 'removal') {
      this.#removed();
    } else {
      this.#store.spread();
      this.#saved(this.live());
    }
  }

  #saved(article: Article): void {
    this.saved.emit(article);
    this.closed.emit();
  }

  #removed(): void {
    this.removed.emit(this.live());
    this.closed.emit();
  }

  #refocus(selector: string): void {
    afterNextRender(
      () => {
        const host = this.#element.nativeElement;
        const { activeElement, body } = host.ownerDocument;
        if (activeElement === body) {
          host.querySelector<HTMLElement>(selector)?.focus();
        }
      },
      { injector: this.#injector },
    );
  }
}
