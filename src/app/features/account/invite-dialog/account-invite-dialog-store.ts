import { Injectable, inject, signal } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import { HouseholdService } from '@core/api-client/household/household.service';
import { InvitationLink } from '@core/invitation/invitation-link';
import { Platform, type ShareOutcome } from '@core/platform/platform';
import { UpdateHold } from '@core/pwa/update-hold';
import { SessionStore } from '@core/session/session-store';

@Injectable()
export class AccountInviteDialogStore {
  #householdService = inject(HouseholdService);
  #invitationLink = inject(InvitationLink);
  #platform = inject(Platform);
  #updateHold = inject(UpdateHold);

  readonly household = inject(SessionStore).household;
  readonly link = signal<string | undefined>(undefined);
  readonly pending = signal(false);
  readonly unreachable = signal(false);
  readonly copied = signal(false);
  readonly copyFailed = signal(false);

  async create(): Promise<void> {
    if (this.pending()) {
      return;
    }
    this.pending.set(true);
    try {
      const request = (): Promise<{ token: string }> => firstValueFrom(this.#householdService.createInvitation());
      const { token } = await this.#updateHold.during(request);
      this.link.set(this.#invitationLink.to(token));
      this.unreachable.set(false);
    } catch {
      this.unreachable.set(true);
    }
    this.pending.set(false);
  }

  async share(url: string): Promise<ShareOutcome> {
    const outcome = await this.#platform.share(url);

    if (outcome === 'copied' || outcome === 'failed') {
      this.#noteCopy(outcome === 'copied');
    }
    return outcome;
  }

  async copy(url: string): Promise<void> {
    this.#noteCopy(await this.#platform.copy(url));
  }

  #noteCopy(copied: boolean): void {
    this.copied.set(copied);
    this.copyFailed.set(!copied);
  }
}
