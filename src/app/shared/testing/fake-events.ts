import { vi } from 'vitest';

export class FakeEventSource {
  readyState = 0;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((message: { data: string }) => void) | null = null;
  #listeners = new Map<string, () => void>();

  constructor(readonly url: string) {}

  addEventListener(type: string, listener: () => void): void {
    this.#listeners.set(type, listener);
  }

  close(): void {
    this.readyState = 2;
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }

  send(event: object): void {
    this.onmessage?.({ data: JSON.stringify(event) });
  }

  ping(): void {
    this.#listeners.get('ping')?.();
  }

  fail(readyState: 0 | 2): void {
    this.readyState = readyState;
    this.onerror?.();
  }
}

export type FakeStreams = { all: FakeEventSource[]; last: () => FakeEventSource };

export const fakeEventSource = (): FakeStreams => {
  const all: FakeEventSource[] = [];
  vi.stubGlobal(
    'EventSource',
    class extends FakeEventSource {
      constructor(url: string) {
        super(url);
        all.push(this);
      }
    },
  );
  return { all, last: () => all.at(-1)! };
};
