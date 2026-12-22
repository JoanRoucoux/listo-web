import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate } from '@angular/service-worker';

import { filter, fromEvent } from 'rxjs';

import { Logger } from '@core/logger/logger';
import { PageReload } from '@core/page-reload/page-reload';

@Injectable({
  providedIn: 'root',
})
export class AppUpdate {
  #swUpdate = inject(SwUpdate);
  #pageReload = inject(PageReload);
  #document = inject(DOCUMENT);
  #logger = inject(Logger);
  #destroyRef = inject(DestroyRef);
  #isVersionReady = false;

  start(): void {
    if (!this.#swUpdate.isEnabled) {
      return;
    }

    this.#swUpdate.versionUpdates
      .pipe(
        filter(({ type }) => type === 'VERSION_READY'),
        takeUntilDestroyed(this.#destroyRef),
      )
      .subscribe(() => (this.#isVersionReady = true));

    this.#swUpdate.unrecoverable.pipe(takeUntilDestroyed(this.#destroyRef)).subscribe(() => this.#pageReload.reload());

    fromEvent(this.#document, 'visibilitychange')
      .pipe(
        filter(() => this.#document.visibilityState === 'visible'),
        takeUntilDestroyed(this.#destroyRef),
      )
      .subscribe(() => void this.#onReturn());
  }

  async #onReturn(): Promise<void> {
    if (this.#isVersionReady) {
      this.#pageReload.reload();
      return;
    }
    try {
      await this.#swUpdate.checkForUpdate();
    } catch (error) {
      this.#logger.debug('AppUpdate', 'Update check failed', error);
    }
  }
}
