import { Component, inject } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiLogo } from '@joanroucoux/listo-ui/logo';
import { TranslocoPipe } from '@jsverse/transloco';

import { SessionStore } from '@core/session/session-store';

@Component({
  selector: 'app-list-page',
  imports: [TranslocoPipe, UiAlert, UiLogo],
  templateUrl: './list-page.html',
  host: { class: 'block h-full' },
})
export class ListPage {
  #sessionStore = inject(SessionStore);

  protected readonly status = this.#sessionStore.status;
}
