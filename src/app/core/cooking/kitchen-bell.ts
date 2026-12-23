import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject } from '@angular/core';

const STRIKES = [0, 0.4, 0.8];
const PITCH = 880;
const LASTS = 0.25;
const BUZZ = [300, 100, 300, 100, 300];

@Injectable({ providedIn: 'root' })
export class KitchenBell {
  #window = inject(DOCUMENT).defaultView!;
  #audio: AudioContext | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => void this.#audio?.close());
  }

  arm(): void {
    const { AudioContext } = this.#window as Partial<typeof globalThis>;
    if (AudioContext) {
      this.#audio ??= new AudioContext();
      this.resume();
    }
  }

  resume(): void {
    void this.#audio?.resume();
  }

  ring(): void {
    this.resume();
    const audio = this.#audio;
    for (const after of audio ? STRIKES : []) {
      const at = audio!.currentTime + after;
      const tone = audio!.createOscillator();
      const volume = audio!.createGain();
      tone.frequency.value = PITCH;
      volume.gain.value = 0.3;
      tone.connect(volume);
      volume.connect(audio!.destination);
      tone.start(at);
      tone.stop(at + LASTS);
    }
    this.#window.navigator.vibrate?.(BUZZ);
  }
}
