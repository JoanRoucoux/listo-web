import { type Page } from '@playwright/test';

type Fake = {
  onopen: (() => void) | null;
  onmessage: ((message: { data: string }) => void) | null;
  readyState: number;
};

type StreamWindow = Window & { listoStreams: Fake[] };

export const fakeStream = (page: Page): Promise<unknown> =>
  page.addInitScript(() => {
    const streams: unknown[] = [];
    class FakeEventSource {
      readyState = 0;
      onopen: (() => void) | null = null;
      onmessage: ((message: { data: string }) => void) | null = null;
      onerror: (() => void) | null = null;

      constructor() {
        streams.push(this);
        setTimeout(() => {
          if (this.readyState === 0) {
            this.readyState = 1;
            this.onopen?.();
          }
        });
      }

      addEventListener(): boolean {
        return true;
      }

      close(): void {
        this.readyState = 2;
      }
    }
    Object.assign(window, { EventSource: FakeEventSource, listoStreams: streams });
  });

export const emit = (page: Page, event: object): Promise<void> =>
  page.evaluate((data) => {
    const stream = (window as unknown as StreamWindow).listoStreams.at(-1)!;
    stream.onmessage?.({ data });
  }, JSON.stringify(event));
