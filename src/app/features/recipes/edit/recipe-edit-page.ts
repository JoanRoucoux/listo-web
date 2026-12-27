import { Location } from '@angular/common';
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Recipe } from '@core/api-client/listoAPI.schemas';
import { RecipesStore } from '@core/recipes/recipes-store';
import { followSession } from '@core/session/follow-session';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { RECIPES_PATHS } from '../contract/recipes-paths';
import { DraftKeeper, type StoredDraft } from '../editor/draft-keeper';
import { LeaveGate } from '../editor/leave-gate';
import { RecipeEditor } from '../editor/recipe-editor';
import { RecipeResumeDialog } from '../editor/resume-dialog/recipe-resume-dialog';
import type { Leavable } from '../leave-editor-guard';
import { type RecipeForm, formOfRecipe } from '../recipe-draft';
import { RecipesUnreachable } from '../unreachable/recipes-unreachable';

type PageState = { fromDetail?: boolean; fromList?: boolean; resume?: boolean };

@Component({
  selector: 'app-recipe-edit-page',
  providers: [DraftKeeper, LeaveGate],
  imports: [
    HeadingFocus,
    RecipeEditor,
    RecipeResumeDialog,
    RecipesUnreachable,
    RouterLink,
    TranslocoPipe,
    UiIconButton,
  ],
  templateUrl: './recipe-edit-page.html',
  host: { class: 'mx-auto block max-w-(--column)' },
})
export class RecipeEditPage implements Leavable {
  #recipes = inject(RecipesStore);
  #router = inject(Router);
  #gate = inject(LeaveGate);
  #keeper = inject(DraftKeeper);
  #location = inject(Location);

  protected readonly recipeId = inject(ActivatedRoute).snapshot.paramMap.get('recipeId')!;
  protected readonly detailPath = RECIPES_PATHS.detail(this.recipeId);
  protected readonly listPath = RECIPES_PATHS.home;
  protected readonly loaded = this.#recipes.loaded;
  protected readonly failed = this.#recipes.failed;

  protected readonly fromDetail = !!(this.#location.getState() as PageState | null)?.fromDetail;
  protected readonly fromList = !this.fromDetail && !!(this.#location.getState() as PageState | null)?.fromList;
  protected readonly offer = signal<StoredDraft | undefined>(undefined);
  protected readonly restored = signal<StoredDraft | undefined>(undefined);

  readonly #recipe = computed(() => this.#recipes.find(this.recipeId));

  protected readonly form = linkedSignal<Recipe | undefined, RecipeForm | undefined>({
    source: this.#recipe,
    computation: (recipe, previous) => previous?.value ?? (recipe && formOfRecipe(recipe)),
  });

  constructor() {
    followSession();
    const sentHere = !!(this.#location.getState() as PageState | null)?.resume;
    void this.#keeper.find().then((draft) => {
      if (sentHere && draft?.recipeId === this.recipeId) {
        this.restored.set(draft);
      } else {
        this.offer.set(draft);
      }
    });
  }

  canLeave(): boolean | Promise<boolean> {
    return this.#gate.canLeave();
  }

  protected reload(): void {
    void this.#recipes.load();
  }

  protected async resume(): Promise<void> {
    const draft = this.offer()!;
    const { recipeId } = draft;
    this.offer.set(undefined);
    const options = { state: { resume: true } };
    if (!recipeId || (this.#recipes.loaded() && !this.#recipes.find(recipeId))) {
      await this.#router.navigateByUrl(RECIPES_PATHS.create, { replaceUrl: true, ...options });
      return;
    }
    if (recipeId === this.recipeId) {
      this.restored.set(draft);
      return;
    }
    await this.#router.navigateByUrl(this.listPath, { replaceUrl: true });
    await this.#router.navigateByUrl(RECIPES_PATHS.edit(recipeId), options);
  }

  protected startOver(): void {
    this.#keeper.drop();
    this.offer.set(undefined);
  }

  protected back(): void {
    this.#location.back();
  }

  protected saved(recipeId: string): void {
    if (this.fromDetail && recipeId === this.recipeId) {
      this.back();
    } else {
      this.#go(RECIPES_PATHS.detail(recipeId));
    }
  }

  protected removed(): void {
    const state = this.#location.getState() as PageState | null;
    if (this.fromDetail && state?.fromList) {
      this.#location.historyGo(-2);
    } else if (state?.fromList) {
      this.back();
    } else {
      this.#go(this.listPath);
    }
  }

  #go(path: string): void {
    void this.#router.navigateByUrl(path, { replaceUrl: true });
  }
}
