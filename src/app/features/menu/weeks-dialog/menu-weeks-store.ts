import { Injectable, inject, signal } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import type { PastWeek } from '@core/api-client/listoAPI.schemas';
import { MenuService } from '@core/api-client/menu/menu.service';

@Injectable()
export class MenuWeeksStore {
  #menuService = inject(MenuService);

  readonly #weeks = signal<readonly PastWeek[] | undefined>(undefined);
  readonly #failed = signal(false);

  readonly weeks = this.#weeks.asReadonly();
  readonly failed = this.#failed.asReadonly();

  async load(): Promise<void> {
    this.#failed.set(false);
    try {
      this.#weeks.set(await firstValueFrom(this.#menuService.listPastWeeks({ timeout: 10_000 })));
    } catch {
      this.#failed.set(true);
    }
  }
}
