import { Component, effect, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiAvatar } from '@joanroucoux/listo-ui/avatar';
import { UiLogo } from '@joanroucoux/listo-ui/logo';
import { TranslocoPipe } from '@jsverse/transloco';

import { homeOf } from '@core/session/session-home';
import { SessionStore } from '@core/session/session-store';

import { ACCOUNT_PATHS } from '@features/account/contract/account-paths';

@Component({
  selector: 'app-list-page',
  imports: [RouterLink, TranslocoPipe, UiAlert, UiAvatar, UiLogo],
  templateUrl: './list-page.html',
  host: { class: 'block h-full' },
})
export class ListPage {
  #sessionStore = inject(SessionStore);
  #router = inject(Router);

  protected readonly status = this.#sessionStore.status;
  protected readonly member = this.#sessionStore.member;
  protected readonly accountPath = ACCOUNT_PATHS.home;

  constructor() {
    effect(() => {
      const status = this.status();

      if (status !== 'loading' && status !== 'ready' && status !== 'unreachable') {
        void this.#router.navigateByUrl(homeOf(status, this.#sessionStore.enrolment()?.kind));
      }
    });
  }
}
