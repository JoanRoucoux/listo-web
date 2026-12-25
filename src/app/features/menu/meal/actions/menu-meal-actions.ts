import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { TranslocoPipe } from '@jsverse/transloco';

import { RECIPES_PATHS } from '@features/recipes/contract/recipes-paths';

import type { SlotView } from '../../menu-days';

@Component({
  selector: 'app-menu-meal-actions',
  imports: [RouterLink, TranslocoPipe, UiButton],
  templateUrl: './menu-meal-actions.html',
  host: { class: 'grid gap-3', '[class.grid-cols-2]': 'view().next && view().missed' },
})
export class MenuMealActions {
  readonly view = input.required<SlotView>();

  readonly cooked = output<void>();

  protected readonly cookPath = RECIPES_PATHS.cook;
  protected readonly cookState = { fromMenu: true };
}
