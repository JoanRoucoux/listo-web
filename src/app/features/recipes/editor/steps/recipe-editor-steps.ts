import { Component, inject, input, output } from '@angular/core';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiSortHandle } from '@joanroucoux/listo-ui/sort-handle';
import { UiSwipeRow } from '@joanroucoux/listo-ui/swipe-row';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { EDIT, editAction, removeAction } from '@shared/row-actions/row-actions';

import { type DraftStep, MAX_STEPS } from '../../recipe-draft';

export type Move = { from: number; by: number };

@Component({
  selector: 'app-recipe-editor-steps',
  imports: [TranslocoPipe, UiButton, UiSortHandle, UiSwipeRow],
  templateUrl: './recipe-editor-steps.html',
  host: { class: 'block' },
})
export class RecipeEditorSteps {
  #translocoService = inject(TranslocoService);

  readonly steps = input.required<readonly DraftStep[]>();

  readonly edited = output<number>();
  readonly dropped = output<number>();
  readonly moved = output<Move>();
  readonly added = output<void>();

  protected readonly max = MAX_STEPS;
  protected readonly actions = [
    editAction(this.#translocoService.translate('recipes.actions.edit')),
    removeAction(this.#translocoService.translate('recipes.actions.delete')),
  ];

  protected act(id: string, index: number): void {
    (id === EDIT ? this.edited : this.dropped).emit(index);
  }
}
