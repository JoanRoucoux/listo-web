import { effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';

import { homeOf } from './session-home';
import { SessionStore } from './session-store';

export const followSession = (): void => {
  const sessionStore = inject(SessionStore);
  const router = inject(Router);

  effect(() => {
    const status = sessionStore.status();

    if (status !== 'loading' && status !== 'ready' && status !== 'unreachable') {
      untracked(() => void router.navigateByUrl(homeOf(status, sessionStore.enrolment()?.kind)));
    }
  });
};
