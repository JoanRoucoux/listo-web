import { Component, DestroyRef, inject, input, output, signal } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCode } from '@joanroucoux/listo-ui/code';
import { TranslocoPipe } from '@jsverse/transloco';

import { Platform } from '@core/platform/platform';
import { UpdateHold } from '@core/pwa/update-hold';

import { EnrolmentScreen } from '../screen/enrolment-screen';

@Component({
  selector: 'app-enrolment-new-code',
  imports: [EnrolmentScreen, TranslocoPipe, UiAlert, UiButton, UiCode],
  templateUrl: './enrolment-new-code.html',
  host: { class: 'contents' },
})
export class EnrolmentNewCode {
  #platform = inject(Platform);

  readonly code = input.required<string>();
  readonly pending = input(false);
  readonly done = output<void>();

  protected readonly copied = signal(false);
  protected readonly copyFailed = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(inject(UpdateHold).acquire());
  }

  protected async copy(): Promise<void> {
    const copied = await this.#platform.copy(this.code());
    this.copied.set(copied);
    this.copyFailed.set(!copied);
  }
}
