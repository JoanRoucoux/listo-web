import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ShownUndos {
  readonly count = signal(0);
}
