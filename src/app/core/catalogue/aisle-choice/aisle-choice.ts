import { Component, computed, input, model } from '@angular/core';

import { UiAisleTag } from '@joanroucoux/listo-ui/aisle-tag';

import type { Aisle } from '@core/api-client/listoAPI.schemas';
import { aisleTone, orderedAisles } from '@core/catalogue/aisle-tones';

@Component({
  selector: 'app-aisle-choice',
  imports: [UiAisleTag],
  template: `
    @for (option of aisles(); track option.id) {
      <button
        class="m-0 box-border min-h-(--control) cursor-pointer rounded-(--radius-tile) border-0 bg-transparent px-3 py-2 text-left text-(--ink)"
        type="button"
        [attr.aria-pressed]="aisle() === option.id"
        [class]="aisle() === option.id ? 'shadow-(--outline)' : 'shadow-(--outline-rule)'"
        (click)="aisle.set(option.id)"
      >
        <ui-aisle-tag variant="disc" [aisle]="option.tone" />
      </button>
    }
  `,
  host: { class: 'grid grid-cols-2 gap-2 max-[360px]:grid-cols-1' },
})
export class AisleChoice {
  readonly order = input.required<readonly Aisle[]>();
  readonly aisle = model<Aisle>();

  protected readonly aisles = computed(() => orderedAisles(this.order()).map((id) => ({ id, tone: aisleTone(id) })));
}
