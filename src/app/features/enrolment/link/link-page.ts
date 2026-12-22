import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormField, form, maxLength, pattern, required } from '@angular/forms/signals';
import { Router } from '@angular/router';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { UiSheet } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';
import { fromEvent } from 'rxjs';

import { PageReload } from '@core/page-reload/page-reload';
import { Platform } from '@core/platform/platform';
import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';

import { EnrolmentNewCode } from '../new-code/enrolment-new-code';
import { EnrolmentScreen } from '../screen/enrolment-screen';
import { type LinkError, LinkStore } from './link-store';
import { LinkResume } from './resume/link-resume';

const ERROR_KEYS: Record<LinkError, string> = {
  passkey: 'enrolment.passkeys.failed',
  exists: 'enrolment.passkeys.existsHere',
  unreachable: 'enrolment.unreachable',
};

@Component({
  selector: 'app-link-page',
  imports: [
    EnrolmentNewCode,
    EnrolmentScreen,
    FormField,
    LinkResume,
    TranslocoPipe,
    UiAlert,
    UiButton,
    UiField,
    UiInput,
    UiSheet,
    UpdateHoldDirective,
  ],
  providers: [LinkStore],
  templateUrl: './link-page.html',
  host: { class: 'contents' },
})
export class LinkPage {
  #store = inject(LinkStore);
  #router = inject(Router);
  #pageReload = inject(PageReload);

  protected readonly passkeyIcon = inject(Platform).passkeyIcon();
  protected readonly supported = this.#store.supported;
  protected readonly view = this.#store.view;
  protected readonly preview = this.#store.preview;
  protected readonly pending = this.#store.pending;
  protected readonly error = this.#store.error;
  protected readonly code = this.#store.code;
  protected readonly help = signal(false);

  protected readonly errorKey = computed(() => {
    const error = this.#store.failure() ?? this.error();
    return error && ERROR_KEYS[error];
  });
  protected readonly firstName = this.#store.firstName;

  readonly #model = signal({ firstName: '' });
  protected readonly form = form(this.#model, (path) => {
    required(path.firstName);
    maxLength(path.firstName, 40);
    pattern(path.firstName, /\S/);
  });

  constructor() {
    void this.#follow(this.#store.open()).then(() => this.#prefill());
    fromEvent(inject(DOCUMENT).defaultView as Window, 'hashchange')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.#onHashChange());
  }

  protected async retry(): Promise<void> {
    await this.#follow(this.#store.retry());
    this.#prefill();
  }

  protected create(event: Event): void {
    event.preventDefault();
    void this.#follow(this.#store.create(this.#model().firstName));
  }

  protected resume(name: string): void {
    void this.#follow(this.#store.create(name));
  }

  protected finish(): void {
    void this.#follow(this.#store.finish());
  }

  protected async acknowledge(): Promise<void> {
    await this.#router.navigateByUrl(await this.#store.acknowledge());
  }

  protected signIn(): void {
    void this.#follow(this.#store.signInInstead());
  }

  protected continueWithPasskey(): void {
    void this.#follow(this.#store.continueWithPasskey());
  }

  protected leave(): void {
    void this.#follow(this.#store.leave());
  }

  #onHashChange(): void {
    if (this.view() === 'expired') {
      this.#pageReload.reload();
    }
  }

  async #follow(destination: Promise<string | undefined>): Promise<void> {
    const url = await destination;

    if (url) {
      await this.#router.navigateByUrl(url);
    }
  }

  #prefill(): void {
    const name = this.preview()?.firstName ?? '';
    this.#model.update(({ firstName }) => ({ firstName: firstName || name }));
  }
}
