import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import {
  ADD,
  AT,
  CHANGE,
  LIST,
  type LaneHarness,
  REMOVE,
  TAKE,
  add,
  change,
  item,
  laneHarness,
  list,
  settled,
  take,
} from './write-lane-harness';

const SAM = { id: 'm2', firstName: 'Sam' };

describe('WriteLane, what the server says and what the member is told', () => {
  const harness = laneHarness();
  const pass: LaneHarness['pass'] = (...args) => harness.pass(...args);
  const run: LaneHarness['run'] = (...args) => harness.run(...args);
  const sent: LaneHarness['sent'] = (...args) => harness.sent(...args);
  const ids: LaneHarness['ids'] = (...args) => harness.ids(...args);
  const reads = (): number => sent().filter((route) => route === LIST).length;
  const goOnline: LaneHarness['goOnline'] = (online) => harness.goOnline(online);
  let api: LaneHarness['api'];
  let lane: LaneHarness['lane'];
  let server: LaneHarness['server'];
  let lists: LaneHarness['lists'];

  beforeEach(() => ({ api, lane, server, lists } = harness));

  it.each([
    ['a line it already holds', TAKE, take('k1'), item('i1', { takenAt: AT, takenBy: SAM })],
    ['a removal of a line it no longer holds', REMOVE, { kind: 'remove', key: 'k1', itemId: 'i1' } as const, undefined],
  ])('should read again when the next revision brings %s', async (_case, route, write, line) => {
    const release = api.hold(route);
    await run(write);
    server.receive({ listId: 'l1', revision: 4, item: line }, line ? undefined : 'i1');
    api.on(LIST, { body: list(5, [item('i2', { quantity: 7 })]) });

    release(change(5, line));
    await settled();

    expect(sent()).toEqual([route, LIST]);
    expect(server.list()!.items[0]!.quantity).toBe(7);
  });

  it.each([
    ['say that it is gone', take('k2', 'local:k1'), 'gone'],
    ['say nothing for a removal', { kind: 'remove', key: 'k2', itemId: 'local:k1' } as const, undefined],
  ])('should, when a line that writes waited on was removed elsewhere, %s', async (_case, waiting, notice) => {
    api.on(ADD, 'offline', change(3));
    await run(add('k1'), waiting);

    await pass(1_000);

    expect(lane.pending()).toBe(0);
    expect(lists.notice()).toBe(notice);
  });

  it('should leave offline once a write is answered, whatever the browser says', async () => {
    goOnline(false);
    expect(lane.offline()).toBe(true);

    await run(take('k1'));

    expect(lane.offline()).toBe(false);
  });

  it.each([
    ['answered', { body: list(3, []) }, false],
    ['refused', { status: 500 }, false],
    ['unanswered', 'offline' as const, true],
  ])('should, on a read that is %s, say whether it is offline', async (_case, reply, offline) => {
    goOnline(false);
    api.on(LIST, reply);

    void lane.load();
    await settled();

    expect(lane.offline()).toBe(offline);
  });

  it('should ask again for a failed read, with the delays of the lane', async () => {
    api.on(LIST, 'offline', 'offline', { body: list(4, [item('i3')]) });
    void lane.load();
    await settled();

    await pass(999);
    expect(reads()).toBe(1);
    await pass(1);
    expect(reads()).toBe(2);
    await pass(1_999);
    expect(reads()).toBe(2);
    await pass(1);

    expect(ids()).toEqual(['i3']);
    expect(lists.failure()).toBe(false);
    await pass(60_000);
    expect(reads()).toBe(3);
  });

  it('should not ask again for a failed read while the page is hidden', async () => {
    api.on(LIST, 'offline');
    void lane.load();
    await settled();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');

    await pass(60_000);

    expect(reads()).toBe(1);
  });

  it('should forget a failed read when the session ends', async () => {
    api.on(LIST, 'offline');
    void lane.load();
    await settled();

    lane.clear();
    TestBed.tick();
    await pass(60_000);

    expect(reads()).toBe(1);
  });

  it('should read the list after giving up on a write the server fails', async () => {
    api.on(CHANGE, { status: 500 });

    await run({ kind: 'change', key: 'k1', itemId: 'i1', storeId: 's1', quantity: 4 });
    await pass(1_000);
    await pass(2_000);

    expect(sent().slice(0, 4)).toEqual([CHANGE, CHANGE, CHANGE, LIST]);
  });

  it('should show trouble only after 2 seconds of it', async () => {
    api.on(TAKE, 'offline', 'offline', change(4, item('i1', { takenAt: AT })));
    await run(take('k1'));
    expect(lane.offline()).toBe(true);

    await pass(1_999);
    expect(lane.shownOffline()).toBe(false);
    await pass(1);
    expect(lane.shownOffline()).toBe(true);
    await pass(2_000);

    expect(lane.shownOffline()).toBe(false);
  });

  it('should show at once what the browser says', () => {
    goOnline(false);
    expect(lane.shownOffline()).toBe(true);

    goOnline(true);
    expect(lane.shownOffline()).toBe(false);
  });

  it('should send under its server id a line whose addition merged with another', async () => {
    api.on(ADD, change(4, item('i1', { quantity: 3 })));

    await run(add('k1', 'a-i1'));

    expect(server.serverId('local:k1')).toBe('i1');
  });
});
