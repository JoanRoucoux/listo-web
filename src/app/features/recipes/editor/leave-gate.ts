import { Injectable } from '@angular/core';

export type Leave = boolean | Promise<boolean>;

@Injectable()
export class LeaveGate {
  #ask: (() => Leave) | undefined;

  watch(ask: () => Leave): () => void {
    this.#ask = ask;
    return () => (this.#ask = undefined);
  }

  canLeave(): Leave {
    return this.#ask?.() ?? true;
  }
}
