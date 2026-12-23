import { Component, output } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-recipes-unreachable',
  imports: [TranslocoPipe, UiAlert, UiButton],
  template: `
    <ui-alert>{{ 'recipes.unreachable' | transloco }}</ui-alert>
    <div class="mt-3 flex justify-center">
      <button size="m" type="button" ui-button variant="secondary" (click)="retried.emit()">
        {{ 'recipes.retry' | transloco }}
      </button>
    </div>
  `,
  host: { class: 'mt-4 block' },
})
export class RecipesUnreachable {
  readonly retried = output<void>();
}
