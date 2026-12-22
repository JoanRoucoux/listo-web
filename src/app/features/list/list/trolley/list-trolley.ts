import { Component, computed, input, output } from '@angular/core';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiSticker } from '@joanroucoux/listo-ui/sticker';
import { TranslocoPipe } from '@jsverse/transloco';

import type { ListItem } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import type { BusyKind } from '@core/shopping-list/shopping-list-store';

@Component({
  selector: 'app-list-trolley',
  imports: [TranslocoPipe, UiButton, UiSticker],
  templateUrl: './list-trolley.html',
  host: { class: 'block' },
})
export class ListTrolley {
  readonly items = input.required<ListItem[]>();
  readonly memberId = input<string>();
  readonly freshId = input<string>();
  readonly busy = input.required<ReadonlyMap<string, BusyKind>>();

  readonly putBack = output<ListItem>();
  readonly finished = output<void>();

  protected readonly stickers = computed(() =>
    this.items().map((item) => ({
      item,
      tone: aisleTone(item.aisle),
      takenBy: item.takenBy?.id === this.memberId() ? undefined : item.takenBy?.firstName,
    })),
  );
}
