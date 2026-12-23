import { Injectable, inject, signal } from '@angular/core';

import { DeviceStorage, type KeptSession } from './device-storage';

@Injectable({ providedIn: 'root' })
export class DeviceOwner {
  #storage = inject(DeviceStorage);

  readonly id = signal<string | undefined>(undefined);
  readonly doubted = signal(false);

  claim(session: KeptSession): void {
    this.id.set(session.member.id);
    this.doubted.set(false);
    void this.#storage.claim(session);
  }

  recall(session: KeptSession): void {
    this.id.set(session.member.id);
    this.doubted.set(true);
  }

  forget(): Promise<void> {
    this.doubted.set(false);
    return this.#storage.wipe();
  }
}
