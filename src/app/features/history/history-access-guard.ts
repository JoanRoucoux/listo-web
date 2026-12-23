import type { SessionStatus } from '@core/session/session-store';

export const isHistoryOpen = (status: SessionStatus): boolean => status === 'ready';
