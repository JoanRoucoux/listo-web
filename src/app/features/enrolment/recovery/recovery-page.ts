import { Component, computed, inject, signal } from '@angular/core';
import { FormField, form, maxLength, required } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { TranslocoPipe } from '@jsverse/transloco';

import { Platform } from '@core/platform/platform';

import { LIST_PATHS } from '@features/list/contract/list-paths';

import { ENROLMENT_PATHS } from '../contract/enrolment-paths';
import { EnrolmentNewCode } from '../new-code/enrolment-new-code';
import { EnrolmentScreen } from '../screen/enrolment-screen';
import { type RecoveryError, RecoveryStore } from './recovery-store';

const ERROR_KEYS: Record<RecoveryError, string> = {
  refused: 'enrolment.recovery.refusedText',
  throttled: 'enrolment.recovery.throttled',
  unreachable: 'enrolment.unreachable',
  passkey: 'enrolment.passkeys.failed',
  over: 'enrolment.recovery.over',
  exists: 'enrolment.recovery.exists',
};

@Component({
  selector: 'app-recovery-page',
  imports: [
    EnrolmentNewCode,
    EnrolmentScreen,
    FormField,
    RouterLink,
    TranslocoPipe,
    UiAlert,
    UiButton,
    UiField,
    UiInput,
  ],
  providers: [RecoveryStore],
  templateUrl: './recovery-page.html',
  host: { class: 'contents' },
})
export class RecoveryPage {
  #store = inject(RecoveryStore);
  #router = inject(Router);

  protected readonly passkeyIcon = inject(Platform).passkeyIcon();
  protected readonly supported = this.#store.supported;
  protected readonly view = this.#store.view;
  protected readonly pending = this.#store.pending;
  protected readonly error = this.#store.error;
  protected readonly code = this.#store.code;
  protected readonly errorKey = computed(() => {
    const error = this.error();
    return error && ERROR_KEYS[error];
  });
  protected readonly signInPath = ENROLMENT_PATHS.signIn;

  readonly #model = signal({ code: '' });
  protected readonly form = form(this.#model, (path) => {
    required(path.code);
    maxLength(path.code, 40);
  });

  constructor() {
    void this.#follow(this.#store.open());
  }

  protected edit(): void {
    this.#store.clearError();
  }

  protected submit(event: Event): void {
    event.preventDefault();
    void this.#store.submit(this.#model().code);
  }

  protected create(): void {
    void this.#follow(this.#store.create());
  }

  protected finish(): void {
    void this.#follow(this.#store.finish());
  }

  protected async acknowledge(): Promise<void> {
    await this.#store.acknowledge();
    await this.#router.navigateByUrl(LIST_PATHS.home);
  }

  protected async signIn(): Promise<void> {
    if (await this.#store.leave()) {
      await this.#router.navigateByUrl(this.signInPath);
    }
  }

  async #follow(destination: Promise<string | undefined>): Promise<void> {
    const url = await destination;

    if (url) {
      await this.#router.navigateByUrl(url);
    }
  }
}
