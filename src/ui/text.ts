import { ROWS, cellAt, heightOf, playerOfMove } from '../engine';
import type { GameState, Player } from '../engine';
import type { Level } from '../ai/level';
import type { Settings, Snapshot } from '../app/controller';
import { winningLines } from '../design/geometry';

/** Against the computer: You and Computer. With two players: Light and Dark, after their discs. */
export function playerName(player: Player, settings: Settings): string {
  if (settings.mode === 'vs-computer') return player === settings.humanPlays ? 'You' : 'Computer';
  return player === 1 ? 'Light' : 'Dark';
}

export function levelName(level: Level): string {
  return { easy: 'Easy', medium: 'Medium', hard: 'Hard', perfect: 'Perfect' }[level];
}

/** Under the title: the difficulty or mode being played. */
export function subtitleText(settings: Settings): string {
  return settings.mode === 'vs-computer'
    ? `${levelName(settings.level)} difficulty`
    : 'Two players';
}

/** The colour of a player's discs, for anywhere colour helps tell them apart. */
export function discName(player: Player): string {
  return player === 1 ? 'light' : 'dark';
}

/** "a row", "a column" or "a diagonal", for the first winning line. */
export function lineName(game: GameState): string {
  if (game.outcome.kind !== 'win') return '';
  const line = winningLines(game.outcome.cells)[0];
  const [a, b] = line ?? [];
  if (!a || !b) return 'four in a row';
  if (a.row === b.row) return 'a row';
  if (a.col === b.col) return 'a column';
  return 'a diagonal';
}

/** Who won, as a short phrase: "You win", "The computer wins", "Light wins". */
export function winnerText({ game, settings }: Pick<Snapshot, 'game' | 'settings'>): string {
  if (game.outcome.kind !== 'win') return '';
  const { winner } = game.outcome;
  if (settings.mode === 'vs-computer') {
    return winner === settings.humanPlays ? 'You win' : 'The computer wins';
  }
  return `${playerName(winner, settings)} wins`;
}

/** One line saying what's happening now. */
export function statusText(snapshot: Snapshot): string {
  const { game, settings, phase } = snapshot;
  if (game.outcome.kind === 'win') return `${winnerText(snapshot)} with ${lineName(game)}.`;
  if (game.outcome.kind === 'draw') return 'Draw. The board is full.';

  const computerToMove = settings.mode === 'vs-computer' && game.turn !== settings.humanPlays;
  if (phase === 'computer-turn' || computerToMove) return 'The computer is choosing…';
  if (settings.mode === 'vs-computer') return 'Your turn.';
  return `${playerName(game.turn, settings)}’s turn.`;
}

/** The move the caption counts: the one about to be made, or the last one once the game is over. */
export function moveNumber(game: GameState): number {
  return game.outcome.kind === 'in-progress' ? game.moves.length + 1 : game.moves.length;
}

/** The caption under the figure: "Move 9. Your turn." */
export function captionText(snapshot: Snapshot): string {
  return `Move ${moveNumber(snapshot.game)}. ${statusText(snapshot)}`;
}

/** What a screen reader hears after each change: the move just made, then the status. */
export function announcement(snapshot: Snapshot): string {
  const { lastMove, settings } = snapshot;
  const status = statusText(snapshot);
  if (!lastMove) return status;
  const who = playerName(lastMove.player, settings);
  return `${who} played column ${lastMove.at.col + 1}. ${status}`;
}

/** The caption while watching a replay: "Replay: move 9 of 31. Dark played column 4." */
export function replayCaption(game: GameState, total: number): string {
  const step = game.moves.length;
  if (step === 0) return `Replay: ${total} ${total === 1 ? 'move' : 'moves'}.`;
  const col = game.moves[step - 1] ?? 0;
  const who = discLabel(playerOfMove(game, step - 1));
  let text = `Replay: move ${step} of ${total}. ${who} played column ${col + 1}.`;
  if (game.outcome.kind === 'win') {
    text += ` ${discLabel(game.outcome.winner)} wins with ${lineName(game)}.`;
  } else if (game.outcome.kind === 'draw') {
    text += ' Draw. The board is full.';
  }
  return text;
}

function discLabel(player: Player): string {
  return player === 1 ? 'Light' : 'Dark';
}

/** Read out when Help is turned on: the labels it shows are only visual. */
export const HELP_TEXT =
  'Help. Drop discs to make four in a row: across, up and down, or diagonally. ' +
  'Choose a column with the arrow keys and press Enter, press 1 to 7, or tap a column twice. ' +
  'The dispenser at the top shows whose disc is next. Press H to hide the labels.';

/** Why a drop didn't happen, for screen readers. */
export function refusalText(snapshot: Snapshot, col: number): string {
  const { phase, game, settings } = snapshot;
  if (phase === 'over') return 'The game is over. Press N for a new game.';
  const computerNext = settings.mode === 'vs-computer' && game.turn !== settings.humanPlays;
  if (phase === 'computer-turn' || computerNext) return 'Wait for the computer’s move.';
  if (heightOf(game, col) >= ROWS) return `Column ${col + 1} is full.`;
  return 'Wait for the disc to land.';
}

/** The accessible name of a column button, including what's in it. */
export function columnLabel(game: GameState, col: number, settings: Settings): string {
  const height = heightOf(game, col);
  const name = `Column ${col + 1}`;
  if (height === 0) return `${name}, empty.`;

  const discs: string[] = [];
  for (let row = 0; row < height; row++) {
    const cell = cellAt(game, col, row);
    if (cell !== 0) discs.push(playerName(cell, settings));
  }
  const contents = `Bottom to top: ${discs.join(', ')}.`;
  if (height >= ROWS) return `${name}, full. ${contents}`;
  const left = ROWS - height;
  return `${name}, ${left} ${left === 1 ? 'space' : 'spaces'} left. ${contents}`;
}

/** The score on one line, for narrow screens: "You 2 · Computer 1 · Draws 0". */
export function scoreText({ score, settings }: Pick<Snapshot, 'score' | 'settings'>): string {
  const draws = `Draws ${score.draws}`;
  if (settings.mode === 'vs-computer') {
    const human = settings.humanPlays;
    const computer: Player = human === 1 ? 2 : 1;
    return `You ${score.wins[human]} · Computer ${score.wins[computer]} · ${draws}`;
  }
  return `Light ${score.wins[1]} · Dark ${score.wins[2]} · ${draws}`;
}
