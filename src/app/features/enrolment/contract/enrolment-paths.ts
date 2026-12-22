const SIGN_IN = 'sign-in';
const LINK = 'i';
const RECOVERY = 'recovery';

export const ENROLMENT_PATHS = {
  signInSegment: SIGN_IN,
  linkSegment: LINK,
  recoverySegment: RECOVERY,
  signIn: `/${SIGN_IN}`,
  link: `/${LINK}`,
  recovery: `/${RECOVERY}`,
} as const;
