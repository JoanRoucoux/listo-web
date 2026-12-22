import type { SessionEnrolment } from '@core/api-client/listoAPI.schemas';
import type { SessionStatus } from '@core/session/session-store';

export const isSignInOpen = (status: SessionStatus, enrolment?: SessionEnrolment): boolean =>
  status === 'signed-out' && !enrolment;

export const isLinkOpen = (status: SessionStatus, enrolment?: SessionEnrolment): boolean =>
  status === 'signed-out' || status === 'unreachable' || (status === 'enrolling' && enrolment?.kind !== 'recovery');

export const isRecoveryOpen = (status: SessionStatus, enrolment?: SessionEnrolment): boolean =>
  status === 'signed-out' || (status === 'enrolling' && enrolment?.kind === 'recovery');
