import type { SessionStatus } from '@core/session/session-store';

export const isListHomeOpen = (status: SessionStatus): boolean => status === 'ready' || status === 'unreachable';

export const isListOpen = (status: SessionStatus): boolean => status === 'ready';
