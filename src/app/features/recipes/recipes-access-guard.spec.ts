import { TestBed } from '@angular/core/testing';

import type { SessionStatus } from '@core/session/session-store';

import { canLeaveEditor } from './leave-editor-guard';
import { isRecipesOpen } from './recipes-access-guard';

describe('recipes guards', () => {
  it.each<[SessionStatus, boolean]>([
    ['ready', true],
    ['unreachable', false],
    ['signed-out', false],
    ['enrolling', false],
  ])('should open the recipes to a %s session: %s', (status, open) => {
    expect(isRecipesOpen(status)).toBe(open);
  });

  it('should let the screen decide whether it can be left', () => {
    const answer = TestBed.runInInjectionContext(() => canLeaveEditor({ canLeave: () => false }, null!, null!, null!));

    expect(answer).toBe(false);
  });
});
