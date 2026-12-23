import { Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import type { Article } from '@core/api-client/listoAPI.schemas';
import { CurrentStore } from '@core/shopping-list/current-store';
import { ListEvents, type StreamSignal } from '@core/shopping-list/list-events';

import { ALEX, article } from '@shared/testing/list-fixtures';

import { DeviceOwner } from './device-owner';
import { DeviceStorage } from './device-storage';
import { type Disk, memoryDisk } from './memory-storage-harness';
import { type StoreShelf, storeShelf } from './store-shelf';

const MILK = article('a1', 'Lait') as Article;
const EGGS = article('a2', 'Œufs') as Article;

describe('storeShelf', () => {
  let disk: Disk;
  const storeId = signal<string | undefined>('s1');
  const events = new Subject<StreamSignal>();
  const fetch = vi.fn();

  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 5; turn += 1) {
      TestBed.tick();
      await Promise.resolve();
    }
  };

  const open = async (): Promise<StoreShelf<readonly Article[]>> => {
    const shelf = runInInjectionContext(TestBed.inject(Injector), () => storeShelf('usual', fetch));
    await settle();
    return shelf;
  };

  beforeEach(async () => {
    storeId.set('s1');
    fetch.mockReset().mockReturnValue(of([MILK]));
    disk = memoryDisk();
    const { storage } = disk.open();
    await storage.claim({ member: ALEX });
    TestBed.configureTestingModule({
      providers: [
        { provide: CurrentStore, useValue: { id: storeId } },
        { provide: ListEvents, useValue: { signals: events } },
        { provide: DeviceStorage, useValue: storage },
      ],
    });
    TestBed.inject(DeviceOwner).id.set(ALEX.id);
  });

  it('should read the current store and keep the answer on the device', async () => {
    const shelf = await open();

    expect(fetch).toHaveBeenCalledWith('s1');
    expect(shelf.value()).toEqual([MILK]);
    expect(disk.get(ALEX.id, 'usual')).toEqual({ s1: [MILK] });
  });

  it('should show what is kept when the server does not answer', async () => {
    await disk.open().storage.write(ALEX.id, 'usual', { s1: [EGGS] });
    fetch.mockReturnValue(throwError(() => new Error('offline')));

    const shelf = await open();

    expect(shelf.value()).toEqual([EGGS]);
    expect(shelf.failed()).toBe(true);
  });

  it('should fail with nothing to show and read again when asked', async () => {
    fetch.mockReturnValue(throwError(() => new Error('offline')));
    const shelf = await open();
    expect(shelf.value()).toBeUndefined();
    expect(shelf.failed()).toBe(true);

    fetch.mockReturnValue(of([MILK]));
    shelf.reload();
    await settle();

    expect(shelf.value()).toEqual([MILK]);
    expect(shelf.failed()).toBe(false);
  });

  it('should not ask the server while the session is doubted', async () => {
    TestBed.inject(DeviceOwner).doubted.set(true);

    const shelf = await open();

    expect(fetch).not.toHaveBeenCalled();
    expect(shelf.failed()).toBe(true);
  });

  it('should follow the store and keep the other ones', async () => {
    const shelf = await open();
    fetch.mockReturnValue(of([EGGS]));

    storeId.set('s2');
    await settle();

    expect(shelf.value()).toEqual([EGGS]);
    expect(disk.get(ALEX.id, 'usual')).toEqual({ s1: [MILK], s2: [EGGS] });
  });

  it('should ignore an answer overtaken by a newer read', async () => {
    const slow = new Subject<Article[]>();
    fetch.mockReturnValueOnce(slow).mockReturnValue(of([EGGS]));
    const shelf = await open();

    shelf.reload();
    await settle();
    slow.next([MILK]);
    slow.complete();
    await settle();

    expect(shelf.value()).toEqual([EGGS]);
  });

  it('should ignore a failure overtaken by a newer read', async () => {
    const slow = new Subject<Article[]>();
    fetch.mockReturnValueOnce(slow).mockReturnValue(of([EGGS]));
    const shelf = await open();

    shelf.reload();
    await settle();
    slow.error(new Error('late'));
    await settle();

    expect(shelf.failed()).toBe(false);
    expect(shelf.value()).toEqual([EGGS]);
  });

  it('should read again when a list is finished or the stream opens, and on nothing else', async () => {
    await open();
    fetch.mockClear();

    events.next({ kind: 'message', event: { type: 'item-added' } as never });
    await settle();
    expect(fetch).not.toHaveBeenCalled();

    events.next({ kind: 'message', event: { type: 'list-finished' } as never });
    await settle();
    events.next({ kind: 'opened' });
    await settle();

    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('should read without keeping anything before the member is known', async () => {
    TestBed.inject(DeviceOwner).id.set(undefined);

    const shelf = await open();

    expect(shelf.value()).toEqual([MILK]);
    expect(disk.get(ALEX.id, 'usual')).toBeUndefined();
  });

  it('should wait for the store', async () => {
    storeId.set(undefined);

    const shelf = await open();

    expect(fetch).not.toHaveBeenCalled();
    expect(shelf.value()).toBeUndefined();
  });

  it('should not let what was kept cover a newer answer', async () => {
    await disk.open().storage.write(ALEX.id, 'usual', { s1: [EGGS] });
    TestBed.inject(DeviceOwner).id.set(undefined);
    const shelf = await open();
    expect(shelf.value()).toEqual([MILK]);
    fetch.mockReturnValue(new Subject<Article[]>());

    TestBed.inject(DeviceOwner).id.set(ALEX.id);
    await settle();

    expect(shelf.value()).toEqual([MILK]);
  });

  it('should keep an earlier answer when the read started after it fails', async () => {
    const first = new Subject<Article[]>();
    const second = new Subject<Article[]>();
    fetch.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const shelf = await open();
    shelf.reload();
    await settle();

    first.next([MILK]);
    first.complete();
    await settle();
    second.error(new Error('late'));
    await settle();

    expect(shelf.value()).toEqual([MILK]);
  });

  const SAM = 'another-member';

  it('should forget everything of a member who gives way to another', async () => {
    const shelf = await open();
    fetch.mockReturnValue(of([EGGS]));
    await TestBed.inject(DeviceStorage).claim({ member: { ...ALEX, id: SAM } });

    TestBed.inject(DeviceOwner).id.set(SAM);
    storeId.set('s9');
    await settle();

    expect(shelf.value()).toEqual([EGGS]);
    expect(disk.get(SAM, 'usual')).toEqual({ s9: [EGGS] });
    storeId.set('s1');
    fetch.mockReturnValue(new Subject<Article[]>());
    await settle();
    expect(shelf.value()).toBeUndefined();
  });

  it('should drop an answer asked for by the previous member', async () => {
    const slow = new Subject<Article[]>();
    fetch.mockReturnValueOnce(slow).mockReturnValue(new Subject<Article[]>());
    const shelf = await open();

    TestBed.inject(DeviceOwner).id.set(SAM);
    await settle();
    slow.next([MILK]);
    slow.complete();
    await settle();

    expect(shelf.value()).toBeUndefined();
    expect(disk.get(SAM, 'usual')).toBeUndefined();
  });

  it('should drop what the device kept for the previous member when it is read too late', async () => {
    let give!: (kept: unknown) => void;
    vi.spyOn(TestBed.inject(DeviceStorage), 'read').mockReturnValueOnce(
      new Promise((resolve) => (give = resolve)) as never,
    );
    fetch.mockReturnValue(new Subject<Article[]>());
    const shelf = await open();

    TestBed.inject(DeviceOwner).id.set(SAM);
    await settle();
    give({ s1: [MILK] });
    await settle();

    expect(shelf.value()).toBeUndefined();
  });
});
