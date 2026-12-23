import { Component, computed, inject, input, output } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';

import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';

import { ListDeleteStoreDialogStore } from './list-delete-store-dialog-store';

@Component({
  selector: 'app-list-delete-store-dialog',
  imports: [TranslocoPipe, UiAlert, UiButton, UiSheet, UiSheetActions, UpdateHoldDirective],
  providers: [ListDeleteStoreDialogStore],
  templateUrl: './list-delete-store-dialog.html',
  host: { class: 'contents' },
})
export class ListDeleteStoreDialog {
  #store = inject(ListDeleteStoreDialogStore);

  readonly storeId = input.required<string>();
  readonly name = input.required<string>();
  readonly left = input.required<number>();
  readonly closed = output<void>();
  readonly removed = output<void>();

  protected readonly pending = this.#store.pending;
  protected readonly error = this.#store.error;
  protected readonly text = computed(() => {
    const left = this.left();
    if (!left) {
      return 'list.store.removeEmpty';
    }
    return left > 1 ? 'list.store.removeMany' : 'list.store.removeOne';
  });

  protected async confirm(): Promise<void> {
    if (await this.#store.remove(this.storeId())) {
      this.removed.emit();
    }
  }
}
