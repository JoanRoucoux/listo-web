import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { UiLogo } from '@joanroucoux/listo-ui/logo';

import { AppTitleStrategy } from '@core/i18n/title-strategy';
import { SessionStore } from '@core/session/session-store';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, UiLogo],
  templateUrl: './app.html',
})
export class App {
  #titleStrategy = inject(AppTitleStrategy);

  protected readonly pageTitle = this.#titleStrategy.pageTitle;
  protected readonly status = inject(SessionStore).status;
}
