import { DOCUMENT } from '@angular/common';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SwUpdate, type UnrecoverableStateEvent, type VersionEvent } from '@angular/service-worker';

import { Subject } from 'rxjs';
import { vi } from 'vitest';

import { Logger } from '@core/logger/logger';
import { PageReload } from '@core/page-reload/page-reload';

import { AppUpdate } from './app-update';
import { UpdateHold } from './update-hold';

describe('AppUpdate', () => {
  let versionUpdates: Subject<VersionEvent>;
  let unrecoverable: Subject<UnrecoverableStateEvent>;
  const checkForUpdate = vi.fn<() => Promise<boolean>>();
  const reload = vi.fn();
  const debug = vi.fn();

  const start = (isEnabled = true): void => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: SwUpdate, useValue: { isEnabled, versionUpdates, unrecoverable, checkForUpdate } },
        { provide: PageReload, useValue: { reload } },
        { provide: Logger, useValue: { debug } },
      ],
    });
    TestBed.inject(AppUpdate).start();
  };

  const changeVisibility = (visibility: DocumentVisibilityState): void => {
    const document = TestBed.inject(DOCUMENT);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    document.dispatchEvent(new Event('visibilitychange'));
  };

  const versionReady = (): void => {
    versionUpdates.next({ type: 'VERSION_READY', currentVersion: { hash: 'a' }, latestVersion: { hash: 'b' } });
  };

  beforeEach(() => {
    versionUpdates = new Subject();
    unrecoverable = new Subject();
    checkForUpdate.mockReset().mockResolvedValue(false);
    reload.mockReset();
    debug.mockReset();
  });

  afterEach(() => {
    Reflect.deleteProperty(TestBed.inject(DOCUMENT), 'visibilityState');
  });

  it('should not reload when a version is ready while the app is visible', () => {
    start();

    versionReady();

    expect(reload).not.toHaveBeenCalled();
  });

  it('should reload on the next return once a version is ready', () => {
    start();
    versionReady();

    changeVisibility('hidden');
    expect(reload).not.toHaveBeenCalled();
    changeVisibility('visible');

    expect(reload).toHaveBeenCalledOnce();
    expect(checkForUpdate).not.toHaveBeenCalled();
  });

  it('should look for an update on return when none is ready', () => {
    start();
    versionUpdates.next({ type: 'VERSION_DETECTED', version: { hash: 'b' } });

    changeVisibility('hidden');
    expect(checkForUpdate).not.toHaveBeenCalled();
    changeVisibility('visible');

    expect(checkForUpdate).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
  });

  it('should reload at once when the worker cannot recover', () => {
    start();

    unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'cache evicted' });

    expect(reload).toHaveBeenCalledOnce();
  });

  it('should swallow a failed update check', async () => {
    const error = new Error('offline');
    checkForUpdate.mockRejectedValue(error);
    start();

    changeVisibility('visible');

    await vi.waitFor(() => expect(debug).toHaveBeenCalledWith('AppUpdate', 'Update check failed', error));
  });

  it('should do nothing when the worker is disabled', () => {
    start(false);

    versionReady();
    unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'cache evicted' });
    changeVisibility('visible');

    expect(checkForUpdate).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('should wait for the next return while something holds the page', () => {
    start();
    const release = TestBed.inject(UpdateHold).acquire();
    versionReady();

    changeVisibility('visible');
    expect(reload).not.toHaveBeenCalled();
    release();
    expect(reload).not.toHaveBeenCalled();
    changeVisibility('visible');

    expect(reload).toHaveBeenCalledOnce();
  });

  it('should put off the reload of a broken worker while something holds the page', () => {
    start();
    const release = TestBed.inject(UpdateHold).acquire();

    unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'cache evicted' });
    expect(reload).not.toHaveBeenCalled();
    release();
    changeVisibility('visible');

    expect(reload).toHaveBeenCalledOnce();
  });
});
