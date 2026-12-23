import { ErrorCode } from '@core/api-client/listoAPI.schemas';
import { problemCode } from '@core/api-problem/problem-code';

export const MAX_STORE_NAME = 40;

export type StoreRefusal = 'exists' | 'limit' | 'unreachable';

export const storeRefusal = (error: unknown): StoreRefusal | undefined => {
  const code = problemCode(error);
  if (code === ErrorCode['store-not-found']) {
    return undefined;
  }
  if (code === ErrorCode['store-exists']) {
    return 'exists';
  }
  return code === ErrorCode['store-limit'] ? 'limit' : 'unreachable';
};
