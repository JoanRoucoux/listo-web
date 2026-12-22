import { Injectable, inject, signal } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import { EnrolmentService } from '@core/api-client/enrolment/enrolment.service';
import { problemCode, problemStatus } from '@core/api-problem/problem-code';
import { UpdateHold } from '@core/pwa/update-hold';
import { homeOf } from '@core/session/session-home';
import { SessionStore } from '@core/session/session-store';
import { DeviceLabel } from '@core/webauthn/device-label';
import { PasskeyCeremony } from '@core/webauthn/passkey-ceremony';

export type RecoveryView = 'entry' | 'key' | 'finish' | 'code';
export type RecoveryError = 'refused' | 'throttled' | 'unreachable' | 'passkey' | 'over' | 'exists';

const CODE_LENGTH = 12;

@Injectable()
export class RecoveryStore {
  #enrolmentService = inject(EnrolmentService);
  #ceremony = inject(PasskeyCeremony);
  #deviceLabel = inject(DeviceLabel);
  #sessionStore = inject(SessionStore);
  #updateHold = inject(UpdateHold);

  readonly supported = this.#ceremony.isSupported();
  readonly view = signal<RecoveryView>('entry');
  readonly pending = signal(false);
  readonly error = signal<RecoveryError | undefined>(undefined);
  readonly code = signal('');
  #firstName = '';

  async open(): Promise<string | undefined> {
    const enrolment = this.#sessionStore.enrolment();

    if (enrolment?.passkeyCreated) {
      return this.finish();
    }
    if (enrolment) {
      this.#showKey();
    }
    return undefined;
  }

  clearError(): void {
    this.error.set(undefined);
  }

  async submit(code: string): Promise<void> {
    if (this.pending()) {
      return;
    }
    if (code.replace(/[^a-z0-9]/gi, '').length !== CODE_LENGTH) {
      this.error.set('refused');
      return;
    }
    await this.#write(() => this.#submit(code));
  }

  create(): Promise<string | undefined> {
    return this.#write(() => this.#create());
  }

  finish(): Promise<string | undefined> {
    return this.#write(() => this.#complete());
  }

  async acknowledge(): Promise<void> {
    this.pending.set(true);
    await this.#sessionStore.refresh();
  }

  async leave(): Promise<boolean> {
    let left = false;
    await this.#write(async () => {
      left = await this.#sessionStore.signOut();
      this.error.set(left ? this.error() : 'unreachable');
      return undefined;
    });
    return left;
  }

  async #write(write: () => Promise<string | undefined>): Promise<string | undefined> {
    if (this.pending()) {
      return undefined;
    }
    this.pending.set(true);
    const destination = await this.#updateHold.during(write);
    if (!destination) {
      this.pending.set(false);
    }
    return destination;
  }

  async #submit(code: string): Promise<undefined> {
    this.error.set(undefined);
    try {
      await firstValueFrom(this.#enrolmentService.startRecovery({ code }));
      if ((await this.#sessionStore.refresh()) === 'enrolling') {
        this.#showKey();
      } else {
        this.error.set('unreachable');
      }
    } catch (error) {
      const status = problemStatus(error);
      this.error.set(status === 422 ? 'refused' : status === 429 ? 'throttled' : 'unreachable');
    }
  }

  async #create(): Promise<string | undefined> {
    this.error.set(undefined);
    const outcome = await this.#ceremony.register(this.#deviceLabel.for(this.#firstName));

    if (outcome === 'cancelled') {
      return undefined;
    }
    return outcome === 'ok' ? this.#complete() : this.#afterFailedCreation(outcome === 'exists' ? 'exists' : 'passkey');
  }

  async #afterFailedCreation(error: RecoveryError): Promise<string | undefined> {
    const status = await this.#sessionStore.refresh();

    if (this.#sessionStore.enrolment()?.passkeyCreated) {
      return this.#complete();
    }
    if (status === 'signed-out') {
      this.#startOver();
    } else {
      this.error.set(error);
    }
    return undefined;
  }

  #showKey(): void {
    this.#firstName ||= this.#sessionStore.member()?.firstName ?? '';
    this.view.set('key');
  }

  #startOver(): void {
    this.view.set('entry');
    this.error.set('over');
  }

  async #complete(): Promise<string | undefined> {
    this.error.set(undefined);
    try {
      const { code } = await firstValueFrom(this.#enrolmentService.completeEnrolment());
      this.code.set(code);
      this.view.set('code');
    } catch (error) {
      return this.#afterRefusedCompletion(error);
    }
    return undefined;
  }

  async #afterRefusedCompletion(error: unknown): Promise<string | undefined> {
    const status = problemStatus(error);

    if (status === 401 || status === 403) {
      const session = await this.#sessionStore.refresh();

      if (session === 'ready' || session === 'without-household') {
        return homeOf(session);
      }
      this.#startOver();
    } else if (problemCode(error) === 'passkey-missing') {
      this.#showKey();
      this.error.set('passkey');
    } else {
      this.view.set('finish');
    }
    return undefined;
  }
}
