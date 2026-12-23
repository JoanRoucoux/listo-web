import type { SessionStatus } from '@core/session/session-store';

export const isMenuOpen = (status: SessionStatus): boolean => status === 'ready';
