const WELCOME = 'welcome';
const INSTALL = 'install';

export const ONBOARDING_PATHS = {
  welcomeSegment: WELCOME,
  installSegment: INSTALL,
  welcome: `/${WELCOME}`,
  install: `/${INSTALL}`,
} as const;
