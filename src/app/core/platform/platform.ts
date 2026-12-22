import { Injectable } from '@angular/core';

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

@Injectable({ providedIn: 'root' })
export class Platform {
  isInstalled(): boolean {
    return (
      (navigator as { standalone?: boolean }).standalone === true ||
      (globalThis.matchMedia?.('(display-mode: standalone)').matches ?? false)
    );
  }

  isIphone(): boolean {
    return navigator.userAgent.includes('iPhone');
  }

  passkeyIcon(): 'face-id' | 'key' {
    return this.isIphone() ? 'face-id' : 'key';
  }

  isIosBrowser(): boolean {
    const { userAgent, maxTouchPoints } = navigator;
    const isIos = /iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes('Macintosh') && maxTouchPoints > 1);

    return isIos && !this.isInstalled();
  }

  async share(url: string): Promise<ShareOutcome> {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ url });
        return 'shared';
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return 'cancelled';
        }
      }
    }
    return (await this.copy(url)) ? 'copied' : 'failed';
  }

  async copy(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
}
