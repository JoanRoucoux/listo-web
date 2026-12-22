import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { TranslocoPipe } from '@jsverse/transloco';

import { LIST_PATHS } from '@features/list/contract/list-paths';

@Component({
  selector: 'app-not-found-page',
  imports: [RouterLink, TranslocoPipe, UiButton],
  templateUrl: './not-found-page.html',
})
export class NotFoundPage {
  protected readonly homePaths = LIST_PATHS;
}
