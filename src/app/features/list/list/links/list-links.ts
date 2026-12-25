import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { TranslocoPipe } from '@jsverse/transloco';

import { HISTORY_PATHS } from '@features/history/contract/history-paths';

import { LIST_PATHS } from '../../contract/list-paths';

@Component({
  selector: 'app-list-links',
  imports: [RouterLink, TranslocoPipe, UiButton],
  template: `<a size="m" ui-button variant="secondary" [block]="true" [routerLink]="pastListsPath">{{
      'list.pastLists' | transloco
    }}</a>
    <a size="m" ui-button variant="secondary" [block]="true" [routerLink]="articlesPath">{{
      'list.yourArticles' | transloco
    }}</a>`,
  host: { class: 'grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-3' },
})
export class ListLinks {
  protected readonly pastListsPath = HISTORY_PATHS.home;
  protected readonly articlesPath = LIST_PATHS.articles;
}
