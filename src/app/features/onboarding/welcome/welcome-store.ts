import { Injectable, computed, inject, signal } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import { HouseholdService } from '@core/api-client/household/household.service';
import type { HouseholdCreation } from '@core/api-client/listoAPI.schemas';
import { StoreService } from '@core/api-client/store/store.service';
import { problemCode } from '@core/api-problem/problem-code';
import { InvitationLink } from '@core/invitation/invitation-link';
import { Platform } from '@core/platform/platform';
import { UpdateHold } from '@core/pwa/update-hold';
import { SessionStore } from '@core/session/session-store';
import { AislesLater } from '@core/shopping-list/aisles-later';

import { LIST_PATHS } from '@features/list/contract/list-paths';

import { ONBOARDING_PATHS } from '../contract/onboarding-paths';

export const STEPS = ['household', 'store', 'aisles', 'invite', 'ready'] as const;
export type Step = (typeof STEPS)[number];

@Injectable()
export class WelcomeStore {
  #householdService = inject(HouseholdService);
  #storeService = inject(StoreService);
  #aislesLater = inject(AislesLater);
  #invitationLink = inject(InvitationLink);
  #platform = inject(Platform);
  #sessionStore = inject(SessionStore);
  #updateHold = inject(UpdateHold);

  readonly #index = signal(0);
  readonly step = computed<Step>(() => STEPS[this.#index()] as Step);
  readonly index = this.#index.asReadonly();
  readonly pending = signal(false);
  readonly skipped = signal(false);
  readonly inviting = signal(false);
  readonly unreachable = signal(false);
  readonly link = signal<string | undefined>(undefined);
  readonly copied = signal(false);
  readonly copyFailed = signal(false);

  next(): void {
    this.#index.update((index) => index + 1);
  }

  back(): void {
    this.unreachable.set(false);
    this.#index.update((index) => index - 1);
  }

  async create(creation: HouseholdCreation, { aislesLater = false } = {}): Promise<void> {
    if (this.pending()) {
      return;
    }
    this.pending.set(true);
    this.unreachable.set(false);
    try {
      await this.#updateHold.during(() => firstValueFrom(this.#householdService.createHousehold(creation)));
    } catch (error) {
      if (problemCode(error) !== 'household-exists') {
        this.unreachable.set(true);
        this.pending.set(false);
        return;
      }
    }
    this.skipped.set(aislesLater);
    if (aislesLater) {
      await this.#skipAisles();
    }
    this.next();
    this.pending.set(false);
    await this.invite();
  }

  async #skipAisles(): Promise<void> {
    try {
      const stores = await firstValueFrom(this.#storeService.listStores({ timeout: 10_000 }));
      this.#aislesLater.skip(stores[0]!.id);
    } catch {
      return;
    }
  }

  async invite(): Promise<void> {
    if (this.inviting()) {
      return;
    }
    this.inviting.set(true);
    try {
      const request = (): Promise<{ token: string }> => firstValueFrom(this.#householdService.createInvitation());
      const { token } = await this.#updateHold.during(request);
      this.link.set(this.#invitationLink.to(token));
      this.unreachable.set(false);
    } catch {
      this.unreachable.set(true);
    }
    this.inviting.set(false);
  }

  async share(url: string): Promise<void> {
    const outcome = await this.#platform.share(url);

    if (outcome === 'shared') {
      this.next();
    } else if (outcome !== 'cancelled') {
      this.#noteCopy(outcome === 'copied');
    }
  }

  async copy(url: string): Promise<void> {
    this.#noteCopy(await this.#platform.copy(url));
  }

  async leave(): Promise<string> {
    this.pending.set(true);
    await this.#sessionStore.refresh();

    return this.#platform.isIosBrowser() ? ONBOARDING_PATHS.install : LIST_PATHS.home;
  }

  #noteCopy(copied: boolean): void {
    this.copied.set(copied);
    this.copyFailed.set(!copied);
  }
}
