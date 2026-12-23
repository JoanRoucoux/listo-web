import { TestBed } from '@angular/core/testing';

import { UpdateHold } from '@core/pwa/update-hold';

import {
  ADD,
  LIST,
  type LaneHarness,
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

describe('WriteLane, events, reads and the end of the session', () => {
  const harness = laneHarness();
  const pass: LaneHarness['pass'] = (...args) => harness.pass(...args);
  const run: LaneHarness['run'] = (...args) => harness.run(...args);
  const sent: LaneHarness['sent'] = (...args) => harness.sent(...args);
  const writes: LaneHarness['writes'] = (...args) => harness.writes(...args);
  const ids: LaneHarness['ids'] = (...args) => harness.ids(...args);
  let api: LaneHarness['api'];
  let lane: LaneHarness['lane'];
  let server: LaneHarness['server'];
  let lists: LaneHarness['lists'];

  beforeEach(() => ({ api, lane, server, lists } = harness));

  it.each([
    ['before', true],
    ['after', false],
  ])('should count an addition once when its own event comes %s the answer', async (_case, eventFirst) => {
    const release = api.hold(ADD);
    await run(add('k1'));
    const line = item('i3', { quantity: 2 });
    const event = { listId: 'l1', revision: 4, item: line };
    const pendingLines = (): number =>
      lane.pending() + server.list()!.items.filter(({ id }) => id === 'local:k1').length;

    if (eventFirst) {
      expect(lane.settle('k1', event)).toBe(true);
      expect(pendingLines()).toBe(1);
      release(change(4, line));
      await settled();
    } else {
      release(change(4, line));
      await settled();
      expect(lane.settle('k1', event)).toBe(false);
    }

    expect(pendingLines()).toBe(1);
    expect(ids()).toEqual(['i1', 'i2', 'local:k1']);
  });

  it('should settle an addition whose answer was lost when its event arrives', async () => {
    api.on(ADD, 'offline');
    await run(add('k1'), take('k2', 'i2'));

    lane.settle('k1', { listId: 'l1', revision: 4, item: item('i3') });
    await settled();

    expect(writes()).toEqual([ADD, TAKE_2]);
    expect(lane.offline()).toBe(false);
  });

  it('should drop what waited on an addition whose event shows no line', async () => {
    api.on(ADD, 'offline');
    await run(add('k1'), take('k2', 'local:k1'));
    api.on(LIST, { body: list(3, []) });

    lane.settle('k1', { listId: 'l1', revision: 3 });
    await settled();

    expect(lane.pending()).toBe(0);
  });

  it('should settle an addition already in a list it holds', async () => {
    api.on(ADD, 'offline');
    await run(add('k1'));

    expect(lane.settle('k1', { listId: 'l1', revision: 2, item: item('i1') })).toBe(true);
    expect(lane.pending()).toBe(0);
  });

  it('should send an addition at once when its event leaves a gap', async () => {
    api.on(ADD, 'offline', change(6, item('i3')));
    await run(add('k1'));
    api.on(LIST, { body: list(6, [item('i3')]) });

    expect(lane.settle('k1', { listId: 'l1', revision: 6, item: item('i3') })).toBe(true);
    expect(lane.pending()).toBe(1);
    await settled();

    expect(writes()).toEqual([ADD, ADD]);
    expect(ids()).toEqual(['local:k1']);
  });

  it('should ignore the failure of a request whose event already settled it', async () => {
    const release = api.hold(ADD);
    await run(add('k1'));

    lane.settle('k1', { listId: 'l1', revision: 4, item: item('i3') });
    release('offline');
    await settled();

    expect(lane.offline()).toBe(false);
    expect(lane.pending()).toBe(0);
  });

  it('should read the list behind the writes that wait', async () => {
    api.on(TAKE, 'offline', change(4, item('i1')));
    await run(take('k1'));
    let read = false;
    void lane.load().then(() => (read = true));
    await settled();

    expect(sent()).toEqual([TAKE]);
    await pass(1_000);

    expect(sent()).toEqual([TAKE, TAKE, LIST, LIST, 'GET /api/stores']);
    expect(read).toBe(true);
  });

  it('should read once more when asked during a read', async () => {
    const release = api.hold(LIST);
    const first = lane.load();
    api.on(LIST, { body: list(8, [item('i8')]) });
    const second = lane.load();

    release({ body: list(7, [item('i7')]) });
    await Promise.all([first, second]);

    expect(ids()).toEqual(['i8']);
  });

  it('should say when the queue is empty, and when it cannot be without network', async () => {
    await expect(lane.idle()).resolves.toBe(true);
    const release = api.hold(TAKE);
    await run(take('k1'));
    const waiting = lane.idle();

    release(change(4, item('i1')));
    await expect(waiting).resolves.toBe(true);
    api.on(TAKE_2, 'offline');
    lane.enqueue(take('k2', 'i2'));
    await expect(lane.idle()).resolves.toBe(false);
    await expect(lane.idle()).resolves.toBe(false);
  });

  it('should empty itself and drop what the session outlived', async () => {
    const release = api.hold(TAKE);
    await run(take('k1'), take('k2', 'i2'));
    const waiting = lane.idle();

    lane.clear();
    lists.clear();
    release(change(4, item('i1')));
    await settled();

    await expect(waiting).resolves.toBe(false);
    expect(lane.pending()).toBe(0);
    expect(writes()).toEqual([TAKE]);
    expect(lists.shown()?.list()).toBeUndefined();
    expect(TestBed.inject(UpdateHold).held()).toBe(false);
  });

  it.each([
    ['a refusal', 'offline' as const],
    ['a read after an answer', change(9, item('i1'))],
    ['a gone item', { status: 404 }],
  ])('should drop %s that the session outlived', async (_case, reply) => {
    const release = api.hold(TAKE);
    await run(take('k1'));
    const releaseList = api.hold(LIST);
    if (reply !== 'offline') {
      release(reply);
      await settled();
    }

    lane.clear();
    lists.clear();
    release(reply);
    releaseList({ body: list(9, []) });
    await settled();

    expect(lists.shown()?.list()).toBeUndefined();
    expect(lists.notice()).toBeUndefined();
    expect(lane.offline()).toBe(false);
  });

  it('should forget its delay when cleared, and start again for the next session', async () => {
    api.on(TAKE, 'offline');
    await run(take('k1'));

    lane.clear();
    await settled();
    await run(take('k2', 'i2'));

    expect(writes()).toEqual([TAKE, TAKE_2]);
    expect(lane.offline()).toBe(false);
  });

  it('should drop a gone item whose list did not come once the session ended', async () => {
    api.on(TAKE, { status: 404 });
    const release = api.hold(LIST);
    await run(take('k1'));

    lane.clear();
    release('offline');
    await run();

    expect(lane.offline()).toBe(false);
  });

  it('should answer the reads that waited when cleared', async () => {
    api.on(TAKE, 'offline');
    await run(take('k1'));
    const read = lane.load();

    lane.clear();

    await expect(read).resolves.toBeUndefined();
  });

  it('should keep its list when a settled addition is answered about another one', async () => {
    const release = api.hold(ADD);
    await run(add('k1'));
    lane.settle('k1', { listId: 'l1', revision: 4, item: item('i3') });

    release(change(1, item('i3'), 'l2'));
    await run();

    expect(server.list()?.id).toBe('l1');
  });

  it('should try again at once when woken while the failing request was still out', async () => {
    const release = api.hold(TAKE);
    await run(take('k1'));

    lane.wake();
    release('offline');
    await run();

    expect(writes()).toEqual([TAKE, TAKE]);
    expect(lane.pending()).toBe(0);
  });
});
