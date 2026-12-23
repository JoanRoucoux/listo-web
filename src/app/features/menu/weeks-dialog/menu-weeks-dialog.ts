import { Component, computed, inject, input, output } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';

import { weekLabel } from '@core/menu/week';

import { MenuWeeksStore } from './menu-weeks-store';

@Component({
  selector: 'app-menu-weeks-dialog',
  imports: [TranslocoPipe, UiAlert, UiButton, UiCard, UiListRow, UiSheet, UiSheetActions],
  providers: [MenuWeeksStore],
  templateUrl: './menu-weeks-dialog.html',
  host: { class: 'contents' },
})
export class MenuWeeksDialog {
  #store = inject(MenuWeeksStore);

  readonly week = input.required<string>();
  readonly today = input.required<string>();

  readonly picked = output<string>();
  readonly closed = output<void>();

  protected readonly failed = this.#store.failed;
  protected readonly target = computed(() => weekLabel(this.week(), this.today()));
  protected readonly past = computed(() =>
    this.#store
      .weeks()
      ?.filter(({ week }) => week !== this.week())
      .map(({ week, recipes }) => ({
        week,
        label: weekLabel(week, this.today()).replace(/^s/, 'S'),
        names: recipes.join(', '),
      })),
  );

  constructor() {
    void this.#store.load();
  }

  protected retry(): void {
    void this.#store.load();
  }
}
