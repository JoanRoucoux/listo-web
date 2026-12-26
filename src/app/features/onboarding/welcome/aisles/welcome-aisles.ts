import { Component, ElementRef, Injector, afterNextRender, computed, inject, model, signal } from '@angular/core';

import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiSortHandle } from '@joanroucoux/listo-ui/sort-handle';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Aisle } from '@core/api-client/listoAPI.schemas';
import { EVERY_AISLE, aisleName, namedAisle } from '@core/catalogue/aisle-tones';

import { PickPill } from '@shared/pick-pill/pick-pill';

@Component({
  selector: 'app-welcome-aisles',
  imports: [PickPill, TranslocoPipe, UiCard, UiIconButton, UiSortHandle],
  templateUrl: './welcome-aisles.html',
  host: { class: 'block' },
})
export class WelcomeAisles {
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);

  readonly selected = model.required<Aisle[]>();
  protected readonly moved = signal<{ name: string; position: number; count: number } | undefined>(undefined);

  protected readonly rows = computed(() => this.selected().map(namedAisle));
  protected readonly others = computed(() =>
    EVERY_AISLE.filter((aisle) => !this.selected().includes(aisle)).map(namedAisle),
  );

  protected add(aisle: Aisle): void {
    this.selected.update((selected) => [...selected, aisle]);
    this.#focus(aisle);
  }

  protected drop(aisle: Aisle): void {
    this.selected.update((selected) => selected.filter((other) => other !== aisle));
    this.#focus(aisle);
  }

  protected move(aisle: Aisle, by: number): void {
    const next = [...this.selected()];
    const from = next.indexOf(aisle);
    next.splice(from, 1);
    next.splice(from + by, 0, aisle);
    this.selected.set(next);
    this.moved.set({ name: aisleName(aisle), position: from + by + 1, count: next.length });
  }

  #focus(aisle: Aisle): void {
    afterNextRender(
      () =>
        this.#element.nativeElement
          .querySelector<HTMLElement>(`button[data-control="${aisle}"], [data-control="${aisle}"] button`)
          ?.focus(),
      { injector: this.#injector },
    );
  }
}
