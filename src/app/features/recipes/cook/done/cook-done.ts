import { Component, input, output } from '@angular/core';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { TranslocoPipe } from '@jsverse/transloco';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

@Component({
  selector: 'app-cook-done',
  imports: [HeadingFocus, TranslocoPipe, UiButton],
  templateUrl: './cook-done.html',
  host: { class: 'block' },
})
export class CookDone {
  readonly name = input.required<string>();
  readonly nth = input.required<string>();
  readonly toMenu = input.required<boolean>();

  readonly left = output<void>();
}
