import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { KitchenBell } from './kitchen-bell';

type FakeAudio = { started: number[]; resume: () => void; close: () => void; made: () => void };

const fakeAudio = (): FakeAudio => {
  const started: number[] = [];
  const resume = vi.fn(() => Promise.resolve());
  const close = vi.fn(() => Promise.resolve());
  const made = vi.fn();
  class Context {
    currentTime = 0;
    destination = {};
    resume = resume;
    close = close;
    constructor() {
      made();
    }
    createOscillator(): object {
      return {
        frequency: {},
        connect: () => undefined,
        start: (at: number) => started.push(at),
        stop: () => undefined,
      };
    }
    createGain(): object {
      return { gain: {}, connect: () => undefined };
    }
  }
  vi.stubGlobal('AudioContext', Context);
  return { started, resume, close, made };
};

describe('KitchenBell', () => {
  const bell = (): KitchenBell => {
    return TestBed.inject(KitchenBell);
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'vibrate');
  });

  it('rings and vibrates, with the sound allowed by the tap that armed it', () => {
    const audio = fakeAudio();
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrate });
    const kitchen = bell();

    kitchen.arm();
    kitchen.arm();
    kitchen.ring();

    expect(audio.made).toHaveBeenCalledOnce();
    expect(audio.resume).toHaveBeenCalledTimes(3);
    expect(audio.started).toEqual([0, 0.4, 0.8]);
    expect(vibrate).toHaveBeenCalledWith([300, 100, 300, 100, 300]);
    TestBed.resetTestingModule();
    expect(audio.close).toHaveBeenCalled();
  });

  it('stays silent where neither is offered', () => {
    vi.stubGlobal('AudioContext', undefined);
    const kitchen = bell();

    expect(() => {
      kitchen.arm();
      kitchen.ring();
      TestBed.resetTestingModule();
    }).not.toThrow();
  });

  it('wakes the sound again when an interruption cut it, before ringing and on request', () => {
    const audio = fakeAudio();
    const kitchen = bell();
    kitchen.resume();
    expect(audio.resume).not.toHaveBeenCalled();

    kitchen.arm();
    kitchen.resume();
    kitchen.ring();

    expect(audio.resume).toHaveBeenCalledTimes(3);
  });
});
