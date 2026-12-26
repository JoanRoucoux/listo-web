import { Component, inject, input, output } from '@angular/core';

import { UiToast } from '@joanroucoux/listo-ui/toast';
import { TranslocoPipe } from '@jsverse/transloco';

import { ExpiringToast } from '@shared/toast/expiring-toast';

import { ListFeedbackStore } from './list-feedback-store';

@Component({
  selector: 'app-list-feedback',
  imports: [ExpiringToast, TranslocoPipe, UiToast],
  templateUrl: './list-feedback.html',
  host: { '[class]': "floating() ? 'contents' : 'block empty:hidden'" },
})
export class ListFeedback {
  protected readonly store = inject(ListFeedbackStore);

  readonly floating = input(true);
  readonly answered = output<void>();

  protected undo(): void {
    this.store.undo();
    this.answered.emit();
  }

  protected dismiss(kind: 'Forgotten' | 'Notice' | 'RecipeGone'): void {
    this.store[`dismiss${kind}`]();
    this.answered.emit();
  }
}
