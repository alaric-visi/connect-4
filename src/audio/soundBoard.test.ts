// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundBoard, loadSoundOn } from './soundBoard';
import type { SoundName } from './synth';

/** Just enough of Web Audio to count what each sound starts. */
class FakeContext {
  static created = 0;
  static last: FakeContext | null = null;
  state: 'running' | 'suspended' = 'running';
  currentTime = 1;
  sampleRate = 8000;
  destination = node();
  started = 0;
  constructor() {
    FakeContext.created++;
    FakeContext.last = this;
  }
  createGain = () => ({ ...node(), gain: param() });
  createDynamicsCompressor = () => node();
  createBiquadFilter = () => ({ ...node(), type: '', frequency: param(), Q: param() });
  createBuffer = (_channels: number, length: number) => ({
    getChannelData: () => new Float32Array(length),
  });
  createBufferSource = () => ({ ...node(), buffer: null, start: this.#start, stop: this.#stop });
  createOscillator = () => ({
    ...node(),
    type: '',
    frequency: param(),
    start: this.#start,
    stop: this.#stop,
  });
  resume = () => Promise.resolve();
  close = () => Promise.resolve();
  #start = () => {
    this.started++;
  };
  #stop = () => this.started;
}

function node() {
  const self = { connect: (next: unknown) => next ?? self };
  return self;
}

function param() {
  const self = {
    value: 0,
    setValueAtTime: () => self,
    exponentialRampToValueAtTime: () => self,
  };
  return self;
}

describe('SoundBoard', () => {
  beforeEach(() => {
    localStorage.clear();
    FakeContext.created = 0;
    FakeContext.last = null;
    vi.stubGlobal('AudioContext', FakeContext);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('plays every sound once audio is unlocked', () => {
    const board = new SoundBoard(true);
    board.play('land');
    expect(FakeContext.created).toBe(0); // nothing before a click or key press
    board.unlock();
    const names: SoundName[] = [
      'step',
      'release',
      'land',
      'win',
      'draw',
      'refuse',
      'click',
      'clear',
    ];
    for (const name of names) {
      const before = FakeContext.last?.started ?? 0;
      board.play(name, name === 'clear' ? 20 : 1);
      expect(FakeContext.last?.started ?? 0, name).toBeGreaterThan(before);
    }
  });

  it('stays silent when turned off, and remembers the choice', () => {
    const board = new SoundBoard(true);
    board.on = false;
    board.unlock();
    board.play('win');
    expect(FakeContext.created).toBe(0);
    expect(loadSoundOn()).toBe(false);
    board.on = true;
    expect(loadSoundOn()).toBe(true);
    expect(FakeContext.created).toBe(1);
  });

  it('carries on silently without Web Audio', () => {
    vi.stubGlobal('AudioContext', undefined);
    const board = new SoundBoard(true);
    expect(() => {
      board.unlock();
      board.play('win');
    }).not.toThrow();
  });
});
