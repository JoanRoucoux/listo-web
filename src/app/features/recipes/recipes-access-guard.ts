import type { SessionStatus } from '@core/session/session-store';

export const isRecipesOpen = (status: SessionStatus): boolean => status === 'ready';
