import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';

import { UiPresence } from '@joanroucoux/listo-ui/presence';

import type { ListItem } from '@core/api-client/listoAPI.schemas';
import { aisleName, aisleTone } from '@core/catalogue/aisle-tones';

const TICK_MS = 30_000;
const GONE_AFTER_MIN = 30;

@Component({
  selector: 'app-list-presence',
  imports: [UiPresence],
  template: `@if (last(); as last) {
    <ui-presence
      class="mt-3"
      [ago]="last.ago"
      [aisle]="last.tone"
      [aisleName]="last.aisle"
      [item]="last.item"
      [who]="last.who"
    />
  }`,
  host: { class: 'block' },
})
export class ListPresence {
  readonly trolley = input.required<ListItem[]>();
  readonly memberId = input<string>();

  readonly #now = signal(Date.now());

  protected readonly last = computed(() => {
    const item = this.trolley().find(({ takenBy }) => takenBy && takenBy.id !== this.memberId());
    if (!item) {
      return undefined;
    }
    const minutes = Math.floor((this.#now() - Date.parse(item.takenAt!)) / 60_000);
    return minutes < GONE_AFTER_MIN
      ? {
          who: item.takenBy!.firstName,
          item: item.name,
          tone: aisleTone(item.aisle),
          aisle: aisleName(item.aisle),
          ago: `${Math.max(1, minutes)} min`,
        }
      : undefined;
  });

  constructor() {
    const timer = setInterval(() => this.#now.set(Date.now()), TICK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
