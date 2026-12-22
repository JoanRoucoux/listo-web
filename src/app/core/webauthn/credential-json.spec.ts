import { assertionJSON, attestationJSON } from './credential-json';

const bytes = (...values: number[]): ArrayBuffer => new Uint8Array(values).buffer;
const text = (value: string): ArrayBuffer => new TextEncoder().encode(value).buffer as ArrayBuffer;

const credential = (fields: Record<string, unknown>): PublicKeyCredential =>
  ({ id: 'Y3JlZA', rawId: text('cred'), type: 'public-key', ...fields }) as unknown as PublicKeyCredential;

describe('assertionJSON', () => {
  it('should encode every binary field as unpadded base64url, whatever the credential own toJSON returns', () => {
    const dashlaneLike = credential({
      authenticatorAttachment: 'platform',
      getClientExtensionResults: () => ({ credProps: { rk: true } }),
      response: {
        clientDataJSON: text('client'),
        authenticatorData: bytes(0xfb, 0xff),
        signature: text('sig'),
        userHandle: text('user'),
      },
      toJSON: () => ({ response: { clientDataJSON: {} }, clientExtensionsResults: {} }),
    });

    expect(assertionJSON(dashlaneLike)).toEqual({
      id: 'Y3JlZA',
      rawId: 'Y3JlZA',
      type: 'public-key',
      authenticatorAttachment: 'platform',
      clientExtensionResults: { credProps: { rk: true } },
      response: {
        clientDataJSON: 'Y2xpZW50',
        authenticatorData: '-_8',
        signature: 'c2ln',
        userHandle: 'dXNlcg',
      },
    });
  });

  it('should leave out what the authenticator did not give', () => {
    const bare = credential({
      authenticatorAttachment: null,
      response: {
        clientDataJSON: text('client'),
        authenticatorData: text('auth'),
        signature: text('sig'),
        userHandle: null,
      },
    });

    expect(assertionJSON(bare)).toEqual({
      id: 'Y3JlZA',
      rawId: 'Y3JlZA',
      type: 'public-key',
      clientExtensionResults: {},
      response: { clientDataJSON: 'Y2xpZW50', authenticatorData: 'YXV0aA', signature: 'c2ln' },
    });
  });
});

describe('attestationJSON', () => {
  it('should encode the attestation and carry the transports', () => {
    const created = credential({
      authenticatorAttachment: 'cross-platform',
      getClientExtensionResults: () => ({}),
      response: {
        clientDataJSON: text('client'),
        attestationObject: text('attest'),
        getTransports: () => ['internal', 'hybrid'],
      },
    });

    expect(attestationJSON(created)).toEqual({
      id: 'Y3JlZA',
      rawId: 'Y3JlZA',
      type: 'public-key',
      authenticatorAttachment: 'cross-platform',
      clientExtensionResults: {},
      response: { clientDataJSON: 'Y2xpZW50', attestationObject: 'YXR0ZXN0', transports: ['internal', 'hybrid'] },
    });
  });

  it('should send no transports when the authenticator cannot list them', () => {
    const created = credential({ response: { clientDataJSON: text('client'), attestationObject: text('attest') } });

    expect(attestationJSON(created).response.transports).toEqual([]);
  });
});
