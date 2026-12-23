import { Component, input, output } from '@angular/core';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-recipe-resume-dialog',
  imports: [TranslocoPipe, UiButton, UiSheet, UiSheetActions],
  template: `
    <ui-sheet [dismissible]="false" [open]="true" [title]="'recipes.resume.title' | transloco">
      <p class="type-body mt-3 mb-6">{{ 'recipes.resume.text' | transloco: { name: name() } }}</p>
      <button type="button" ui-button uiSheetActions [block]="true" (click)="resumed.emit()">
        {{ 'recipes.resume.resume' | transloco }}
      </button>
      <button type="button" ui-button uiSheetActions variant="secondary" [block]="true" (click)="dropped.emit()">
        {{ 'recipes.resume.drop' | transloco }}
      </button>
    </ui-sheet>
  `,
  host: { class: 'contents' },
})
export class RecipeResumeDialog {
  readonly name = input.required<string>();

  readonly resumed = output<void>();
  readonly dropped = output<void>();
}
