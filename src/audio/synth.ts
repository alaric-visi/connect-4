/**
 * The machine's sounds, synthesised with Web Audio: no audio files to load.
 *
 * Each sound is a few short noise bursts and tones with fast envelopes, tuned to
 * suggest plastic and metal: the carriage ticking past each column, the latch
 * releasing a disc, the disc clacking onto the stack and bouncing, a bell for a
 * win. They take any `BaseAudioContext`, so they can also be rendered offline
 * (for listening to them all at once, or checking them in tests).
 */

export type SoundName = 'step' | 'release' | 'land' | 'win' | 'draw' | 'refuse' | 'click' | 'clear';

export interface Voice {
  readonly ctx: BaseAudioContext;
  readonly out: AudioNode;
  /** When to start, in the context's time. */
  readonly at: number;
  /** For the small variations that stop repeats sounding identical. */
  readonly random: () => number;
}

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

function noise(ctx: BaseAudioContext): AudioBuffer {
  let buffer = noiseBuffers.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // A fixed generator: the same hiss every time, and nothing for tests to vary.
    let seed = 1;
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      data[i] = seed / 2147483648 - 1;
    }
    noiseBuffers.set(ctx, buffer);
  }
  return buffer;
}

/** A gain that rises to `peak` in `attack` seconds and dies away over `decay`. */
function envelope(v: Voice, at: number, peak: number, attack: number, decay: number): GainNode {
  const gain = v.ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  gain.connect(v.out);
  return gain;
}

interface Burst {
  readonly delay?: number;
  readonly filter: BiquadFilterType;
  readonly frequency: number;
  readonly q?: number;
  readonly peak: number;
  readonly decay: number;
  readonly attack?: number;
}

function burst(v: Voice, spec: Burst): void {
  const at = v.at + (spec.delay ?? 0);
  const attack = spec.attack ?? 0.001;
  const source = v.ctx.createBufferSource();
  source.buffer = noise(v.ctx);
  const filter = v.ctx.createBiquadFilter();
  filter.type = spec.filter;
  filter.frequency.value = spec.frequency;
  filter.Q.value = spec.q ?? 1;
  source.connect(filter).connect(envelope(v, at, spec.peak, attack, spec.decay));
  source.start(at, v.random() * 0.8);
  source.stop(at + attack + spec.decay + 0.02);
}

interface Tone {
  readonly delay?: number;
  readonly type?: OscillatorType;
  readonly frequency: number;
  /** Glides to this frequency over the decay. */
  readonly to?: number;
  readonly peak: number;
  readonly decay: number;
  readonly attack?: number;
}

function tone(v: Voice, spec: Tone): void {
  const at = v.at + (spec.delay ?? 0);
  const attack = spec.attack ?? 0.002;
  const osc = v.ctx.createOscillator();
  osc.type = spec.type ?? 'sine';
  osc.frequency.setValueAtTime(spec.frequency, at);
  if (spec.to) osc.frequency.exponentialRampToValueAtTime(spec.to, at + attack + spec.decay);
  osc.connect(envelope(v, at, spec.peak, attack, spec.decay));
  osc.start(at);
  osc.stop(at + attack + spec.decay + 0.02);
}

/** The carriage passing a column: a small detent tick. */
function step(v: Voice): void {
  const wobble = 1 + (v.random() - 0.5) * 0.12;
  burst(v, { filter: 'bandpass', frequency: 2600 * wobble, q: 2, peak: 0.55, decay: 0.02 });
  tone(v, { frequency: 1250 * wobble, to: 900, peak: 0.1, decay: 0.014 });
}

/** The dispenser's latch letting a disc go. */
function release(v: Voice): void {
  burst(v, { filter: 'highpass', frequency: 1800, peak: 0.22, decay: 0.012 });
  burst(v, { delay: 0.022, filter: 'bandpass', frequency: 950, q: 2, peak: 0.2, decay: 0.03 });
  tone(v, { delay: 0.022, frequency: 320, to: 190, peak: 0.1, decay: 0.05 });
}

/** A disc hitting the stack; `strength` 0–1, smaller for bounces. */
function land(v: Voice, strength: number): void {
  const s = Math.min(1, Math.max(0.05, strength));
  const pitch = 1 + (1 - s) * 0.35 + (v.random() - 0.5) * 0.08;
  burst(v, { filter: 'highpass', frequency: 3200, peak: 0.16 * s, decay: 0.006 });
  burst(v, {
    filter: 'bandpass',
    frequency: 1500 * pitch,
    q: 1.3,
    peak: 0.42 * s,
    decay: 0.035 + 0.035 * s,
  });
  tone(v, { type: 'triangle', frequency: 175 * pitch, to: 120, peak: 0.3 * s, decay: 0.07 });
}

/** Two bell strikes, rising, after a relay's clunk. */
function win(v: Voice): void {
  land({ ...v }, 0.5);
  const bell = (delay: number, base: number) => {
    // A small bell's partials aren't harmonic; these ratios give a bright ding.
    for (const [ratio, peak] of [
      [1, 0.2],
      [2.76, 0.07],
      [5.4, 0.035],
    ] as const) {
      tone(v, { delay, frequency: base * ratio, peak, decay: 1.2 / ratio + 0.15, attack: 0.003 });
    }
  };
  bell(0.09, 1046.5); // C6
  bell(0.3, 1318.5); // E6
}

/** A full board and no winner: two quiet, level tones. */
function draw(v: Voice): void {
  tone(v, { frequency: 659.3, peak: 0.12, decay: 0.45 });
  tone(v, { delay: 0.22, frequency: 659.3, peak: 0.1, decay: 0.55 });
}

/** A drop that can't happen: a dull, low knock. */
function refuse(v: Voice): void {
  tone(v, { frequency: 150, to: 85, peak: 0.3, decay: 0.12 });
  burst(v, { filter: 'lowpass', frequency: 450, peak: 0.16, decay: 0.05 });
}

/** A push button on the control panel. */
function click(v: Voice): void {
  burst(v, { filter: 'highpass', frequency: 3500, peak: 0.12, decay: 0.005 });
  tone(v, { frequency: 230, to: 170, peak: 0.07, decay: 0.025 });
}

/** The board emptying for a new game: discs clattering out, fewer and softer. */
function clear(v: Voice, discs: number): void {
  const count = Math.min(12, Math.max(3, Math.round(discs / 2)));
  let delay = 0.02;
  for (let i = 0; i < count; i++) {
    land({ ...v, at: v.at + delay }, 0.75 - (i / count) * 0.6);
    delay += 0.03 + v.random() * 0.05;
  }
}

/** Plays `name` on `v`. `amount` is a landing's strength, or the discs cleared. */
export function playSound(v: Voice, name: SoundName, amount = 1): void {
  switch (name) {
    case 'step':
      step(v);
      break;
    case 'release':
      release(v);
      break;
    case 'land':
      land(v, amount);
      break;
    case 'win':
      win(v);
      break;
    case 'draw':
      draw(v);
      break;
    case 'refuse':
      refuse(v);
      break;
    case 'click':
      click(v);
      break;
    case 'clear':
      clear(v, amount);
      break;
  }
}

/** How long each sound lasts, roughly, in seconds (for rendering them offline). */
export const DURATION: Readonly<Record<SoundName, number>> = {
  step: 0.05,
  release: 0.1,
  land: 0.12,
  win: 1.4,
  draw: 0.8,
  refuse: 0.16,
  click: 0.05,
  clear: 0.7,
};
