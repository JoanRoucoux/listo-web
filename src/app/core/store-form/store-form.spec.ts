import { provideHttpClient } from '@angular/common/http';

import { fireEvent, render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';

import { listApi, sessionStub } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import { StoreForm } from './store-form';

describe('StoreForm', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ['accepted', { status: 201, body: { id: 's4', name: 'Monoprix', aisles: ['fresh'] } }],
    ['refused', { status: 422, body: { code: 'store-exists' } }],
  ])('should emit nothing once the page was left during a creation, %s', async (_case, reply) => {
    const api = listApi([]);
    const release = api.hold('POST /api/stores');
    const { fixture } = await render(StoreForm, {
      imports: [getTranslocoTestingModule()],
      providers: [provideHttpClient(), { provide: SessionStore, useValue: sessionStub() }],
    });
    const busy = vi.fn();
    fixture.componentInstance.busy.subscribe(busy);
    await userEvent.type(screen.getByRole('textbox'), 'Monoprix');
    fireEvent.submit(screen.getByRole('textbox').closest('form')!);
    expect(busy).toHaveBeenCalledExactlyOnceWith(true);

    const warn = vi.spyOn(console, 'warn');
    fixture.destroy();
    release(reply);
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(warn).not.toHaveBeenCalled();
  });
});
