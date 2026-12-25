import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

const KEY = 'listo-swipe-lessons';
const LESSONS = 3;

@Injectable({ providedIn: 'root' })
export class SwipeLesson {
  #storage = inject(DOCUMENT).defaultView!.localStorage;
  #given = false;

  take(): boolean {
    const count = Number(this.#storage.getItem(KEY));
    if (this.#given || count >= LESSONS) {
      return false;
    }
    this.#given = true;
    this.#storage.setItem(KEY, String(count + 1));
    return true;
  }

  learn(): void {
    this.#storage.setItem(KEY, String(LESSONS));
  }
}
