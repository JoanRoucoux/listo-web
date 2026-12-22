import { Component, inject, input, output } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { TranslocoPipe } from '@jsverse/transloco';

import { Platform } from '@core/platform/platform';

import { EnrolmentScreen } from '../../screen/enrolment-screen';

@Component({
  selector: 'app-link-resume',
  imports: [EnrolmentScreen, TranslocoPipe, UiAlert, UiButton, UiField, UiInput],
  templateUrl: './link-resume.html',
  host: { class: 'contents' },
})
export class LinkResume {
  protected readonly passkeyIcon = inject(Platform).passkeyIcon();

  readonly name = input.required<string>();
  readonly supported = input(true);
  readonly pending = input(false);
  readonly exists = input(false);
  readonly errorKey = input<string>();

  readonly create = output<string>();
  readonly continued = output<void>();
  readonly leave = output<void>();
}
