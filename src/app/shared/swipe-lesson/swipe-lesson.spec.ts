import { TestBed } from '@angular/core/testing';

import { SwipeLesson } from './swipe-lesson';

describe('SwipeLesson', () => {
  const launch = (): SwipeLesson => {
    TestBed.resetTestingModule();
    return TestBed.inject(SwipeLesson);
  };

  beforeEach(() => localStorage.clear());

  it('should be given once per launch, three times in all', () => {
    const first = launch();

    expect([first.take(), first.take()]).toEqual([true, false]);
    expect([launch().take(), launch().take(), launch().take()]).toEqual([true, true, false]);
  });

  it('should stop once a row was opened', () => {
    launch().learn();

    expect(launch().take()).toBe(false);
  });
});
