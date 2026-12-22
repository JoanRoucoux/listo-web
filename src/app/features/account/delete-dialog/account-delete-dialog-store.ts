import { Injectable, inject, signal } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import { AccountService } from '@core/api-client/account/account.service';
import { problemCode, problemStatus } from '@core/api-problem/problem-code';
import { UpdateHold } from '@core/pwa/update-hold';

export type DeleteError = 'last' | 'unreachable';

@Injectable()
export class AccountDeleteDialogStore {
  #accountService = inject(AccountService);
  #updateHold = inject(UpdateHold);

  readonly pending = signal(false);
  readonly error = signal<DeleteError | undefined>(undefined);

  async remove(passkeyId: string): Promise<boolean> {
    if (this.pending()) {
      return false;
    }
    this.pending.set(true);
    this.error.set(undefined);
    try {
      await this.#updateHold.during(() => firstValueFrom(this.#accountService.deletePasskey(passkeyId)));
    } catch (error) {
      if (problemStatus(error) !== 404) {
        this.error.set(problemCode(error) === 'last-passkey' ? 'last' : 'unreachable');
        this.pending.set(false);
        return false;
      }
    }
    return true;
  }
}
