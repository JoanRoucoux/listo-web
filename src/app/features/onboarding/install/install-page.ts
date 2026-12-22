import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { TranslocoPipe } from '@jsverse/transloco';

import { LIST_PATHS } from '@features/list/contract/list-paths';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

@Component({
  selector: 'app-install-page',
  imports: [HeadingFocus, RouterLink, TranslocoPipe, UiButton, UiCard, UiListRow],
  templateUrl: './install-page.html',
  host: { class: 'mx-auto flex min-h-full max-w-(--column) flex-col pb-7' },
})
export class InstallPage {
  protected readonly listPath = LIST_PATHS.home;
}
