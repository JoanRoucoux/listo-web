import type { Observable } from 'rxjs';

import type { ListService } from '@core/api-client/list/list.service';
import type { ListChange } from '@core/api-client/listoAPI.schemas';

import type { PendingWrite } from './pending-writes';
import { REQUEST, type ServerList } from './server-list';

export const requestOf = (listService: ListService, write: PendingWrite, list: ServerList): Observable<ListChange> => {
  if (write.kind === 'add') {
    const addition = { ...write.request, mutationId: write.key };
    return listService.addItem(addition, { storeId: write.storeId }, REQUEST);
  }
  const itemId = list.serverId(write.itemId);
  switch (write.kind) {
    case 'change':
      return listService.changeItem(itemId, { quantity: write.quantity }, REQUEST);
    case 'remove':
      return listService.removeItem(itemId, REQUEST);
    case 'take':
      return listService.takeItem(itemId, { taken: write.taken }, REQUEST);
  }
};
