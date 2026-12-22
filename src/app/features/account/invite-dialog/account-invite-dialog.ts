import { Component, computed, inject, output } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';

import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';

import { AccountInviteDialogStore } from './account-invite-dialog-store';

@Component({
  selector: 'app-account-invite-dialog',
  imports: [TranslocoPipe, UiAlert, UiButton, UiSheet, UiSheetActions, UpdateHoldDirective],
  providers: [AccountInviteDialogStore],
  templateUrl: './account-invite-dialog.html',
  host: { class: 'contents' },
})
export class AccountInviteDialog {
  #store = inject(AccountInviteDialogStore);

  readonly closed = output<void>();

  protected readonly household = this.#store.household;
  protected readonly link = this.#store.link;
  protected readonly pending = this.#store.pending;
  protected readonly unreachable = this.#store.unreachable;
  protected readonly copied = this.#store.copied;
  protected readonly copyFailed = this.#store.copyFailed;
  protected readonly shownLink = computed(() => this.link()?.replace(/^https?:\/\//, ''));

  constructor() {
    void this.#store.create();
  }

  protected retry(): void {
    void this.#store.create();
  }

  protected async share(url: string): Promise<void> {
    if ((await this.#store.share(url)) === 'shared') {
      this.closed.emit();
    }
  }

  protected copy(url: string): void {
    void this.#store.copy(url);
  }
}
