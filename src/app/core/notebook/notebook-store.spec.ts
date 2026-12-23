import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import type { Notebook } from '@core/api-client/listoAPI.schemas';
import { NotebookService } from '@core/api-client/notebook/notebook.service';
import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { ListEvents, type StreamSignal } from '@core/shopping-list/list-events';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';
import { type Disk, memoryDisk } from '@core/storage/memory-storage-harness';

import { ALEX, SAM } from '@shared/testing/list-fixtures';

import { NotebookStore } from './notebook-store';

const notebook = (streak: number): Notebook => ({ streak, weekListDone: false, weekMenuDone: false, stickers: [] });

describe('NotebookStore', () => {
  let disk: Disk;
  const status = signal<SessionStatus>('ready');
  const events = new Subject<StreamSignal>();
  const getNotebook = vi.fn();

  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 8; turn += 1) {
      TestBed.tick();
      await Promise.resolve();
    }
  };

  const open = async (): Promise<NotebookStore> => {
    const store = TestBed.inject(NotebookStore);
    await settle();
    return store;
  };

  const heard = async (type: string): Promise<void> => {
    events.next({ kind: 'message', event: { type } as never });
    await settle();
  };

  beforeEach(async () => {
    status.set('ready');
    getNotebook.mockReset().mockReturnValue(of(notebook(3)));
    disk = memoryDisk();
    const { storage } = disk.open();
    await storage.claim({ member: ALEX });
    TestBed.configureTestingModule({
      providers: [
        { provide: NotebookService, useValue: { getNotebook } },
        { provide: SessionStore, useValue: { status } },
        { provide: ListEvents, useValue: { signals: events } },
        { provide: DeviceStorage, useValue: storage },
      ],
    });
    TestBed.inject(DeviceOwner).id.set(ALEX.id);
  });

  it('should read nothing until a screen asks, then keep the answer on the device', async () => {
    const store = await open();
    await heard('menu-changed');
    expect(getNotebook).not.toHaveBeenCalled();

    store.load();
    await settle();

    expect(store.notebook()?.streak).toBe(3);
    expect(store.settled()).toBe(true);
    expect(disk.get(ALEX.id, 'notebook')?.streak).toBe(3);
  });

  it('should keep nothing on the device before the member is known', async () => {
    TestBed.inject(DeviceOwner).id.set(undefined);
    const store = await open();

    store.load();
    await settle();

    expect(store.notebook()?.streak).toBe(3);
    expect(disk.get(ALEX.id, 'notebook')).toBeUndefined();
  });

  it('should show what is kept when the server does not answer', async () => {
    await disk.open().storage.write(ALEX.id, 'notebook', notebook(5));
    getNotebook.mockReturnValue(throwError(() => new Error('offline')));
    const store = await open();

    store.load();
    await settle();

    expect(store.notebook()?.streak).toBe(5);
    expect(store.settled()).toBe(true);
  });

  it('should settle with nothing when there is no answer and nothing kept', async () => {
    getNotebook.mockReturnValue(throwError(() => new Error('offline')));
    const store = await open();

    store.load();
    await settle();

    expect(store.notebook()).toBeUndefined();
    expect(store.settled()).toBe(true);
  });

  it.each(['list-finished', 'menu-changed', 'recipes-changed', 'store-changed'])(
    'should read again on %s',
    async (type) => {
      const store = await open();
      store.load();
      await settle();
      getNotebook.mockReturnValue(of(notebook(4)));

      await heard(type);

      expect(store.notebook()?.streak).toBe(4);
    },
  );

  it('should not read again on a change of the list', async () => {
    const store = await open();
    store.load();
    await settle();

    await heard('item-taken');

    expect(getNotebook).toHaveBeenCalledTimes(1);
  });

  it('should run one read at a time with at most one waiting', async () => {
    const first = new Subject<Notebook>();
    getNotebook.mockReturnValueOnce(first).mockReturnValue(of(notebook(7)));
    const store = await open();

    store.load();
    await settle();
    store.load();
    store.load();
    await heard('menu-changed');
    expect(getNotebook).toHaveBeenCalledTimes(1);

    first.next(notebook(6));
    first.complete();
    await settle();

    expect(getNotebook).toHaveBeenCalledTimes(2);
    expect(store.notebook()?.streak).toBe(7);
  });

  it('should wait for a confirmed session', async () => {
    TestBed.inject(DeviceOwner).doubted.set(true);
    const store = await open();
    store.load();
    await settle();
    expect(getNotebook).not.toHaveBeenCalled();
    expect(store.settled()).toBe(true);

    TestBed.inject(DeviceOwner).doubted.set(false);
    await settle();

    expect(store.notebook()?.streak).toBe(3);
  });

  it('should ignore a failure that comes after the session ended', async () => {
    const pending = new Subject<Notebook>();
    getNotebook.mockReturnValue(pending);
    const store = await open();
    store.load();
    await settle();

    status.set('signed-out');
    await settle();
    pending.error(new Error('late'));
    await settle();

    expect(store.settled()).toBe(false);
  });

  it('should forget everything when the session ends', async () => {
    const pending = new Subject<Notebook>();
    const store = await open();
    store.load();
    await settle();
    getNotebook.mockReturnValueOnce(pending);
    store.load();
    await settle();

    status.set('signed-out');
    await settle();
    pending.next(notebook(9));
    pending.complete();
    await settle();

    expect(store.notebook()).toBeUndefined();
    await heard('menu-changed');
    expect(getNotebook).toHaveBeenCalledTimes(2);
  });

  it('should read the notebook of the member who takes over on an open page', async () => {
    const store = await open();
    store.load();
    await settle();
    const next = new Subject<Notebook>();
    getNotebook.mockReturnValue(next);

    TestBed.inject(DeviceOwner).id.set(SAM.id);
    await settle();

    expect(store.notebook()).toBeUndefined();
    expect(getNotebook).toHaveBeenCalledTimes(2);
    next.next(notebook(8));
    next.complete();
    await settle();
    expect(store.notebook()?.streak).toBe(8);
  });

  it('should fail, and so offer to try again, when the member who takes over gets no answer', async () => {
    const store = await open();
    store.load();
    await settle();
    getNotebook.mockReturnValue(throwError(() => new Error('down')));

    TestBed.inject(DeviceOwner).id.set(SAM.id);
    await settle();

    expect(store.notebook()).toBeUndefined();
    expect(store.failed()).toBe(true);
  });
});
