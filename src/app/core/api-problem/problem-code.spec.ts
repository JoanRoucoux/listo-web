import { HttpErrorResponse } from '@angular/common/http';

import { problemCode, problemStatus } from './problem-code';

describe('problemCode', () => {
  it('should read the code of a problem', () => {
    const error = new HttpErrorResponse({ status: 422, error: { code: 'last-passkey' } });

    expect(problemCode(error)).toBe('last-passkey');
    expect(problemStatus(error)).toBe(422);
  });

  it.each([
    new HttpErrorResponse({ status: 500 }),
    new HttpErrorResponse({ status: 500, error: 'boom' }),
    new HttpErrorResponse({ status: 500, error: { code: 'unknown-code' } }),
  ])('should read no code from an answer without a known one', (error) => {
    expect(problemCode(error)).toBeUndefined();
  });

  it('should read nothing from what is not an answer', () => {
    expect(problemCode(new Error('boom'))).toBeUndefined();
    expect(problemStatus(new Error('boom'))).toBeUndefined();
  });
});
