import { TestBed } from '@angular/core/testing';

import { InvitationLink } from './invitation-link';

describe('InvitationLink', () => {
  it('should carry the token in the fragment only', () => {
    const link = TestBed.inject(InvitationLink).to('a-token_1');

    expect(link).toBe(`${location.origin}/i#a-token_1`);
  });
});
