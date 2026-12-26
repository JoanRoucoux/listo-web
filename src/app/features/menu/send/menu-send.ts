import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe } from '@jsverse/transloco';

import { LIST_PATHS } from '@features/list/contract/list-paths';

@Component({
  selector: 'app-menu-send',
  imports: [RouterLink, TranslocoPipe, UiButton, UiTag],
  templateUrl: './menu-send.html',
  host: { class: 'block' },
})
export class MenuSend {
  readonly names = input.required<readonly string[]>();
  readonly listed = input.required<boolean>();

  readonly asked = output<void>();

  protected readonly listPath = LIST_PATHS.home;
  protected readonly detail = computed(() =>
    this.names()
      .map((name, index) => (index ? name.charAt(0).toLocaleLowerCase('fr') + name.slice(1) : name))
      .join(', '),
  );
}
