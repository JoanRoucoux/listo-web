export type FakeFailure =
  'open' | 'blocked' | 'hang' | 'commit' | 'put' | 'gone' | 'delete-hang' | 'delete-blocked' | 'delete-throw';

type Handlers = { onsuccess?: () => void; onerror?: () => void; onblocked?: () => void; onupgradeneeded?: () => void };

export type FakeIndexedDb = {
  factory: IDBFactory;
  records: Map<string, unknown>;
  failing: Set<FakeFailure>;
  transactions: () => number;
  opened: () => number;
  deletions: () => number;
  interrupt: (event: 'versionchange' | 'close') => void;
  sever: () => void;
};

type Connection = {
  transaction: () => object;
  createObjectStore: () => void;
  close: () => void;
  closed: boolean;
  running: Set<Running>;
  onversionchange?: () => void;
  onclose?: () => void;
};

type Running = {
  objectStore: () => object;
  aborted: boolean;
  oncomplete?: () => void;
  onabort?: () => void;
  error?: unknown;
};

export const fakeIndexedDb = (): FakeIndexedDb => {
  const records = new Map<string, unknown>();
  const failing = new Set<FakeFailure>();
  const connections: Connection[] = [];
  let created = false;
  let transactions = 0;
  let opened = 0;
  let deletions = 0;
  let line = Promise.resolve();

  const transaction = (connection: Connection): object => {
    if (connection.closed) {
      throw new DOMException('closing', 'InvalidStateError');
    }
    transactions += 1;
    const requests: (() => void)[] = [];
    const written = new Map<string, unknown>();
    let cleared = false;
    let broken = false;
    const request = (act: () => unknown): Handlers & { result?: unknown } => {
      const asked: Handlers & { result?: unknown } = {};
      requests.push(() => {
        asked.result = act();
        asked.onsuccess?.();
      });
      return asked;
    };
    const store = {
      get: (key: string) => request(() => structuredClone(records.get(key))),
      put: (value: unknown, key: string) => {
        if (failing.has('put')) {
          throw new DOMException('full', 'QuotaExceededError');
        }
        return request(() => written.set(key, structuredClone(value)));
      },
      clear: () =>
        request(() => {
          cleared = true;
          written.clear();
        }),
    };
    const running: Running = { objectStore: () => store, aborted: false };
    connection.running.add(running);
    line = line.then(async () => {
      await Promise.resolve();
      for (let next = requests.shift(); next; next = requests.shift()) {
        try {
          next();
        } catch {
          broken = true;
        }
        await Promise.resolve();
      }
      connection.running.delete(running);
      if (running.aborted || failing.has('gone')) {
        running.error = new DOMException('lost', 'UnknownError');
        running.onabort?.();
        return;
      }
      if (broken || failing.has('commit')) {
        running.error = new DOMException('full', 'QuotaExceededError');
        running.onabort?.();
        return;
      }
      if (cleared) {
        records.clear();
      }
      written.forEach((value, key) => records.set(key, value));
      running.oncomplete?.();
    });
    return running;
  };

  const open = (): object => {
    opened += 1;
    const asked: Handlers & { result?: object; error?: unknown } = {};
    queueMicrotask(() => {
      if (failing.has('hang')) {
        return;
      }
      if (failing.has('open')) {
        asked.error = new DOMException('refused', 'InvalidStateError');
        asked.onerror?.();
        return;
      }
      if (failing.has('blocked')) {
        asked.onblocked?.();
        return;
      }
      const connection: Connection = {
        closed: false,
        running: new Set(),
        transaction: () => transaction(connection),
        createObjectStore: () => void (created = true),
        close: () => void (connection.closed = true),
      };
      connections.push(connection);
      asked.result = connection;
      if (!created) {
        asked.onupgradeneeded?.();
      }
      asked.onsuccess?.();
    });
    return asked;
  };

  const deleteDatabase = (): object => {
    deletions += 1;
    if (failing.has('delete-throw')) {
      throw new DOMException('refused', 'SecurityError');
    }
    const asked: Handlers = {};
    queueMicrotask(() => {
      if (failing.has('delete-hang')) {
        return;
      }
      if (failing.has('delete-blocked')) {
        asked.onblocked?.();
        return;
      }
      records.clear();
      created = false;
      asked.onsuccess?.();
    });
    return asked;
  };

  return {
    factory: { open, deleteDatabase } as unknown as IDBFactory,
    records,
    failing,
    transactions: () => transactions,
    opened: () => opened,
    deletions: () => deletions,
    sever: () => connections.forEach((connection) => connection.close()),
    interrupt: (event) =>
      connections
        .filter(({ closed }) => !closed)
        .forEach((connection) => {
          if (event === 'close') {
            connection.closed = true;
            connection.running.forEach((running) => (running.aborted = true));
          }
          connection[`on${event}`]?.();
        }),
  };
};
