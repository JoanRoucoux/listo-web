import { provideZonelessChangeDetection } from '@angular/core';

import { render } from '@testing-library/angular';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import { WelcomeBar } from './welcome-bar';

describe('WelcomeBar', () => {
  it('should sit above the keyboard', async () => {
    const { fixture } = await render(WelcomeBar, {
      imports: [getTranslocoTestingModule()],
      providers: [provideZonelessChangeDetection()],
      inputs: { step: 'household', countKey: 'onboarding.oneAisle', keyboard: 300 },
    });

    expect((fixture.nativeElement as HTMLElement).style.bottom).toBe('calc(300px - var(--safe-bottom))');
  });
});
