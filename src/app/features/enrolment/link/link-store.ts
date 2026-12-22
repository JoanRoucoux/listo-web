import { Injectable, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { firstValueFrom } from 'rxjs';

import { EnrolmentService } from '@core/api-client/enrolment/enrolment.service';
import { EnrolmentKind, type EnrolmentPreview } from '@core/api-client/listoAPI.schemas';
import { problemCode, problemStatus } from '@core/api-problem/problem-code';
import { Platform } from '@core/platform/platform';
import { UpdateHold } from '@core/pwa/update-hold';
import { homeOf } from '@core/session/session-home';
import { SessionStore } from '@core/session/session-store';
import { DeviceLabel } from '@core/webauthn/device-label';
import { PasskeyCeremony } from '@core/webauthn/passkey-ceremony';

import { LIST_PATHS } from '@features/list/contract/list-paths';
import { ONBOARDING_PATHS } from '@features/onboarding/contract/onboarding-paths';

import { ENROLMENT_PATHS } from '../contract/enrolment-paths';

export type LinkView = 'loading' | 'offline' | 'form' | 'resume' | 'finish' | 'code' | 'expired';
export type LinkError = 'passkey' | 'exists' | 'unreachable';

const isUnusable = (error: unknown): boolean => problemCode(error) === 'enrolment-link-unusable';

const isSessionOver = (error: unknown): boolean => {
  const status = problemStatus(error);
  return status === 401 || status === 403;
};

@Injectable()
export class LinkStore {
  #enrolmentService = inject(EnrolmentService);
  #ceremony = inject(PasskeyCeremony);
  #deviceLabel = inject(DeviceLabel);
  #platform = inject(Platform);
  #sessionStore = inject(SessionStore);
  #updateHold = inject(UpdateHold);
  readonly #token = inject(ActivatedRoute).snapshot.fragment ?? '';

  #startedName: string | undefined;
  #kind: EnrolmentKind | undefined;

  readonly supported = this.#ceremony.isSupported();
  readonly view = signal<LinkView>('loading');
  readonly preview = signal<EnrolmentPreview | undefined>(undefined);
  readonly pending = signal(false);
  readonly error = signal<LinkError | undefined>(undefined);
  readonly failure = signal<LinkError | undefined>(undefined);
  readonly firstName = signal('');
  readonly code = signal('');
  readonly enrolment = this.#sessionStore.enrolment;

  async open(): Promise<string | undefined> {
    const enrolment = this.enrolment();

    if (this.#sessionStore.status() === 'unreachable') {
      this.view.set('offline');
    } else if (enrolment?.passkeyCreated) {
      return this.#write(() => this.#finishSession());
    } else if (this.#token) {
      await this.check();
    } else if (enrolment) {
      this.#kind = enrolment.kind;
      this.#showResume();
    } else {
      this.view.set('expired');
    }
    return undefined;
  }

  async retry(): Promise<string | undefined> {
    if (this.#sessionStore.status() !== 'unreachable') {
      await this.check();
      return undefined;
    }
    this.view.set('loading');
    const status = await this.#sessionStore.refresh();

    if (status === 'ready' || status === 'without-household') {
      return homeOf(status);
    }
    return this.open();
  }

  async check(): Promise<void> {
    this.view.set('loading');
    try {
      await this.#loadPreview();
      this.view.set('form');
    } catch (error) {
      this.view.set(isUnusable(error) ? 'expired' : 'offline');
    }
  }

  create(firstName: string): Promise<string | undefined> {
    return this.#write(() => this.#create(firstName.trim()));
  }

  finish(): Promise<string | undefined> {
    return this.#write(() => this.#complete());
  }

  signInInstead(): Promise<string | undefined> {
    return this.#write(() => this.#signIn());
  }

  continueWithPasskey(): Promise<string | undefined> {
    return this.#write(() => this.#continue());
  }

  leave(): Promise<string | undefined> {
    return this.#write(async () => {
      if (await this.#sessionStore.signOut()) {
        return ENROLMENT_PATHS.signIn;
      }
      this.failure.set('unreachable');
      return undefined;
    });
  }

  async acknowledge(): Promise<string> {
    this.pending.set(true);
    await this.#sessionStore.refresh();

    if (this.#kind === EnrolmentKind.founder) {
      return ONBOARDING_PATHS.welcome;
    }
    return this.#platform.isIosBrowser() ? ONBOARDING_PATHS.install : LIST_PATHS.home;
  }

  async #write(write: () => Promise<string | undefined>): Promise<string | undefined> {
    if (this.pending()) {
      return undefined;
    }
    this.pending.set(true);
    this.failure.set(undefined);
    const destination = await this.#updateHold.during(write);
    if (!destination) {
      this.pending.set(false);
    }
    return destination;
  }

  async #create(name: string): Promise<string | undefined> {
    this.error.set(undefined);

    try {
      if (this.#token && name !== this.#startedName) {
        await firstValueFrom(this.#enrolmentService.startEnrolment({ token: this.#token, firstName: name }));
        this.#startedName = name;
      }
    } catch (error) {
      if (isUnusable(error)) {
        this.view.set('expired');
      } else {
        this.error.set('unreachable');
      }
      return undefined;
    }

    const outcome = await this.#ceremony.register(this.#deviceLabel.for(name));

    if (outcome === 'cancelled') {
      return undefined;
    }
    return outcome === 'ok' ? this.#complete() : this.#afterFailedCreation(outcome === 'exists' ? 'exists' : 'passkey');
  }

  async #afterFailedCreation(error: LinkError): Promise<string | undefined> {
    const status = await this.#sessionStore.refresh();

    if (this.enrolment()?.passkeyCreated) {
      return this.#complete();
    }
    if (this.#token) {
      await this.#recover(error);
      return undefined;
    }
    if (status === 'signed-out') {
      return ENROLMENT_PATHS.signIn;
    }
    this.error.set(error);
    return undefined;
  }

  async #signIn(): Promise<string | undefined> {
    const outcome = await this.#ceremony.authenticate();

    if (outcome === 'cancelled') {
      return undefined;
    }
    if (outcome !== 'ok') {
      if (this.#sessionStore.status() === 'enrolling') {
        await this.#sessionStore.signOut();
      }
      return ENROLMENT_PATHS.signIn;
    }
    const status = await this.#sessionStore.refresh();

    if (status === 'enrolling' && this.enrolment()?.passkeyCreated) {
      return this.#finishSession();
    }
    return homeOf(status, this.enrolment()?.kind);
  }

  async #continue(): Promise<string | undefined> {
    const outcome = await this.#ceremony.authenticate();

    if (outcome !== 'ok') {
      this.failure.set(outcome === 'cancelled' ? undefined : 'passkey');
      return undefined;
    }
    const status = await this.#sessionStore.refresh();

    if (this.enrolment()?.passkeyCreated) {
      return this.#complete();
    }
    return homeOf(status, this.enrolment()?.kind);
  }

  #showResume(): void {
    this.firstName.update((name) => name || (this.#sessionStore.member()?.firstName ?? ''));
    this.view.set('resume');
  }

  #finishSession(): Promise<string | undefined> {
    this.#kind = this.enrolment()?.kind;
    return this.#complete();
  }

  async #loadPreview(): Promise<void> {
    const preview = await firstValueFrom(this.#enrolmentService.previewEnrolment({ token: this.#token }));
    this.preview.set(preview);
    this.#kind = preview.kind;
  }

  async #complete(): Promise<string | undefined> {
    this.error.set(undefined);
    try {
      const { code } = await firstValueFrom(this.#enrolmentService.completeEnrolment());
      this.code.set(code);
      this.view.set('code');
      return undefined;
    } catch (error) {
      return this.#afterRefusedCompletion(error);
    }
  }

  async #afterRefusedCompletion(error: unknown): Promise<string | undefined> {
    const isOver = isSessionOver(error) || isUnusable(error);
    const status = isOver ? await this.#sessionStore.refresh() : undefined;
    const isKeyMissing = problemCode(error) === 'passkey-missing';

    if (status === 'ready' || status === 'without-household') {
      return homeOf(status);
    }
    if (this.preview()) {
      await this.#recover(isOver || isKeyMissing ? 'passkey' : 'unreachable');
    } else if (status === 'signed-out' && !isUnusable(error)) {
      return ENROLMENT_PATHS.signIn;
    } else if (isOver) {
      this.view.set('expired');
    } else {
      this.error.set(isKeyMissing ? 'passkey' : 'unreachable');
      if (isKeyMissing) {
        this.#showResume();
      } else {
        this.view.set('finish');
      }
    }
    return undefined;
  }

  async #recover(error: LinkError): Promise<void> {
    this.#startedName = undefined;
    try {
      await this.#loadPreview();
    } catch (failure) {
      if (isUnusable(failure)) {
        this.view.set('expired');
        return;
      }
    }
    this.error.set(error);
    this.view.set('form');
  }
}
