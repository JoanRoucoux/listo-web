import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class UpdateHold {
  #holders = 0;

  held(): boolean {
    return this.#holders > 0;
  }

  acquire(): () => void {
    let released = false;
    this.#holders += 1;

    return () => {
      if (!released) {
        released = true;
        this.#holders -= 1;
      }
    };
  }

  async during<T>(write: () => Promise<T>): Promise<T> {
    const release = this.acquire();
    try {
      return await write();
    } finally {
      release();
    }
  }
}
