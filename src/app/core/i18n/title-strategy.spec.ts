import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot } from '@angular/router';

import { vi } from 'vitest';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import { AppTitleStrategy } from './title-strategy';

describe('AppTitleStrategy', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [getTranslocoTestingModule({ langs: { fr: { 'pageTitle.sample': 'Exemple' } } })],
      providers: [provideZonelessChangeDetection()],
    });
  });

  const mockSnapshotWithTitle = (strategy: AppTitleStrategy, title: string | undefined): RouterStateSnapshot => {
    vi.spyOn(strategy, 'buildTitle').mockReturnValue(title);
    return {} as RouterStateSnapshot;
  };

  it('should translate the route title and append the app name', () => {
    const strategy = TestBed.inject(AppTitleStrategy);
    const titleService = TestBed.inject(Title);

    strategy.updateTitle(mockSnapshotWithTitle(strategy, 'pageTitle.sample'));

    expect(titleService.getTitle()).toBe('Exemple | Listo');
  });

  it('should fall back to the app name when the route has no title', () => {
    const strategy = TestBed.inject(AppTitleStrategy);
    const titleService = TestBed.inject(Title);

    strategy.updateTitle(mockSnapshotWithTitle(strategy, undefined));

    expect(titleService.getTitle()).toBe('Listo');
  });

  it('should expose the page title for the route announcer', () => {
    const strategy = TestBed.inject(AppTitleStrategy);

    strategy.updateTitle(mockSnapshotWithTitle(strategy, 'pageTitle.sample'));
    expect(strategy.pageTitle()).toBe('Exemple');

    strategy.updateTitle(mockSnapshotWithTitle(strategy, undefined));
    expect(strategy.pageTitle()).toBe('');
  });
});
