import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { TranslocoPipe } from '@jsverse/transloco';

import { LIST_PATHS, type ListArticlesState } from '../../contract/list-paths';

@Component({
  selector: 'app-list-add-bar',
  imports: [RouterLink, TranslocoPipe, UiIconButton],
  templateUrl: './list-add-bar.html',
  host: {
    class:
      'sticky bg-(--paper)/85 backdrop-blur-[24px] backdrop-saturate-180 top-0 z-2 -mx-5 block px-5 py-3 min-[488px]:bg-(--paper)',
  },
})
export class ListAddBar {
  protected readonly articlesPath = LIST_PATHS.articles;
  protected readonly state: ListArticlesState = { fromList: true };
}
