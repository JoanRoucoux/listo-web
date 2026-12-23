import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { UiLogo } from '@joanroucoux/listo-ui/logo';

import { TimerAlert } from '@core/cooking/alert/timer-alert';
import { AppTitleStrategy } from '@core/i18n/title-strategy';
import { SessionStore } from '@core/session/session-store';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, TimerAlert, UiLogo],
  templateUrl: './app.html',
})
export class App {
  #titleStrategy = inject(AppTitleStrategy);

  protected readonly pageTitle = this.#titleStrategy.pageTitle;
  protected readonly status = inject(SessionStore).status;
}
