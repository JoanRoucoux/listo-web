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
import { FormField, disabled, form, maxLength, pattern, required } from '@angular/forms/signals';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { UiSelect } from '@joanroucoux/listo-ui/select';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Aisle, Article, ArticleChange, ListItem, Unit } from '@core/api-client/listoAPI.schemas';
import { aisleName, aisleTone, orderedAisles } from '@core/catalogue/aisle-tones';
import { foldName, tidyName } from '@core/catalogue/article-search';
import {
  UNIT_CHOICES,
  type UnitChoice,
  defaultQuantity,
  unitAnswerOf,
  unitChoiceOf,
} from '@core/catalogue/quantity-format';
import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';
import { LOCAL } from '@core/shopping-list/pending-writes';

import type { Removal } from '../feedback/list-feedback-store';
import { ListQuantityPicker } from '../quantity-picker/list-quantity-picker';
import { type Draft, articleOfLine, counted, followed, quantityIn } from './list-article-draft';
import { ListArticleSheetStore } from './list-article-sheet-store';

const MAX_NAME = 60;

export type ArticleSheetView = 'edit' | 'delete';

export type NextQuantity = { unit: Unit; quantity: number };

type Lost = ArticleChange | 'removal';
type Amount = { value: number; picked: boolean };

@Component({
  selector: 'app-list-article-sheet',
  imports: [
    FormField,
    ListQuantityPicker,
    TranslocoPipe,
    UiAlert,
    UiButton,
    UiField,
    UiInput,
    UiSelect,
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
  readonly view = input<ArticleSheetView>('edit');
  readonly next = input<NextQuantity>();

  readonly closed = output<void>();
  readonly removed = output<Removal>();
  readonly saved = output<Article>();
  readonly forgotten = output<Article>();
  readonly planned = output<NextQuantity & { articleId: string }>();

  protected readonly step = linkedSignal(() => this.view());
  protected readonly pending = this.#store.pending;
  protected readonly offline = this.#store.offline;
  protected readonly failure = this.#store.failure;
  protected readonly unitChoices = UNIT_CHOICES;
  protected readonly aisles = computed(() =>
    orderedAisles(this.#store.aisleOrder()).map((value) => ({ value, label: aisleName(value) })),
  );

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

  readonly #chosen = signal<UnitChoice | undefined>(undefined);
  readonly #countedAs = computed(() => {
    const held = this.line() ?? this.live();
    return unitChoiceOf(held.unit, held.packWord);
  });
  protected readonly chosenUnit = computed(() => this.#chosen() ?? this.#countedAs());
  readonly #answer = computed(() => unitAnswerOf(this.chosenUnit()));
  protected readonly unit = computed(() => this.#answer().unit);
  protected readonly packWord = computed(() => this.#answer().packWord);
  readonly #quantityBase = computed(() => {
    const { unit, usualQuantity } = this.live();
    return quantityIn(this.line() ?? this.next() ?? { unit, quantity: usualQuantity }, this.unit());
  });
  readonly #counting = computed(() => ({ unit: this.unit(), listed: !!this.line() }), {
    equal: (one, other) => one.unit === other.unit && one.listed === other.listed,
  });
  readonly #amount = linkedSignal<{ unit: Unit; listed: boolean }, Amount>({
    source: this.#counting,
    computation: ({ unit, listed }, previous) =>
      previous?.value.picked && previous.source.listed === listed && counted(unit) && counted(previous.source.unit)
        ? previous.value
        : { value: untracked(this.#quantityBase), picked: false },
  });
  protected readonly quantity = computed(() => this.#amount().value);

  readonly #model = linkedSignal<Article, Draft>({ source: this.live, computation: followed });
  protected readonly form = form(this.#model, (path) => {
    disabled(path.name, () => this.unwritable());
    required(path.name);
    maxLength(path.name, MAX_NAME);
    pattern(path.name, /\S/);
  });
  protected readonly aisle = computed(() => this.#model().aisle);
  protected readonly tone = computed(() => aisleTone(this.aisle()));

  readonly #refusedName = signal<string | undefined>(undefined);
  protected readonly taken = computed(() => {
    const folded = foldName(this.#model().name);
    return folded === this.#refusedName() || this.#clashes(folded);
  });
  readonly #change = computed<ArticleChange>(() => {
    const { name, aisle } = this.#model();
    const live = this.live();
    const tidied = tidyName(name);
    const chosen = this.#chosen();
    return {
      ...(tidied !== live.name && { name: tidied }),
      ...(aisle !== live.aisle && { aisle }),
      ...(chosen && chosen !== this.#countedAs() && unitAnswerOf(chosen)),
    };
  });
  readonly #changed = computed(() => Object.keys(this.#change()).length > 0);
  protected readonly unsavable = computed(
    () => this.pending() || this.taken() || this.form().invalid() || (this.gone() && (!this.line() || this.#changed())),
  );

  protected readonly title = computed(() =>
    this.step() === 'delete'
      ? this.#translocoService.translate('list.article.removeTitle', { name: this.live().name })
      : this.#translocoService.translate('list.article.title'),
  );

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
    if (this.step() === this.view()) {
      this.closed.emit();
      return;
    }
    sheet.open.set(true);
    this.#element.nativeElement
      .querySelectorAll<HTMLElement>('[role="dialog"], [aria-hidden="true"]')
      .forEach((part) => Object.assign(part.style, { translate: '', opacity: '' }));
    this.cancel();
  }

  protected cancel(): void {
    if (this.view() === 'delete') {
      this.closed.emit();
      return;
    }
    this.#show('edit', '[data-delete]');
  }

  protected askToDelete(): void {
    this.#show('delete', '[role="dialog"]');
  }

  protected takeOff(): void {
    const removal = { item: this.line()!, listId: this.#store.list()!.id };
    this.#done = true;
    this.#store.takeOff(removal.item.id);
    this.removed.emit(removal);
    this.closed.emit();
  }

  protected pick(aisle: string): void {
    this.#model.update((draft) => ({ ...draft, aisle: aisle as Aisle }));
  }

  protected setQuantity(value: number): void {
    this.#amount.set({ value, picked: true });
  }

  protected pickUnit(value: string): void {
    const chosen = value as UnitChoice;
    const { unit } = unitAnswerOf(chosen);
    const quantity = counted(this.unit()) && counted(unit) ? this.quantity() : defaultQuantity(unit);
    this.#chosen.set(chosen);
    this.setQuantity(quantity);
  }

  protected async save(event?: Event): Promise<void> {
    event?.preventDefault();
    if (this.unsavable()) {
      return;
    }
    const amount = this.#amount();
    if (!this.#changed()) {
      this.#finish(amount);
      return;
    }
    this.#lost.set(undefined);
    const change = this.#change();
    const sent = foldName(this.#model().name);
    const article = await this.#store.edit(this.live().id, change);
    if (article) {
      this.#written(article, amount);
      return;
    }
    if (this.#destroyRef.destroyed) {
      return;
    }
    if (this.failure() === 'unreachable') {
      this.#lost.set(change);
    }
    if (this.failure() === 'exists') {
      this.#refusedName.set(sent);
    }
    this.#refocus(this.failure() === 'exists' ? 'input' : '[data-save]');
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

  #show(step: ArticleSheetView, focus: string): void {
    this.failure.set(undefined);
    this.#lost.set(undefined);
    this.step.set(step);
    this.#refocus(focus);
  }

  #written(article: Article, amount: Amount): void {
    if (this.#destroyRef.destroyed) {
      this.#keep(amount);
      return;
    }
    this.saved.emit(article);
    this.#finish(amount);
  }

  #finish(amount: Amount): void {
    const planned = this.#keep(amount);
    if (planned) {
      this.planned.emit(planned);
    }
    this.#close();
  }

  #keep({ value, picked }: Amount): (NextQuantity & { articleId: string }) | undefined {
    const line = this.line();
    if (!line) {
      return picked ? { articleId: this.live().id, unit: this.unit(), quantity: value } : undefined;
    }
    if (value !== line.quantity || line.unit !== this.unit()) {
      this.#store.change(line.id, value);
    }
    return undefined;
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
    if (this.#destroyRef.destroyed) {
      return;
    }
    this.failure.set(undefined);
    if (this.#changed()) {
      this.saved.emit(this.live());
      return;
    }
    this.#written(this.live(), this.#amount());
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
