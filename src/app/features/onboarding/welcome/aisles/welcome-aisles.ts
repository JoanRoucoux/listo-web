import { Component, ElementRef, Injector, afterNextRender, computed, inject, model, signal } from '@angular/core';

import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiSortHandle } from '@joanroucoux/listo-ui/sort-handle';
import { type SwipeAction, UiSwipeRow } from '@joanroucoux/listo-ui/swipe-row';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Aisle } from '@core/api-client/listoAPI.schemas';
import { EVERY_AISLE, aisleName, namedAisle } from '@core/catalogue/aisle-tones';

import { PickPill } from '@shared/pick-pill/pick-pill';
import { removeAction } from '@shared/row-actions/row-actions';

@Component({
  selector: 'app-welcome-aisles',
  imports: [PickPill, TranslocoPipe, UiCard, UiSortHandle, UiSwipeRow],
  templateUrl: './welcome-aisles.html',
  host: { class: 'block' },
})
export class WelcomeAisles {
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);
  #translocoService = inject(TranslocoService);

  readonly selected = model.required<Aisle[]>();
  protected readonly moved = signal<{ name: string; position: number; count: number } | undefined>(undefined);

  protected readonly rows = computed(() => this.selected().map(namedAisle));
  protected readonly others = computed(() =>
    EVERY_AISLE.filter((aisle) => !this.selected().includes(aisle)).map(namedAisle),
  );

  protected readonly actions = computed<readonly SwipeAction[]>(() =>
    this.selected().length > 1 ? [removeAction(this.#translocoService.translate('onboarding.aisles.remove'))] : [],
  );

  protected add(aisle: Aisle): void {
    this.selected.update((selected) => [...selected, aisle]);
    this.#focus(aisle);
  }

  protected drop(aisle: Aisle): void {
    const at = this.selected().indexOf(aisle);
    const next = this.selected().filter((other) => other !== aisle);
    this.selected.set(next);
    this.#focus(next[at] ?? next.at(-1)!);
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
        this.#element.nativeElement.querySelector<HTMLElement>(`[data-row="${aisle}"] ui-sort-handle button`)?.focus(),
      { injector: this.#injector },
    );
  }
}
