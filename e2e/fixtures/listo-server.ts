import { type APIRequestContext, type Route } from '@playwright/test';
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import { type AddressInfo } from 'node:net';

import { type Served, copyBuild } from './build';
import { type ListoApi, answer } from './listo-api';

export type ListoServer = {
  url: string;
  api: ListoApi;
  hanging: boolean;
  held: number;
  late: number;
  other?: { id: string; firstName: string };
  stop: () => void;
};

type Fulfilment = { status?: number; json?: unknown; body?: string; contentType?: string };

const bodyOf = async (request: IncomingMessage): Promise<string> => {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
  }
  return body;
};

const routeOf = (request: IncomingMessage, response: ServerResponse, body: string): Route =>
  ({
    request: () => ({
      method: () => request.method,
      url: () => `http://localhost${request.url}`,
      postDataJSON: () => (body ? JSON.parse(body) : null),
    }),
    fulfill: async ({ status = 200, json, body: text, contentType = 'application/json' }: Fulfilment) => {
      response.writeHead(status, { 'content-type': contentType });
      response.end(json === undefined ? text : JSON.stringify(json));
    },
    abort: async () => void response.socket?.destroy(),
  }) as unknown as Route;

const serveApi = async (server: ListoServer, request: IncomingMessage, response: ServerResponse): Promise<void> => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  const body = await bodyOf(request);
  if (pathname === '/api/session') {
    await new Promise((resolve) => setTimeout(resolve, server.late));
  }
  if (server.api.offline) {
    response.socket?.destroy();
  } else if (pathname === '/api/list/events') {
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.write(':\n\n');
  } else if (pathname === '/api/session' && server.hanging) {
    server.held += 1;
  } else if (pathname === '/api/session' && server.other) {
    const household = server.api.household;
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ state: 'ready', member: server.other, household }));
  } else {
    await answer(server.api, routeOf(request, response, body));
  }
};

const serveFile = (files: Map<string, Served>, request: IncomingMessage, response: ServerResponse): void => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  const file = files.get(pathname) ?? (files.get('/index.html') as Served);
  response.writeHead(200, file.headers).end(file.body);
};

export const serveListo = async (request: APIRequestContext, api: ListoApi): Promise<ListoServer> => {
  const files = await copyBuild(request);
  const listo: ListoServer = { url: '', api, hanging: false, held: 0, late: 0, stop: () => undefined };
  const server = createServer((asked, response) => {
    if (asked.url?.startsWith('/api/')) {
      void serveApi(listo, asked, response);
    } else {
      serveFile(files, asked, response);
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  listo.url = `http://localhost:${(server.address() as AddressInfo).port}`;
  listo.stop = () => {
    server.closeAllConnections();
    server.close();
  };
  return listo;
};
