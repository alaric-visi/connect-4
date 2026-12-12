import { COLUMNS, isOver, otherPlayer, replay as replayGame } from '../engine';
import type { Player } from '../engine';
import type { SceneAction, SceneProps } from '../design/scene';
import {
  captionText,
  columnLabel,
  moveNumber,
  playerName,
  replayCaption,
  scoreText,
  subtitleText,
  winnerText,
} from '../ui/text';
import { DEFAULT_SETTINGS } from './controller';
import type { Settings, Snapshot } from './controller';
import type { ReplayGame } from './replayLink';

/** What the screen adds to a controller snapshot: where people are aiming, and so on. */
export interface UiState {
  /** The column the yellow box marks on a person's turn. */
  readonly aim: number;
  /** Where the carriage sits; differs from `aim` while the computer is choosing. */
  readonly carriage: number;
  /** First-game labels on the machine's parts. */
  readonly partLabels: boolean;
  /** The person's last input was touch, so a first tap aims and a second drops. */
  readonly touch: boolean;
  /** On touch, the column a first tap aimed at; tapping it again drops. */
  readonly armed: number | null;
  readonly soundOn?: boolean;
  /** A replay link was just copied: Share replay says so for a moment. */
  readonly shared?: boolean;
}

/** A replay being watched: the game, and how far into it. */
export interface ReplayState extends ReplayGame {
  /** Moves shown so far, 0 to all of them. */
  readonly step: number;
  readonly playing: boolean;
}

function gameOverActions(ui: UiState): SceneAction[] {
  return [
    { id: 'play-again', label: 'Play again', primary: true },
    { id: 'share', label: ui.shared ? 'Link copied' : 'Share replay' },
    { id: 'settings', label: 'Change settings' },
  ];
}

/** The caption, with touch instructions when they help. */
function caption(snapshot: Snapshot, ui: UiState): string {
  if (snapshot.phase === 'human-turn' && ui.touch) {
    const move = `Move ${moveNumber(snapshot.game)}.`;
    if (ui.armed !== null) return `${move} Tap column ${ui.armed + 1} again to drop.`;
    if (ui.partLabels) return `${move} Tap a column to aim, then tap it again to drop.`;
  }
  return captionText(snapshot);
}

/** Turns a controller snapshot into what the scene draws. */
export function sceneProps(
  snapshot: Snapshot,
  ui: UiState,
  canDrop: (col: number) => boolean,
): SceneProps {
  const { game, settings, phase, score } = snapshot;
  const over = phase === 'over' || isOver(game);
  const humanTurn = phase === 'human-turn';

  const players: [Player, Player] =
    settings.mode === 'vs-computer'
      ? [settings.humanPlays, otherPlayer(settings.humanPlays)]
      : [1, 2];

  const labels: string[] = [];
  const disabled: boolean[] = [];
  for (let col = 0; col < COLUMNS; col++) {
    labels.push(columnLabel(game, col, settings));
    disabled.push(!canDrop(col));
  }

  return {
    game,
    carriageColumn: ui.carriage,
    aimColumn: humanTurn ? ui.aim : null,
    nextPlayer: over ? null : game.turn,
    partLabels: ui.partLabels,
    subtitle: subtitleText(settings),
    caption: caption(snapshot, ui),
    panel: {
      column: humanTurn ? ui.aim : null,
      thinking: phase === 'computer-turn',
      enabled: humanTurn,
    },
    results: {
      rows: players.map((player) => ({
        name: playerName(player, settings),
        player,
        wins: score.wins[player],
      })),
      draws: score.draws,
    },
    scoreLine: scoreText(snapshot),
    winLabel: { title: 'Four in a Row', detail: winnerText(snapshot) },
    showWin: phase === 'over',
    showPlayAgain: phase === 'over',
    actions: phase === 'over' ? gameOverActions(ui) : [],
    columns: { labels, disabled },
    touch: ui.touch,
    soundOn: ui.soundOn ?? true,
  };
}

/** Players in a replay are named by disc, whoever played them. */
const REPLAY_SETTINGS: Settings = { ...DEFAULT_SETTINGS, mode: 'two-players' };

/**
 * What the scene draws while a replay is being watched: the replayed board and
 * its controls, with the session's own score left as it is.
 */
export function replayProps(snapshot: Snapshot, replay: ReplayState, ui: UiState): SceneProps {
  const game = replayGame(replay.moves.slice(0, replay.step), replay.firstPlayer);
  const atEnd = replay.step === replay.moves.length;
  const lastCol = game.moves.at(-1);
  const labels: string[] = [];
  for (let col = 0; col < COLUMNS; col++) labels.push(columnLabel(game, col, REPLAY_SETTINGS));
  const replayed = { ...snapshot, game, settings: REPLAY_SETTINGS };
  return {
    ...sceneProps(snapshot, ui, () => false),
    game,
    carriageColumn: lastCol ?? 3,
    aimColumn: null,
    nextPlayer: isOver(game) ? null : game.turn,
    partLabels: false,
    subtitle: 'Replay',
    caption: replayCaption(game, replay.moves.length),
    panel: { column: lastCol ?? null, thinking: false, enabled: false },
    winLabel: { title: 'Four in a Row', detail: winnerText(replayed) },
    showWin: game.outcome.kind === 'win',
    showPlayAgain: false,
    actions: [
      { id: 'replay-back', label: 'Back' },
      {
        id: 'replay-play',
        label: replay.playing ? 'Pause' : atEnd ? 'Watch again' : 'Play',
        primary: true,
      },
      { id: 'replay-forward', label: 'Forward' },
      { id: 'replay-close', label: 'Close replay' },
    ],
    columns: { labels, disabled: labels.map(() => true) },
  };
}
