import { isLinkOpen, isRecoveryOpen, isSignInOpen } from './enrolment-access-guard';

describe('enrolment access', () => {
  const by = (kind: 'founder' | 'invitation' | 'recovery'): { kind: typeof kind; passkeyCreated: boolean } => ({
    kind,
    passkeyCreated: false,
  });

  it('should open the sign-in screen to a signed-out session only', () => {
    expect(isSignInOpen('signed-out')).toBe(true);
    expect(isSignInOpen('enrolling', by('founder'))).toBe(false);
    expect(isSignInOpen('ready')).toBe(false);
  });

  it('should open a link to a signed-out session or to an enrolment by link', () => {
    expect(isLinkOpen('signed-out')).toBe(true);
    expect(isLinkOpen('enrolling', by('founder'))).toBe(true);
    expect(isLinkOpen('enrolling', by('invitation'))).toBe(true);
    expect(isLinkOpen('enrolling', by('recovery'))).toBe(false);
    expect(isLinkOpen('unreachable')).toBe(true);
    expect(isLinkOpen('ready')).toBe(false);
  });

  it('should open the recovery to a signed-out session or to a recovery', () => {
    expect(isRecoveryOpen('signed-out')).toBe(true);
    expect(isRecoveryOpen('enrolling', by('recovery'))).toBe(true);
    expect(isRecoveryOpen('enrolling', by('invitation'))).toBe(false);
    expect(isRecoveryOpen('unreachable')).toBe(false);
  });
});
