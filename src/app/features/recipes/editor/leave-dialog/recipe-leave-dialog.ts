import { Component, output } from '@angular/core';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-recipe-leave-dialog',
  imports: [TranslocoPipe, UiButton, UiSheet, UiSheetActions],
  template: `
    <ui-sheet
      [closeLabel]="'recipes.leave.close' | transloco"
      [open]="true"
      [title]="'recipes.leave.title' | transloco"
      (closed)="answered.emit(false)"
    >
      <p class="type-body mt-3 mb-6">{{ 'recipes.leave.text' | transloco }}</p>
      <button type="button" ui-button uiSheetActions [block]="true" (click)="answered.emit(false)">
        {{ 'recipes.leave.stay' | transloco }}
      </button>
      <button type="button" ui-button uiSheetActions variant="danger" [block]="true" (click)="answered.emit(true)">
        {{ 'recipes.leave.leave' | transloco }}
      </button>
    </ui-sheet>
  `,
  host: { class: 'contents' },
})
export class RecipeLeaveDialog {
  readonly answered = output<boolean>();
}
