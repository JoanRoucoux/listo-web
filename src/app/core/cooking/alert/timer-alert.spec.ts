import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { type SessionStatus, SessionStore } from '@core/session/session-store';

import { sessionStub } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';
import { ExpiringToast } from '@shared/toast/expiring-toast';

import french from '../../../../../public/i18n/fr.json';
import { KitchenBell } from '../kitchen-bell';
import { KitchenTimers, type TimerRequest } from '../kitchen-timers';
import { TimerAlert } from './timer-alert';

const RICE: TimerRequest = {
  recipeId: 'curry',
  recipeName: 'Curry {{name}}',
  servings: 6,
  text: 'Cuire 10 minutes.',
  number: 2,
  slot: 0,
};

type Shown = { undo?: string; button?: string };

@Component({
  imports: [ExpiringToast, TimerAlert],
  template: `
    <div id="main-content">
      <h1 tabindex="-1">Cuisine</h1>
      @if (button()) {
        <button type="button" [attr.data-timer-id]="button()">Minuteur</button>
      }
    </div>
    @if (undo()) {
      <div [appExpiringToast]="undo()"></div>
    }
    <app-timer-alert />
  `,
})
class Page {
  readonly undo = signal<string | undefined>(undefined);
  readonly button = signal<string | undefined>(undefined);
}

describe('TimerAlert', () => {
  const open = async (): Promise<KitchenTimers> => {
    await render(TimerAlert, {
      imports: [getTranslocoTestingModule({ langs: { fr: french } })],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: SessionStore, useValue: sessionStub(signal<SessionStatus>('ready')) },
        { provide: KitchenBell, useValue: { arm: vi.fn(), ring: vi.fn(), resume: vi.fn() } },
      ],
    });
    return TestBed.inject(KitchenTimers);
  };

  const later = async (ms: number): Promise<void> => {
    await vi.advanceTimersByTimeAsync(ms);
    TestBed.tick();
  };
  const user = (): ReturnType<typeof userEvent.setup> => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const goTo = async (url: string): Promise<void> => {
    await TestBed.inject(Router).navigateByUrl(url);
    TestBed.tick();
  };
  const title = /Minuteur terminé\s: Curry \{\{name\}\}, étape 2/;

  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it('names the recipe whose timer ended, wherever the member is, and leads back to it', async () => {
    const timers = await open();
    timers.start(RICE, 1);
    expect(screen.queryByText(/Minuteur/)).not.toBeInTheDocument();

    await later(1_000);
    expect(screen.getByRole('status')).toHaveTextContent(title);
    await later(60_000);
    await user().click(screen.getByRole('button', { name: 'Voir' }));

    const seen = `/recipes/curry/cook?servings=6&timer=${timers.all()[0]!.id}`;
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe(seen));
    TestBed.tick();
    expect(screen.queryByText(/Minuteur terminé/)).not.toBeInTheDocument();
    expect(timers.all()).toHaveLength(1);

    await goTo('/');
    await user().click(screen.getByRole('button', { name: 'Fermer' }));

    expect(timers.all()).toEqual([]);
    expect(screen.queryByText(/Minuteur terminé/)).not.toBeInTheDocument();
  });

  it('offers to take back a timer stopped, for a while', async () => {
    const timers = await open();
    timers.start(RICE, 600);
    timers.stop(timers.all()[0]!.id);
    TestBed.tick();

    expect(screen.getByRole('status')).toHaveTextContent('Minuteur arrêté');
    await user().click(screen.getByRole('button', { name: 'Annuler' }));
    expect(timers.all()).toHaveLength(1);

    timers.stop(timers.all()[0]!.id);
    TestBed.tick();
    (document.activeElement as HTMLElement).blur();
    await later(21_000);

    expect(screen.queryByText('Minuteur arrêté')).not.toBeInTheDocument();
    expect(timers.stopped()).toBeUndefined();
  });

  it('closes the offer on request', async () => {
    const timers = await open();
    timers.start(RICE, 600);
    timers.stop(timers.all()[0]!.id);
    TestBed.tick();

    await user().click(screen.getByRole('button', { name: 'Fermer' }));

    expect(timers.stopped()).toBeUndefined();
  });

  const openWithPage = async (): Promise<{ timers: KitchenTimers; show: (shown: Shown) => Promise<void> }> => {
    const view = await render(Page, {
      imports: [getTranslocoTestingModule({ langs: { fr: french } })],
      providers: [
        provideRouter([]),
        { provide: SessionStore, useValue: sessionStub(signal<SessionStatus>('ready')) },
        { provide: KitchenBell, useValue: { arm: vi.fn(), ring: vi.fn(), resume: vi.fn() } },
      ],
    });
    const show = async ({ undo, button }: Shown): Promise<void> => {
      view.fixture.componentInstance.undo.set(undo);
      view.fixture.componentInstance.button.set(button);
      await view.fixture.whenStable();
    };
    return { timers: TestBed.inject(KitchenTimers), show };
  };

  it('never covers an undo of the page, and shows the timer once it is gone', async () => {
    const { timers, show } = await openWithPage();
    timers.start(RICE, 1);
    await later(1_000);
    expect(screen.getByText(title)).toBeInTheDocument();

    await show({ undo: 'removal' });
    expect(screen.queryByText(title)).not.toBeInTheDocument();
    timers.start({ ...RICE, slot: 1 }, 600);
    timers.stop(timers.all().at(-1)!.id);
    TestBed.tick();
    expect(screen.queryByText('Minuteur arrêté')).not.toBeInTheDocument();

    await show({ undo: undefined });
    expect(screen.getByText('Minuteur arrêté')).toBeInTheDocument();
    expect(screen.queryByText(title)).not.toBeInTheDocument();
    await user().click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.getByText(title)).toBeInTheDocument();
  });

  it.each([
    ['the button of the timer', true, 'Minuteur'],
    ['the heading of the screen', false, 'Cuisine'],
  ])('keeps the focus after « Annuler », on %s', async (_case, button, focused) => {
    const { timers, show } = await openWithPage();
    timers.start(RICE, 600);
    const { id } = timers.all()[0]!;
    await show({ button: button ? id : undefined });
    timers.stop(id);
    TestBed.tick();

    await user().click(screen.getByRole('button', { name: 'Annuler' }));

    const target = screen.getByRole(button ? 'button' : 'heading', { name: focused });
    await vi.waitFor(() => expect(target).toHaveFocus());
  });

  it('leaves the focus where the member put it', async () => {
    const { timers, show } = await openWithPage();
    timers.start(RICE, 600);
    await show({ button: 'other' });
    timers.stop(timers.all()[0]!.id);
    TestBed.tick();
    const elsewhere = screen.getByRole('button', { name: 'Minuteur' });

    screen.getByRole('button', { name: 'Annuler' }).click();
    elsewhere.focus();
    TestBed.tick();

    expect(elsewhere).toHaveFocus();
    expect(timers.all()).toHaveLength(1);
  });

  it('leads back to the cooking of the meal it was started for', async () => {
    const timers = await open();
    timers.start({ ...RICE, mealId: 'm1' }, 1);
    await later(1_000);

    await user().click(screen.getByRole('button', { name: 'Voir' }));

    const seen = `/recipes/curry/cook?servings=6&timer=${timers.all()[0]!.id}&meal=m1`;
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe(seen));
  });
});
