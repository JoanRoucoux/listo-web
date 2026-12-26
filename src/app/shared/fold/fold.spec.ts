import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { render, screen } from '@testing-library/angular';
import { vi } from 'vitest';

import { Fold } from './fold';

@Component({
  imports: [Fold],
  template: `
    <div appFold="[data-panel]" [appFoldOpens]="opens()" [appFoldWaits]="waits()">
      <ul style="row-gap: 16px">
        @for (name of names(); track name) {
          <li data-panel [attr.data-at-once]="name === atOnce() ? '' : undefined">{{ name }}</li>
        }
      </ul>
    </div>
  `,
})
class Host {
  readonly names = signal(['Lait', 'Pain', 'Beurre']);
  readonly opens = signal(false);
  readonly waits = signal(false);
  readonly atOnce = signal('');
}

type Played = {
  text: string;
  frames: Keyframe[];
  finish: () => void;
  cancel: ReturnType<typeof vi.fn>;
  state: string;
  animation: { currentTime: number };
};

describe('Fold', () => {
  const { matchMedia } = window;
  let played: Played[];

  beforeEach(() => {
    played = [];
    window.matchMedia = vi.fn().mockReturnValue({ matches: false });
    Element.prototype.animate = function (this: Element, frames) {
      const cancel = vi.fn();
      const animation = { cancel, currentTime: 0 } as unknown as Animation;
      const finished = new Promise<void>((finish) =>
        played.push({
          text: this.textContent!,
          frames: frames as Keyframe[],
          finish,
          cancel,
          state: 'running',
          animation: animation as unknown as { currentTime: number },
        }),
      );
      const one = played.at(-1)!;
      return Object.assign(animation, {
        finished,
        pause: () => void (one.state = 'paused'),
        play: () => void (one.state = 'running'),
      });
    };
  });

  afterEach(() => {
    window.matchMedia = matchMedia;
    Reflect.deleteProperty(Element.prototype, 'animate');
  });

  const start = async (names: string[], opens = false): Promise<void> => {
    const { fixture } = await render(Host);
    fixture.componentInstance.opens.set(opens);
    await fixture.whenStable();
    fixture.componentInstance.names.set(names);
    await fixture.whenStable();
  };

  const texts = (): string[] => [...document.querySelectorAll('li')].map((item) => item.textContent!);

  it('should fold the removed element where it stood, out of reach, then drop it', async () => {
    await start(['Lait', 'Beurre']);

    expect(texts()).toEqual(['Lait', 'Pain', 'Beurre']);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(played.map(({ text }) => text)).toEqual(['Pain']);
    expect(played[0]!.frames[1]).toMatchObject({ height: '0px', marginBottom: '-16px', opacity: 0 });

    played[0]!.finish();
    await vi.waitFor(() => expect(texts()).toEqual(['Lait', 'Beurre']));
  });

  it('should fold the last element too', async () => {
    await start(['Lait', 'Pain']);

    expect(texts()).toEqual(['Lait', 'Pain', 'Beurre']);
  });

  it.each([
    ['several removals', ['Lait']],
    ['one replaced by another', ['Lait', 'Pain', 'Riz']],
    ['a new order', ['Beurre', 'Lait', 'Pain']],
    ['another list', ['Riz', 'Thon', 'Sel']],
    ['an addition', ['Lait', 'Pain', 'Beurre', 'Riz']],
  ])('should play nothing for %s', async (_, names) => {
    await start(names);

    expect(played).toEqual([]);
    expect(texts()).toEqual(names);
  });

  it('should open an added element when asked, then give it its own height back', async () => {
    await start(['Lait', 'Pain', 'Beurre', 'Riz'], true);

    expect(played.map(({ text }) => text)).toEqual(['Riz']);
    expect(played[0]!.frames[0]).toMatchObject({ height: '0px', opacity: 0 });
    played[0]!.finish();
    await vi.waitFor(() => expect(played[0]!.cancel).toHaveBeenCalled());
  });

  it('should fold one panel while the other opens', async () => {
    await start(['Lait', 'Pain', 'Riz'], true);

    expect(played.map(({ text }) => text)).toEqual(['Beurre', 'Riz']);
  });

  it('should fold a second element while the first one still folds', async () => {
    const { fixture } = await render(Host);
    for (const names of [['Lait', 'Beurre'], ['Beurre']]) {
      fixture.componentInstance.names.set(names);
      await fixture.whenStable();
    }

    expect(texts()).toEqual(['Lait', 'Pain', 'Beurre']);
    expect(played.map(({ text }) => text)).toEqual(['Pain', 'Lait']);
    played.forEach(({ finish }) => finish());
    await vi.waitFor(() => expect(texts()).toEqual(['Beurre']));
  });

  it('should play nothing for an element whose container left with it', async () => {
    await render(Host);
    const list = document.querySelector('ul')!;

    list.children[1]!.remove();
    list.remove();
    await Promise.resolve();

    expect(played).toEqual([]);
  });

  describe('while it waits', () => {
    const states = (): string[] => played.map((one) => one.state);
    const point = (type: string): void => {
      document.dispatchEvent(new Event(type));
      TestBed.tick();
    };
    const wait = (time: number): void => {
      vi.advanceTimersByTime(time);
      TestBed.tick();
    };
    const tap = (): void => {
      point('pointerdown');
      point('pointerup');
    };

    beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
    afterEach(() => vi.useRealTimers());

    const open = async (): Promise<(...names: string[]) => Promise<void>> => {
      const { fixture } = await render(Host);
      fixture.componentInstance.waits.set(true);
      return async (...names) => {
        fixture.componentInstance.names.set(names);
        fixture.detectChanges();
        await Promise.resolve();
      };
    };

    it('should keep the rows still until nothing is touched for a moment, then fold them together', async () => {
      const keep = await open();
      tap();
      await keep('Lait', 'Beurre');
      wait(1900);
      tap();
      await keep('Beurre');

      wait(1999);
      expect(states()).toEqual(['paused', 'paused']);
      wait(1);
      expect(states()).toEqual(['running', 'running']);
    });

    it('should fold at once when nothing was touched', async () => {
      const keep = await open();
      await keep('Lait', 'Beurre');

      expect(states()).toEqual(['running']);
    });

    it.each(['pointerup', 'pointercancel'])('should stop under a finger and go on after %s', async (type) => {
      const keep = await open();
      await keep('Lait', 'Beurre');
      played[0]!.animation.currentTime = 80;

      point('pointerdown');
      wait(5000);
      expect(states()).toEqual(['paused']);
      point(type);
      expect(states()).toEqual(['running']);
    });

    it('should fold at once, under a finger, what was removed on purpose', async () => {
      const { fixture } = await render(Host);
      fixture.componentInstance.waits.set(true);
      fixture.componentInstance.atOnce.set('Pain');
      fixture.detectChanges();
      tap();

      fixture.componentInstance.names.set(['Lait', 'Beurre']);
      fixture.detectChanges();
      await Promise.resolve();

      expect(states()).toEqual(['running']);
    });

    it('should let go of what has folded', async () => {
      const keep = await open();
      await keep('Lait', 'Beurre');
      played[0]!.finish();
      await vi.waitFor(() => expect(texts()).toEqual(['Lait', 'Beurre']));

      point('pointerdown');
      expect(states()).toEqual(['running']);
    });
  });

  it.each([[['Lait', 'Beurre']], [['Lait', 'Pain', 'Beurre', 'Riz']]])(
    'should play nothing under reduced motion (%s)',
    async (names) => {
      window.matchMedia = vi.fn().mockReturnValue({ matches: true });

      await start(names, true);

      expect(played).toEqual([]);
      expect(texts()).toEqual(names);
    },
  );
});
