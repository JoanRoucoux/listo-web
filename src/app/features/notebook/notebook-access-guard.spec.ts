import { isNotebookOpen } from './notebook-access-guard';

describe('isNotebookOpen', () => {
  it('should open to a member only', () => {
    expect(isNotebookOpen('ready')).toBe(true);
    expect(isNotebookOpen('signed-out')).toBe(false);
  });
});
