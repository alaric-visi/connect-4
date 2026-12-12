import { isLevel } from '../ai/level';
import { COLUMNS, parseNotation, replay, toNotation } from '../engine';
import type { GameState } from '../engine';
import type { Score, Settings, Snapshot } from './controller';

/**
 * Remembers the setup, the score and the game in progress between visits.
 *
 * Storage can be missing, blocked or full (private browsing), so failures are
 * ignored, and anything stored that doesn't look right is left out: a bad
 * game starts a new one rather than breaking the page.
 */

const SETTINGS_KEY = 'connect-four:settings';
const GAME_KEY = 'connect-four:game';

export interface Saved {
  readonly settings: Partial<Settings>;
  /** The game in progress (or just finished), if there is one. */
  readonly game?: GameState;
  readonly score?: Score;
}

function read(key: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not remembered this time.
  }
}

function isPlayer(value: unknown): value is 1 | 2 {
  return value === 1 || value === 2;
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 1e6;
}

function readSettings(data: Record<string, unknown> | null): Partial<Settings> {
  if (!data) return {};
  const settings: { -readonly [K in keyof Settings]?: Settings[K] } = {};
  if (data.mode === 'vs-computer' || data.mode === 'two-players') settings.mode = data.mode;
  if (isPlayer(data.firstPlayer)) settings.firstPlayer = data.firstPlayer;
  if (isPlayer(data.humanPlays)) settings.humanPlays = data.humanPlays;
  if (typeof data.alternate === 'boolean') settings.alternate = data.alternate;
  if (isLevel(data.level)) settings.level = data.level;
  return settings;
}

function readGame(data: Record<string, unknown> | null): GameState | undefined {
  if (!data || typeof data.moves !== 'string' || !isPlayer(data.firstPlayer)) return undefined;
  try {
    const moves = parseNotation(data.moves);
    if (moves.some((col) => col < 0 || col >= COLUMNS)) return undefined;
    return replay(moves, data.firstPlayer);
  } catch {
    return undefined;
  }
}

function readScore(data: Record<string, unknown> | null): Score | undefined {
  const score = data?.score;
  if (typeof score !== 'object' || score === null) return undefined;
  const { light, dark, draws } = score as Record<string, unknown>;
  if (!isCount(light) || !isCount(dark) || !isCount(draws)) return undefined;
  return { wins: { 1: light, 2: dark }, draws };
}

export function loadSaved(): Saved {
  const game = read(GAME_KEY);
  const restored = readGame(game);
  const score = readScore(game);
  return {
    settings: readSettings(read(SETTINGS_KEY)),
    ...(restored ? { game: restored } : {}),
    ...(score ? { score } : {}),
  };
}

let lastWritten = '';

/** Saves a snapshot's settings, game and score. Cheap to call on every change. */
export function save(snapshot: Snapshot): void {
  const { settings, game, score } = snapshot;
  const record = {
    moves: toNotation(game.moves),
    firstPlayer: game.firstPlayer,
    score: { light: score.wins[1], dark: score.wins[2], draws: score.draws },
  };
  const text = JSON.stringify([settings, record]);
  if (text === lastWritten) return;
  lastWritten = text;
  write(SETTINGS_KEY, settings);
  write(GAME_KEY, record);
}
