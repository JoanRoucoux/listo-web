import { Injectable, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { HouseholdService } from '@core/api-client/household/household.service';
import { StoreService } from '@core/api-client/store/store.service';
import { UpdateHold } from '@core/pwa/update-hold';
import { SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';

@Injectable()
export class AccountStore {
  #householdService = inject(HouseholdService);
  #storeService = inject(StoreService);
  #sessionStore = inject(SessionStore);
  #updateHold = inject(UpdateHold);

  #owner = inject(DeviceOwner);

  readonly #confirmed = (): true | undefined => (this.#owner.doubted() ? undefined : true);

  #members = rxResource({ params: this.#confirmed, stream: () => this.#householdService.listMembers() });
  #stores = rxResource({ params: this.#confirmed, stream: () => this.#storeService.listStores() });

  readonly member = this.#sessionStore.member;
  readonly household = this.#sessionStore.household;
  readonly members = computed(() => (this.#members.hasValue() ? this.#members.value() : []));
  readonly stores = computed(() => (this.#stores.hasValue() ? this.#stores.value() : []));
  readonly loadFailed = computed(
    () => !!this.#members.error() || !!this.#stores.error() || this.#sessionStore.unanswered(),
  );
  readonly signingOut = signal(false);
  readonly signOutFailed = signal(false);

  reload(): void {
    if (this.#sessionStore.unanswered()) {
      this.#sessionStore.reload();
    }
    this.#members.reload();
    this.#stores.reload();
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
