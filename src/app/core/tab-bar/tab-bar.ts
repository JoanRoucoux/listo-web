import { DOCUMENT } from '@angular/common';
import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiTab, UiTabBar } from '@joanroucoux/listo-ui/tab-bar';
import { TranslocoPipe } from '@jsverse/transloco';

import { LIST_PATHS } from '@features/list/contract/list-paths';
import { MENU_PATHS } from '@features/menu/contract/menu-paths';
import { RECIPES_PATHS } from '@features/recipes/contract/recipes-paths';

@Component({
  selector: 'app-tab-bar',
  imports: [RouterLink, TranslocoPipe, UiTab, UiTabBar],
  template: `
    <nav
      class="bottom-(--tabbar-bottom)! mx-auto max-w-[calc(var(--column)-var(--space-5)*2)]"
      ui-tab-bar
      [floating]="true"
      [label]="'tabs.label' | transloco"
      [scroller]="follows() ? scroller : undefined"
    >
      <a
        icon="list"
        iconCurrent="list-filled"
        ui-tab
        [current]="current() === 'list'"
        [label]="'tabs.list' | transloco"
        [routerLink]="listPath"
      >
        <ng-container />
      </a>
      <a
        icon="tag"
        iconCurrent="tag-filled"
        ui-tab
        [current]="current() === 'articles'"
        [label]="'tabs.articles' | transloco"
        [routerLink]="articlesPath"
      >
        <ng-container />
      </a>
      <a
        icon="book"
        iconCurrent="book-filled"
        ui-tab
        [current]="current() === 'recipes'"
        [label]="'tabs.recipes' | transloco"
        [routerLink]="recipesPath"
      >
        <ng-container />
      </a>
      <a
        icon="calendar"
        ui-tab
        [current]="current() === 'menu'"
        [label]="'tabs.menu' | transloco"
        [routerLink]="menuPath"
      >
        <ng-container />
      </a>
    </nav>
  `,
  host: { class: 'contents' },
})
export class TabBar {
  readonly current = input.required<'list' | 'articles' | 'recipes' | 'menu'>();

  readonly follows = input(true);

  protected readonly scroller = inject(DOCUMENT).getElementById('main-content');
  protected readonly listPath = LIST_PATHS.home;
  protected readonly articlesPath = LIST_PATHS.articles;
  protected readonly recipesPath = RECIPES_PATHS.home;
  protected readonly menuPath = MENU_PATHS.home;
}
