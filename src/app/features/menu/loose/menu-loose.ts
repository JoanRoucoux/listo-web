import { Component, computed, input, output } from '@angular/core';

import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Loose } from './loose-recipes';

@Component({
  selector: 'app-menu-loose',
  imports: [TranslocoPipe, UiCard, UiListRow],
  templateUrl: './menu-loose.html',
  host: { class: 'block' },
})
export class MenuLoose {
  readonly recipes = input.required<readonly Loose[]>();
  readonly offline = input.required<boolean>();

  readonly picked = output<Loose>();

  protected readonly stage = computed(() => {
    const stages = new Set(this.recipes().map(({ stage }) => stage));
    return stages.size > 1 ? undefined : [...stages][0];
  });
}
