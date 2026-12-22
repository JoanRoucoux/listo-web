import { Component, inject, input, output } from '@angular/core';

import { UiToast } from '@joanroucoux/listo-ui/toast';
import { TranslocoPipe } from '@jsverse/transloco';

import { ListFeedbackStore } from './list-feedback-store';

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

  protected async undo(): Promise<void> {
    const undone = this.store.undo();
    this.answered.emit();
    await undone;
  }

  protected retry(): void {
    this.store.retry();
    this.answered.emit();
  }

  protected dismiss(kind: 'Failure' | 'Removed' | 'Notice'): void {
    this.store[`dismiss${kind}`]();
    this.answered.emit();
  }
}
