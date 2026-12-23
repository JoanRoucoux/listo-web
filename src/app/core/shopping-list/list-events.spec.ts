import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { type SessionStatus, SessionStore } from '@core/session/session-store';

import { type FakeStreams, fakeEventSource } from '@shared/testing/fake-events';

import { ListEvents, type StreamSignal } from './list-events';

describe('ListEvents', () => {
  const status = signal<SessionStatus>('ready');
  let streams: FakeStreams;
  let signals: StreamSignal[];
  let visibility: DocumentVisibilityState;

  const show = (next: DocumentVisibilityState): void => {
    visibility = next;
    document.dispatchEvent(new Event('visibilitychange'));
    TestBed.tick();
  };
  const start = (): void => {
    TestBed.inject(ListEvents).signals.subscribe((next) => signals.push(next));
    TestBed.tick();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    status.set('ready');
    visibility = 'visible';
    signals = [];
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    streams = fakeEventSource();
    TestBed.configureTestingModule({ providers: [{ provide: SessionStore, useValue: { status } }] });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('should open the stream past the service worker and say what it hears', () => {
    start();
    const event = { type: 'item-taken', listId: 'l1', revision: 2, author: { id: 'm2', firstName: 'Sam' } };

    streams.last().open();
    streams.last().send(event);

    expect(streams.all.map(({ url }) => url)).toEqual(['/api/list/events?ngsw-bypass=true']);
    expect(signals).toEqual([{ kind: 'opened' }, { kind: 'message', event }]);
  });

  it('should stay closed until the session is ready, and close when it ends', () => {
    status.set('loading');
    start();
    expect(streams.all).toHaveLength(0);

    status.set('ready');
    TestBed.tick();
    status.set('signed-out');
    TestBed.tick();

    expect(streams.all).toHaveLength(1);
    expect(streams.last().readyState).toBe(2);
    vi.advanceTimersByTime(120_000);
    expect(streams.all).toHaveLength(1);
  });

  it('should close while the page is hidden and open again when it is back', () => {
    start();

    show('hidden');
    vi.advanceTimersByTime(120_000);
    expect(streams.all).toHaveLength(1);
    expect(streams.last().readyState).toBe(2);
    show('visible');

    expect(streams.all).toHaveLength(2);
  });

  it('should reopen a stream that says nothing for 60 seconds', () => {
    start();
    streams.last().open();

    vi.advanceTimersByTime(59_999);
    streams.last().ping();
    vi.advanceTimersByTime(59_999);
    streams.last().send({ type: 'store-changed' });
    vi.advanceTimersByTime(59_999);
    expect(streams.all).toHaveLength(1);
    vi.advanceTimersByTime(1);

    expect(streams.all).toHaveLength(2);
    expect(streams.all[0]!.readyState).toBe(2);
  });

  it('should reopen the stream when the network is back, even one that survived', () => {
    start();
    streams.last().open();

    window.dispatchEvent(new Event('online'));
    streams.last().open();

    expect(streams.all).toHaveLength(2);
    expect(streams.all[0]!.readyState).toBe(2);
    expect(signals).toEqual([{ kind: 'opened' }, { kind: 'opened' }]);
  });

  it('should open nothing on a network change while the page is hidden or the session over', () => {
    start();

    show('hidden');
    window.dispatchEvent(new Event('online'));
    status.set('signed-out');
    show('visible');
    window.dispatchEvent(new Event('online'));

    expect(streams.all).toHaveLength(1);
  });

  it('should let the browser reconnect a cut stream', () => {
    start();
    streams.last().open();

    streams.last().fail(0);
    vi.advanceTimersByTime(30_000);

    expect(streams.all).toHaveLength(1);
    expect(signals).toEqual([{ kind: 'opened' }]);
  });

  it('should say that the stream was refused, and reopen later and later', () => {
    start();
    let count = 1;

    for (const delay of [1_000, 2_000, 5_000, 10_000, 30_000, 30_000]) {
      streams.last().fail(2);
      vi.advanceTimersByTime(delay - 1);
      expect(streams.all).toHaveLength(count);
      vi.advanceTimersByTime(1);
      count += 1;
      expect(streams.all).toHaveLength(count);
    }
    expect(signals).toHaveLength(6);
    expect(signals.every(({ kind }) => kind === 'refused')).toBe(true);

    streams.last().open();
    streams.last().fail(2);
    vi.advanceTimersByTime(1_000);
    expect(streams.all).toHaveLength(count + 1);
  });

  it('should not reopen a refused stream once the page is hidden', () => {
    start();
    streams.last().fail(2);

    show('hidden');
    vi.advanceTimersByTime(60_000);

    expect(streams.all).toHaveLength(1);
  });

  it('should do nothing without streams in the browser', () => {
    vi.stubGlobal('EventSource', undefined);

    start();
    vi.advanceTimersByTime(120_000);

    expect(signals).toEqual([]);
  });
});
