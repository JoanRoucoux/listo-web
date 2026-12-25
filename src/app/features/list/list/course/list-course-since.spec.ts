import { TestBed } from '@angular/core/testing';

import { provideTranslocoScope } from '@jsverse/transloco';
import { type RenderResult, render, screen } from '@testing-library/angular';
import { vi } from 'vitest';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../../public/i18n/list/fr.json';
import { ListCourseSince } from './list-course-since';

const show = (inputs: { startedAt: string; shopper?: string }): Promise<RenderResult<ListCourseSince>> =>
  render(ListCourseSince, {
    inputs,
    imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french } })],
    providers: [provideTranslocoScope('list')],
  });

describe('ListCourseSince', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-22T10:00:00Z') }));

  afterEach(() => vi.useRealTimers());

  it.each([
    ['2026-12-22T09:59:50Z', 'En course depuis 1 min'],
    ['2026-12-22T09:48:00Z', 'En course depuis 12 min'],
    ['2026-12-22T09:00:00Z', 'En course depuis 1 h'],
    ['2026-12-22T07:55:00Z', 'En course depuis 2 h 05'],
  ])('should tell how long it has been since %s', async (startedAt, text) => {
    await show({ startedAt });

    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('should name the other person who shops', async () => {
    await show({ startedAt: '2026-12-22T09:48:00Z', shopper: 'Sam' });

    expect(screen.getByText('Sam est en course depuis 12 min')).toBeInTheDocument();
  });

  it('should move on with time and stop when it leaves', async () => {
    const stop = vi.spyOn(globalThis, 'clearInterval');
    const { fixture } = await show({ startedAt: '2026-12-22T09:48:00Z' });

    vi.advanceTimersByTime(60_000);
    TestBed.tick();

    expect(screen.getByText('En course depuis 13 min')).toBeInTheDocument();
    fixture.destroy();
    expect(stop).toHaveBeenCalled();
  });
});
