import { Component, input, output } from '@angular/core';

import { UiChip } from '@joanroucoux/listo-ui/chip';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Redo } from './redo-recipes';

@Component({
  selector: 'app-menu-redo',
  imports: [TranslocoPipe, UiChip],
  templateUrl: './menu-redo.html',
  host: { class: 'block' },
})
export class MenuRedo {
  readonly recipes = input.required<readonly Redo[]>();
  readonly evening = input<string>();
  readonly offline = input.required<boolean>();

  readonly placed = output<Redo>();
}
