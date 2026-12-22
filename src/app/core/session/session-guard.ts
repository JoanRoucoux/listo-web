import { inject } from '@angular/core';
import { type CanMatchFn, RedirectCommand, Router } from '@angular/router';

import type { SessionEnrolment } from '@core/api-client/listoAPI.schemas';

import { homeOf } from './session-home';
import { type SessionStatus, SessionStore } from './session-store';

export const sessionGuard =
  (isOpen: (status: SessionStatus, enrolment?: SessionEnrolment) => boolean): CanMatchFn =>
  async () => {
    const sessionStore = inject(SessionStore);
    const router = inject(Router);
    const status = await sessionStore.settled();
    const enrolment = sessionStore.enrolment();

    return isOpen(status, enrolment) || new RedirectCommand(router.parseUrl(homeOf(status, enrolment?.kind)));
  };
