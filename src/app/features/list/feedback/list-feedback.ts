import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';

import { UiToast } from '@joanroucoux/listo-ui/toast';
import { TranslocoPipe } from '@jsverse/transloco';

import { ListFeedbackStore } from './list-feedback-store';

const UNDO_MS = 10_000;

@Component({
  selector: 'app-list-feedback',
  imports: [TranslocoPipe, UiToast],
  templateUrl: './list-feedback.html',
  host: { '[class]': "floating() ? 'contents' : 'block empty:hidden'" },
})
export class ListFeedback {
  protected readonly store = inject(ListFeedbackStore);

  readonly floating = input(true);
  readonly answered = output<void>();

  protected readonly focused = signal(false);
  protected readonly hovered = signal(false);

  constructor() {
    effect((onCleanup) => {
      if (!this.store.removal()) {
        untracked(() => {
          this.focused.set(false);
          this.hovered.set(false);
        });
      } else if (!this.focused() && !this.hovered()) {
        const timer = setTimeout(() => this.store.dismissRemoved(), UNDO_MS);
        onCleanup(() => clearTimeout(timer));
      }
    });
  }

  protected focusLeft({ currentTarget, relatedTarget }: FocusEvent): void {
    this.focused.set((currentTarget as Element).contains(relatedTarget as Node | null));
  }

  protected undo(): void {
    this.store.undo();
    this.answered.emit();
  }

  protected dismiss(kind: 'Removed' | 'Notice'): void {
    this.store[`dismiss${kind}`]();
    this.answered.emit();
  }
}
