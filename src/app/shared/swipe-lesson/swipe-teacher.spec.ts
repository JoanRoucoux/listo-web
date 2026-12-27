import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { UiSwipeRow } from '@joanroucoux/listo-ui/swipe-row';
import { render } from '@testing-library/angular';
import { vi } from 'vitest';

import { SwipeLesson } from './swipe-lesson';
import { SwipeTeacher } from './swipe-teacher';

@Component({
  selector: 'app-taught',
  imports: [SwipeTeacher, UiSwipeRow],
  template: '<ui-swipe-row name="Lait" [actions]="[]" [appSwipeTeacher]="teaches()">Lait</ui-swipe-row>',
})
class Taught {
  readonly teaches = input(true);
}

describe('SwipeTeacher', () => {
  let peek: ReturnType<typeof vi.spyOn>;
  let opened: () => void;

  const open = async (teaches = signal(true)): Promise<() => void> => {
    const view = await render(Taught, { inputs: { teaches: teaches() } });
    TestBed.tick();
    opened = () => view.fixture.debugElement.query(By.directive(UiSwipeRow)).componentInstance.open.set(true);
    return () => view.fixture.destroy();
  };

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    peek = vi.spyOn(UiSwipeRow.prototype, 'peek').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('should show the row peeking once it has settled', async () => {
    await open();

    await vi.advanceTimersByTimeAsync(699);
    expect(peek).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(peek).toHaveBeenCalledOnce();
  });

  it('should stay still when it has nothing to teach', async () => {
    await open(signal(false));

    await vi.advanceTimersByTimeAsync(700);

    expect(peek).not.toHaveBeenCalled();
  });

  it('should stay still once left before the row settled', async () => {
    const leave = await open();

    leave();
    await vi.advanceTimersByTimeAsync(700);

    expect(peek).not.toHaveBeenCalled();
  });

  it('should learn from a row that opens', async () => {
    await open();
    const lesson = TestBed.inject(SwipeLesson);

    opened();

    expect(lesson.learnt()).toBe(true);
  });
});
