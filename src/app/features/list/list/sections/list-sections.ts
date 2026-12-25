import { Component, DestroyRef, afterNextRender, computed, inject, input, output, viewChildren } from '@angular/core';

import { UiAisleBand } from '@joanroucoux/listo-ui/aisle-band';
import { UiItemRow } from '@joanroucoux/listo-ui/item-row';
import { type SwipeAction, UiSwipeRow } from '@joanroucoux/listo-ui/swipe-row';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { ListItem, ShoppingList } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import { formatQuantity } from '@core/catalogue/quantity-format';
import type { ListSection } from '@core/shopping-list/list-rules';
import { recipeNames } from '@core/shopping-list/listed-recipes';

import { Fold } from '@shared/fold/fold';

import { SameRowClick } from '../../same-row/same-row-click';
import { SwipeLesson } from '../../swipe-lesson/swipe-lesson';
import { ListHint } from '../hint/list-hint';

const SETTLED_MS = 700;

@Component({
  selector: 'app-list-sections',
  imports: [Fold, ListHint, TranslocoPipe, UiAisleBand, UiItemRow, UiSwipeRow],
  templateUrl: './list-sections.html',
  host: { class: 'block' },
  hostDirectives: [SameRowClick],
})
export class ListSections {
  #translocoService = inject(TranslocoService);
  protected readonly lesson = inject(SwipeLesson);
  protected readonly swipeRows = viewChildren(UiSwipeRow);

  readonly sections = input.required<ListSection[]>();
  readonly shopping = input(false);
  readonly allTaken = input(false);
  readonly memberId = input<string>();
  readonly recipes = input<ShoppingList['recipes']>();

  readonly taken = output<ListItem>();
  readonly edited = output<ListItem>();
  readonly removed = output<ListItem>();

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

  constructor() {
    let waiting: ReturnType<typeof setTimeout>;
    afterNextRender(() => (waiting = setTimeout(() => this.#teach(), SETTLED_MS)));
    inject(DestroyRef).onDestroy(() => clearTimeout(waiting));
  }

  protected get actions(): SwipeAction[] {
    return [
      { id: 'edit', label: this.#translocoService.translate('list.row.edit'), icon: 'pencil' },
      { id: 'remove', label: this.#translocoService.translate('list.row.remove'), icon: 'trash', tone: 'danger' },
    ];
  }

  protected act(action: string, item: ListItem): void {
    (action === 'edit' ? this.edited : this.removed).emit(item);
  }

  #teach(): void {
    const [first] = this.swipeRows();
    if (first && !this.shopping() && this.lesson.take()) {
      first.peek();
    }
  }
}
