import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { TranslocoPipe } from '@jsverse/transloco';

import { Platform } from '@core/platform/platform';
import { homeOf } from '@core/session/session-home';

import { ENROLMENT_PATHS } from '../contract/enrolment-paths';
import { EnrolmentScreen } from '../screen/enrolment-screen';
import { SignInStore } from './sign-in-store';

@Component({
  selector: 'app-sign-in-page',
  imports: [EnrolmentScreen, RouterLink, TranslocoPipe, UiAlert, UiButton],
  providers: [SignInStore],
  templateUrl: './sign-in-page.html',
  host: { class: 'contents' },
})
export class SignInPage {
  #store = inject(SignInStore);
  #router = inject(Router);

  protected readonly passkeyIcon = inject(Platform).passkeyIcon();
  protected readonly supported = this.#store.supported;
  protected readonly pending = this.#store.pending;
  protected readonly failed = this.#store.failed;
  protected readonly recoveryPath = ENROLMENT_PATHS.recovery;

  protected async signIn(): Promise<void> {
    const status = await this.#store.signIn();

    if (status) {
      await this.#router.navigateByUrl(homeOf(status, this.#store.enrolment()?.kind));
    }
  }
}
