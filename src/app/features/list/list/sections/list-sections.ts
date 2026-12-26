import { ChangeDetectorRef, Component, computed, inject, input, output } from '@angular/core';

import { UiAisleBand } from '@joanroucoux/listo-ui/aisle-band';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiItemRow } from '@joanroucoux/listo-ui/item-row';
import { TranslocoPipe } from '@jsverse/transloco';

import type { ListItem, ShoppingList } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import { formatQuantity } from '@core/catalogue/quantity-format';
import type { ListSection } from '@core/shopping-list/list-rules';
import { recipeNames } from '@core/shopping-list/listed-recipes';

import { Fold } from '@shared/fold/fold';

import { SameRowClick } from '../../same-row/same-row-click';
import { ListHint } from '../hint/list-hint';

@Component({
  selector: 'app-list-sections',
  imports: [Fold, ListHint, TranslocoPipe, UiAisleBand, UiButton, UiItemRow],
  templateUrl: './list-sections.html',
  host: { class: 'block' },
  hostDirectives: [SameRowClick],
})
export class ListSections {
  #changes = inject(ChangeDetectorRef);

  readonly sections = input.required<ListSection[]>();
  readonly shopping = input(false);
  readonly first = input(false);
  readonly allTaken = input(false);
  readonly memberId = input<string>();
  readonly recipes = input<ShoppingList['recipes']>();

  readonly taken = output<ListItem>();
  readonly opened = output<ListItem>();
  readonly finished = output<void>();

  protected readonly rows = computed(() => {
    const names = recipeNames({ recipes: this.recipes() });
    return this.sections().map(({ aisle, items }) => ({
      aisle,
      tone: aisleTone(aisle),
      items: items.map((item) => ({
        item,
        quantity: formatQuantity(item.quantity, item.unit, item.packWord),
        addedBy: item.addedBy.id === this.memberId() ? undefined : item.addedBy.firstName,
        recipes: names(item.recipeIds),
      })),
    }));
  });

  protected take(item: ListItem): void {
    this.#changes.detectChanges();
    this.taken.emit(item);
  }
}
