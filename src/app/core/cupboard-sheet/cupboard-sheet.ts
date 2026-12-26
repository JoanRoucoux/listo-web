import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { type SegmentedValue, UiSegmented } from '@joanroucoux/listo-ui/segmented';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { UiStepper } from '@joanroucoux/listo-ui/stepper';
import { TranslocoPipe } from '@jsverse/transloco';

import type { ListRecipeDraft } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import { boughtRange, formatQuantity } from '@core/catalogue/quantity-format';
import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';
import { groupByAisle } from '@core/recipes/ingredient-groups';
import { type CupboardLine, MOST, alreadyOn, splitQuantity } from '@core/shopping-list/cupboard';
import { listedRecipes } from '@core/shopping-list/listed-recipes';

import { LIST_PATHS } from '@features/list/contract/list-paths';

import { Fold } from '@shared/fold/fold';

import { CupboardSheetStore } from './cupboard-sheet-store';
import { CupboardDone } from './done/cupboard-done';
import { CupboardEvening } from './evening/cupboard-evening';
import { CupboardLines } from './lines/cupboard-lines';

type Edit = { base: number; quantity: number };

@Component({
  selector: 'app-cupboard-sheet',
  imports: [
    Fold,
    CupboardDone,
    CupboardEvening,
    CupboardLines,
    RouterLink,
    TranslocoPipe,
    UiAlert,
    UiButton,
    UiSegmented,
    UiSheet,
    UiSheetActions,
    UiStepper,
    UpdateHoldDirective,
  ],
  providers: [CupboardSheetStore],
  templateUrl: './cupboard-sheet.html',
  host: { class: 'contents' },
})
export class CupboardSheet {
  #store = inject(CupboardSheetStore);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);
  #destroyRef = inject(DestroyRef);

  readonly title = input.required<string>();
  readonly lines = input.required<readonly CupboardLine[]>();
  readonly recipes = input.required<ListRecipeDraft[]>();
  readonly servings = model<number>();
  readonly byAisle = input(false);
  readonly names = input<ReadonlyMap<string, string>>(new Map());
  readonly chips = input<readonly string[]>([]);
  readonly chipsLabel = input<string>();
  readonly planned = input<string>();

  readonly added = output<void>();
  readonly seen = output<void>();
  readonly closed = output<void>();

  protected readonly listPath = LIST_PATHS.home;
  protected readonly pending = this.#store.pending;
  protected readonly done = this.#store.done;
  protected readonly failure = this.#store.failure;
  protected readonly offline = this.#store.offline;
  protected readonly held = computed(() => this.pending() || this.#store.locked());
  protected readonly loaded = computed(() => !!this.#store.list());
  protected readonly storeId = this.#store.storeId;
  protected readonly store = this.#store.store;
  protected readonly stores = computed(() => this.#store.stores().map(({ id, name }) => ({ value: id, label: name })));

  readonly #ticks = signal<ReadonlyMap<string, boolean>>(new Map());
  readonly #edits = signal<ReadonlyMap<string, Edit>>(new Map());
  readonly #frozen = signal<ReturnType<CupboardSheet['live']> | undefined>(undefined);
  protected readonly editing = signal<string | undefined>(undefined);

  protected readonly view = computed(() => this.#frozen() ?? this.live());
  protected readonly count = computed(() => this.view().rows.filter(({ ticked }) => ticked).length);

  protected readonly live = computed(() => {
    const list = this.#store.list();
    const recipeIds = this.recipes().map(({ recipeId }) => recipeId);
    const rows = this.lines().map((line) => {
      const { articleId, name, unit, packWord } = line;
      const ticked = this.#ticks().get(articleId) ?? line.ticked;
      const edit = this.#edits().get(articleId);
      const quantity = edit?.base === line.quantity ? edit.quantity : line.quantity;
      const already = alreadyOn(list?.items ?? [], articleId, recipeIds);
      const shown = (value: number): string => formatQuantity(value, unit, packWord);
      return {
        line,
        articleId,
        name,
        tone: aisleTone(line.aisle),
        ticked,
        quantity,
        already,
        amount: shown(quantity),
        format: shown,
        range: boughtRange(unit, quantity),
        note: !ticked
          ? { key: 'cupboard.inCupboard' }
          : already && {
              key: already.taken ? 'cupboard.taken' : already.replaced ? 'cupboard.replaced' : 'cupboard.already',
              params: { quantity: shown(already.quantity), total: shown(Math.min(MOST, already.quantity + quantity)) },
            },
      };
    });
    const onList = listedRecipes(list).filter(({ recipeId }) => recipeIds.includes(recipeId));
    return { rows, servings: this.servings(), replaces: onList.length };
  });

  protected readonly groups = computed(() => {
    const names = this.names();
    return this.byAisle()
      ? groupByAisle(
          this.view().rows.map((row) => ({
            ...row,
            aisle: row.line.aisle,
            from: row.line.needs.flatMap(({ recipeId }) => names.get(recipeId!)!).join(', '),
          })),
          this.store()?.aisles ?? [],
        )
      : undefined;
  });

  protected readonly summary = computed(() => {
    const sent = this.view().rows.filter(({ ticked }) => ticked);
    const fresh = sent.filter(({ already }) => !already).length;
    const merged = sent.filter(({ already }) => already && !already.replaced && !already.taken).length;
    const back = sent.filter(({ already }) => already?.taken).length;
    const counted = (count: number, one: string, many: string): { key: string; count: number }[] =>
      count ? [{ key: `cupboard.${count === 1 ? one : many}`, count }] : [];
    return [
      ...counted(fresh, 'oneNew', 'manyNew'),
      ...counted(merged, 'oneMerged', 'manyMerged'),
      ...counted(back, 'oneBack', 'manyBack'),
    ];
  });

  protected readonly tail = computed(() => {
    const recipes = this.recipes().length;
    return `cupboard.${recipes ? (recipes === 1 ? 'removableOne' : 'removableMany') : 'merged'}`;
  });

  protected readonly alert = computed(() => (this.failure() === 'offline' ? undefined : this.failure()));
  protected readonly replacesKey = computed(() =>
    this.view().replaces === 1 ? 'cupboard.replaces' : 'cupboard.replacesMany',
  );
  protected readonly addKey = computed(() => (this.count() === 1 ? 'cupboard.addOne' : 'cupboard.addMany'));
  protected readonly most = MOST;

  constructor() {
    afterRenderEffect(() => {
      this.view();
      const dialog = this.#element.nativeElement.querySelector<HTMLElement>('[role="dialog"]')!;
      if (dialog.ownerDocument.activeElement === dialog.ownerDocument.body) {
        dialog.focus({ preventScroll: true });
      }
    });
  }

  protected toggle(articleId: string, ticked: boolean): void {
    this.#ticks.update((ticks) => new Map(ticks).set(articleId, ticked));
    if (!ticked && this.editing() === articleId) {
      this.editing.set(undefined);
    }
  }

  protected edit(articleId: string): void {
    this.#ticks.update((ticks) => new Map(ticks).set(articleId, true));
    this.editing.update((current) => (current === articleId ? undefined : articleId));
  }

  protected pickStore(storeId: SegmentedValue | undefined): void {
    void this.#store.pick(storeId as string);
  }

  protected see(): void {
    this.#store.show();
    this.seen.emit();
    this.closed.emit();
  }

  protected change(line: CupboardLine, quantity: number): void {
    this.#edits.update((edits) => new Map(edits).set(line.articleId, { base: line.quantity, quantity }));
  }

  protected async confirm(): Promise<void> {
    if (!this.loaded()) {
      await this.#store.read();
      return;
    }
    const view = this.view();
    const ticked = view.rows.filter((row) => row.ticked);
    this.#frozen.set(view);
    this.editing.set(undefined);
    await this.#store.send({
      recipes: this.recipes(),
      lines: ticked.flatMap(({ articleId, quantity, line }) =>
        splitQuantity(quantity, line.needs).map((need) => ({ articleId, ...need })),
      ),
      skipped: view.rows.length - ticked.length,
    });
    if (this.failure()) {
      if (!this.#store.locked()) {
        this.#frozen.set(undefined);
      }
      this.#focusAction();
    } else {
      this.added.emit();
    }
  }

  #focusAction(): void {
    if (this.#destroyRef.destroyed) {
      return;
    }
    afterNextRender(() => this.#element.nativeElement.querySelector<HTMLElement>('[data-control="add"]')?.focus(), {
      injector: this.#injector,
    });
  }
}
