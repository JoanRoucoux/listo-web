import { Injectable, inject, signal } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import { EnrolmentService } from '@core/api-client/enrolment/enrolment.service';
import { problemCode, problemStatus } from '@core/api-problem/problem-code';
import { UpdateHold } from '@core/pwa/update-hold';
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

  open(): void {
    const enrolment = this.#sessionStore.enrolment();

    if (enrolment?.passkeyCreated) {
      void this.finish();
    } else if (enrolment) {
      this.view.set('key');
    }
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

  create(): Promise<void> {
    return this.#write(() => this.#create());
  }

  finish(): Promise<void> {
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
    });
    return left;
  }

  async #write(write: () => Promise<void>): Promise<void> {
    if (this.pending()) {
      return;
    }
    this.pending.set(true);
    await this.#updateHold.during(write);
    this.pending.set(false);
  }

  async #submit(code: string): Promise<void> {
    this.error.set(undefined);
    try {
      await firstValueFrom(this.#enrolmentService.startRecovery({ code }));
      if ((await this.#sessionStore.refresh()) === 'enrolling') {
        this.view.set('key');
      } else {
        this.error.set('unreachable');
      }
    } catch (error) {
      const status = problemStatus(error);
      this.error.set(status === 422 ? 'refused' : status === 429 ? 'throttled' : 'unreachable');
    }
  }

  async #create(): Promise<void> {
    this.error.set(undefined);
    const outcome = await this.#ceremony.register(this.#deviceLabel.for(this.#sessionStore.member()?.firstName ?? ''));

    if (outcome === 'ok') {
      await this.#complete();
    } else if (outcome !== 'cancelled') {
      await this.#afterFailedCreation(outcome === 'exists' ? 'exists' : 'passkey');
    }
  }

  async #afterFailedCreation(error: RecoveryError): Promise<void> {
    const status = await this.#sessionStore.refresh();

    if (this.#sessionStore.enrolment()?.passkeyCreated) {
      await this.#complete();
    } else if (status === 'signed-out') {
      this.#startOver();
    } else {
      this.error.set(error);
    }
  }

  #startOver(): void {
    this.view.set('entry');
    this.error.set('over');
  }

  async #complete(): Promise<void> {
    this.error.set(undefined);
    try {
      const { code } = await firstValueFrom(this.#enrolmentService.completeEnrolment());
      this.code.set(code);
      this.view.set('code');
    } catch (error) {
      const status = problemStatus(error);
      if (status === 401 || status === 403) {
        await this.#sessionStore.refresh();
        this.#startOver();
      } else if (problemCode(error) === 'passkey-missing') {
        this.view.set('key');
        this.error.set('passkey');
      } else {
        this.view.set('finish');
      }
    }
  }
}
