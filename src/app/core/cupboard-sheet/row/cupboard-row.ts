import { Component, computed, inject, input, output } from '@angular/core';

import type { Aisle as AisleTone } from '@joanroucoux/listo-ui/aisle-tag';
import { UiItemRow } from '@joanroucoux/listo-ui/item-row';
import { UiStepper } from '@joanroucoux/listo-ui/stepper';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

export type CupboardRowView = {
  name: string;
  tone: AisleTone;
  ticked: boolean;
  quantity: number;
  amount: string;
  format: (value: number) => string;
  range: { min: number; step: number };
  note: { key: string; params?: object } | undefined;
};

@Component({
  selector: 'app-cupboard-row',
  imports: [TranslocoPipe, UiItemRow, UiStepper],
  templateUrl: './cupboard-row.html',
  host: { class: 'block' },
})
export class CupboardRow {
  #translocoService = inject(TranslocoService);

  readonly row = input.required<CupboardRowView>();
  readonly editing = input.required<boolean>();
  readonly most = input.required<number>();
  readonly grouped = input.required<boolean>();
  readonly from = input<string>();

  readonly toggled = output<void>();
  readonly edited = output<void>();
  readonly changed = output<number>();

  protected readonly line = computed(() => {
    const { note } = this.row();
    const said = note && this.#translocoService.translate(note.key, note.params);
    return [this.from(), said].filter(Boolean).join(' · ');
  });
}
