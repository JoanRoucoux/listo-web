import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';

import { CurrentStore } from './current-store';
import { add, laneHarness, take } from './write-lane-harness';

describe('WriteLane across restarts', () => {
  const harness = laneHarness();

  it('should wait before asking for the stores again, woken earlier or not', async () => {
    harness.lists.clear();
    const stores = 'GET /api/stores';
    harness.api.on(stores, 'offline');
    harness.lane.clear();
    TestBed.inject(CurrentStore).clear();
    harness.lane.wake();

    harness.lane.enqueue({ ...add('k1'), storeId: undefined });
    await vi.advanceTimersByTimeAsync(0);
    await harness.pass(100);

    expect(harness.sent().filter((route) => route === stores)).toHaveLength(1);
  });

  it('should restore nothing from a read that its session outlived', async () => {
    let answer!: (queue: unknown) => void;
    const storage = TestBed.inject(DeviceStorage);
    vi.spyOn(storage, 'read').mockImplementation(
      (_owner, name) =>
        (name === 'queue' ? new Promise((resolve) => (answer = resolve)) : Promise.resolve(undefined)) as never,
    );
    TestBed.inject(DeviceOwner).id.set('m1');
    void harness.lane.load();
    await harness.pass(0);

    harness.lane.clear();
    TestBed.inject(DeviceOwner).id.set(undefined);
    answer([take('k1')]);
    await harness.pass(0);

    expect(harness.lane.pending()).toBe(0);
  });

  it('should send nothing restored for a member who is no longer the one signed in', async () => {
    let answer!: (queue: unknown) => void;
    const storage = TestBed.inject(DeviceStorage);
    vi.spyOn(storage, 'read').mockImplementation(
      (_owner, name) =>
        (name === 'queue' ? new Promise((resolve) => (answer = resolve)) : Promise.resolve(undefined)) as never,
    );
    TestBed.inject(DeviceOwner).id.set('m1');
    void harness.lane.load();
    await harness.pass(0);

    TestBed.inject(DeviceOwner).id.set('m2');
    answer([take('k1')]);
    await harness.pass(0);
    harness.lane.enqueue(take('k2'));
    await harness.pass(0);

    expect(harness.writes()).toEqual([]);
  });
});
