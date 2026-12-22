import { HttpErrorResponse } from '@angular/common/http';

import { ErrorCode, type Problem } from '@core/api-client/listoAPI.schemas';

export const problemStatus = (error: unknown): number | undefined =>
  error instanceof HttpErrorResponse ? error.status : undefined;

export const problemCode = (error: unknown): ErrorCode | undefined => {
  if (!(error instanceof HttpErrorResponse)) {
    return undefined;
  }
  const code = (error.error as Problem | null)?.code;
  return Object.values(ErrorCode).find((known) => known === code);
};
