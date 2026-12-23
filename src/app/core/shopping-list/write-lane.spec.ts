import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { UpdateHold } from '@core/pwa/update-hold';

import {
  ADD,
  AT,
  CHANGE,
  LIST,
  type LaneHarness,
  ME,
  REMOVE,
  TAKE,
  TAKE_2,
  add,
  change,
  item,
  laneHarness,
  list,
  settled,
  take,
} from './write-lane-harness';

describe('WriteLane', () => {
  const harness = laneHarness();
  const pass: LaneHarness['pass'] = (...args) => harness.pass(...args);
  const run: LaneHarness['run'] = (...args) => harness.run(...args);
  const sent: LaneHarness['sent'] = (...args) => harness.sent(...args);
  const writes: LaneHarness['writes'] = (...args) => harness.writes(...args);
  const bodyOf: LaneHarness['bodyOf'] = (...args) => harness.bodyOf(...args);
  const ids: LaneHarness['ids'] = (...args) => harness.ids(...args);
  const goOnline: LaneHarness['goOnline'] = (...args) => harness.goOnline(...args);
  let api: LaneHarness['api'];
  let lane: LaneHarness['lane'];
  let lists: LaneHarness['lists'];

  beforeEach(() => ({ api, lane, lists } = harness));

  it('should send one write at a time, in the order of the taps', async () => {
    const release = api.hold(TAKE);

    await run(take('k1'), take('k2', 'i2'));

    expect(sent()).toEqual([TAKE]);
    expect(lane.pending()).toBe(2);
    expect(TestBed.inject(UpdateHold).held()).toBe(true);
    release(change(4, item('i1', { takenAt: AT, takenBy: ME })));
    await settled();
    expect(sent()).toEqual([TAKE, TAKE_2]);
    expect(lane.pending()).toBe(0);
    expect(TestBed.inject(UpdateHold).held()).toBe(false);
  });

  it('should send what the write says', async () => {
    api.on(CHANGE, change(4, item('i1', { quantity: 7 })));
    api.on(REMOVE, change(5));
    api.on(ADD, change(6, item('i3')));

    await run(
      { kind: 'change', key: 'c', itemId: 'i1', storeId: 's1', quantity: 7 },
      { kind: 'remove', key: 'r', itemId: 'i1' },
      add('k1'),
    );

    expect(bodyOf(CHANGE)).toEqual([{ quantity: 7 }]);
    expect(bodyOf(ADD)).toEqual([{ articleId: 'a-i3', quantity: 2, mutationId: 'k1' }]);
    expect(ids()).toEqual(['i2', 'local:k1']);
  });

  it('should retry after 1, 2, 5, 10 then every 30 seconds, and say that it is offline', async () => {
    api.on(TAKE, 'offline');

    await run(take('k1'));

    expect(lane.offline()).toBe(true);
    let attempts = 1;
    for (const delay of [1_000, 2_000, 5_000, 10_000, 30_000, 30_000]) {
      await pass(delay - 1);
      expect(writes()).toHaveLength(attempts);
      await pass(1);
      attempts += 1;
      expect(writes()).toHaveLength(attempts);
    }
    expect(lane.pending()).toBe(1);
    expect(lists.notice()).toBeUndefined();
  });

  it.each([502, 503, 504])('should keep a write answered %i', async (status) => {
    api.on(TAKE, { status });

    await run(take('k1'));
    await pass(120_000);

    expect(lane.pending()).toBe(1);
    expect(lane.offline()).toBe(true);
  });

  it('should keep a write that timed out', async () => {
    vi.stubGlobal(
      'fetch',
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))),
    );

    await run(take('k1'));
    await pass(10_000);

    expect(lane.offline()).toBe(true);
    expect(lane.pending()).toBe(1);
  });

  it('should read the list before it trusts the answer of a retry', async () => {
    api.on(TAKE, 'offline', change(4, item('i1')));
    await run(take('k1'));
    api.on(LIST, { body: list(9, [item('i9')]) });

    await pass(1_000);

    expect(sent()).toEqual([TAKE, TAKE, LIST]);
    expect(ids()).toEqual(['i9']);
    expect(lane.offline()).toBe(false);
    expect(lane.pending()).toBe(0);
  });

  it('should keep the write while the list that goes with its answer does not come', async () => {
    api.on(TAKE, change(9, item('i1')));
    api.on(LIST, 'offline', { body: list(9, [item('i9')]) });

    await run(take('k1'));

    expect(lane.pending()).toBe(1);
    await pass(1_000);
    expect(lane.pending()).toBe(0);
    expect(ids()).toEqual(['i9']);
  });

  it('should try again at once when the network comes back or something wakes it', async () => {
    api.on(TAKE, 'offline', 'offline', change(4, item('i1')));
    goOnline(false);
    await run(take('k1'));

    goOnline(true);
    await settled();
    expect(writes()).toHaveLength(2);
    lane.wake();
    await settled();

    expect(writes()).toHaveLength(3);
    expect(lane.pending()).toBe(0);
  });

  it('should be offline when the browser says so, with nothing to send', () => {
    goOnline(false);

    expect(lane.offline()).toBe(true);
    goOnline(true);
    expect(lane.offline()).toBe(false);
  });

  it('should give up after three server errors, say so and go on', async () => {
    api.on(TAKE, { status: 500 });

    await run(take('k1'), take('k2', 'i2'));
    await pass(1_000);
    expect(lane.pending()).toBe(2);
    await pass(2_000);

    expect(writes()).toEqual([TAKE, TAKE, TAKE, TAKE_2]);
    expect(lists.notice()).toBe('failed');
    expect(lane.offline()).toBe(false);
  });

  it.each([400, 403, 409, 422])('should drop a write refused with %i at once', async (status) => {
    api.on(TAKE, { status });

    await run(take('k1'));

    expect(lane.pending()).toBe(0);
    expect(lists.notice()).toBe('failed');
  });

  it('should drop a write of a session that ended without a word', async () => {
    api.on(TAKE, { status: 401 });

    await run(take('k1'));

    expect(lane.pending()).toBe(0);
    expect(lists.notice()).toBeUndefined();
  });

  it('should drop a write on an item that is gone and say so', async () => {
    api.on(TAKE, { status: 404, body: { code: 'item-not-found' } });
    api.on(LIST, { body: list(4, [item('i2')]) });

    await run(take('k1'));

    expect(ids()).toEqual(['i2']);
    expect(lists.notice()).toBe('gone');
    expect(lane.pending()).toBe(0);
  });

  it('should keep a write on a gone item until the list came', async () => {
    api.on(TAKE, { status: 404 });
    api.on(LIST, 'offline', { body: list(4, [item('i2')]) });

    await run(take('k1'));
    expect(lane.pending()).toBe(1);
    await pass(1_000);

    expect(lane.pending()).toBe(0);
    expect(lists.notice()).toBe('gone');
  });
});
