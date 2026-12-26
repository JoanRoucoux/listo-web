import { ChangeDetectorRef, Component, computed, inject, input, output } from '@angular/core';

import { UiAisleBand } from '@joanroucoux/listo-ui/aisle-band';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiItemRow } from '@joanroucoux/listo-ui/item-row';
import { UiSwipeRow } from '@joanroucoux/listo-ui/swipe-row';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { ListItem, ShoppingList } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import { formatQuantity } from '@core/catalogue/quantity-format';
import type { ListSection } from '@core/shopping-list/list-rules';
import { recipeNames } from '@core/shopping-list/listed-recipes';

import { Fold } from '@shared/fold/fold';
import { EDIT, editAction, removeAction } from '@shared/row-actions/row-actions';
import { SwipeLesson } from '@shared/swipe-lesson/swipe-lesson';
import { SwipeTeacher } from '@shared/swipe-lesson/swipe-teacher';

import { SameRowClick } from '../../same-row/same-row-click';
import { ListHint } from '../hint/list-hint';

@Component({
  selector: 'app-list-sections',
  imports: [Fold, ListHint, SwipeTeacher, TranslocoPipe, UiAisleBand, UiButton, UiItemRow, UiSwipeRow],
  templateUrl: './list-sections.html',
  host: { class: 'block' },
  hostDirectives: [SameRowClick],
})
export class ListSections {
  #changes = inject(ChangeDetectorRef);
  #translocoService = inject(TranslocoService);

  protected readonly learnt = inject(SwipeLesson).learnt;

  readonly sections = input.required<ListSection[]>();
  readonly shopping = input(false);
  readonly first = input(false);
  readonly proposing = input(false);
  readonly allTaken = input(false);
  readonly memberId = input<string>();
  readonly recipes = input<ShoppingList['recipes']>();

  readonly taken = output<ListItem>();
  readonly opened = output<ListItem>();
  readonly edited = output<ListItem>();
  readonly removed = output<ListItem>();
  readonly finished = output<void>();

  protected readonly rows = computed(() => {
    const names = recipeNames({ recipes: this.recipes() });
    const actions = [
      editAction(this.#translocoService.translate('list.row.edit')),
      removeAction(this.#translocoService.translate('list.row.remove')),
    ];
    return this.sections().map(({ aisle, items }) => ({
      aisle,
      tone: aisleTone(aisle),
      items: items.map((item) => ({
        item,
        actions,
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

  protected act(action: string, item: ListItem): void {
    (action === EDIT ? this.edited : this.removed).emit(item);
  }
}
