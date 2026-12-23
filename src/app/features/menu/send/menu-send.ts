import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiBadge } from '@joanroucoux/listo-ui/badge';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe } from '@jsverse/transloco';

import { LIST_PATHS } from '@features/list/contract/list-paths';

@Component({
  selector: 'app-menu-send',
  imports: [RouterLink, TranslocoPipe, UiBadge, UiButton, UiTag],
  templateUrl: './menu-send.html',
  host: { class: 'block' },
})
export class MenuSend {
  readonly sendable = input.required<boolean>();
  readonly lines = input.required<number>();
  readonly removed = input.required<boolean>();
  readonly store = input.required<string>();
  readonly sent = input.required<boolean>();

  readonly asked = output<void>();

  protected readonly listPath = LIST_PATHS.home;
}
