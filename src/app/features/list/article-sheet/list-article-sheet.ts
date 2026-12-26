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

import { UiAisleTag } from '@joanroucoux/listo-ui/aisle-tag';
import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiChip } from '@joanroucoux/listo-ui/chip';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Aisle, Article, ArticleChange, ListItem, Unit } from '@core/api-client/listoAPI.schemas';
import { AisleChoice } from '@core/catalogue/aisle-choice/aisle-choice';
import { aisleName, aisleTone } from '@core/catalogue/aisle-tones';
import { foldName, tidyName } from '@core/catalogue/article-search';
import {
  UNIT_CHOICES,
  type UnitChoice,
  formatQuantity,
  unitAnswerOf,
  unitChoiceOf,
  unitLabel,
} from '@core/catalogue/quantity-format';
import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';
import { recipeNames } from '@core/shopping-list/listed-recipes';
import { LOCAL } from '@core/shopping-list/pending-writes';

import type { Removal } from '../feedback/list-feedback-store';
import { ListQuantityPicker } from '../quantity-picker/list-quantity-picker';
import { type Draft, articleOfLine, counted, followed } from './list-article-draft';
import { ListArticleSheetStore } from './list-article-sheet-store';

const MAX_NAME = 60;

export type ArticleSheetView = 'main' | 'unit' | 'name' | 'delete';

type Lost = ArticleChange | 'removal';

@Component({
  selector: 'app-list-article-sheet',
  imports: [
    AisleChoice,
    FormField,
    ListQuantityPicker,
    TranslocoPipe,
    UiAisleTag,
    UiAlert,
    UiButton,
    UiChip,
    UiField,
    UiInput,
    UiListRow,
    UiSheet,
    UiSheetActions,
    UiTag,
    UpdateHoldDirective,
  ],
  providers: [ListArticleSheetStore],
  templateUrl: './list-article-sheet.html',
  host: { class: 'contents' },
})
export class ListArticleSheet {
  #store = inject(ListArticleSheetStore);
  #translocoService = inject(TranslocoService);
  #destroyRef = inject(DestroyRef);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);

  readonly item = input<ListItem>();
  readonly article = input<Article>();

  readonly closed = output<void>();
  readonly removed = output<Removal>();
  readonly saved = output<Article>();
  readonly forgotten = output<Article>();

  protected readonly view = signal<ArticleSheetView>('main');
  protected readonly pending = this.#store.pending;
  protected readonly offline = this.#store.offline;
  protected readonly failure = this.#store.failure;
  protected readonly aisleOrder = this.#store.aisleOrder;
  protected readonly unitChoices = UNIT_CHOICES;

  readonly #storeId = this.#store.storeId();
  #done = false;

  protected readonly line = computed<ListItem | undefined>(() => {
    const opened = this.item();
    const items = this.#store.list()?.items;
    if (!opened) {
      const articleId = this.article()!.id;
      return items?.find((item) => item.articleId === articleId && !item.takenAt);
    }
    const here = this.#store.storeId() === this.#storeId ? items : undefined;
    return (
      here?.find((item) => item.id === opened.id) ??
      (opened.id.startsWith(LOCAL) ? here?.find((item) => foldName(item.name) === foldName(opened.name)) : undefined)
    );
  });

  readonly #articleId = computed(() => this.line()?.articleId ?? this.item()?.articleId ?? this.article()!.id);
  protected readonly live = linkedSignal<Article | undefined, Article>({
    source: () => this.#store.find(this.#articleId()),
    computation: (found, previous) => found ?? previous?.value ?? this.article() ?? articleOfLine(this.item()!),
  });
  protected readonly gone = computed(() => {
    const id = this.#articleId();
    return this.#store.loaded() && !this.#store.find(id) && !id.startsWith(LOCAL);
  });
  protected readonly unwritable = computed(() => this.offline() || this.gone() || !this.#store.find(this.#articleId()));
  readonly #lost = signal<Lost | undefined>(undefined);
  protected readonly removedByOther = computed(() => this.gone() && !this.pending() && this.#lost() !== 'removal');

  protected readonly unit = computed(() => this.line()?.unit ?? this.live().unit);
  protected readonly packWord = computed(() => (this.line() ?? this.live()).packWord);
  readonly #quantityBase = computed(() => this.line()?.quantity ?? this.live().usualQuantity);
  readonly #counting = computed(() => ({ unit: this.unit(), listed: !!this.line() }), {
    equal: (one, other) => one.unit === other.unit && one.listed === other.listed,
  });
  readonly #amount = linkedSignal<{ unit: Unit; listed: boolean }, { value: number; picked: boolean }>({
    source: this.#counting,
    computation: ({ unit, listed }, previous) =>
      previous?.value.picked && previous.source.listed === listed && counted(unit) && counted(previous.source.unit)
        ? previous.value
        : { value: untracked(this.#quantityBase), picked: false },
  });
  protected readonly quantity = computed(() => this.#amount().value);
  protected readonly shownQuantity = computed(() => formatQuantity(this.quantity(), this.unit(), this.packWord()));

  protected readonly tone = computed(() => aisleTone(this.live().aisle));
  protected readonly aisleLabel = computed(() => aisleName(this.live().aisle));
  protected readonly unitWords = computed(() => unitLabel(this.unit(), this.packWord()));
  protected readonly picking = signal<UnitChoice | undefined>(undefined);
  protected readonly chosenUnit = computed(() => this.picking() ?? unitChoiceOf(this.unit(), this.packWord()));

  protected readonly origin = computed(() => {
    const line = this.line();
    if (!line) {
      return undefined;
    }
    const names = recipeNames({ recipes: this.#store.list()!.recipes })(line.recipeIds);
    if (names) {
      return this.#translocoService.translate('list.recipes.note', { names });
    }
    const own = line.addedBy.id === this.#store.member()?.id;
    return this.#translocoService.translate(own ? 'list.article.addedByYou' : 'list.article.addedBy', {
      name: line.addedBy.firstName,
    });
  });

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
  protected readonly unsavable = computed(
    () => this.pending() || this.unwritable() || this.taken() || this.form().invalid(),
  );

  protected readonly title = computed(() => {
    const view = this.view();
    if (view === 'main') {
      return this.live().name;
    }
    if (view === 'delete') {
      return this.#translocoService.translate('list.article.removeTitle', { name: this.live().name });
    }
    return this.#translocoService.translate(view === 'unit' ? 'list.article.unitTitle' : 'list.article.nameAndAisle');
  });

  constructor() {
    effect(() => {
      if (this.item() && !this.line()) {
        untracked(() => this.#lineLost());
      }
    });
    effect(() => {
      if (this.#clashes(this.#refusedName())) {
        this.#refusedName.set(undefined);
      }
    });
    effect(() => {
      const lost = this.#lost();
      if (lost && !this.pending() && this.#shows(lost)) {
        untracked(() => void this.#settle(lost));
      }
    });
  }

  protected dismissed(sheet: UiSheet): void {
    if (this.view() === 'main') {
      this.closed.emit();
      return;
    }
    sheet.open.set(true);
    this.#element.nativeElement
      .querySelectorAll<HTMLElement>('[role="dialog"], [aria-hidden="true"]')
      .forEach((part) => Object.assign(part.style, { translate: '', opacity: '' }));
    this.back();
  }

  protected back(): void {
    const from = this.view() === 'unit' ? 'unit' : 'name';
    const { name, aisle } = this.live();
    this.#model.set({ name, aisle });
    this.failure.set(undefined);
    this.#lost.set(undefined);
    this.picking.set(undefined);
    this.view.set('main');
    this.#refocus(`[data-view="${from}"]`);
  }

  protected show(view: ArticleSheetView): void {
    this.failure.set(undefined);
    this.#lost.set(undefined);
    this.view.set(view);
    this.#refocus('[role="dialog"]');
  }

  protected save(): void {
    const line = this.line();
    if (!line) {
      this.#store.add(this.live().id, this.quantity());
    } else if (this.quantity() !== line.quantity) {
      this.#store.change(line.id, this.quantity());
    }
    this.#close();
  }

  protected takeOff(): void {
    const removal = { item: this.line()!, listId: this.#store.list()!.id };
    this.#done = true;
    this.#store.takeOff(removal.item.id);
    this.removed.emit(removal);
    this.closed.emit();
  }

  protected pick(aisle: Aisle | undefined): void {
    this.#model.update((draft) => ({ ...draft, aisle: aisle! }));
  }

  protected setQuantity(value: number): void {
    this.#amount.set({ value, picked: true });
  }

  protected async pickUnit(chosen: UnitChoice): Promise<void> {
    if (chosen === this.chosenUnit()) {
      this.back();
      return;
    }
    this.picking.set(chosen);
    await this.#write(unitAnswerOf(chosen));
    this.picking.set(undefined);
  }

  protected async saveName(event?: Event): Promise<void> {
    event?.preventDefault();
    if (this.unsavable()) {
      return;
    }
    const change = this.#change();
    if (!Object.keys(change).length) {
      this.back();
      return;
    }
    const sent = foldName(this.#model().name);
    await this.#write(change);
    if (this.failure() === 'exists') {
      this.#refusedName.set(sent);
    }
  }

  protected async remove(): Promise<void> {
    this.#lost.set(undefined);
    const removed = await this.#store.remove(this.live().id);
    if (this.#destroyRef.destroyed) {
      return;
    }
    if (removed) {
      this.#forgotten();
      return;
    }
    if (this.failure() === 'unreachable') {
      this.#lost.set('removal');
    }
    this.#refocus('[data-confirm]');
  }

  async #write(change: ArticleChange): Promise<void> {
    this.#lost.set(undefined);
    const article = await this.#store.edit(this.live().id, change);
    if (this.#destroyRef.destroyed) {
      return;
    }
    if (article) {
      this.#written(article);
      return;
    }
    if (this.failure() === 'unreachable') {
      this.#lost.set(change);
    }
    this.#refocus(this.view() === 'name' ? 'input' : '[role="dialog"]');
  }

  #written(article: Article): void {
    this.saved.emit(article);
    this.back();
  }

  #clashes(folded: string | undefined): boolean {
    return this.#store.articles().some(({ id, name }) => id !== this.#articleId() && foldName(name) === folded);
  }

  #shows(lost: Lost): boolean {
    if (lost === 'removal') {
      return this.gone();
    }
    const live = this.live();
    return !this.gone() && Object.entries(lost).every(([field, value]) => live[field as keyof Article] === value);
  }

  async #settle(lost: Lost): Promise<void> {
    this.#lost.set(undefined);
    if (lost === 'removal') {
      this.#forgotten();
      return;
    }
    await this.#store.spread(lost);
    if (!this.#destroyRef.destroyed) {
      this.#written(this.live());
    }
  }

  #forgotten(): void {
    this.forgotten.emit(this.live());
    this.#close();
  }

  #lineLost(): void {
    if (!this.#done) {
      this.#store.reportGone();
      this.#close();
    }
  }

  #close(): void {
    this.#done = true;
    this.closed.emit();
  }

  #refocus(selector: string): void {
    afterNextRender(
      () => {
        const host = this.#element.nativeElement;
        const { activeElement, body } = host.ownerDocument;
        if (activeElement === body) {
          host.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
        }
      },
      { injector: this.#injector },
    );
  }
}
