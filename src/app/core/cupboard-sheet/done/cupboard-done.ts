import { Component, input } from '@angular/core';

import { UiRecipePill } from '@joanroucoux/listo-ui/recipe-pill';
import { TranslocoPipe } from '@jsverse/transloco';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

@Component({
  selector: 'app-cupboard-done',
  imports: [HeadingFocus, TranslocoPipe, UiRecipePill],
  templateUrl: './cupboard-done.html',
  host: { class: 'contents' },
})
export class CupboardDone {
  readonly name = input.required<string>();
  readonly count = input.required<number>();
  readonly parts = input.required<readonly { key: string; count: number }[]>();
  readonly tail = input.required<string>();
  readonly articles = input(false);
}
