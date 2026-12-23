import { type Signal, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { type Observable, filter, firstValueFrom } from 'rxjs';

import { CurrentStore } from '@core/shopping-list/current-store';
import { ListEvents } from '@core/shopping-list/list-events';

import { DeviceOwner } from './device-owner';
import { DeviceStorage, type Kept } from './device-storage';

export type StoreShelf<Value> = {
  value: Signal<Value | undefined>;
  failed: Signal<boolean>;
  reload: () => void;
};

export const storeShelf = <Name extends 'past' | 'usual'>(
  name: Name,
  fetch: (storeId: string) => Observable<Kept[Name][string]>,
): StoreShelf<Kept[Name][string]> => {
  const current = inject(CurrentStore);
  const owner = inject(DeviceOwner);
  const storage = inject(DeviceStorage);
  const values = signal<Record<string, Kept[Name][string]>>({});
  const failed = signal(false);
  const applied = new Map<string, number>();
  let restored = false;
  let latest = 0;

  const load = async (): Promise<void> => {
    const storeId = current.id();
    const member = owner.id();
    if (!storeId) {
      return;
    }
    const turn = ++latest;
    failed.set(false);
    if (!restored && member) {
      const kept = (await storage.read(member, name)) as Record<string, Kept[Name][string]> | undefined;
      restored = true;
      values.update((known) => ({ ...kept, ...known }));
    }
    if (owner.doubted()) {
      failed.set(true);
      return;
    }
    try {
      const answered = await firstValueFrom(fetch(storeId));
      if (turn > (applied.get(storeId) ?? 0)) {
        applied.set(storeId, turn);
        values.update((known) => ({ ...known, [storeId]: answered }));
        if (member) {
          void storage.write(member, name, values() as Kept[Name]);
        }
      }
    } catch {
      if (turn === latest) {
        failed.set(true);
      }
    }
  };

  effect(() => {
    current.id();
    owner.id();
    owner.doubted();
    untracked(() => void load());
  });

  inject(ListEvents)
    .signals.pipe(
      filter((heard) => heard.kind === 'opened' || (heard.kind === 'message' && heard.event.type === 'list-finished')),
      takeUntilDestroyed(),
    )
    .subscribe(() => void load());

  return {
    value: computed(() => values()[current.id()!]),
    failed: failed.asReadonly(),
    reload: () => void load(),
  };
};
