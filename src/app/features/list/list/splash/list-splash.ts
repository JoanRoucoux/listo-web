import { Component, input } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiLogo } from '@joanroucoux/listo-ui/logo';
import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-list-splash',
  imports: [TranslocoPipe, UiAlert, UiLogo],
  templateUrl: './list-splash.html',
  host: { class: 'block h-full' },
})
export class ListSplash {
  readonly unreachable = input(false);
}
