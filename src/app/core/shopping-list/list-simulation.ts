import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import type { ListItem } from '@core/api-client/listoAPI.schemas';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';
import { type Disk, memoryDisk } from '@core/storage/memory-storage-harness';

import {
  ALEX,
  type Answer,
  type Draw,
  type Household,
  SAM,
  STORE_IDS,
  drawOf,
  fakeHousehold,
} from './list-simulation-server';
import { ShoppingListStore } from './shopping-list-store';

export type Scenario = {
  loss: number;
  finishing: boolean;
  steps: number;
  pause: number;
  rest: number;
  size: number;
  removing?: boolean;
  restarting?: boolean;
  batching?: boolean;
};

type Network = { calm: boolean; down: boolean };

const immediate = (globalThis as unknown as { setImmediate: (done: () => void) => void }).setImmediate;
const NEW_NAMES = ['Quinoa', 'Tofu', 'Miso'];
const STEP_MS = 50;
const HUNG_REQUEST_MS = 10_000;
const DISK_MS = 30;

const run = async (milliseconds: number): Promise<void> => {
  for (let left = milliseconds; left > 0; left -= STEP_MS) {
    await vi.advanceTimersByTimeAsync(Math.min(STEP_MS, left));
    for (let turn = 0; turn < 3; turn += 1) {
      await new Promise<void>((resolve) => immediate(resolve));
    }
    TestBed.tick();
  }
};

const handle = (home: Household, method: string, url: string, body: never): Answer => {
  const { pathname, searchParams } = new URL(url, 'http://api');
  const [, , resource, part, id, tail] = pathname.split('/');
  const storeId = searchParams.get('storeId')!;
  if (resource === 'stores') {
    return home.stores();
  }
  if (resource === 'articles') {
    return { status: 200, body: home.articles() };
  }
  if (!part) {
    return home.snapshot(storeId);
  }
  const { taken, quantity, listId, forgottenItemIds } = body ?? ({} as Record<string, never>);
  if (part === 'completion') {
    return home.finish(ALEX, listId, forgottenItemIds);
  }
  if (!id) {
    return home.add(ALEX, body, storeId);
  }
  if (method === 'DELETE') {
    return home.remove(ALEX, id);
  }
  return tail ? home.take(ALEX, id, taken) : home.change(ALEX, id, quantity);
};

const stubNetwork = (home: Household, draw: Draw, network: Network, loss: number): void => {
  const lost = (): boolean => network.down || (!network.calm && draw.next() < loss);
  const latency = (): number => 5 + draw.int(300);

  let catalogueRead = false;
  vi.stubGlobal('fetch', (url: string, init: { method: string; body?: string; signal?: AbortSignal }) => {
    if (url.includes('/api/articles')) {
      if (catalogueRead) {
        return Promise.resolve(new Response(JSON.stringify(home.articles()), { status: 200 }));
      }
      catalogueRead = true;
    }
    return new Promise((resolve, reject) => {
      const fail = (): void => {
        if (draw.next() > 0.3) {
          reject(new TypeError('Failed to fetch'));
        }
      };
      init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      setTimeout(() => {
        if (lost()) {
          fail();
          return;
        }
        const { status, body } = handle(home, init.method, url, JSON.parse(init.body ?? 'null') as never);
        const type = status < 400 ? 'application/json' : 'application/problem+json';
        setTimeout(() => {
          if (lost()) {
            fail();
          } else {
            resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': type } }));
          }
        }, latency());
      }, latency());
    });
  });

  vi.stubGlobal(
    'EventSource',
    class {
      readyState = 0;
      onopen?: () => void;
      onmessage?: (message: { data: string }) => void;
      addEventListener = (): void => undefined;
      close = (): void => void (this.readyState = 2);

      constructor() {
        setTimeout(() => {
          this.readyState = 1;
          this.onopen?.();
        }, 30);
        home.listeners.push((event) =>
          setTimeout(
            () => {
              if (this.readyState === 1 && !network.down) {
                this.onmessage?.({ data: JSON.stringify(event) });
              }
            },
            5 + draw.int(900),
          ),
        );
      }
    },
  );
};

const actAsMember = (store: ShoppingListStore, draw: Draw, added: () => void, finishing: boolean): void => {
  const list = store.list();
  if (!list || draw.next() < 0.12) {
    if (store.stores().length) {
      store.select(draw.pick(store.stores()).id);
    }
    return;
  }
  const { id: listId, items } = list;
  const what = draw.next();
  if (!items.length || what < 0.35) {
    const quantity = 1 + draw.int(4);
    const articles = TestBed.inject(CatalogueStore).articles();
    added();
    store.add(
      draw.next() < 0.2
        ? { article: { name: draw.pick(NEW_NAMES), aisle: 'fresh', unit: 'piece' }, quantity }
        : { articleId: draw.pick(articles).id, quantity },
    );
    return;
  }
  const item = draw.pick(items);
  if (what < 0.75) {
    store.take(item.id, !item.takenAt);
  } else if (what < 0.87) {
    store.change(item.id, 1 + draw.int(9));
  } else if (what < 0.95 || !finishing) {
    store.remove(item.id);
  } else {
    void store.finish(
      listId,
      items.filter(() => draw.next() < 0.3).map((other) => other.id),
    );
  }
};

const actAsOther = (home: Household, draw: Draw, { finishing, removing, batching }: Scenario): void => {
  const storeId = draw.pick(home.live());
  if (batching && draw.next() < 0.25) {
    if (draw.next() < 0.3) {
      home.recipesChanged(SAM);
    } else {
      home.addSeveral(
        SAM,
        storeId,
        [draw.pick(home.articles()), draw.pick(home.articles())].map(({ id }) => id),
      );
    }
    return;
  }
  if (removing && draw.next() < 0.08) {
    home.removeStore(SAM, storeId);
    return;
  }
  const items = home.items(storeId);
  const what = draw.next();
  if (!items.length || what < 0.35) {
    const mutationId = crypto.randomUUID();
    home.add(
      SAM,
      draw.next() < 0.15
        ? { mutationId, quantity: 2, article: { name: draw.pick(NEW_NAMES), aisle: 'fresh', unit: 'piece' } }
        : { mutationId, quantity: 1 + draw.int(3), articleId: draw.pick(home.articles()).id },
      storeId,
    );
    return;
  }
  const item = draw.pick(items);
  if (what < 0.7) {
    home.take(SAM, item.id, !item.takenAt);
  } else if (what < 0.82) {
    home.change(SAM, item.id, 1 + draw.int(9));
  } else if (what < 0.95 || !finishing) {
    home.remove(SAM, item.id);
  } else {
    home.finish(
      SAM,
      home.listId(storeId),
      items.filter(() => draw.next() < 0.3).map((other) => other.id),
    );
  }
};

export const view = (items: readonly ListItem[]): string =>
  items
    .map(({ name, quantity, takenBy }) => `${name}:${quantity}:${takenBy?.id ?? '-'}`)
    .sort()
    .join(' ');

type Life = { store: ShoppingListStore; kill: () => void };

const boot = (draw: Draw, disk: Disk | undefined): Life => {
  const life = disk?.open(() => new Promise((resolve) => setTimeout(resolve, draw.int(DISK_MS))));
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      { provide: SessionStore, useValue: { status: signal('ready'), member: signal(ALEX) } },
      ...(life ? [{ provide: DeviceStorage, useValue: life.storage }] : []),
    ],
  });
  if (life) {
    TestBed.inject(DeviceOwner).claim({ member: ALEX });
  }
  const store = TestBed.inject(ShoppingListStore);
  TestBed.tick();
  return { store, kill: () => life?.kill() };
};

export type Outcome = {
  screen: string[];
  server: string[];
  additions: number;
  lost: number;
  applied: number[];
  removed: number;
  interrupted: number;
};

export const simulate = async (seed: number, scenario: Scenario): Promise<Outcome> => {
  const draw = drawOf(seed);
  const home = fakeHousehold(scenario.size);
  const network: Network = { calm: false, down: false };
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  stubNetwork(home, draw, network, scenario.loss);
  const disk = scenario.restarting ? memoryDisk() : undefined;
  let life: Life;
  let interrupted = 0;
  network.calm = true;
  life = boot(draw, disk);
  await run(1_000);
  network.calm = false;
  let additions = 0;

  for (let step = 0; step < scenario.steps; step += 1) {
    const turn = draw.next();
    if (scenario.restarting && draw.next() < 0.1) {
      interrupted += life.store.pending();
      life.kill();
      TestBed.resetTestingModule();
      life = boot(draw, disk);
    } else if (turn < 0.5) {
      actAsMember(life.store, draw, () => (additions += 1), scenario.finishing);
    } else if (turn < 0.9) {
      actAsOther(home, draw, scenario);
    } else if (scenario.loss) {
      network.down = !network.down;
      window.dispatchEvent(new Event(network.down ? 'offline' : 'online'));
    }
    TestBed.tick();
    await run(draw.next() < 0.3 ? 0 : draw.int(scenario.pause));
  }
  Object.assign(network, { calm: true, down: false });
  window.dispatchEvent(new Event('online'));
  while (life.store.pending()) {
    await run(1_000);
  }
  await run(HUNG_REQUEST_MS + scenario.rest);

  const screen: string[] = [];
  for (const storeId of home.live()) {
    life.store.select(storeId);
    await run(scenario.rest);
    screen.push(`${life.store.list()!.id} [${view(life.store.list()!.items)}] ${life.store.pending()} waiting`);
  }
  screen.push(
    life.store
      .stores()
      .map(({ id }) => id)
      .join(' '),
  );
  const server = home.live().map((id) => `${home.listId(id)} [${view(home.items(id))}] 0 waiting`);
  server.push(home.live().join(' '));
  const lost = [...home.refused].filter((mutationId) => !home.applied.has(mutationId)).length;
  const removed = Math.max(...home.live().map((id) => Number(id.slice(1)))) - STORE_IDS.length;
  const outcome = { screen, server, additions, lost, applied: [...home.applied.values()], removed, interrupted };
  vi.useRealTimers();
  TestBed.resetTestingModule();
  localStorage.clear();
  return outcome;
};
