import { Component, input, output } from '@angular/core';

import { type Aisle as AisleTone, UiAisleTag } from '@joanroucoux/listo-ui/aisle-tag';
import { UiCheck } from '@joanroucoux/listo-ui/check';
import { UiStepper } from '@joanroucoux/listo-ui/stepper';
import { TranslocoPipe } from '@jsverse/transloco';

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
  imports: [TranslocoPipe, UiAisleTag, UiCheck, UiStepper],
  templateUrl: './cupboard-row.html',
  host: { class: 'block' },
})
export class CupboardRow {
  readonly row = input.required<CupboardRowView>();
  readonly editing = input.required<boolean>();
  readonly most = input.required<number>();
  readonly grouped = input.required<boolean>();
  readonly from = input<string>();

  readonly toggled = output<void>();
  readonly edited = output<void>();
  readonly changed = output<number>();
}
