import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

import { filter, fromEvent } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class WakeLock {
  #document = inject(DOCUMENT);

  hold(): () => void {
    let sentinel: WakeLockSentinel | undefined;
    let released = false;
    const letGo = (): void => {
      void sentinel?.release();
      sentinel = undefined;
    };
    const take = async (): Promise<void> => {
      const { wakeLock } = this.#document.defaultView!.navigator as Partial<Navigator>;
      const next = await wakeLock?.request('screen').catch(() => undefined);
      letGo();
      sentinel = next;
      if (released) {
        letGo();
      }
    };
    const returns = fromEvent(this.#document, 'visibilitychange')
      .pipe(filter(() => this.#document.visibilityState === 'visible'))
      .subscribe(() => void take());
    void take();

    return () => {
      released = true;
      returns.unsubscribe();
      letGo();
    };
  }
}
