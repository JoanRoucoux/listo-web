import { vi } from 'vitest';

export type Reply = { status?: number; body?: unknown } | 'offline';

export type Call = { route: string; body: unknown };

export type FakeApi = {
  calls: Call[];
  routes: () => string[];
  on: (route: string, ...replies: Reply[]) => void;
  hold: (route: string) => (reply?: Reply) => void;
};

const respond = (reply: Reply): Promise<Response> => {
  if (reply === 'offline') {
    return Promise.reject(new TypeError('Failed to fetch'));
  }
  const status = reply.status ?? 200;
  const body = reply.body === undefined ? null : JSON.stringify(reply.body);
  const type = status < 400 ? 'application/json' : 'application/problem+json';

  return Promise.resolve(new Response(status === 204 ? null : body, { status, headers: { 'Content-Type': type } }));
};

export const fakeApi = (): FakeApi => {
  const replies = new Map<string, Reply[]>();
  const held = new Map<string, Promise<Reply>>();
  const calls: Call[] = [];

  vi.stubGlobal('fetch', (url: string, init: { method: string; body?: string | null }) => {
    const route = `${init.method} ${url}`;
    calls.push({ route, body: init.body ? JSON.parse(init.body) : undefined });
    const waiting = held.get(route);
    if (waiting) {
      held.delete(route);
      return waiting.then(respond);
    }
    const queue = replies.get(route);
    const reply = queue && queue.length > 1 ? queue.shift() : queue?.[0];

    return respond(reply ?? { status: 404 });
  });

  return {
    calls,
    routes: () => calls.map(({ route }) => route),
    on: (route, ...next) => replies.set(route, next),
    hold: (route) => {
      let release!: (reply: Reply) => void;
      held.set(route, new Promise<Reply>((resolve) => (release = resolve)));
      return (reply = {}) => release(reply);
    },
  };
};
