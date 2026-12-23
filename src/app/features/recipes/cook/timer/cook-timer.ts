import { Component, input, output } from '@angular/core';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiChip } from '@joanroucoux/listo-ui/chip';
import { UiIcon } from '@joanroucoux/listo-ui/icon';
import { TranslocoPipe } from '@jsverse/transloco';

type Slot = { slot: number; label: string; timer?: { id: string; clock: string | undefined } };

@Component({
  selector: 'app-cook-timer',
  imports: [TranslocoPipe, UiButton, UiChip, UiIcon],
  templateUrl: './cook-timer.html',
  host: { class: 'block' },
})
export class CookTimer {
  readonly slots = input.required<readonly Slot[]>();
  readonly others = input.required<readonly { id: string; number: number; clock: string | undefined }[]>();
  readonly number = input.required<number>();

  readonly started = output<number>();
  readonly stopped = output<string>();
}
