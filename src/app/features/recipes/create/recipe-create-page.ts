import { Location } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { type SegmentedValue, UiSegmented } from '@joanroucoux/listo-ui/segmented';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { RecipeCupboard } from '@core/cupboard-sheet/recipe/recipe-cupboard';
import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';
import { ingredientCount, stepCount } from '@core/recipes/measure-format';
import { type RecipeFailure, RecipesStore } from '@core/recipes/recipes-store';
import { followSession } from '@core/session/follow-session';
import { SessionStore } from '@core/session/session-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import { RECIPES_PATHS } from '../contract/recipes-paths';
import { DraftKeeper, type StoredDraft } from '../editor/draft-keeper';
import { RecipeLeaveDialog } from '../editor/leave-dialog/recipe-leave-dialog';
import { LeaveGate } from '../editor/leave-gate';
import { RecipeEditor } from '../editor/recipe-editor';
import { RecipeResumeDialog } from '../editor/resume-dialog/recipe-resume-dialog';
import type { Leavable } from '../leave-editor-guard';
import { type Creation, sendCreation } from '../recipe-creation';
import { MAX_NAME, type RecipeForm, emptyForm, formOfRecipe, isComplete, newKey } from '../recipe-draft';
import { RecipeImportPreview } from './preview/recipe-import-preview';
import { type ImportFailure, RecipeCreateStore } from './recipe-create-store';
import { RecipeCreateStatus } from './status/recipe-create-status';

type Mode = 'link' | 'hand';
type Phase = 'ask' | 'preview' | 'added' | 'editor';
type Action = { label: string; disabled?: boolean; variant: 'primary' | 'secondary'; run: () => void };

@Component({
  selector: 'app-recipe-create-page',
  imports: [
    RecipeCupboard,
    RecipeEditor,
    RecipeCreateStatus,
    RecipeImportPreview,
    RecipeLeaveDialog,
    RecipeResumeDialog,
    TranslocoPipe,
    UiAlert,
    UiButton,
    UiField,
    UiInput,
    UiSegmented,
    UiSheet,
    UiSheetActions,
    UiTag,
    UpdateHoldDirective,
  ],
  providers: [DraftKeeper, LeaveGate, RecipeCreateStore],
  templateUrl: './recipe-create-page.html',
  host: { class: 'mx-auto block max-w-(--column)' },
})
export class RecipeCreatePage implements Leavable {
  #store = inject(RecipeCreateStore);
  #recipes = inject(RecipesStore);
  #shoppingList = inject(ShoppingListStore);
  #router = inject(Router);
  #gate = inject(LeaveGate);
  #translocoService = inject(TranslocoService);
  #destroyRef = inject(DestroyRef);
  #keeper = inject(DraftKeeper);
  #sessionStore = inject(SessionStore);
  readonly #sentHere = !!(inject(Location).getState() as { resume?: boolean } | null)?.resume;
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);
  #request = 0;
  #filed = false;
  readonly #recipeId = signal('');

  protected readonly listPath = RECIPES_PATHS.home;
  protected readonly maxName = MAX_NAME;
  protected readonly empty = emptyForm();

  protected readonly phase = signal<Phase>('ask');
  protected readonly mode = signal<Mode>('link');
  protected readonly url = signal('');
  protected readonly name = signal('');
  protected readonly form = signal(this.empty);
  protected readonly site = signal('');
  protected readonly pending = signal(false);
  protected readonly failure = signal<ImportFailure | RecipeFailure | undefined>(undefined);
  protected readonly offer = signal<StoredDraft | undefined>(undefined);
  protected readonly restored = signal<StoredDraft | undefined>(undefined);
  protected readonly removed = signal(false);
  protected readonly lost = signal<RecipeFailure | undefined>(undefined);
  protected readonly question = signal<((leave: boolean) => void) | undefined>(undefined);
  protected readonly sending = computed(() => this.phase() === 'preview' && this.pending());
  protected readonly toFile = computed(() => {
    const count = this.form().ingredients.filter(({ aisle }) => !aisle).length;
    return count ? ingredientCount(count) : undefined;
  });

  protected readonly aisles = computed(() => this.#shoppingList.store()?.aisles ?? []);
  protected readonly complete = computed(() => isComplete(this.form()));
  protected readonly modes = (['link', 'hand'] as const).map((value) => ({
    value,
    label: this.#translocoService.translate(`recipes.create.${value}`),
  }));
  protected readonly summary = computed(() => ({
    count: this.form().ingredients.length,
    steps: stepCount(this.form().steps.length),
  }));
  protected readonly adding = signal(false);
  protected readonly listed = signal(false);
  protected readonly leaving = signal(false);
  protected readonly shown = computed(() => !this.question() && !this.offer() && !this.adding() && !this.leaving());
  protected readonly added = computed(() => this.#recipes.find(this.#recipeId()));
  protected readonly servings = linkedSignal(() => this.added()!.servings);
  protected readonly wayOut = computed(() => this.phase() === 'ask' && this.mode() === 'link' && !!this.failure());

  protected readonly actions = computed((): Action[] => {
    const phase = this.phase();
    if (phase === 'preview') {
      return [
        {
          label: this.removed() ? 'recipes.editor.saveAsNew' : 'recipes.create.add',
          disabled: !this.complete() || this.pending(),
          variant: 'primary',
          run: () => void this.add(),
        },
        {
          label: 'recipes.create.edit',
          disabled: this.pending(),
          variant: 'secondary',
          run: () => this.edit(this.form()),
        },
      ];
    }
    if (phase === 'added' && this.listed()) {
      return [{ label: 'recipes.create.see', variant: 'primary', run: () => this.see() }];
    }
    if (phase === 'added') {
      return [
        {
          label: 'recipes.create.toList',
          disabled: !this.added(),
          variant: 'primary',
          run: () => this.adding.set(true),
        },
        { label: 'recipes.create.see', variant: 'secondary', run: () => this.see() },
      ];
    }
    if (this.mode() === 'hand') {
      return [
        {
          label: 'recipes.create.continue',
          disabled: !this.name().trim(),
          variant: 'primary',
          run: () => this.write(),
        },
      ];
    }
    return [
      {
        label: 'recipes.create.fetch',
        disabled: this.pending() || !this.url().trim(),
        variant: 'primary',
        run: () => void this.fetch(),
      },
    ];
  });

  constructor() {
    followSession();
    void this.#keeper.find().then((draft) => {
      this.offer.set(draft);
      if (draft && this.#sentHere) {
        this.resume();
      }
    });
    effect(() => {
      const phase = this.phase();
      if (phase === 'preview' || phase === 'added') {
        untracked(() => this.#focus('[role="dialog"]'));
      }
    });
    effect(() => {
      if (this.adding() && !this.added()) {
        untracked(() => this.closeCupboard());
      }
    });
  }

  canLeave(): boolean | Promise<boolean> {
    if (this.phase() !== 'preview' || !this.#filed || this.#sessionStore.status() !== 'ready') {
      return this.#gate.canLeave();
    }
    this.answered(false);
    return new Promise((resolve) => this.question.set(resolve));
  }

  protected answered(leave: boolean): void {
    if (leave) {
      this.#keeper.drop();
    }
    this.question()?.(leave);
    this.question.set(undefined);
  }

  protected pickMode(mode: SegmentedValue | undefined): void {
    this.#forget();
    this.mode.set(mode as Mode);
  }

  protected typeUrl(event: Event): void {
    this.#forget();
    this.url.set((event.target as HTMLInputElement).value);
  }

  protected typeName(event: Event): void {
    this.name.set((event.target as HTMLInputElement).value);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.mode() === 'hand') {
      this.write();
    } else {
      void this.fetch();
    }
  }

  protected write(): void {
    if (this.name().trim()) {
      this.edit({ ...emptyForm(), name: this.name().trim() });
    }
  }

  protected async fetch(): Promise<void> {
    if (this.pending() || !this.url().trim()) {
      return;
    }
    this.#forget();
    const request = this.#request;
    this.pending.set(true);
    const outcome = await this.#store.import(this.url());
    if (request !== this.#request || this.#destroyRef.destroyed) {
      return;
    }
    this.pending.set(false);
    if ('failure' in outcome) {
      this.failure.set(outcome.failure);
      this.#focus('[data-primary]');
      return;
    }
    this.form.set(outcome.form);
    this.site.set(outcome.site);
    this.phase.set('preview');
    this.#keepPreview();
  }

  protected file(form: RecipeForm): void {
    this.form.set(form);
    this.#filed = true;
    this.#keepPreview();
    this.#focus('[data-file] button, [data-primary]:not([disabled])');
  }

  protected resume(): void {
    const draft = this.offer()!;
    this.offer.set(undefined);
    const { recipeId } = draft;
    if (recipeId && !(this.#recipes.loaded() && !this.#recipes.find(recipeId))) {
      this.#go(RECIPES_PATHS.edit(recipeId), { resume: true });
      return;
    }
    this.#open(recipeId ? { form: { ...draft.form, mutationId: newKey() } } : draft);
  }

  protected startOver(): void {
    this.#keeper.drop();
    this.offer.set(undefined);
  }

  protected edit(form: RecipeForm): void {
    this.#forget();
    this.form.set(form);
    this.failure.set(undefined);
    this.phase.set('editor');
  }

  protected async add(): Promise<void> {
    if (this.pending()) {
      return;
    }
    this.pending.set(true);
    this.failure.set(undefined);
    const again = !!this.form().sent;
    this.form.update((form) => ({ ...form, sent: true }));
    this.#keeper.keepNow({ form: this.form(), site: this.site() });
    const outcome = await sendCreation(this.#recipes, this.form(), again);
    if (this.#destroyRef.destroyed) {
      if ('recipe' in outcome) {
        void this.#keeper.dropSent(this.form());
      }
      return;
    }
    this.pending.set(false);
    if ('failure' in outcome) {
      this.#refused(outcome);
      return;
    }
    this.#recipeId.set(outcome.recipe.id);
    this.#keeper.drop();
    this.phase.set('added');
  }

  protected created(recipeId: string): void {
    this.#go(RECIPES_PATHS.detail(recipeId));
  }

  protected see(): void {
    this.created(this.#recipeId());
  }

  protected leave(): void {
    this.#go(this.listPath);
  }

  protected closeCupboard(): void {
    this.adding.set(false);
    this.#focus('[data-primary]');
  }

  #open(draft: StoredDraft): void {
    this.form.set(draft.form);
    if (draft.site === undefined) {
      this.restored.set(draft);
      this.phase.set('editor');
      return;
    }
    this.site.set(draft.site);
    this.#filed = true;
    this.phase.set('preview');
  }

  #refused({ failure, created }: Extract<Creation, { failure: unknown }>): void {
    if (created) {
      const draft = { recipeId: created.id, form: this.form(), base: formOfRecipe(created) };
      this.#keeper.keepNow(draft);
      this.restored.set(draft);
      this.lost.set(failure);
      this.phase.set('editor');
      return;
    }
    if (failure === 'gone') {
      this.removed.set(true);
      this.form.update((form) => ({ ...form, mutationId: newKey(), sent: false }));
      this.#keepPreview();
    }
    this.failure.set(failure);
    this.#focus('[data-primary]');
  }

  #forget(): void {
    this.#request += 1;
    this.pending.set(false);
    this.failure.set(undefined);
  }

  #keepPreview(): void {
    this.#keeper.keep({ form: this.form(), site: this.site() });
  }

  #focus(selector: string): void {
    afterNextRender(() => this.#element.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.#injector,
    });
  }

  #go(path: string, state?: object): void {
    void this.#router.navigateByUrl(path, { replaceUrl: true, ...(state ? { state } : {}) });
  }
}
