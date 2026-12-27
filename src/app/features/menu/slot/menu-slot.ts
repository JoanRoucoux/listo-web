import { Component, computed, inject, input, output } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiIcon } from '@joanroucoux/listo-ui/icon';
import { type SwipeAction, UiSwipeRow } from '@joanroucoux/listo-ui/swipe-row';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { EDIT, editAction, removeAction } from '@shared/row-actions/row-actions';
import { SwipeTeacher } from '@shared/swipe-lesson/swipe-teacher';

import { MenuMeal } from '../meal/menu-meal';
import type { SlotView } from '../menu-days';

@Component({
  selector: 'app-menu-slot',
  imports: [MenuMeal, SwipeTeacher, TranslocoPipe, UiAlert, UiIcon, UiSwipeRow],
  templateUrl: './menu-slot.html',
  host: { class: 'block' },
})
export class MenuSlot {
  #translocoService = inject(TranslocoService);

  readonly view = input.required<SlotView>();
  readonly past = input.required<boolean>();
  readonly offline = input.required<boolean>();
  readonly busy = input.required<boolean>();
  readonly failure = input<string>();
  readonly former = input<string>();

  readonly chosen = output<void>();
  readonly stretched = output<number>();
  readonly shortened = output<void>();
  readonly removed = output<void>();
  readonly cooked = output<void>();

  protected readonly actions = computed<readonly SwipeAction[]>(() => {
    if (this.past() || this.offline()) {
      return [];
    }
    const remove = removeAction(this.#translocoService.translate('menu.removeAction'));
    return this.view().offset ? [remove] : [editAction(this.#translocoService.translate('menu.change')), remove];
  });
  protected readonly rowName = computed(() => {
    const { name, when, offset } = this.view();
    return this.#translocoService.translate(offset ? 'menu.leftoversRow' : 'menu.rowName', { name, when });
  });

  protected act(id: string): void {
    if (id === EDIT) {
      this.choose();
    } else if (this.view().offset) {
      this.shorten();
    } else {
      this.remove();
    }
  }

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
