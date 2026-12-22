import type { SessionStatus } from '@core/session/session-store';

export const isAccountOpen = (status: SessionStatus): boolean => status === 'ready';
