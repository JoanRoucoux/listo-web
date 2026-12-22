import { Component, computed, inject, input, output, signal } from '@angular/core';

import { UiAisleTag } from '@joanroucoux/listo-ui/aisle-tag';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiChip } from '@joanroucoux/listo-ui/chip';
import { type SegmentedValue, UiSegmented } from '@joanroucoux/listo-ui/segmented';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { type Aisle, Unit } from '@core/api-client/listoAPI.schemas';
import { aisleTone, orderedAisles } from '@core/catalogue/aisle-tones';
import { defaultQuantity } from '@core/catalogue/quantity-format';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { ListQuantityPicker } from '../../quantity-picker/list-quantity-picker';

export type NewArticle = { aisle: Aisle; unit: Unit; quantity: number };

@Component({
  selector: 'app-list-new-article',
  imports: [HeadingFocus, ListQuantityPicker, TranslocoPipe, UiAisleTag, UiButton, UiCard, UiChip, UiSegmented],
  templateUrl: './list-new-article.html',
  host: { class: 'block' },
})
export class ListNewArticle {
  #translocoService = inject(TranslocoService);

  readonly name = input.required<string>();
  readonly aisleOrder = input.required<Aisle[]>();
  readonly pending = input(false);

  readonly confirmed = output<NewArticle>();
  readonly back = output<void>();

  protected readonly aisle = signal<Aisle | undefined>(undefined);
  protected readonly unit = signal<Unit>('piece');
  protected readonly quantity = signal(defaultQuantity('piece'));
  protected readonly aisles = computed(() =>
    orderedAisles(this.aisleOrder()).map((id) => ({ id, tone: aisleTone(id) })),
  );
  protected readonly units = Object.values(Unit).map((value) => ({
    value,
    label: this.#translocoService.translate(`list.add.units.${value}`),
  }));

  protected pickUnit(value: SegmentedValue | undefined): void {
    this.unit.set(value as Unit);
    this.quantity.set(defaultQuantity(this.unit()));
  }

  protected confirm(): void {
    this.confirmed.emit({ aisle: this.aisle()!, unit: this.unit(), quantity: this.quantity() });
  }
}
