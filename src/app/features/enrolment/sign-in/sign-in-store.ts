import { Injectable, inject, signal } from '@angular/core';

import { UpdateHold } from '@core/pwa/update-hold';
import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { PasskeyCeremony } from '@core/webauthn/passkey-ceremony';

@Injectable()
export class SignInStore {
  #ceremony = inject(PasskeyCeremony);
  #sessionStore = inject(SessionStore);
  #updateHold = inject(UpdateHold);

  readonly supported = this.#ceremony.isSupported();
  readonly pending = signal(false);
  readonly failed = signal(false);
  readonly enrolment = this.#sessionStore.enrolment;

  async signIn(): Promise<SessionStatus | undefined> {
    if (this.pending()) {
      return undefined;
    }
    this.pending.set(true);
    this.failed.set(false);
    const outcome = await this.#updateHold.during(() => this.#ceremony.authenticate());

    if (outcome === 'ok') {
      return this.#sessionStore.refresh();
    }
    this.failed.set(outcome !== 'cancelled');
    this.pending.set(false);
    return undefined;
  }
}
