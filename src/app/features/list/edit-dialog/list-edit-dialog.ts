import { Component, computed, effect, inject, input, linkedSignal, output, untracked } from '@angular/core';

import { UiAisleTag } from '@joanroucoux/listo-ui/aisle-tag';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';

import type { ListItem } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import { formatQuantity } from '@core/catalogue/quantity-format';
import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';
import { SessionStore } from '@core/session/session-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { Removal } from '../feedback/list-feedback-store';
import { ListQuantityPicker } from '../quantity-picker/list-quantity-picker';

@Component({
  selector: 'app-list-edit-dialog',
  imports: [ListQuantityPicker, TranslocoPipe, UiAisleTag, UiButton, UiSheet, UiSheetActions, UpdateHoldDirective],
  templateUrl: './list-edit-dialog.html',
  host: { class: 'contents' },
})
export class ListEditDialog {
  #shoppingList = inject(ShoppingListStore);
  #sessionStore = inject(SessionStore);

  readonly item = input.required<ListItem>();
  readonly closed = output<void>();
  readonly removed = output<Removal>();

  protected readonly quantity = linkedSignal(() => this.item().quantity);
  protected readonly tone = computed(() => aisleTone(this.item().aisle));
  protected readonly own = computed(() => this.item().addedBy.id === this.#sessionStore.member()?.id);
  protected readonly shownQuantity = computed(() =>
    formatQuantity(this.quantity(), this.item().unit, this.item().packWord),
  );

  constructor() {
    effect(() => {
      const { id } = this.item();
      if (!this.#shoppingList.list()?.items.some((item) => item.id === id)) {
        untracked(() => {
          this.#shoppingList.reportGone();
          this.closed.emit();
        });
      }
    });
  }

  protected save(): void {
    const { id, quantity } = this.item();
    if (this.quantity() !== quantity) {
      this.#shoppingList.change(id, this.quantity());
    }
    this.closed.emit();
  }

  protected remove(): void {
    const removal = { item: this.item(), listId: this.#shoppingList.list()!.id };
    this.#shoppingList.remove(removal.item.id);
    this.removed.emit(removal);
    this.closed.emit();
  }
}
