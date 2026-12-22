import { Component, input } from '@angular/core';

import { UiLogo } from '@joanroucoux/listo-ui/logo';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

@Component({
  selector: 'app-enrolment-screen',
  imports: [HeadingFocus, UiLogo],
  templateUrl: './enrolment-screen.html',
  host: { class: 'mx-auto flex min-h-full w-full max-w-(--column) flex-col px-1 pb-7' },
})
export class EnrolmentScreen {
  readonly eyebrow = input<string>();
  readonly heading = input<string>();
  readonly text = input<string>();
}
