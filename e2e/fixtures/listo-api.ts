import { type Page, type Route } from '@playwright/test';

import { type ListState, ME, SAM, answerList, listState } from './listo-list';
import { fakeStream } from './listo-stream';

type State = 'signed-out' | 'enrolling' | 'without-household' | 'ready';
type Kind = 'founder' | 'invitation' | 'recovery';
type Passkey = { id: string; label: string; createdAt: string; lastUsedAt?: string; current: boolean };
type Member = { id: string; firstName: string; self: boolean; joinedAt: string };

export type ListoApi = ListState & {
  state: State;
  kind: Kind;
  firstName: string;
  household?: { id: string; name: string };
  store: { id: string; name: string; aisles: string[] };
  members: Member[];
  passkeys: Passkey[];
  links: Record<string, { kind: Kind; used: boolean }>;
  recoveryCode: string;
  failing: Set<string>;
  offline: boolean;
  requests: string[];
};

const HOUSEHOLD_ID = '00000000-0000-0000-0000-0000000000a1';
const STORE_ID = '00000000-0000-0000-0000-0000000000b1';

export const listoApi = (overrides: Partial<ListoApi> = {}): ListoApi => ({
  state: 'signed-out',
  kind: 'founder',
  firstName: '',
  store: { id: STORE_ID, name: 'Lidl', aisles: ['fruits-vegetables', 'fresh', 'grocery', 'frozen', 'hygiene'] },
  members: [],
  passkeys: [],
  links: { 'founder-token': { kind: 'founder', used: false } },
  recoveryCode: '4F7K-2QMD-9XHT',
  failing: new Set(),
  offline: false,
  requests: [],
  ...listState(),
  ...overrides,
});

export const member = (): ListoApi => {
  const api = listoApi({
    state: 'ready',
    firstName: 'Alex',
    household: { id: HOUSEHOLD_ID, name: 'Maison' },
    members: [
      { id: ME.id, firstName: 'Alex', self: true, joinedAt: '2026-11-15T10:00:00Z' },
      { id: SAM.id, firstName: 'Sam', self: false, joinedAt: '2026-11-16T10:00:00Z' },
    ],
  });
  api.passkeys = [
    { id: 'aXBob25l', label: 'iPhone d’Alex', createdAt: '2026-11-15T10:00:00Z', current: true },
    { id: 'aXBhZA', label: 'iPad d’Alex', createdAt: '2026-11-16T10:00:00Z', current: false },
  ];
  return api;
};

const session = (api: ListoApi): object => ({
  state: api.state,
  member: { id: ME.id, firstName: api.firstName },
  ...(api.household ? { household: api.household } : {}),
  ...(api.state === 'enrolling'
    ? { enrolment: { kind: api.kind, passkeyCreated: api.passkeys.some(({ current }) => current) } }
    : {}),
});

const problem = (route: Route, status: number, code?: string): Promise<void> =>
  route.fulfill({ status, contentType: 'application/problem+json', body: JSON.stringify({ status, code }) });

const creationOptions = (api: ListoApi): object => ({
  rp: { id: 'localhost', name: 'Listo' },
  user: { id: Buffer.from(api.firstName).toString('base64url'), name: api.firstName, displayName: api.firstName },
  challenge: Buffer.from('challenge').toString('base64url'),
  pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
  authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  excludeCredentials: api.passkeys.map(({ id }) => ({ type: 'public-key', id })),
});

const usable = (api: ListoApi, token: string): { kind: Kind; used: boolean } | undefined =>
  api.links[token]?.used === false ? api.links[token] : undefined;

type Body = ReturnType<ReturnType<Route['request']>['postDataJSON']>;
type Handler = (api: ListoApi, route: Route, body: Body) => Promise<void>;

const handlers: Record<string, Handler> = {
  'GET /session': (api, route) => {
    return api.state === 'signed-out' ? problem(route, 401) : route.fulfill({ json: session(api) });
  },
  'POST /enrolments/preview': (api, route, body) => {
    const link = usable(api, body.token);
    if (!link) {
      return problem(route, 422, 'enrolment-link-unusable');
    }
    const invitation = link.kind === 'invitation' ? { inviterFirstName: 'Alex', householdName: 'Maison' } : {};
    return route.fulfill({ json: { kind: link.kind, ...invitation } });
  },
  'POST /enrolments': (api, route, body) => {
    const link = usable(api, body.token);
    if (!link) {
      return problem(route, 422, 'enrolment-link-unusable');
    }
    Object.assign(api, { state: 'enrolling', kind: link.kind, firstName: body.firstName });
    return route.fulfill({ status: 204 });
  },
  'POST /recovery': (api, route, body) => {
    if (body.code.replace(/[^a-z0-9]/gi, '').toUpperCase() !== api.recoveryCode.replaceAll('-', '')) {
      return problem(route, 422, 'recovery-code-refused');
    }
    Object.assign(api, { state: 'enrolling', kind: 'recovery' });
    api.passkeys = api.passkeys.map((passkey) => ({ ...passkey, current: false }));
    return route.fulfill({ status: 204 });
  },
  'POST /webauthn/register/options': (api, route) => {
    return route.fulfill({ json: creationOptions(api) });
  },
  'POST /webauthn/register': (api, route, body) => {
    api.passkeys.push({
      id: body.publicKey.credential.rawId,
      label: body.publicKey.label,
      createdAt: new Date().toISOString(),
      current: api.state === 'enrolling',
    });
    return route.fulfill({ json: { success: true } });
  },
  'POST /webauthn/authenticate/options': (_api, route) => {
    return route.fulfill({
      json: {
        challenge: Buffer.from('challenge').toString('base64url'),
        rpId: 'localhost',
        userVerification: 'required',
      },
    });
  },
  'POST /login/webauthn': (api, route, body) => {
    const known = api.passkeys.find(({ id }) => id === body.rawId);
    if (!known) {
      return problem(route, 401);
    }
    api.passkeys = api.passkeys.map((passkey) => ({ ...passkey, current: passkey === known }));
    api.state = api.household ? 'ready' : 'without-household';
    return route.fulfill({ json: { authenticated: true, redirectUrl: '/' } });
  },
  'POST /enrolments/completion': (api, route) => {
    api.state = api.household || api.kind === 'invitation' ? 'ready' : 'without-household';
    if (api.kind === 'invitation') {
      api.household = { id: HOUSEHOLD_ID, name: 'Maison' };
    }
    for (const link of Object.values(api.links)) {
      link.used ||= link.kind === api.kind;
    }
    return route.fulfill({ json: { code: api.recoveryCode } });
  },
  'POST /logout': (api, route) => {
    api.state = 'signed-out';
    return route.fulfill({ status: 204 });
  },
  'POST /household': (api, route, body) => {
    api.household = { id: HOUSEHOLD_ID, name: body.name };
    api.store = { id: STORE_ID, name: body.storeName, aisles: body.aisles };
    api.members = [{ id: ME.id, firstName: api.firstName, self: true, joinedAt: new Date().toISOString() }];
    api.state = 'ready';
    return route.fulfill({ status: 201, json: api.household });
  },
  'GET /household/members': (api, route) => {
    return route.fulfill({ json: api.members });
  },
  'POST /household/invitations': (api, route) => {
    api.links['invitation-token'] = { kind: 'invitation', used: false };
    return route.fulfill({ status: 201, json: { token: 'invitation-token', expiresAt: '2026-12-29T10:00:00Z' } });
  },
  'GET /store': (api, route) => {
    return route.fulfill({ json: api.store });
  },
  'PUT /store/aisles': (api, route, body) => {
    if (String(api.store.aisles) !== String(body.aisles)) {
      api.list.revision += 1;
    }
    api.store = { ...api.store, aisles: body.aisles };
    return route.fulfill({ json: api.store });
  },
  'GET /passkeys': (api, route) => {
    return route.fulfill({ json: api.passkeys });
  },
  'POST /recovery-code': (api, route) => {
    api.recoveryCode = '7HJK-3MNP-5RST';
    return route.fulfill({ json: { code: api.recoveryCode } });
  },
};

const removePasskey = (api: ListoApi, route: Route, key: string): Promise<void> => {
  const id = /^DELETE \/passkeys\/(.+)$/.exec(key)?.[1];
  if (!id) {
    return problem(route, 404);
  }
  api.passkeys = api.passkeys.filter((passkey) => passkey.id !== id);
  return route.fulfill({ status: 204 });
};

const answer = async (api: ListoApi, route: Route): Promise<void> => {
  const request = route.request();
  const path = new URL(request.url()).pathname.replace('/api', '');
  const key = `${request.method()} ${path}`;
  api.requests.push(key);

  if (api.offline || api.failing.delete(key)) {
    return route.abort('connectionfailed');
  }

  const handler = handlers[key];
  if (handler) {
    return handler(api, route, request.postDataJSON());
  }
  return answerList(api, route, key, request.postDataJSON()) ?? removePasskey(api, route, key);
};

export const mockListoApi = async (page: Page, api: ListoApi): Promise<ListoApi> => {
  await fakeStream(page);
  await page.route('**/api/**', (route) => answer(api, route));
  return api;
};
