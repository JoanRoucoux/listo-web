import { Component, computed, input, linkedSignal, model } from '@angular/core';

import { type SegmentedValue, UiSegmented } from '@joanroucoux/listo-ui/segmented';
import { UiStepper } from '@joanroucoux/listo-ui/stepper';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Unit } from '@core/api-client/listoAPI.schemas';
import { type QuantityScreen, formatQuantity, quantityPresets, quantityRange } from '@core/catalogue/quantity-format';

@Component({
  selector: 'app-list-quantity-picker',
  imports: [TranslocoPipe, UiSegmented, UiStepper],
  templateUrl: './list-quantity-picker.html',
  host: { class: 'flex flex-col' },
})
export class ListQuantityPicker {
  readonly unit = input.required<Unit>();
  readonly packWord = input<string>();
  readonly screen = input.required<QuantityScreen>();
  readonly value = model.required<number>();

  protected readonly format = computed(() => {
    const unit = this.unit();
    const packWord = this.packWord();
    return (quantity: number): string => formatQuantity(quantity, unit, packWord);
  });
  protected readonly options = computed(() =>
    quantityPresets(this.unit(), this.screen()).map((value) => ({ value, label: this.format()(value) })),
  );
  protected readonly highest = linkedSignal<{ unit: Unit; value: number }, number>({
    source: () => ({ unit: this.unit(), value: this.value() }),
    computation: ({ unit, value }, previous) =>
      previous?.source.unit === unit ? Math.max(value, previous.value) : value,
  });
  protected readonly range = computed(() => {
    const { min, step } = quantityRange(this.unit(), this.value());
    return { min, step, max: quantityRange(this.unit(), this.highest()).max };
  });

  protected pick(value: SegmentedValue | undefined): void {
    this.value.set(Number(value));
  }
}
