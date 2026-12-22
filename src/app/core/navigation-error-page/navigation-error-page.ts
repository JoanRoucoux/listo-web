import { Component, inject } from '@angular/core';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { TranslocoPipe } from '@jsverse/transloco';

import { PageReload } from '@core/page-reload/page-reload';

@Component({
  selector: 'app-navigation-error-page',
  imports: [TranslocoPipe, UiButton],
  templateUrl: './navigation-error-page.html',
})
export class NavigationErrorPage {
  readonly #pageReload = inject(PageReload);

  protected reload(): void {
    this.#pageReload.reload();
  }
}
