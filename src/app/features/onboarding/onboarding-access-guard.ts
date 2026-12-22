import { inject } from '@angular/core';
import { type CanMatchFn, RedirectCommand, Router } from '@angular/router';

import { Platform } from '@core/platform/platform';
import type { SessionStatus } from '@core/session/session-store';

import { LIST_PATHS } from '@features/list/contract/list-paths';

export const isWelcomeOpen = (status: SessionStatus): boolean => status === 'without-household';

export const isInstallOpen = (status: SessionStatus): boolean => status === 'ready';

export const iosBrowserOnly: CanMatchFn = () =>
  inject(Platform).isIosBrowser() || new RedirectCommand(inject(Router).parseUrl(LIST_PATHS.home));
