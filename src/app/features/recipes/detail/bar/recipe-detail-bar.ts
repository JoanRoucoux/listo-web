import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiActionBar } from '@joanroucoux/listo-ui/action-bar';
import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiBadge } from '@joanroucoux/listo-ui/badge';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiToast } from '@joanroucoux/listo-ui/toast';
import { TranslocoPipe } from '@jsverse/transloco';

import { servingCount } from '@core/recipes/measure-format';
import type { RecipeWriteFailure } from '@core/shopping-list/shopping-list-store';

import { PublishedHeight } from '@shared/published-height/published-height';
import { ExpiringToast } from '@shared/toast/expiring-toast';

@Component({
  selector: 'app-recipe-detail-bar',
  imports: [
    ExpiringToast,
    PublishedHeight,
    RouterLink,
    TranslocoPipe,
    UiActionBar,
    UiAlert,
    UiBadge,
    UiButton,
    UiToast,
  ],
  templateUrl: './recipe-detail-bar.html',
  host: { class: 'contents' },
})
export class RecipeDetailBar {
  readonly servings = input.required<number>();
  readonly count = input.required<number>();
  readonly listedServings = input<number>();
  readonly pending = input.required<boolean>();
  readonly offline = input.required<boolean>();
  readonly failure = input<RecipeWriteFailure>();
  readonly cookPath = input.required<string>();

  readonly undo = input<object>();

  readonly added = output<void>();
  readonly restored = output<void>();
  readonly dismissed = output<void>();
  readonly withdrawn = output<void>();

  protected readonly synced = computed(() => {
    const listed = this.listedServings();
    return listed !== undefined && Math.min(20, listed) === this.servings();
  });
  protected readonly asked = computed(() => servingCount(this.servings()));
  protected readonly listed = computed(() => servingCount(this.listedServings()!));
  protected readonly cookQuery = computed(() => ({ servings: this.servings() }));
}
