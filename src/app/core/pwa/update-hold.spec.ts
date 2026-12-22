import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { UpdateHold } from './update-hold';
import { UpdateHoldDirective } from './update-hold-directive';

@Component({ imports: [UpdateHoldDirective], template: '<p appUpdateHold></p>' })
class Held {}

describe('UpdateHold', () => {
  const hold = (): UpdateHold => TestBed.inject(UpdateHold);

  it('should hold until every holder has released, once each', () => {
    const first = hold().acquire();
    const second = hold().acquire();

    first();
    first();
    expect(hold().held()).toBe(true);
    second();

    expect(hold().held()).toBe(false);
  });

  it('should hold during a write, even one that fails', async () => {
    const write = hold().during(() => {
      expect(hold().held()).toBe(true);
      return Promise.reject(new Error('refused'));
    });

    await expect(write).rejects.toThrow('refused');
    expect(hold().held()).toBe(false);
  });

  it('should hold as long as the element lives', () => {
    const fixture = TestBed.createComponent(Held);
    fixture.detectChanges();
    expect(hold().held()).toBe(true);

    fixture.destroy();

    expect(hold().held()).toBe(false);
  });
});
