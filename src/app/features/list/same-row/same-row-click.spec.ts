import { Component } from '@angular/core';

import { fireEvent, render, screen } from '@testing-library/angular';
import { vi } from 'vitest';

import { SameRowClick } from './same-row-click';

@Component({
  selector: 'app-host',
  imports: [SameRowClick],
  template: `
    <ul appSameRowClick>
      <li data-row="milk"><button type="button" (click)="clicked('milk')">Lait</button></li>
      <li data-row="bread"><button type="button" (click)="clicked('bread')">Pain</button></li>
      <li data-row="eggs"><button aria-pressed="false" type="button" (click)="clicked('eggs')">Œufs</button></li>
      <li data-row="rice"><button aria-pressed="false" type="button" (click)="clicked('rice')">Riz</button></li>
    </ul>
  `,
})
class Host {
  clicked: (row: string) => void = () => undefined;
}

describe('SameRowClick', () => {
  const clicked = vi.fn<(row: string) => void>();

  const button = (name: string): HTMLElement => screen.getByRole('button', { name });
  const down = (): boolean => fireEvent.pointerDown(button('Lait'));
  const up = (): boolean => fireEvent.pointerUp(button('Lait'));
  const click = (name = 'Pain'): boolean => fireEvent.click(button(name), { detail: 1 });

  beforeEach(async () => {
    clicked.mockReset();
    vi.useFakeTimers();
    await render(Host, { componentProperties: { clicked } });
  });

  afterEach(() => vi.useRealTimers());

  it('should drop a click that lands on another row than its press', () => {
    down();
    up();
    vi.advanceTimersByTime(699);
    click();

    expect(clicked).not.toHaveBeenCalled();
  });

  it('should let a click through on the row of its press', () => {
    down();
    up();
    click('Lait');

    expect(clicked).toHaveBeenCalledWith('milk');
  });

  it('should forget a press the browser cancelled', () => {
    down();
    fireEvent.pointerCancel(button('Lait'));
    click();

    expect(clicked).toHaveBeenCalledWith('bread');
  });

  it('should forget a press released 700 ms ago', () => {
    down();
    up();
    vi.advanceTimersByTime(700);
    click();

    expect(clicked).toHaveBeenCalledWith('bread');
  });

  it('should keep a long press, and the next one made before the delay ran out', () => {
    down();
    up();
    vi.advanceTimersByTime(600);
    down();
    vi.advanceTimersByTime(5_000);
    click();

    expect(clicked).not.toHaveBeenCalled();
  });

  const tap = (name: string, clientY = 0, detail = 1): boolean => fireEvent.click(button(name), { detail, clientY });

  it('should take once on a double tap of a round', () => {
    tap('Œufs');
    vi.advanceTimersByTime(499);
    tap('Œufs');

    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('should not take the round that slid under the finger', () => {
    tap('Œufs', 100);
    tap('Riz', 123);

    expect(clicked.mock.calls).toEqual([['eggs']]);
  });

  it('should take another round tapped elsewhere at once, and the same one later', () => {
    tap('Œufs', 100);
    tap('Riz', 160);
    vi.advanceTimersByTime(500);
    tap('Riz', 160);

    expect(clicked.mock.calls).toEqual([['eggs'], ['rice'], ['rice']]);
  });

  it('should count neither the keyboard nor a button that is no round', () => {
    tap('Œufs', 0, 0);
    tap('Œufs', 0, 0);
    tap('Lait');
    tap('Lait');

    expect(clicked).toHaveBeenCalledTimes(4);
  });
});
