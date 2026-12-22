import { Component, ElementRef, Injector, afterNextRender, computed, inject, model, signal } from '@angular/core';

import { AISLES, type Aisle as AisleTone, UiAisleTag } from '@joanroucoux/listo-ui/aisle-tag';
import { UiCheck } from '@joanroucoux/listo-ui/check';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Aisle } from '@core/api-client/listoAPI.schemas';

const TONES: Record<Aisle, AisleTone> = {
  'fruits-vegetables': 'r-fl',
  fresh: 'r-frais',
  grocery: 'r-epi',
  frozen: 'r-surg',
  hygiene: 'r-hyg',
  bakery: 'r-boul',
  drinks: 'r-bois',
  cleaning: 'r-entr',
};

const EVERY_AISLE = Object.keys(TONES) as Aisle[];

@Component({
  selector: 'app-welcome-aisles',
  imports: [TranslocoPipe, UiAisleTag, UiCheck, UiIconButton],
  templateUrl: './welcome-aisles.html',
  host: { class: 'flex flex-col gap-3' },
})
export class WelcomeAisles {
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);

  readonly selected = model.required<Aisle[]>();
  protected readonly moved = signal<{ name: string; position: number; count: number } | undefined>(undefined);

  protected readonly rows = computed(() => {
    const selected = this.selected();
    const others = EVERY_AISLE.filter((aisle) => !selected.includes(aisle));

    return [...selected, ...others].map((id, index) => ({
      id,
      tone: TONES[id],
      name: AISLES[TONES[id]],
      on: index < selected.length,
      first: index === 0,
      last: index === selected.length - 1,
    }));
  });

  protected toggle(aisle: Aisle, on: boolean): void {
    this.selected.update((selected) => (on ? [...selected, aisle] : selected.filter((other) => other !== aisle)));
    this.#focus(aisle, 'check');
  }

  protected move(aisle: Aisle, step: -1 | 1): void {
    this.selected.update((selected) => {
      const from = selected.indexOf(aisle);
      const next = [...selected];
      next.splice(from, 1);
      next.splice(from + step, 0, aisle);
      return next;
    });

    const count = this.selected().length;
    const position = this.selected().indexOf(aisle) + 1;
    const atEnd = position === (step < 0 ? 1 : count);
    this.moved.set({ name: AISLES[TONES[aisle]], position, count });
    this.#focus(aisle, step < 0 === atEnd ? 'down' : 'up');
  }

  #focus(aisle: Aisle, control: 'check' | 'up' | 'down'): void {
    afterNextRender(
      () => this.#element.nativeElement.querySelector<HTMLElement>(`[data-control="${aisle}:${control}"]`)?.focus(),
      { injector: this.#injector },
    );
  }
}
