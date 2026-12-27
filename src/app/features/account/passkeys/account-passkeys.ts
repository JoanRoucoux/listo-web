import { Component, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiCode } from '@joanroucoux/listo-ui/code';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { type SwipeAction, UiSwipeRow } from '@joanroucoux/listo-ui/swipe-row';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Passkey } from '@core/api-client/listoAPI.schemas';
import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';

import { removeAction } from '@shared/row-actions/row-actions';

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
    UiCard,
    UiAlert,
    UiButton,
    UiCode,
    UiListRow,
    UiSwipeRow,
    UpdateHoldDirective,
  ],
  providers: [AccountPasskeysStore],
  templateUrl: './account-passkeys.html',
  host: { class: 'mt-8 block' },
})
export class AccountPasskeys {
  #store = inject(AccountPasskeysStore);
  #injector = inject(Injector);
  #translocoService = inject(TranslocoService);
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

  protected readonly actions = computed<readonly SwipeAction[]>(() => [
    removeAction(this.#translocoService.translate('account.passkeys.remove')),
  ]);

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
