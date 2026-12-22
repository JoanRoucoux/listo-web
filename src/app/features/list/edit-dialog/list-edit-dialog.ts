import { Component, DestroyRef, computed, inject, input, linkedSignal, output } from '@angular/core';

import { UiAisleTag } from '@joanroucoux/listo-ui/aisle-tag';
import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';

import type { ListItem } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import { formatQuantity } from '@core/catalogue/quantity-format';
import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';
import { SessionStore } from '@core/session/session-store';
import type { WriteOutcome } from '@core/shopping-list/shopping-list-store';

import { ListFeedbackStore, type Removal } from '../feedback/list-feedback-store';
import { ListQuantityPicker } from '../quantity-picker/list-quantity-picker';
import { ListEditDialogStore } from './list-edit-dialog-store';

@Component({
  selector: 'app-list-edit-dialog',
  imports: [
    ListQuantityPicker,
    TranslocoPipe,
    UiAisleTag,
    UiAlert,
    UiButton,
    UiSheet,
    UiSheetActions,
    UpdateHoldDirective,
  ],
  providers: [ListEditDialogStore],
  templateUrl: './list-edit-dialog.html',
  host: { class: 'contents' },
})
export class ListEditDialog {
  #store = inject(ListEditDialogStore);
  #sessionStore = inject(SessionStore);
  #feedback = inject(ListFeedbackStore);
  #destroyRef = inject(DestroyRef);

  readonly item = input.required<ListItem>();
  readonly closed = output<void>();
  readonly removed = output<Removal>();

  protected readonly pending = this.#store.pending;
  protected readonly failed = this.#store.failed;
  protected readonly quantity = linkedSignal(() => this.item().quantity);
  protected readonly tone = computed(() => aisleTone(this.item().aisle));
  protected readonly own = computed(() => this.item().addedBy.id === this.#sessionStore.member()?.id);
  protected readonly shownQuantity = computed(() =>
    formatQuantity(this.quantity(), this.item().unit, this.item().packWord),
  );

  protected async save(): Promise<void> {
    const { id, quantity } = this.item();
    if (this.quantity() === quantity) {
      this.closed.emit();
      return;
    }
    this.#settle(await this.#store.save(id, this.quantity()));
  }

  protected async remove(): Promise<void> {
    const removal = { item: this.item(), listId: this.#store.list()!.id };
    this.#settle(await this.#store.remove(removal.item.id), removal);
  }

  #settle(outcome: WriteOutcome, removed?: Removal): void {
    if (this.#destroyRef.destroyed) {
      if (outcome === 'failed') {
        this.#feedback.failed();
      }
      return;
    }
    if (outcome === 'done' && removed) {
      this.removed.emit(removed);
    }
    if (outcome === 'done' || outcome === 'gone') {
      this.closed.emit();
    }
  }
}
