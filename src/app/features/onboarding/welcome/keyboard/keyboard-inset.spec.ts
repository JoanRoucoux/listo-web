import { TestBed } from '@angular/core/testing';

import { KeyboardInset } from './keyboard-inset';

describe('KeyboardInset', () => {
  afterEach(() => vi.unstubAllGlobals());

  const viewport = (height: number, offsetTop = 0): EventTarget & { height: number; offsetTop: number } =>
    Object.assign(new EventTarget(), { height, offsetTop });

  it('should measure what the keyboard covers, as the viewport changes', () => {
    const visual = viewport(800);
    vi.stubGlobal('visualViewport', visual);
    vi.stubGlobal('innerHeight', 800);
    TestBed.configureTestingModule({ providers: [KeyboardInset] });
    const inset = TestBed.inject(KeyboardInset).height;

    expect(inset()).toBe(0);
    visual.height = 500;
    visual.dispatchEvent(new Event('resize'));
    expect(inset()).toBe(300);
    visual.offsetTop = 40;
    visual.dispatchEvent(new Event('scroll'));
    expect(inset()).toBe(260);
    visual.height = 900;
    visual.dispatchEvent(new Event('resize'));
    expect(inset()).toBe(0);
  });

  it('should measure nothing where the browser cannot tell', () => {
    vi.stubGlobal('visualViewport', undefined);

    TestBed.configureTestingModule({ providers: [KeyboardInset] });

    expect(TestBed.inject(KeyboardInset).height()).toBe(0);
  });
});
