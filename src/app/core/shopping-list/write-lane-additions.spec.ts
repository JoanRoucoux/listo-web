import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { CatalogueStore } from '@core/catalogue/catalogue-store';

import {
  ADD,
  AT,
  CHANGE,
  LIST,
  type LaneHarness,
  TAKE,
  TAKE_2,
  add,
  change,
  create,
  item,
  laneHarness,
  list,
  take,
} from './write-lane-harness';

describe('WriteLane, additions', () => {
  const harness = laneHarness();
  const pass: LaneHarness['pass'] = (...args) => harness.pass(...args);
  const run: LaneHarness['run'] = (...args) => harness.run(...args);
  const writes: LaneHarness['writes'] = (...args) => harness.writes(...args);
  const bodyOf: LaneHarness['bodyOf'] = (...args) => harness.bodyOf(...args);
  const ids: LaneHarness['ids'] = (...args) => harness.ids(...args);
  let api: LaneHarness['api'];
  let lane: LaneHarness['lane'];
  let lists: LaneHarness['lists'];

  beforeEach(() => ({ api, lane, lists } = harness));

  it('should say that the list was finished, send what was carried and drop the rest', async () => {
    api.on(TAKE, change(1, item('i1'), 'l2'));
    api.on(TAKE_2, { status: 404 });
    api.on(ADD, change(2, item('i3'), 'l2'));
    api.on(
      LIST,
      { body: list(1, [item('i1')], 'l2') },
      { body: list(1, [item('i1')], 'l2') },
      {
        body: list(2, [item('i1'), item('i3')], 'l2'),
      },
    );

    await run(take('k1'), take('k2', 'i2'), add('k3'));

    expect(writes()).toEqual([TAKE, TAKE_2, ADD]);
    expect(lists.notice()).toBe('finished');
    expect(lane.pending()).toBe(0);
    expect(ids()).toContain('local:k3');
  });

  it('should send the writes on a new line with its real id, and keep showing the local one', async () => {
    api.on(ADD, change(4, item('i1x', { articleId: 'a-i3' })));
    api.on('PUT /api/list/items/i1x/taken', change(5, item('i1x', { takenAt: AT })));

    await run(add('k1'), take('k2', 'local:k1'));

    expect(writes()).toEqual([ADD, 'PUT /api/list/items/i1x/taken']);
    expect(ids()).toContain('local:k1');
    expect(ids()).not.toContain('i1x');
  });

  it('should remove a line that was added by the real id', async () => {
    api.on(ADD, change(4, item('i3')));
    api.on('DELETE /api/list/items/i3', change(5));

    await run(add('k1'));
    await run({ kind: 'remove', key: 'r', itemId: 'local:k1' });

    expect(ids()).toEqual(['i1', 'i2']);
  });

  it('should keep the real id of a line the list already showed', async () => {
    api.on(ADD, change(4, item('i1', { quantity: 3 })));
    api.on(CHANGE, change(5, item('i1', { quantity: 9 })));

    await run(add('k1', 'a-i1'), { kind: 'change', key: 'c', itemId: 'local:k1', storeId: 's1', quantity: 9 });

    expect(writes()).toEqual([ADD, CHANGE]);
    expect(ids()).toEqual(['i1', 'i2']);
  });

  it('should drop what waited on a line that the addition no longer has', async () => {
    api.on(ADD, change(4));
    api.on(LIST, { body: list(4, [item('i1')]) });

    await run(add('k1'), take('k2', 'local:k1'));

    expect(writes()).toEqual([ADD]);
    expect(lane.pending()).toBe(0);
  });

  it('should drop what waited on a refused addition', async () => {
    api.on(ADD, { status: 400 });

    await run(add('k1'), take('k2', 'local:k1'));

    expect(writes()).toEqual([ADD]);
    expect(lists.notice()).toBe('failed');
  });

  it('should give the writes of a refused addition to the next one of the same article', async () => {
    api.on(ADD, { status: 400 }, change(4, item('i3')));
    api.on('PUT /api/list/items/i3/taken', change(5, item('i3', { takenAt: AT })));

    await run(add('k1'), add('k2'), take('k3', 'local:k1'));

    expect(writes()).toEqual([ADD, ADD, 'PUT /api/list/items/i3/taken']);
  });

  it('should read the catalogue again after a new article, or an unknown one', async () => {
    const reload = vi.spyOn(TestBed.inject(CatalogueStore), 'reload');
    api.on(ADD, change(4, item('i3')), { status: 404, body: { code: 'article-not-found' } });

    await run(create('k1', 'Sel'));
    expect(reload).toHaveBeenCalledTimes(1);
    await run(add('k2'));

    expect(reload).toHaveBeenCalledTimes(2);
    expect(lists.notice()).toBe('failed');
  });

  it.each([
    ['the same unit', 'piece', 3],
    ['another unit', 'weight', 250],
  ])('should add the existing article when the name is taken, with %s', async (_case, unit, quantity) => {
    api.on(ADD, { status: 422, body: { code: 'article-exists' } }, change(4, item('i3')));
    api.on('GET /api/articles', {
      body: [{ id: 'a-salt', name: 'Sél', aisle: 'grocery', unit, usualQuantity: 250, uses: 0 }],
    });

    await run(create('k1', 'sel'));

    expect(bodyOf(ADD)[1]).toEqual({ articleId: 'a-salt', quantity, mutationId: 'k1' });
    expect(lane.pending()).toBe(0);
  });

  it('should drop an article that exists yet cannot be found', async () => {
    api.on(ADD, { status: 422, body: { code: 'article-exists' } });

    await run(create('k1', 'Sel'));

    expect(writes()).toHaveLength(1);
    expect(lists.notice()).toBe('failed');
  });

  it('should drop an existing article refused when added by its id', async () => {
    api.on(ADD, { status: 422, body: { code: 'article-exists' } });

    await run(add('k1'));

    expect(lists.notice()).toBe('failed');
  });

  it('should keep a new article while the catalogue does not come', async () => {
    api.on(ADD, { status: 422, body: { code: 'article-exists' } });
    api.on('GET /api/articles', 'offline', {
      body: [{ id: 'a-salt', name: 'Sel', aisle: 'grocery', unit: 'piece', usualQuantity: 1, uses: 0 }],
    });

    await run(create('k1', 'Sel'));
    expect(lane.offline()).toBe(true);
    api.on(ADD, { status: 422, body: { code: 'article-exists' } }, change(4, item('i3')));
    await pass(1_000);

    expect(lane.pending()).toBe(0);
  });

  it.each([
    ['the catalogue comes', { body: [] }],
    ['the catalogue does not', 'offline' as const],
  ])('should drop the reuse of an article once the session ended before %s', async (_case, reply) => {
    api.on(ADD, { status: 422, body: { code: 'article-exists' } });
    const release = api.hold('GET /api/articles');
    await run(create('k1', 'Sel'));

    lane.clear();
    release(reply);
    await run();

    expect(writes()).toHaveLength(1);
    expect(lists.notice()).toBeUndefined();
    expect(lane.offline()).toBe(false);
  });

  it('should leave the other writes alone while it turns a new article into an existing one', async () => {
    api.on(ADD, { status: 422, body: { code: 'article-exists' } }, change(4, item('i3')));
    api.on('GET /api/articles', {
      body: [{ id: 'a-salt', name: 'Sel', aisle: 'grocery', unit: 'piece', usualQuantity: 1, uses: 0 }],
    });

    await run(create('k1', 'Sel'), take('k2', 'i2'));

    expect(writes()).toEqual([ADD, ADD, TAKE_2]);
  });

  it('should give the writes of a refused new article to the next one of the same name', async () => {
    api.on(ADD, { status: 400 }, change(4, item('i3')));
    api.on('PUT /api/list/items/i3/taken', change(5, item('i3', { takenAt: AT })));

    await run(create('k1', 'Sel'), create('k2', 'sel'), take('k3', 'local:k1'));

    expect(writes()).toEqual([ADD, ADD, 'PUT /api/list/items/i3/taken']);
  });
});
