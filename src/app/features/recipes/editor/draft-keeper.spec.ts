import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';
import { memoryDisk } from '@core/storage/memory-storage-harness';

import { ALEX, SAM } from '@shared/testing/list-fixtures';

import { emptyForm } from '../recipe-draft';
import { DraftKeeper } from './draft-keeper';

describe('DraftKeeper', () => {
  const open = async (): Promise<{ keeper: DraftKeeper; owner: DeviceOwner; disk: ReturnType<typeof memoryDisk> }> => {
    const disk = memoryDisk();
    const { storage } = disk.open();
    await storage.claim({ member: ALEX });
    TestBed.configureTestingModule({ providers: [DraftKeeper, { provide: DeviceStorage, useValue: storage }] });
    return { keeper: TestBed.inject(DraftKeeper), owner: TestBed.inject(DeviceOwner), disk };
  };

  beforeEach(() => vi.useFakeTimers());

  afterEach(() => vi.useRealTimers());

  it('should write nothing without an owner', async () => {
    const { keeper, disk } = await open();

    keeper.keep({ form: emptyForm('Soupe') });
    await vi.runAllTimersAsync();

    expect(disk.get(ALEX.id, 'draft')).toBeUndefined();
    await expect(keeper.find()).resolves.toBeUndefined();
  });

  it('should give a change to the member who made it, never to the next one', async () => {
    const { keeper, owner, disk } = await open();
    owner.id.set(ALEX.id);

    keeper.keep({ form: emptyForm('Soupe') });
    owner.id.set(SAM.id);
    await vi.runAllTimersAsync();

    expect(disk.get(SAM.id, 'draft')).toBeUndefined();
    expect(disk.get(ALEX.id, 'draft')).toMatchObject({ form: { name: 'Soupe' } });
  });

  it('should never write for another member what was typed for the first', async () => {
    const { keeper, owner, disk } = await open();
    owner.id.set(ALEX.id);
    keeper.keep({ form: emptyForm('Soupe') });
    await vi.runAllTimersAsync();
    owner.id.set(SAM.id);
    await disk.open().storage.claim({ member: SAM });

    keeper.keep({ form: emptyForm('Secret') });
    await vi.runAllTimersAsync();

    expect(disk.get(SAM.id, 'draft')).toBeUndefined();
  });
});
