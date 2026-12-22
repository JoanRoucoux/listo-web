import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

import { ENROLMENT_PATHS } from '@features/enrolment/contract/enrolment-paths';

@Injectable({ providedIn: 'root' })
export class InvitationLink {
  #document = inject(DOCUMENT);

  to(token: string): string {
    return `${this.#document.location.origin}${ENROLMENT_PATHS.link}#${token}`;
  }
}
