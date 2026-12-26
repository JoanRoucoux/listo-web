import { Component, ElementRef, Injector, afterNextRender, computed, inject, output, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCheck } from '@joanroucoux/listo-ui/check';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiSheet } from '@joanroucoux/listo-ui/sheet';
import { type SwipeAction, UiSwipeRow } from '@joanroucoux/listo-ui/swipe-row';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';
import { ofStore } from '@core/recipes/ingredient-groups';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { StoreForm } from '@core/store-form/store-form';

import { Fold } from '@shared/fold/fold';
import { EDIT, editAction, removeAction } from '@shared/row-actions/row-actions';

import { LIST_PATHS } from '../contract/list-paths';
import { ListDeleteStoreDialog } from '../store/delete-dialog/list-delete-store-dialog';

@Component({
  selector: 'app-list-stores-sheet',
  imports: [
    Fold,
    ListDeleteStoreDialog,
    RouterLink,
    StoreForm,
    TranslocoPipe,
    UiButton,
    UiCheck,
    UiIconButton,
    UiSheet,
    UiSwipeRow,
    UpdateHoldDirective,
  ],
  templateUrl: './list-stores-sheet.html',
  host: { class: 'contents' },
})
export class ListStoresSheet {
  #shoppingList = inject(ShoppingListStore);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);
  #router = inject(Router);
  #translocoService = inject(TranslocoService);

  readonly closed = output<void>();

  protected readonly storePath = LIST_PATHS.store;
  protected readonly adding = signal(false);
  protected readonly busy = signal(false);
  protected readonly doomed = signal<{ id: string; name: string; left: number } | undefined>(undefined);
  protected readonly several = computed(() => this.#shoppingList.stores().length > 1);
  protected readonly actions = computed<SwipeAction[]>(() => {
    if (this.busy()) {
      return [];
    }
    const edit = editAction(this.#translocoService.translate('list.stores.edit'));
    return this.several() ? [edit, removeAction(this.#translocoService.translate('list.stores.delete'))] : [edit];
  });
  protected readonly stores = computed(() => {
    const current = this.#shoppingList.storeId();
    const shown = this.#shoppingList.list() ? this.#shoppingList.left() : undefined;
    return this.#shoppingList.stores().map(({ id, name, left }) => {
      const selected = id === current;
      return { id, name, of: ofStore(name), selected, left: selected ? (shown ?? left) : left };
    });
  });

  constructor() {
    void this.#shoppingList.refreshStores();
  }

  protected choose(storeId: string): void {
    if (storeId !== this.#shoppingList.storeId()) {
      this.#shoppingList.select(storeId);
    }
    this.closed.emit();
  }

  protected act(action: string, store: { id: string; name: string; left: number }): void {
    if (action === EDIT) {
      void this.#router.navigateByUrl(this.storePath(store.id));
    } else {
      this.doomed.set(store);
    }
  }

  protected removed(storeId: string): void {
    this.#shoppingList.storeRemoved(storeId);
    this.doomed.set(undefined);
  }

  protected cancel(): void {
    this.adding.set(false);
    afterNextRender(() => this.#element.nativeElement.querySelector<HTMLElement>('[data-add]')!.focus(), {
      injector: this.#injector,
    });
  }
}
