import { provideHttpClient } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, RouterOutlet, type Routes, provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render } from '@testing-library/angular';

import { SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';
import { type Disk, memoryDisk } from '@core/storage/memory-storage-harness';

import type { FakeApi } from '@shared/testing/fake-api';
import { type FakeStreams, fakeEventSource } from '@shared/testing/fake-events';
import { ALEX, listApi, sessionStub } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import cupboard from '../../../../public/i18n/cupboard/fr.json';
import french from '../../../../public/i18n/history/fr.json';
import notebook from '../../../../public/i18n/notebook/fr.json';
import { PastListDetailPage } from './detail/past-list-detail-page';
import { PastListListPage } from './list/past-list-list-page';

@Component({ imports: [RouterOutlet], template: '<main id="main-content"><router-outlet /></main>' })
class Shell {}

export type HistoryScreen = { api: FakeApi; disk: Disk; streams: FakeStreams; router: Router };

export type HistorySetup = {
  url: string;
  items?: object[];
  state?: Record<string, boolean>;
  before?: (api: FakeApi, disk: Disk) => void | Promise<void>;
};

const ROUTES: Routes = [
  { path: '', pathMatch: 'full', children: [] },
  { path: 'past-lists', component: PastListListPage },
  { path: 'past-lists/:listId', component: PastListDetailPage },
];

export const openHistory = async ({ url, items = [], state, before }: HistorySetup): Promise<HistoryScreen> => {
  const streams = fakeEventSource();
  const api = listApi(items);
  const disk = memoryDisk();
  const { storage } = disk.open();
  await storage.claim({ member: ALEX });
  await before?.(api, disk);
  await render(Shell, {
    imports: [
      getTranslocoTestingModule({
        langs: { fr: {}, 'history/fr': french, 'cupboard/fr': cupboard, 'notebook/fr': notebook },
      }),
    ],
    providers: [
      provideHttpClient(),
      provideRouter(ROUTES),
      provideTranslocoScope('history', 'cupboard', 'notebook'),
      { provide: SessionStore, useValue: sessionStub() },
      { provide: DeviceStorage, useValue: storage },
    ],
  });
  TestBed.inject(DeviceOwner).id.set(ALEX.id);
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url, { state });
  TestBed.tick();
  return { api, disk, streams, router };
};
