type ScriptUrlRules = { createScriptURL: (url: string) => string };

type TrustedTypesFactory = {
  createPolicy: (name: string, rules: ScriptUrlRules) => { createScriptURL: (url: string) => unknown };
};

const SCRIPT = 'ngsw-worker.js';
const POLICY = 'listo-service-worker';

export const serviceWorkerScript = (): string => {
  const { trustedTypes } = globalThis as { trustedTypes?: TrustedTypesFactory };
  if (!trustedTypes) {
    return SCRIPT;
  }

  const policy = trustedTypes.createPolicy(POLICY, {
    createScriptURL: (url) => {
      if (url !== SCRIPT) {
        throw new TypeError(`Unexpected service worker script: ${url}`);
      }
      return url;
    },
  });

  return policy.createScriptURL(SCRIPT) as string;
};
