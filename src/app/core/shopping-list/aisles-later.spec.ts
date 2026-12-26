import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { AISLES_LATER_KEY, AislesLater } from './aisles-later';

const start = (): AislesLater => TestBed.inject(AislesLater);

describe('AislesLater', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('should know nothing on a device that never put the aisles off', () => {
    expect(start().store()).toBeNull();
  });

  it('should read the store put off on this device', () => {
    localStorage.setItem(AISLES_LATER_KEY, 's1');

    expect(start().store()).toBe('s1');
  });

  it('should keep the store put off, then forget it', () => {
    const later = start();

    later.skip('s2');
    expect(later.store()).toBe('s2');
    expect(localStorage.getItem('listo.aisles-later')).toBe('s2');

    later.forget();
    expect(later.store()).toBeNull();
    expect(localStorage.getItem('listo.aisles-later')).toBeNull();
  });

  it('should work from memory when the storage refuses', () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('blocked');
      });
    }
    const later = start();

    expect(later.store()).toBeNull();
    later.skip('s3');
    expect(later.store()).toBe('s3');
    later.forget();
    expect(later.store()).toBeNull();
  });
});
