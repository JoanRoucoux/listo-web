import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiAvatar } from '@joanroucoux/listo-ui/avatar';
import { UiChip } from '@joanroucoux/listo-ui/chip';
import { UiLogo } from '@joanroucoux/listo-ui/logo';
import { TranslocoPipe } from '@jsverse/transloco';

import { ACCOUNT_PATHS } from '@features/account/contract/account-paths';

import { LIST_PATHS } from '../../contract/list-paths';

@Component({
  selector: 'app-list-header',
  imports: [RouterLink, TranslocoPipe, UiAvatar, UiChip, UiLogo],
  templateUrl: './list-header.html',
  host: { class: 'flex items-center justify-between gap-2' },
})
export class ListHeader {
  readonly storeName = input<string>();
  readonly firstName = input<string>();

  protected readonly accountPath = ACCOUNT_PATHS.home;
  protected readonly aislesPath = LIST_PATHS.aisles;
}
