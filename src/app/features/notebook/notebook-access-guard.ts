import type { SessionStatus } from '@core/session/session-store';

export const isNotebookOpen = (status: SessionStatus): boolean => status === 'ready';
