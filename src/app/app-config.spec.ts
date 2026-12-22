import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TitleStrategy } from '@angular/router';

import { AppTitleStrategy } from '@core/i18n/title-strategy';

import { appConfig } from './app-config';

describe('appConfig', () => {
  it('should give the router the title strategy that the announcer reads', () => {
    TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });

    expect(TestBed.inject(TitleStrategy)).toBe(TestBed.inject(AppTitleStrategy));
  });
});
