import { playSound } from './synth';
import type { SoundName } from './synth';

const KEY = 'connect-four:sound';

/** Whether sound was left on (the default) or turned off on an earlier visit. */
export function loadSoundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

function saveSoundOn(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Not remembered this time.
  }
}

/**
 * Plays the game's sounds. Sound only ever adds to what's on screen and in the
 * announcements, so if audio can't start (no Web Audio, autoplay rules, an
 * error) the game simply carries on silently.
 */
export class SoundBoard {
  #ctx: AudioContext | null = null;
  #out: GainNode | null = null;
  #on: boolean;
  #lastStep = 0;

  constructor(on = loadSoundOn()) {
    this.#on = on;
  }

  get on(): boolean {
    return this.#on;
  }

  set on(on: boolean) {
    this.#on = on;
    saveSoundOn(on);
    if (on) this.unlock();
  }

  /** Browsers only start audio after a click, tap or key press: call this from one. */
  unlock(): void {
    if (!this.#on || typeof AudioContext === 'undefined') return;
    try {
      if (!this.#ctx) {
        const ctx = new AudioContext();
        const out = ctx.createGain();
        out.gain.value = 0.6;
        out.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
        this.#ctx = ctx;
        this.#out = out;
      }
      if (this.#ctx.state === 'suspended') void this.#ctx.resume();
    } catch {
      this.#ctx = null;
      this.#out = null;
    }
  }

  /** Plays a sound now. `amount` is a landing's strength, or the number of discs cleared. */
  play(name: SoundName, amount = 1): void {
    const ctx = this.#ctx;
    const out = this.#out;
    if (!this.#on || !ctx || !out || ctx.state !== 'running') return;
    // The carriage can cross columns faster than ticks sound good.
    if (name === 'step') {
      if (ctx.currentTime - this.#lastStep < 0.035) return;
      this.#lastStep = ctx.currentTime;
    }
    try {
      playSound({ ctx, out, at: ctx.currentTime + 0.005, random: Math.random }, name, amount);
    } catch {
      // A sound that fails to play isn't worth interrupting the game for.
    }
  }

  dispose(): void {
    void this.#ctx?.close();
    this.#ctx = null;
    this.#out = null;
  }
}
