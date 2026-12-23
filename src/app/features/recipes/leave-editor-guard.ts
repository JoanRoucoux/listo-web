import { type CanDeactivateFn } from '@angular/router';

export type Leavable = { canLeave: () => boolean | Promise<boolean> };

export const canLeaveEditor: CanDeactivateFn<Leavable> = (screen) => screen.canLeave();
