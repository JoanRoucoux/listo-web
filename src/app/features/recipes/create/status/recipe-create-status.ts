import { Component, input } from '@angular/core';

import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-recipe-create-status',
  imports: [TranslocoPipe],
  templateUrl: './recipe-create-status.html',
  host: { class: 'contents' },
})
export class RecipeCreateStatus {
  readonly phase = input.required<string>();
  readonly pending = input.required<boolean>();
  readonly toFile = input<string>();
}
