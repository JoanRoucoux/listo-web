import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { TranslocoPipe } from '@jsverse/transloco';

import { MENU_PATHS } from '@features/menu/contract/menu-paths';

@Component({
  selector: 'app-list-links',
  imports: [RouterLink, TranslocoPipe, UiButton],
  template: `<a size="m" ui-button variant="secondary" [block]="true" [routerLink]="menuPath">{{
    'list.menu' | transloco
  }}</a>`,
  host: { class: 'block' },
})
export class ListLinks {
  protected readonly menuPath = MENU_PATHS.home;
}
