import { Directive, effect, inject, input, output, signal, untracked } from '@angular/core';

import { ShownUndos } from './shown-undos';

const SHOWN_MS = 20_000;

@Directive({
  selector: '[appExpiringToast]',
  host: {
    '(focusin)': 'focused.set(true)',
    '(focusout)': 'focusLeft($event)',
    '(pointerenter)': 'hovered.set(true)',
    '(pointerleave)': 'hovered.set(false)',
  },
})
export class ExpiringToast {
  readonly appExpiringToast = input.required<unknown>();
  readonly appExpiringToastYields = input(false);
  readonly expired = output<void>();

  #shownUndos = inject(ShownUndos);

  protected readonly focused = signal(false);
  protected readonly hovered = signal(false);

  constructor() {
    effect((onCleanup) => {
      if (!this.appExpiringToastYields()) {
        untracked(() => this.#shownUndos.count.update((count) => count + 1));
        onCleanup(() => this.#shownUndos.count.update((count) => count - 1));
      }
    });
    effect((onCleanup) => {
      this.appExpiringToast();
      if (!this.focused() && !this.hovered()) {
        const timer = setTimeout(() => this.expired.emit(), SHOWN_MS);
        onCleanup(() => clearTimeout(timer));
      }
    });
  }

  protected focusLeft({ currentTarget, relatedTarget }: FocusEvent): void {
    this.focused.set((currentTarget as Element).contains(relatedTarget as Node | null));
  }
}
