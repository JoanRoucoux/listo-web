import { Component, ElementRef, Injector, afterNextRender, computed, inject, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCheck } from '@joanroucoux/listo-ui/check';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { UiSheet } from '@joanroucoux/listo-ui/sheet';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe } from '@jsverse/transloco';

import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { StoreForm } from '@core/store-form/store-form';

import { Fold } from '@shared/fold/fold';

import { LIST_PATHS } from '../../contract/list-paths';

@Component({
  selector: 'app-list-stores-sheet',
  imports: [
    Fold,
    RouterLink,
    StoreForm,
    TranslocoPipe,
    UiButton,
    UiCheck,
    UiListRow,
    UiSheet,
    UiTag,
    UpdateHoldDirective,
  ],
  templateUrl: './list-stores-sheet.html',
  host: { class: 'contents' },
})
export class ListStoresSheet {
  #shoppingList = inject(ShoppingListStore);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);

  readonly closed = output<void>();

  protected readonly storePath = LIST_PATHS.store;
  protected readonly adding = signal(false);
  protected readonly busy = signal(false);
  protected readonly stores = computed(() => {
    const current = this.#shoppingList.storeId();
    const shown = this.#shoppingList.list() ? this.#shoppingList.left() : undefined;
    return this.#shoppingList.stores().map(({ id, name, left }) => {
      const selected = id === current;
      return { id, name, selected, left: selected ? (shown ?? left) : left };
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

  protected cancel(): void {
    this.adding.set(false);
    afterNextRender(() => this.#element.nativeElement.querySelector<HTMLElement>('[data-add]')!.focus(), {
      injector: this.#injector,
    });
  }
}
