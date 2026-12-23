import { Component, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';

import { UiAisleBand } from '@joanroucoux/listo-ui/aisle-band';
import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCode } from '@joanroucoux/listo-ui/code';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Passkey } from '@core/api-client/listoAPI.schemas';
import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';

import { frenchDay, frenchSince } from '../account-dates';
import { AccountDeleteDialog } from '../delete-dialog/account-delete-dialog';
import { AccountPasskeysStore } from './account-passkeys-store';

const describePasskey = ({ current, createdAt, lastUsedAt }: Passkey): { key: string; values: object } => {
  if (current) {
    return { key: 'account.passkeys.current', values: { date: frenchDay(createdAt) } };
  }
  return lastUsedAt
    ? { key: 'account.passkeys.lastUsed', values: { when: frenchSince(lastUsedAt) } }
    : { key: 'account.passkeys.created', values: { date: frenchDay(createdAt) } };
};

@Component({
  selector: 'app-account-passkeys',
  imports: [
    AccountDeleteDialog,
    TranslocoPipe,
    UiAisleBand,
    UiAlert,
    UiButton,
    UiCode,
    UiIconButton,
    UiListRow,
    UpdateHoldDirective,
  ],
  providers: [AccountPasskeysStore],
  templateUrl: './account-passkeys.html',
  host: { class: 'mt-8 block' },
})
export class AccountPasskeys {
  #store = inject(AccountPasskeysStore);
  #injector = inject(Injector);
  private readonly addButton = viewChild.required('addButton', { read: ElementRef });

  protected readonly supported = this.#store.supported;
  protected readonly loadFailed = this.#store.loadFailed;
  protected readonly adding = this.#store.adding;
  protected readonly addError = this.#store.addError;
  protected readonly generating = this.#store.generating;
  protected readonly generateFailed = this.#store.generateFailed;
  protected readonly code = this.#store.code;
  protected readonly doomed = signal<Passkey | undefined>(undefined);
  protected readonly rows = computed(() => {
    const passkeys = this.#store.passkeys();

    return passkeys.map((passkey) => ({
      passkey,
      deletable: !passkey.current && passkeys.length > 1,
      ...describePasskey(passkey),
    }));
  });

  protected reload(): void {
    this.#store.reload();
  }

  protected add(): void {
    void this.#store.add();
  }

  protected replaceCode(): void {
    void this.#store.replaceCode();
  }

  protected deleted(): void {
    this.doomed.set(undefined);
    this.#store.reload();
    afterNextRender(() => this.addButton().nativeElement.focus(), { injector: this.#injector });
  }
}
