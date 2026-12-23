import { Component, input, output } from '@angular/core';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { TranslocoPipe } from '@jsverse/transloco';

import { type DraftStep, MAX_STEPS } from '../../recipe-draft';

export type Move = { from: number; by: -1 | 1 };

@Component({
  selector: 'app-recipe-editor-steps',
  imports: [TranslocoPipe, UiButton, UiIconButton],
  templateUrl: './recipe-editor-steps.html',
  host: { class: 'block' },
})
export class RecipeEditorSteps {
  readonly steps = input.required<readonly DraftStep[]>();

  readonly edited = output<number>();
  readonly moved = output<Move>();
  readonly added = output<void>();

  protected readonly max = MAX_STEPS;
}
