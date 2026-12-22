import { Injectable, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { HouseholdService } from '@core/api-client/household/household.service';
import { StoreService } from '@core/api-client/store/store.service';
import { UpdateHold } from '@core/pwa/update-hold';
import { SessionStore } from '@core/session/session-store';

@Injectable()
export class AccountStore {
  #householdService = inject(HouseholdService);
  #storeService = inject(StoreService);
  #sessionStore = inject(SessionStore);
  #updateHold = inject(UpdateHold);

  #members = rxResource({ stream: () => this.#householdService.listMembers() });
  #store = rxResource({ stream: () => this.#storeService.getStore() });

  readonly member = this.#sessionStore.member;
  readonly household = this.#sessionStore.household;
  readonly members = computed(() => (this.#members.hasValue() ? this.#members.value() : []));
  readonly store = computed(() => (this.#store.hasValue() ? this.#store.value() : undefined));
  readonly loadFailed = computed(() => !!this.#members.error() || !!this.#store.error());
  readonly signingOut = signal(false);
  readonly signOutFailed = signal(false);

  reload(): void {
    this.#members.reload();
    this.#store.reload();
  }

  async signOut(): Promise<boolean> {
    if (this.signingOut()) {
      return false;
    }
    this.signingOut.set(true);
    this.signOutFailed.set(false);
    const done = await this.#updateHold.during(() => this.#sessionStore.signOut());
    this.signOutFailed.set(!done);
    this.signingOut.set(done);
    return done;
  }
}
