import { DOCUMENT } from '@angular/common';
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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiChip } from '@joanroucoux/listo-ui/chip';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { UiStepper } from '@joanroucoux/listo-ui/stepper';
import { UiToast } from '@joanroucoux/listo-ui/toast';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { fromEvent } from 'rxjs';

import type { RecipeLabel } from '@core/api-client/listoAPI.schemas';
import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';
import { stepMinutes } from '@core/recipes/measure-format';
import { type RecipeFailure, RecipesStore } from '@core/recipes/recipes-store';
import { SessionStore } from '@core/session/session-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';
import { ExpiringToast } from '@shared/toast/expiring-toast';

import { RecipeDeleteDialog } from '../delete-dialog/recipe-delete-dialog';
import { type Creation, differsAsRecipes, sendCreation } from '../recipe-creation';
import {
  type DraftIngredient,
  MAX_NAME,
  MAX_SERVINGS,
  type RecipeForm,
  differs,
  draftOf,
  formOfRecipe,
  isComplete,
  newKey,
} from '../recipe-draft';
import { RecipeEditorBar } from './bar/recipe-editor-bar';
import { RecipeDiscardDialog } from './discard-dialog/recipe-discard-dialog';
import { DraftKeeper, type StoredDraft } from './draft-keeper';
import { RecipeIngredientDialog } from './ingredient-dialog/recipe-ingredient-dialog';
import { RecipeEditorIngredients } from './ingredients/recipe-editor-ingredients';
import { RecipeLeaveDialog } from './leave-dialog/recipe-leave-dialog';
import { LeaveGate } from './leave-gate';
import { type Removal, Removals, type Rows } from './removals';
import { neighbourRow, rowButton } from './row-focus';
import { RecipeStepDialog } from './step-dialog/recipe-step-dialog';
import { RecipeEditorSteps } from './steps/recipe-editor-steps';

@Component({
  selector: 'app-recipe-editor',
  imports: [
    ExpiringToast,
    HeadingFocus,
    RecipeDiscardDialog,
    RecipeEditorBar,
    RecipeDeleteDialog,
    RecipeEditorIngredients,
    RecipeEditorSteps,
    RecipeIngredientDialog,
    RecipeLeaveDialog,
    RecipeStepDialog,
    RouterLink,
    TranslocoPipe,
    UiButton,
    UiChip,
    UiField,
    UiIconButton,
    UiInput,
    UiStepper,
    UiToast,
    UpdateHoldDirective,
  ],
  templateUrl: './recipe-editor.html',
  host: { class: 'block pb-[calc(var(--editor-bar,12rem)+1rem)]' },
})
export class RecipeEditor {
  #recipes = inject(RecipesStore);
  #shoppingList = inject(ShoppingListStore);
  #sessionStore = inject(SessionStore);
  #translocoService = inject(TranslocoService);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);
  #destroyRef = inject(DestroyRef);
  #keeper = inject(DraftKeeper);
  #done = false;

  readonly initial = input.required<RecipeForm>();
  readonly baseline = input<RecipeForm>();
  readonly recipeId = input<string>();
  readonly backPath = input.required<string>();
  readonly restored = input<StoredDraft>();
  readonly failed = input<RecipeFailure>();
  readonly stepBack = input(false);
  readonly backLabel = input('recipes.editor.backList');

  readonly saved = output<string>();
  readonly removed = output<void>();
  readonly backed = output<void>();

  protected readonly maxName = MAX_NAME;
  protected readonly maxServings = MAX_SERVINGS;
  protected readonly noDuration = (): string => this.#translocoService.translate('recipes.editor.noDuration');

  readonly #base = linkedSignal(() => this.restored()?.base ?? this.baseline() ?? this.initial());
  protected readonly form = linkedSignal(() => this.restored()?.form ?? this.initial());
  protected readonly pending = signal(false);
  protected readonly failure = linkedSignal(() => this.failed());
  readonly #target = linkedSignal(() => this.restored()?.recipeId ?? this.recipeId());
  protected readonly adding = signal(false);
  protected readonly ingredient = signal<DraftIngredient | undefined>(undefined);
  protected readonly stepAt = signal<number | undefined>(undefined);
  protected readonly removing = signal(false);
  protected readonly leaving = signal<((leave: boolean) => void) | undefined>(undefined);
  protected readonly orphan = signal(false);
  protected readonly reading = signal(false);
  protected readonly typedStep = signal<string | undefined>(undefined);
  protected readonly ingredientChanged = signal(false);
  readonly #removals = new Removals();

  protected readonly undo = computed(() => {
    const removal = this.#removals.last();
    const covered =
      this.adding() ||
      this.ingredient() ||
      this.stepAt() !== undefined ||
      this.removing() ||
      this.reading() ||
      this.leaving() ||
      this.pending();
    return removal && !covered && this.#removals.fits(this.form(), removal) ? removal : undefined;
  });

  protected readonly aisles = computed(() => this.#shoppingList.store()?.aisles ?? []);
  protected readonly complete = computed(() => isComplete(this.form()));
  protected readonly missing = computed(() => {
    const { name, ingredients } = this.form();
    if (!name.trim()) {
      return 'missingName';
    }
    return ingredients.length ? 'missingAisle' : 'missingIngredient';
  });
  readonly #current = computed(() => {
    const target = this.#target();
    const recipe = target ? this.#recipes.find(target) : undefined;
    return recipe && formOfRecipe(recipe);
  });
  protected readonly outdated = computed(() => {
    const current = this.#current();
    return !!current && !this.pending() && differsAsRecipes(current, this.#base());
  });

  readonly #written = computed((): RecipeForm => {
    const text = this.typedStep();
    return text === undefined ? this.form() : this.#withStep(text);
  });
  readonly #dirty = computed(() => this.ingredientChanged() || differs(this.#written(), this.#base()));

  constructor() {
    inject(DestroyRef).onDestroy(inject(LeaveGate).watch(() => this.canLeave()));
    effect(() => {
      const current = this.#current();
      const busy = this.adding() || this.ingredient() || this.stepAt() !== undefined || this.pending();
      if (current && !busy) {
        untracked(() => this.#follow(current));
      }
    });
    effect(() => {
      const form = this.#written();
      const base = this.#base();
      const target = this.#target();
      untracked(() => this.#store(form, base, target));
    });
    fromEvent(inject(DOCUMENT).defaultView!, 'beforeunload')
      .pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (this.#dirty() && !this.#done) {
          event.preventDefault();
        }
      });
  }

  canLeave(): boolean | Promise<boolean> {
    if (this.#done || !this.#dirty() || this.#sessionStore.status() !== 'ready') {
      return true;
    }
    this.#answer(false);
    return new Promise((resolve) => this.leaving.set(resolve));
  }

  protected answered(leave: boolean): void {
    if (leave) {
      this.#keeper.drop();
    }
    this.#answer(leave);
  }

  protected read(drop: boolean): void {
    this.reading.set(false);
    const current = this.#current();
    if (drop && current) {
      this.#replace(current);
    }
  }

  protected edit(change: Partial<RecipeForm>): void {
    this.form.update((form) => ({ ...form, ...change }));
  }

  protected rename(event: Event): void {
    this.edit({ name: (event.target as HTMLInputElement).value });
  }

  protected setMinutes(asked: number): void {
    this.edit({ minutes: stepMinutes(this.form().minutes, asked) });
  }

  protected label(label: RecipeLabel, on: boolean): void {
    const others = this.form().labels.filter((other) => other !== label);
    this.edit({ labels: on ? [...others, label] : others });
  }

  protected keepIngredient(kept: DraftIngredient): void {
    const { ingredients } = this.form();
    this.edit({
      ingredients: ingredients.some(({ key }) => key === kept.key)
        ? ingredients.map((other) => (other.key === kept.key ? kept : other))
        : [...ingredients, kept],
    });
    this.closeIngredient();
  }

  protected dropIngredient({ key }: DraftIngredient): void {
    const neighbour = neighbourRow(this.#element.nativeElement, 'ingredient', key);
    this.edit(this.#removals.takeIngredient(this.form(), key));
    this.closeIngredient();
    this.#focusRow('ingredient', neighbour, 'add-ingredient');
  }

  protected closeIngredient(): void {
    this.adding.set(false);
    this.ingredient.set(undefined);
    this.ingredientChanged.set(false);
  }

  protected keepStep(text: string): void {
    this.form.set(this.#withStep(text));
    this.closeStep();
  }

  protected closeStep(): void {
    this.stepAt.set(undefined);
    this.typedStep.set(undefined);
  }

  protected dropStep(at: number): void {
    const neighbour = neighbourRow(this.#element.nativeElement, 'step', this.form().steps[at]!.key);
    this.edit(this.#removals.takeStep(this.form(), at));
    this.closeStep();
    this.#focusRow('step', neighbour, 'add-step');
  }

  protected putBack(removal: Removal): void {
    this.edit(this.#removals.putBack(this.form(), removal));
    this.#focusRow(removal.kind, removal.item.key, `add-${removal.kind}`);
  }

  protected forget(): void {
    this.#removals.forget();
  }

  protected move(from: number, by: number): void {
    const steps = [...this.form().steps];
    const [step] = steps.splice(from, 1);
    steps.splice(from + by, 0, step!);
    this.edit({ steps });
  }

  protected async save(): Promise<void> {
    if (this.pending()) {
      return;
    }
    this.pending.set(true);
    this.failure.set(undefined);
    const target = this.#target();
    const outcome = await this.#send();
    if (this.#destroyRef.destroyed) {
      if ('recipe' in outcome) {
        void this.#keeper.dropSent(this.form(), target);
      }
      return;
    }
    if ('failure' in outcome) {
      this.pending.set(false);
      this.failure.set(outcome.failure);
      if (outcome.failure === 'gone') {
        this.orphan.set(true);
        this.#target.set(undefined);
        this.edit({ mutationId: newKey(), sent: false });
      }
      if (outcome.created) {
        this.#target.set(outcome.created.id);
        this.#base.set(formOfRecipe(outcome.created));
      }
      this.#focus('save');
      return;
    }
    this.#done = true;
    this.#keeper.drop();
    if (this.leaving()) {
      this.#answer(true);
      return;
    }
    this.saved.emit(outcome.recipe.id);
  }

  protected left(): void {
    this.#done = true;
    void this.#keeper.dropOf(this.recipeId()!);
    this.removed.emit();
  }

  #send(): Promise<Creation> {
    const target = this.#target();
    if (target) {
      if (this.#dirty()) {
        this.#keeper.keepNow({ recipeId: target, form: this.form(), base: this.#base() });
      }
      return this.#recipes.save(draftOf(this.form()), target);
    }
    const again = !!this.form().sent;
    this.edit({ sent: true });
    this.#keeper.keepNow({ form: this.form(), base: this.#base() });
    return sendCreation(this.#recipes, this.form(), again);
  }

  #withStep(text: string): RecipeForm {
    const at = this.stepAt()!;
    const form = this.form();
    const steps = [...form.steps];
    steps[at] = { key: steps[at]?.key ?? newKey(), text };
    return { ...form, steps };
  }

  #follow(current: RecipeForm): void {
    const base = this.#base();
    const form = this.form();
    if (differsAsRecipes(current, base) && (!differs(form, base) || !differsAsRecipes(form, current))) {
      this.#replace(current);
    }
  }

  #replace(current: RecipeForm): void {
    this.forget();
    this.#base.set(current);
    this.form.set(current);
  }

  #focusRow(rows: Rows, key: string | undefined, control: string): void {
    afterNextRender(() => rowButton(this.#element.nativeElement, rows, key, control)?.focus(), {
      injector: this.#injector,
    });
  }

  #store(form: RecipeForm, base: RecipeForm, recipeId: string | undefined): void {
    if (differs(form, base)) {
      this.#keeper.keep({ recipeId, form, base });
    } else {
      this.#keeper.release();
    }
  }

  #answer(leave: boolean): void {
    this.leaving()?.(leave);
    this.leaving.set(undefined);
  }

  #focus(control: string): void {
    afterNextRender(
      () => this.#element.nativeElement.querySelector<HTMLElement>(`[data-control="${control}"]`)?.focus(),
      { injector: this.#injector },
    );
  }
}
