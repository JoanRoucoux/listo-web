import {
  Component,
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

import { UiAisleTag } from '@joanroucoux/listo-ui/aisle-tag';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { type SegmentedValue, UiSegmented } from '@joanroucoux/listo-ui/segmented';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { UiStepper } from '@joanroucoux/listo-ui/stepper';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Aisle, Article, Measure } from '@core/api-client/listoAPI.schemas';
import { AisleChoice } from '@core/catalogue/aisle-choice/aisle-choice';
import { aisleTone } from '@core/catalogue/aisle-tones';
import { ArticleMatchName } from '@core/catalogue/article-match-name/article-match-name';
import { newArticleName } from '@core/catalogue/article-search';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import {
  MEASURES,
  amountLabel,
  defaultAmount,
  measureOfUnit,
  parseAmount,
  stepAmount,
  unitOfMeasure,
} from '@core/recipes/measure-format';

import { type DraftIngredient, MAX_ARTICLE_NAME, newKey } from '../../recipe-draft';
import { RecipeDiscardDialog } from '../discard-dialog/recipe-discard-dialog';

type Kind = Measure | 'taste';

const TYPED: readonly Kind[] = ['weight', 'volume'];

const written = (amount: number): string => String(amount).replace('.', ',');

@Component({
  selector: 'app-recipe-ingredient-dialog',
  imports: [
    AisleChoice,
    ArticleMatchName,
    RecipeDiscardDialog,
    TranslocoPipe,
    UiAisleTag,
    UiButton,
    UiCard,
    UiField,
    UiInput,
    UiListRow,
    UiSegmented,
    UiSheet,
    UiSheetActions,
    UiStepper,
  ],
  templateUrl: './recipe-ingredient-dialog.html',
  host: { class: 'contents' },
})
export class RecipeIngredientDialog {
  #catalogue = inject(CatalogueStore);
  #translocoService = inject(TranslocoService);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);

  readonly ingredient = input<DraftIngredient>();
  readonly aisleOrder = input.required<readonly Aisle[]>();
  readonly held = input(false);

  readonly changing = output<boolean>();

  readonly kept = output<DraftIngredient>();
  readonly removed = output<void>();
  readonly closed = output<void>();

  protected readonly maxName = MAX_ARTICLE_NAME;
  protected readonly query = signal('');
  protected readonly asking = signal(false);
  protected readonly chosen = linkedSignal(() => this.ingredient());
  protected readonly aisle = linkedSignal(() => this.chosen()?.aisle);
  protected readonly kind = linkedSignal<Kind>(() => {
    const { amount, measure } = this.chosen()!;
    return amount === undefined ? 'taste' : measure;
  });
  protected readonly count = linkedSignal(() => this.chosen()!.amount!);
  protected readonly text = linkedSignal(() => (this.ingredient() ? written(this.chosen()!.amount!) : ''));

  protected readonly matches = computed(() =>
    this.#catalogue.search(this.query()).map((match) => ({ ...match, tone: aisleTone(match.article.aisle) })),
  );
  protected readonly newName = computed(() =>
    this.#catalogue.loaded() ? newArticleName(this.#catalogue.articles(), this.query()) : undefined,
  );
  protected readonly typed = computed(() => TYPED.includes(this.kind()));
  protected readonly amount = computed(() => (this.typed() ? parseAmount(this.text()) : this.count()));
  protected readonly mistyped = computed(() => !!this.text().trim() && this.amount() === undefined);
  protected readonly ready = computed(() => !!this.aisle() && (this.kind() === 'taste' || this.amount() !== undefined));
  protected readonly measures = [...MEASURES, 'taste' as const].map((value) => ({
    value,
    label: this.#translocoService.translate(`recipes.ingredient.measures.${value}`),
  }));
  protected readonly format = computed(() => {
    const measure = this.kind() as Measure;
    const packWord = this.chosen()?.packWord;
    return (amount: number): string => amountLabel(measure, amount, packWord);
  });

  readonly #changed = computed(() => {
    const chosen = this.chosen();
    const initial = this.ingredient();
    if (!chosen || !initial) {
      return !!chosen;
    }
    const taste = initial.amount === undefined;
    const kind = taste ? 'taste' : initial.measure;
    return this.kind() !== kind || this.aisle() !== initial.aisle || (!taste && this.amount() !== initial.amount);
  });

  constructor() {
    effect(() => {
      const changed = this.#changed();
      untracked(() => this.changing.emit(changed));
    });
    afterNextRender(() => this.#element.nativeElement.querySelector('input')?.focus({ preventScroll: true }));
  }

  protected search(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected pick({ id, name, aisle, unit, packWord }: Article): void {
    const measure = measureOfUnit(unit);
    this.#choose({
      key: newKey(),
      articleId: id,
      name,
      aisle,
      unit,
      packWord,
      measure,
      amount: defaultAmount(measure),
    });
  }

  protected create(name: string): void {
    this.#choose({ key: newKey(), name, unit: 'piece', measure: 'piece', amount: 1 });
  }

  protected measure(value: SegmentedValue | undefined): void {
    const kind = value as Kind;
    this.kind.set(kind);
    if (kind !== 'taste') {
      this.count.set(defaultAmount(kind));
      this.text.set('');
    }
  }

  protected step(asked: number): void {
    this.count.update((count) => stepAmount(count, asked));
  }

  protected type(event: Event): void {
    this.text.set((event.target as HTMLInputElement).value);
  }

  protected keep(): void {
    const chosen = this.chosen()!;
    const kind = this.kind();
    const measure = kind === 'taste' ? chosen.measure : kind;
    const changed = measure !== chosen.measure && !chosen.articleId;
    this.kept.emit({
      ...chosen,
      aisle: this.aisle(),
      unit: changed ? unitOfMeasure(measure) : chosen.unit,
      measure,
      amount: kind === 'taste' ? undefined : this.amount(),
    });
  }

  protected close(): void {
    if (this.#changed()) {
      this.asking.set(true);
    } else {
      this.closed.emit();
    }
  }

  protected answered(drop: boolean): void {
    this.asking.set(false);
    if (drop) {
      this.closed.emit();
    }
  }

  #choose(ingredient: DraftIngredient): void {
    this.chosen.set(ingredient);
    afterNextRender(
      () => {
        const { nativeElement: sheet } = this.#element;
        const amount = sheet.querySelector<HTMLElement>('[inputmode="decimal"]');
        (amount ?? sheet.querySelector<HTMLElement>('[role="dialog"]')!).focus();
      },
      { injector: this.#injector },
    );
  }
}
