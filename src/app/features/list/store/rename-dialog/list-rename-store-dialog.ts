import { Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { FormField, form, maxLength, pattern, required } from '@angular/forms/signals';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';

import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';
import { MAX_STORE_NAME } from '@core/store-form/store-name';

import { ListRenameStoreDialogStore } from './list-rename-store-dialog-store';

@Component({
  selector: 'app-list-rename-store-dialog',
  imports: [
    FormField,
    TranslocoPipe,
    UiAlert,
    UiButton,
    UiField,
    UiInput,
    UiSheet,
    UiSheetActions,
    UpdateHoldDirective,
  ],
  providers: [ListRenameStoreDialogStore],
  templateUrl: './list-rename-store-dialog.html',
  host: { class: 'contents' },
})
export class ListRenameStoreDialog {
  #store = inject(ListRenameStoreDialogStore);

  readonly storeId = input.required<string>();
  readonly name = input.required<string>();
  readonly closed = output<void>();

  protected readonly pending = this.#store.pending;
  protected readonly refusal = this.#store.refusal;

  readonly #model = linkedSignal(() => ({ name: this.name() }));
  protected readonly form = form(this.#model, (path) => {
    required(path.name);
    maxLength(path.name, MAX_STORE_NAME);
    pattern(path.name, /\S/);
  });
  protected readonly typed = computed(() => this.#model().name.trim());

  protected edited(): void {
    this.refusal.set(undefined);
  }

  protected async rename(event: Event): Promise<void> {
    event.preventDefault();
    if (this.form().valid() && (await this.#store.rename(this.storeId(), this.typed()))) {
      this.closed.emit();
    }
  }
}
