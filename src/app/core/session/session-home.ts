import type { EnrolmentKind } from '@core/api-client/listoAPI.schemas';

import { ENROLMENT_PATHS } from '@features/enrolment/contract/enrolment-paths';
import { LIST_PATHS } from '@features/list/contract/list-paths';
import { ONBOARDING_PATHS } from '@features/onboarding/contract/onboarding-paths';

import type { SessionStatus } from './session-store';

export const homeOf = (status: SessionStatus, enrolmentKind?: EnrolmentKind): string => {
  switch (status) {
    case 'signed-out':
      return ENROLMENT_PATHS.signIn;
    case 'enrolling':
      return enrolmentKind === 'recovery' ? ENROLMENT_PATHS.recovery : ENROLMENT_PATHS.link;
    case 'without-household':
      return ONBOARDING_PATHS.welcome;
    default:
      return LIST_PATHS.home;
  }
};
