import { Component, inject } from '@angular/core';

import { UiToast } from '@joanroucoux/listo-ui/toast';
import { TranslocoPipe } from '@jsverse/transloco';

import { ListFeedbackStore } from './list-feedback-store';

@Component({
  selector: 'app-list-feedback',
  imports: [TranslocoPipe, UiToast],
  templateUrl: './list-feedback.html',
  host: { class: 'contents' },
})
export class ListFeedback {
  protected readonly store = inject(ListFeedbackStore);
}
