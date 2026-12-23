import { Injectable, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { firstValueFrom } from 'rxjs';

import { AccountService } from '@core/api-client/account/account.service';
import { UpdateHold } from '@core/pwa/update-hold';
import { SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceLabel } from '@core/webauthn/device-label';
import { PasskeyCeremony } from '@core/webauthn/passkey-ceremony';

export type AddError = 'exists' | 'failed';

@Injectable()
export class AccountPasskeysStore {
  #accountService = inject(AccountService);
  #ceremony = inject(PasskeyCeremony);
  #deviceLabel = inject(DeviceLabel);
  #sessionStore = inject(SessionStore);
  #updateHold = inject(UpdateHold);

  #owner = inject(DeviceOwner);

  #passkeys = rxResource({
    params: () => (this.#owner.doubted() ? undefined : true),
    stream: () => this.#accountService.listPasskeys(),
  });

  readonly supported = this.#ceremony.isSupported();
  readonly passkeys = computed(() => (this.#passkeys.hasValue() ? this.#passkeys.value() : []));
  readonly loadFailed = computed(() => !!this.#passkeys.error());
  readonly adding = signal(false);
  readonly addError = signal<AddError | undefined>(undefined);
  readonly generating = signal(false);
  readonly generateFailed = signal(false);
  readonly code = signal<string | undefined>(undefined);

  reload(): void {
    this.#passkeys.reload();
  }

  async add(): Promise<void> {
    if (this.adding()) {
      return;
    }
    this.adding.set(true);
    this.addError.set(undefined);
    if (this.#owner.doubted()) {
      this.addError.set('failed');
      this.adding.set(false);
      return;
    }
    const label = this.#deviceLabel.for(this.#sessionStore.member()?.firstName ?? '');
    const outcome = await this.#updateHold.during(() => this.#ceremony.register(label));

    if (outcome === 'ok') {
      this.reload();
    } else if (outcome !== 'cancelled') {
      this.addError.set(outcome === 'exists' ? 'exists' : 'failed');
    }
    this.adding.set(false);
  }

  async replaceCode(): Promise<void> {
    if (this.generating()) {
      return;
    }
    this.generating.set(true);
    this.generateFailed.set(false);
    this.code.set(undefined);
    try {
      const request = (): Promise<{ code: string }> => firstValueFrom(this.#accountService.replaceRecoveryCode());
      this.code.set((await this.#updateHold.during(request)).code);
    } catch {
      this.generateFailed.set(true);
    }
    this.generating.set(false);
  }
}
