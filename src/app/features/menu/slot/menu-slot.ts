import { Component, input, output } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiIcon } from '@joanroucoux/listo-ui/icon';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { TranslocoPipe } from '@jsverse/transloco';

import { MenuMeal } from '../meal/menu-meal';
import type { SlotView } from '../menu-days';

@Component({
  selector: 'app-menu-slot',
  imports: [MenuMeal, TranslocoPipe, UiAlert, UiIcon, UiIconButton],
  templateUrl: './menu-slot.html',
  host: { class: 'block' },
})
export class MenuSlot {
  readonly view = input.required<SlotView>();
  readonly past = input.required<boolean>();
  readonly offline = input.required<boolean>();
  readonly busy = input.required<boolean>();
  readonly failure = input<string>();

  readonly chosen = output<void>();
  readonly stretched = output<number>();
  readonly shortened = output<void>();
  readonly removed = output<void>();
  readonly cooked = output<void>();

  protected choose(): void {
    if (!this.busy()) {
      this.chosen.emit();
    }
  }

  protected shorten(): void {
    if (!this.busy()) {
      this.shortened.emit();
    }
  }

  protected remove(): void {
    if (!this.busy()) {
      this.removed.emit();
    }
  }
}
