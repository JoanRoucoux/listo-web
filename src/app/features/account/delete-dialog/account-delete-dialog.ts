import { Component, inject, input, output } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Passkey } from '@core/api-client/listoAPI.schemas';
import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';

import { AccountDeleteDialogStore } from './account-delete-dialog-store';

@Component({
  selector: 'app-account-delete-dialog',
  imports: [TranslocoPipe, UiAlert, UiButton, UiSheet, UiSheetActions, UpdateHoldDirective],
  providers: [AccountDeleteDialogStore],
  templateUrl: './account-delete-dialog.html',
  host: { class: 'contents' },
})
export class AccountDeleteDialog {
  #store = inject(AccountDeleteDialogStore);

  readonly passkey = input.required<Passkey>();
  readonly closed = output<void>();
  readonly deleted = output<void>();

  protected readonly pending = this.#store.pending;
  protected readonly error = this.#store.error;

  protected async confirm(): Promise<void> {
    if (await this.#store.remove(this.passkey().id)) {
      this.deleted.emit();
    }
  }
}
