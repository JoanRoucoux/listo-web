import { Component, input, output } from '@angular/core';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { TranslocoPipe } from '@jsverse/transloco';

import { FreshStickers } from '@core/notebook/fresh-stickers/fresh-stickers';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

@Component({
  selector: 'app-cook-done',
  imports: [FreshStickers, HeadingFocus, TranslocoPipe, UiButton],
  templateUrl: './cook-done.html',
  host: { class: 'block' },
})
export class CookDone {
  readonly at = input<string>();
  readonly name = input.required<string>();
  readonly nth = input.required<string>();
  readonly toMenu = input.required<boolean>();

  readonly left = output<void>();
}
