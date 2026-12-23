const DELAYS = [1_000, 2_000, 5_000, 10_000, 30_000];

export const delayOf = (attempt: number): number => DELAYS[Math.min(attempt, DELAYS.length) - 1]!;

export class Pause {
  #woken = false;
  #end: (() => void) | undefined;

  arm(): void {
    this.#woken = false;
  }

  wake(): void {
    this.#woken = true;
    this.#end?.();
  }

  wait(attempts: number): Promise<void> {
    if (this.#woken) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        this.#end = undefined;
        resolve();
      };
      const timer = setTimeout(done, delayOf(attempts));
      this.#end = done;
    });
  }
}

export class Backoff {
  #attempts = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;

  later(retry: () => void): void {
    this.#attempts += 1;
    this.#timer = setTimeout(retry, delayOf(this.#attempts));
  }

  cancel(): void {
    clearTimeout(this.#timer);
  }

  reset(): void {
    this.cancel();
    this.#attempts = 0;
  }
}
