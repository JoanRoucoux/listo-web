import { TestBed } from '@angular/core/testing';
import { type Route, Router, type UrlSegment, provideRouter } from '@angular/router';

import { Platform } from '@core/platform/platform';

import { iosBrowserOnly, isInstallOpen, isWelcomeOpen } from './onboarding-access-guard';

describe('onboarding access', () => {
  const match = (ios: boolean): unknown => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: Platform, useValue: { isIosBrowser: () => ios } }],
    });
    return TestBed.runInInjectionContext(() => iosBrowserOnly({} as Route, [] as UrlSegment[], {} as never));
  };

  it('should open the welcome to a member without a household', () => {
    expect(isWelcomeOpen('without-household')).toBe(true);
    expect(isWelcomeOpen('ready')).toBe(false);
  });

  it('should open the installation steps to a ready member', () => {
    expect(isInstallOpen('ready')).toBe(true);
    expect(isInstallOpen('without-household')).toBe(false);
  });

  it('should let an iOS browser tab see the installation steps', () => {
    expect(match(true)).toBe(true);
  });

  it('should send everything else to the list', () => {
    const answer = match(false) as { redirectTo: unknown };

    expect(TestBed.inject(Router).serializeUrl(answer.redirectTo as never)).toBe('/');
  });
});
