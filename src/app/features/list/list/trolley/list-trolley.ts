import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiSticker } from '@joanroucoux/listo-ui/sticker';
import { TranslocoPipe } from '@jsverse/transloco';

import type { ListItem } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';

import { HISTORY_PATHS } from '@features/history/contract/history-paths';

import { SameRowClick } from '../../same-row/same-row-click';

@Component({
  selector: 'app-list-trolley',
  imports: [RouterLink, TranslocoPipe, UiButton, UiSticker],
  templateUrl: './list-trolley.html',
  host: { class: 'block' },
  hostDirectives: [SameRowClick],
})
export class ListTrolley {
  readonly items = input.required<ListItem[]>();
  readonly memberId = input<string>();
  readonly freshId = input<string>();
  readonly allTaken = input(false);

  readonly putBack = output<ListItem>();
  readonly finished = output<void>();

  protected readonly pastListsPath = HISTORY_PATHS.home;
  protected readonly stickers = computed(() =>
    this.items().map((item) => ({
      item,
      tone: aisleTone(item.aisle),
      takenBy: item.takenBy?.id === this.memberId() ? undefined : item.takenBy?.firstName,
    })),
  );
}
