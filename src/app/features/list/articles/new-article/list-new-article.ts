import { Component, computed, input, output, signal } from '@angular/core';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { type SegmentedValue, UiSegmented } from '@joanroucoux/listo-ui/segmented';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Aisle } from '@core/api-client/listoAPI.schemas';
import { AisleChoice } from '@core/catalogue/aisle-choice/aisle-choice';
import {
  NEW_UNIT_CHOICES,
  type UnitAnswer,
  type UnitChoice,
  defaultQuantity,
  unitAnswerOf,
} from '@core/catalogue/quantity-format';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { ListQuantityPicker } from '../../quantity-picker/list-quantity-picker';

export type NewArticle = UnitAnswer & { aisle: Aisle; quantity: number };

@Component({
  selector: 'app-list-new-article',
  imports: [AisleChoice, HeadingFocus, ListQuantityPicker, TranslocoPipe, UiButton, UiCard, UiSegmented],
  templateUrl: './list-new-article.html',
  host: { class: 'block' },
})
export class ListNewArticle {
  readonly name = input.required<string>();
  readonly aisleOrder = input.required<Aisle[]>();

  readonly confirmed = output<NewArticle>();
  readonly back = output<void>();

  protected readonly aisle = signal<Aisle | undefined>(undefined);
  protected readonly choice = signal<UnitChoice>('piece');
  protected readonly answer = computed(() => unitAnswerOf(this.choice()));
  protected readonly quantity = signal(defaultQuantity('piece'));
  protected readonly choices = NEW_UNIT_CHOICES;

  protected pickUnit(value: SegmentedValue | undefined): void {
    this.choice.set(value as UnitChoice);
    this.quantity.set(defaultQuantity(this.answer().unit));
  }

  protected confirm(): void {
    this.confirmed.emit({ aisle: this.aisle()!, ...this.answer(), quantity: this.quantity() });
  }
}
