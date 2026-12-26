import { Component, input, output } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Step } from '../welcome-store';

@Component({
  selector: 'app-welcome-bar',
  imports: [TranslocoPipe, UiAlert, UiButton],
  templateUrl: './welcome-bar.html',
  host: {
    class: 'glass sticky block -mx-5 -mb-(--safe-bottom) px-5 pt-4 pb-[calc(var(--safe-bottom)+8px)]',
    '[style.bottom]': "'calc(' + keyboard() + 'px - var(--safe-bottom))'",
  },
})
export class WelcomeBar {
  readonly step = input.required<Step>();
  readonly keyboard = input(0);
  readonly blocked = input(false);
  readonly pending = input(false);
  readonly inviting = input(false);
  readonly unreachable = input(false);
  readonly link = input<string>();
  readonly copied = input(false);
  readonly copyFailed = input(false);
  readonly count = input(0);
  readonly countKey = input.required<string>();

  readonly next = output<void>();
  readonly skip = output<void>();
  readonly retry = output<void>();
  readonly share = output<string>();
  readonly copyLink = output<string>();
  readonly later = output<void>();
  readonly leave = output<void>();
}
