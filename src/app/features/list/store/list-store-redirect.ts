import { inject } from '@angular/core';
import { type CanMatchFn, RedirectCommand, Router } from '@angular/router';

import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import { LIST_PATHS } from '../contract/list-paths';

export const toCurrentStore: CanMatchFn = async () => {
  const router = inject(Router);
  const shoppingList = inject(ShoppingListStore);
  await shoppingList.refreshStores();
  const storeId = shoppingList.storeId();

  return new RedirectCommand(router.parseUrl(storeId ? LIST_PATHS.store(storeId) : LIST_PATHS.home));
};
