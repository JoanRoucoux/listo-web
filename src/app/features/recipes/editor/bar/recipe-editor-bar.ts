import { Component, input, output } from '@angular/core';

import { UiActionBar } from '@joanroucoux/listo-ui/action-bar';
import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { TranslocoPipe } from '@jsverse/transloco';

import type { RecipeFailure } from '@core/recipes/recipes-store';

import { PublishedHeight } from '@shared/published-height/published-height';

@Component({
  selector: 'app-recipe-editor-bar',
  imports: [PublishedHeight, TranslocoPipe, UiActionBar, UiAlert, UiButton],
  templateUrl: './recipe-editor-bar.html',
  host: { class: 'contents' },
})
export class RecipeEditorBar {
  readonly failure = input<RecipeFailure>();
  readonly missing = input<string>();
  readonly outdated = input.required<boolean>();
  readonly label = input.required<string>();
  readonly disabled = input.required<boolean>();

  readonly save = output<void>();
  readonly read = output<void>();
}
