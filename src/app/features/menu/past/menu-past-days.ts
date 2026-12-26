import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe } from '@jsverse/transloco';

import { RECIPES_PATHS } from '@features/recipes/contract/recipes-paths';

import type { DayView, SlotView } from '../menu-days';

@Component({
  selector: 'app-menu-past-days',
  imports: [RouterLink, TranslocoPipe, UiButton, UiCard, UiTag],
  templateUrl: './menu-past-days.html',
  host: { class: 'block' },
})
export class MenuPastDays {
  readonly days = input.required<readonly DayView[]>();

  readonly cooked = output<SlotView>();

  protected readonly recipePath = RECIPES_PATHS.detail;

  protected mealsOf({ slots }: DayView): SlotView[] {
    return slots.filter(({ meal }) => meal);
  }
}
