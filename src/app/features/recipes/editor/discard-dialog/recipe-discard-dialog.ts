import { Component, output } from '@angular/core';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-recipe-discard-dialog',
  imports: [TranslocoPipe, UiButton, UiSheet, UiSheetActions],
  template: `
    <ui-sheet
      [closeLabel]="'recipes.leave.close' | transloco"
      [open]="true"
      [title]="'recipes.discard.title' | transloco"
      (closed)="answered.emit(false)"
    >
      <p class="type-body mt-3 mb-6">{{ 'recipes.leave.text' | transloco }}</p>
      <button type="button" ui-button uiSheetActions [block]="true" (click)="answered.emit(false)">
        {{ 'recipes.discard.stay' | transloco }}
      </button>
      <button type="button" ui-button uiSheetActions variant="danger" [block]="true" (click)="answered.emit(true)">
        {{ 'recipes.discard.drop' | transloco }}
      </button>
    </ui-sheet>
  `,
  host: { class: 'contents' },
})
export class RecipeDiscardDialog {
  readonly answered = output<boolean>();
}
