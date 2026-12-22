import { vi } from 'vitest';

import { serviceWorkerScript } from './service-worker-script';

type Rules = { createScriptURL: (url: string) => string };

describe('serviceWorkerScript', () => {
  afterEach(() => vi.unstubAllGlobals());

  const stubTrustedTypes = (): { name: () => string; rules: () => Rules } => {
    let name = '';
    let rules: Rules | undefined;
    vi.stubGlobal('trustedTypes', {
      createPolicy: (policyName: string, policyRules: Rules) => {
        name = policyName;
        rules = policyRules;
        return { createScriptURL: (url: string) => ({ trusted: policyRules.createScriptURL(url) }) };
      },
    });
    return { name: () => name, rules: () => rules as Rules };
  };

  it('should hand the worker over as a trusted script URL', () => {
    const policy = stubTrustedTypes();

    expect(serviceWorkerScript()).toEqual({ trusted: 'ngsw-worker.js' });
    expect(policy.name()).toBe('listo-service-worker');
  });

  it('should refuse to trust any other script', () => {
    const policy = stubTrustedTypes();
    serviceWorkerScript();

    expect(() => policy.rules().createScriptURL('evil.js')).toThrow('Unexpected service worker script: evil.js');
  });

  it('should keep the plain name where Trusted Types do not exist', () => {
    vi.stubGlobal('trustedTypes', undefined);

    expect(serviceWorkerScript()).toBe('ngsw-worker.js');
  });
});
