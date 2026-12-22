import { DestroyRef, Directive, inject } from '@angular/core';

import { UpdateHold } from './update-hold';

@Directive({ selector: '[appUpdateHold]' })
export class UpdateHoldDirective {
  constructor() {
    inject(DestroyRef).onDestroy(inject(UpdateHold).acquire());
  }
}
