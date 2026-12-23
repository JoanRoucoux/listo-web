import { Component, input } from '@angular/core';

import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-recipe-method',
  imports: [TranslocoPipe],
  templateUrl: './recipe-method.html',
  host: { class: 'block' },
})
export class RecipeMethod {
  readonly steps = input.required<readonly string[]>();
  readonly source = input<string>();
}
