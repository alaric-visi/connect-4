import { SoundBoard } from '../audio/soundBoard';
import { COLUMNS, ROWS, heightOf, legalMoves, playerOfMove, replay as replayGame } from '../engine';
import { SvgMachine } from '../design/machineView';
import type { MachineView } from '../design/machineView';
import { Scene } from '../design/scene';
import { h, prefersReducedMotion } from '../ui/dom';
import { HELP_TEXT, announcement, refusalText, replayCaption } from '../ui/text';
import type { GameController, Snapshot } from './controller';
import { replayProps, sceneProps } from './present';
import type { ReplayState, UiState } from './present';
import { replayLink, withoutReplay } from './replayLink';
import type { ReplayGame } from './replayLink';
import { SettingsDialog } from './settingsDialog';
import { StatsDialog } from './statsDialog';

/**
 * The live game: connects the controller to the Figure 1 scene.
 *
 * It owns the little state the controller doesn't: where people are aiming,
 * where the carriage is while the computer chooses, and whether the first-game
 * labels still show.
 */

export interface GameScreenOptions {
  /** 'svg' forces the flat drawing; otherwise the 3D machine when WebGL is available. */
  readonly renderer?: 'webgl' | 'svg';
  /** A game to watch first, from a replay link. The controller waits until it's closed. */
  readonly replay?: ReplayGame | null;
}

/** How often the carriage moves while the computer is choosing. */
const SCAN_MS = 620;

/** The longest the game waits for a disc to be shown landing. */
const DROP_TIMEOUT_MS = 4000;

/** The pause between moves when a replay plays, after each disc lands. */
const REPLAY_PAUSE_MS = 650;

/** How long Share replay says "Link copied". */
const SHARED_MS = 2500;

function landed(drop: Promise<void>): Promise<void> {
  return Promise.race([drop, new Promise<void>((resolve) => setTimeout(resolve, DROP_TIMEOUT_MS))]);
}

/** Remembers that the part labels have been seen, so they only appear unasked on a first visit. */
const LABELS_SEEN = 'connect-four:labels-seen';

function labelsSeen(): boolean {
  try {
    return localStorage.getItem(LABELS_SEEN) === '1';
  } catch {
    return false;
  }
}

function rememberLabelsSeen(): void {
  try {
    localStorage.setItem(LABELS_SEEN, '1');
  } catch {
    // Storage can be unavailable (private browsing, blocked cookies); labels just show again next time.
  }
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('input, select, textarea, [contenteditable]') !== null
  );
}

export class GameScreen {
  readonly #controller: GameController;
  readonly #scene: Scene;
  readonly #dialog: SettingsDialog;
  readonly #stats: StatsDialog;
  readonly #live = h('p', { class: 'sr-only', 'aria-live': 'polite', 'aria-atomic': 'true' });
  readonly #unsubscribe: () => void;
  #snapshot: Snapshot;
  #aim = 3;
  #hover: number | null = null;
  #scan = 3;
  #scanTimer = 0;
  /** Part labels show until the number of moves changes from this, then fade. */
  #partLabels = !labelsSeen();
  #labelsAtMove = 0;
  /** Whether the last input was touch: a first tap aims, a second on the same column drops. */
  #touch = window.matchMedia('(pointer: coarse)').matches;
  #armed: number | null = null;
  /** The last move announcement, so a snapshot that changes nothing says nothing. */
  #lastAnnouncement = '';
  /** Said before the next announcement: why the board just changed ("New game."). */
  #reason = '';
  readonly #sound = new SoundBoard();
  /** A replay being watched, or null when playing. */
  #replay: ReplayState | null = null;
  #replayTimer = 0;
  #replayBusy = false;
  #shared = false;
  #sharedTimer = 0;

  constructor(root: HTMLElement, controller: GameController, options: GameScreenOptions = {}) {
    this.#controller = controller;
    this.#snapshot = controller.snapshot;
    if (options.replay) this.#replay = { ...options.replay, step: 0, playing: false };

    // The page paints with the flat drawing (hidden) while Three.js loads in its
    // own chunk; the 3D machine then fades in, or the flat one if 3D can't start.
    const wants3d = options.renderer !== 'svg';
    this.#scene = new Scene({
      machine: new SvgMachine(),
      heading: true,
      handlers: {
        onColumnHover: (col) => {
          if (this.#replay) return;
          this.#touch = false;
          this.#hover = col;
          if (col !== null) this.#aim = col;
          this.#render();
        },
        onColumnFocus: (col) => {
          this.#setAim(col);
        },
        onColumnActivate: (col, input) => {
          if (this.#replay) {
            this.#sound.play('refuse');
            this.#say('This is a replay. Close it to play.');
            return;
          }
          if (input === 'touch') {
            this.#touch = true;
            this.#tap(col);
            return;
          }
          if (input === 'mouse') this.#touch = false;
          this.#setAim(col);
          this.#drop(col);
        },
        onUndo: () => {
          if (this.#replay) this.#replayBack();
          else this.#undo();
        },
        onNewGame: () => {
          this.#closeReplay();
          this.#newGame();
        },
        onAction: (id) => {
          this.#onAction(id);
        },
        onSettings: () => {
          this.#dialog.open(this.#snapshot.settings);
        },
        onPlayAgain: () => {
          this.#reason = 'New game. ';
          controller.rematch();
          this.#scene.focusBoard(this.#aim);
        },
        onHelp: () => {
          this.#toggleHelp();
        },
        onStats: () => {
          this.#stats.open();
        },
        onToggleSound: () => {
          this.#sound.on = !this.#sound.on;
          this.#say(this.#sound.on ? 'Sound on.' : 'Sound off.');
          this.#render();
        },
        onSound: (sound) => {
          this.#sound.play(sound.kind, sound.kind === 'land' ? sound.strength : 1);
        },
        panel: {
          onLeft: () => {
            if (this.#replay) return;
            this.#sound.play('click');
            this.#setAim(this.#aim - 1, true);
          },
          onRight: () => {
            if (this.#replay) return;
            this.#sound.play('click');
            this.#setAim(this.#aim + 1, true);
          },
          onDrop: () => {
            if (this.#replay) return;
            this.#sound.play('click');
            this.#drop(this.#aim);
          },
        },
      },
    });
    this.#dialog = new SettingsDialog((settings) => {
      this.#closeReplay();
      this.#reason = 'New game. ';
      controller.newGame(settings);
      this.#scene.focusBoard(this.#aim);
    });
    this.#stats = new StatsDialog((text) => {
      this.#say(text);
    });
    this.#scene.element.append(this.#dialog.element, this.#stats.element);
    root.replaceChildren(this.#scene.element, this.#live);

    // A disc normally lands in well under a second. If the view ever fails to
    // report it (a broken frame, a stalled tab), the game carries on anyway.
    controller.setAnimator((move) =>
      Promise.race([
        this.#scene.drop({ col: move.at.col, row: move.at.row, player: move.player }),
        new Promise<void>((resolve) => setTimeout(resolve, DROP_TIMEOUT_MS)),
      ]),
    );
    this.#unsubscribe = controller.subscribe((snapshot) => {
      this.#onSnapshot(snapshot);
    });
    document.addEventListener('keydown', this.#onKeyDown);
    // Browsers only allow sound once someone has clicked, tapped or pressed a key.
    document.addEventListener('pointerdown', this.#unlockSound, true);
    document.addEventListener('keydown', this.#unlockSound, true);
    this.#scene.observe();
    void document.fonts.ready.then(() => {
      this.#scene.layout();
    });
    if (wants3d) {
      this.#scene.element.classList.add('is-loading-3d');
      void this.#load3d();
    }
    if (this.#replay) {
      this.#render();
      this.#sayReplay();
      // Give the page a moment to settle (and 3D to arrive) before playing.
      this.#replayTimer = window.setTimeout(() => {
        this.#playReplay();
      }, 1200);
    }
  }

  get scene(): Scene {
    return this.#scene;
  }

  async #load3d(): Promise<void> {
    let machine: MachineView | null = null;
    try {
      const { createWebGLMachine } = await import('../render3d/machine3d');
      const webgl = createWebGLMachine();
      if (webgl) {
        webgl.onLost = () => {
          this.#scene.replaceMachine(new SvgMachine());
        };
        machine = webgl;
      }
    } catch (error) {
      // The chunk didn't load or 3D failed to start: keep the flat drawing.
      console.error(error);
    }
    if (machine) this.#scene.replaceMachine(machine);
    requestAnimationFrame(() => {
      this.#scene.element.classList.remove('is-loading-3d');
    });
  }

  #onSnapshot(snapshot: Snapshot): void {
    const previous = this.#snapshot;
    this.#snapshot = snapshot;
    if (this.#replay) return;
    const movesChanged =
      snapshot.game !== previous.game && snapshot.game.moves.length !== previous.game.moves.length;
    // Part labels fade at the next move (or undo, or new game) and are remembered as seen.
    if (this.#partLabels && snapshot.game.moves.length !== this.#labelsAtMove) {
      this.#partLabels = false;
      rememberLabelsSeen();
    }
    // A touch aim lasts until a disc is played.
    if (movesChanged || snapshot.game.moves.length === 0) this.#armed = null;
    if (snapshot.phase === 'computer-turn' && previous.phase !== 'computer-turn') this.#startScan();
    if (snapshot.phase !== 'computer-turn') this.#stopScan();
    // Keep the aim on a column with room after undo, new games and full columns.
    if (snapshot.phase === 'human-turn' && heightOf(snapshot.game, this.#aim) >= ROWS) {
      const open = legalMoves(snapshot.game);
      this.#aim = open.reduce(
        (best, col) => (Math.abs(col - this.#aim) < Math.abs(best - this.#aim) ? col : best),
        open[0] ?? this.#aim,
      );
    }
    this.#render();
    this.#playSounds(snapshot, previous);
    const said = announcement(snapshot);
    if (said !== this.#lastAnnouncement || this.#reason) {
      this.#lastAnnouncement = said;
      this.#say(this.#reason + said);
      this.#reason = '';
    }
  }

  readonly #unlockSound = (): void => {
    this.#sound.unlock();
  };

  /** The sounds of the game itself; the machine makes its own as it moves. */
  #playSounds(snapshot: Snapshot, previous: Snapshot): void {
    if (snapshot.phase === 'over' && previous.phase !== 'over') {
      this.#sound.play(snapshot.game.outcome.kind === 'win' ? 'win' : 'draw');
    }
    const cleared = previous.game.moves.length;
    if (snapshot.game.moves.length === 0 && cleared > 0 && snapshot.game !== previous.game) {
      this.#sound.play('clear', cleared);
    } else if (snapshot.game.moves.length < cleared) {
      this.#sound.play('click');
    }
  }

  /** Says something through the live region, even the same words as last time. */
  #say(text: string): void {
    if (this.#live.textContent !== text) {
      this.#live.textContent = text;
      return;
    }
    this.#live.textContent = '';
    requestAnimationFrame(() => {
      this.#live.textContent = text;
    });
  }

  #undo(): void {
    if (!this.#controller.canUndo()) {
      this.#say('There’s no move to take back.');
      return;
    }
    this.#reason = 'Move taken back. ';
    this.#controller.undo();
  }

  #newGame(): void {
    this.#reason = 'New game. ';
    this.#controller.newGame();
  }

  #ui(): UiState {
    const { phase } = this.#snapshot;
    let carriage = this.#aim;
    if (phase === 'computer-turn') carriage = this.#scan;
    else if (phase === 'human-turn' && this.#hover !== null) carriage = this.#hover;
    return {
      aim: this.#aim,
      carriage,
      partLabels: this.#partLabels,
      touch: this.#touch,
      armed: this.#armed,
      soundOn: this.#sound.on,
      shared: this.#shared,
    };
  }

  #render(): void {
    const snapshot = this.#snapshot;
    const { element } = this.#scene;
    if (this.#replay) {
      this.#scene.render(replayProps(snapshot, this.#replay, this.#ui()));
      element.dataset.phase = 'replay';
      element.dataset.moves = this.#replay.moves
        .slice(0, this.#replay.step)
        .map((col) => col + 1)
        .join('');
      return;
    }
    this.#scene.render(sceneProps(snapshot, this.#ui(), (col) => this.#controller.canDrop(col)));
    element.dataset.phase = snapshot.phase;
    element.dataset.moves = snapshot.game.moves.map((col) => col + 1).join('');
  }

  #onAction(id: string): void {
    switch (id) {
      case 'share':
        void this.#share();
        break;
      case 'replay-back':
        this.#replayBack();
        break;
      case 'replay-play':
        this.#toggleReplay();
        break;
      case 'replay-forward':
        this.#pauseReplay();
        void this.#replayForward();
        break;
      case 'replay-close':
        this.#closeReplay();
        break;
    }
  }

  // ------------------------------------------------------------------ Sharing

  /** Shares a link that replays this game: the share sheet on touch screens, else the clipboard. */
  async #share(): Promise<void> {
    const link = replayLink(this.#snapshot.game, location.href);
    if (this.#touch && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Connect Four',
          text: 'Watch this game of Connect Four.',
          url: link,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // No clipboard: open the replay itself, whose address is the link.
      location.assign(link);
      return;
    }
    this.#shared = true;
    this.#render();
    this.#say('Link copied. Anyone who opens it can watch this game.');
    window.clearTimeout(this.#sharedTimer);
    this.#sharedTimer = window.setTimeout(() => {
      this.#shared = false;
      this.#render();
    }, SHARED_MS);
  }

  // ------------------------------------------------------------------ Replays

  #setReplay(changes: Partial<ReplayState>): void {
    if (!this.#replay) return;
    this.#replay = { ...this.#replay, ...changes };
    this.#render();
  }

  #sayReplay(): void {
    const replay = this.#replay;
    if (!replay) return;
    const game = replayGame(replay.moves.slice(0, replay.step), replay.firstPlayer);
    this.#say(replayCaption(game, replay.moves.length));
  }

  /** Shows the next move landing, with its sounds. */
  async #replayForward(): Promise<void> {
    const replay = this.#replay;
    if (!replay || this.#replayBusy || replay.step >= replay.moves.length) return;
    this.#replayBusy = true;
    const step = replay.step + 1;
    this.#setReplay({ step });
    this.#sayReplay();
    const game = replayGame(replay.moves.slice(0, step), replay.firstPlayer);
    const col = replay.moves[step - 1] ?? 0;
    await landed(
      this.#scene.drop({ col, row: heightOf(game, col) - 1, player: playerOfMove(game, step - 1) }),
    );
    this.#replayBusy = false;
    if (this.#replay?.step === replay.moves.length) {
      if (game.outcome.kind === 'win') this.#sound.play('win');
      else if (game.outcome.kind === 'draw') this.#sound.play('draw');
      this.#setReplay({ playing: false });
    }
  }

  #replayBack(): void {
    const replay = this.#replay;
    if (!replay || replay.step === 0) return;
    this.#pauseReplay();
    this.#sound.play('click');
    this.#setReplay({ step: replay.step - 1 });
    this.#sayReplay();
  }

  #replayJump(step: number): void {
    this.#pauseReplay();
    this.#setReplay({ step });
    this.#sayReplay();
  }

  #playReplay(): void {
    const replay = this.#replay;
    if (!replay) return;
    window.clearTimeout(this.#replayTimer);
    if (replay.step >= replay.moves.length) this.#setReplay({ step: 0 });
    this.#setReplay({ playing: true });
    const tick = async () => {
      const current = this.#replay;
      if (!current?.playing) return;
      if (current.step >= current.moves.length) {
        this.#setReplay({ playing: false });
        return;
      }
      await this.#replayForward();
      if (this.#replay?.playing) {
        this.#replayTimer = window.setTimeout(() => void tick(), REPLAY_PAUSE_MS);
      }
    };
    void tick();
  }

  #pauseReplay(): void {
    window.clearTimeout(this.#replayTimer);
    if (this.#replay?.playing) this.#setReplay({ playing: false });
  }

  #toggleReplay(): void {
    if (this.#replay?.playing) {
      this.#pauseReplay();
      this.#say('Paused.');
    } else {
      this.#playReplay();
    }
  }

  /** Back to the game in progress, which has waited untouched. */
  #closeReplay(): void {
    if (!this.#replay) return;
    window.clearTimeout(this.#replayTimer);
    this.#replay = null;
    this.#replayBusy = false;
    try {
      history.replaceState(history.state, '', withoutReplay(location.href));
    } catch {
      // The address keeps the replay; reloading would show it again.
    }
    const before = this.#snapshot;
    this.#reason = 'Replay closed. ';
    this.#controller.start();
    if (this.#snapshot === before) {
      this.#render();
      this.#say(this.#reason + announcement(this.#snapshot));
      this.#reason = '';
    }
    this.#scene.focusBoard(this.#aim);
  }

  /**
   * Aims at a column. With `say`, a screen reader hears the new column when focus
   * isn't on the board (on the board, moving focus already says it).
   */
  #setAim(col: number, say = false): void {
    this.#aim = Math.min(COLUMNS - 1, Math.max(0, col));
    this.#scene.focusColumn(this.#aim);
    this.#render();
    if (say && !this.#scene.boardHasFocus) this.#say(`Column ${this.#aim + 1}`);
  }

  #drop(col: number): void {
    this.#armed = null;
    if (!this.#controller.drop(col)) this.#refuse(col);
  }

  #refuse(col: number): void {
    this.#scene.refuse();
    this.#sound.play('refuse');
    this.#say(refusalText(this.#snapshot, col));
  }

  /** Touch: the first tap on a column aims there, a second tap on it drops. */
  #tap(col: number): void {
    if (!this.#controller.canDrop(col)) {
      this.#refuse(col);
      return;
    }
    if (this.#armed === col) {
      this.#drop(col);
      return;
    }
    this.#armed = col;
    this.#setAim(col);
    this.#say(`Column ${col + 1}. Tap it again to drop.`);
  }

  #toggleHelp(): void {
    if (this.#partLabels) {
      this.#partLabels = false;
      rememberLabelsSeen();
      this.#say('Labels hidden.');
    } else {
      this.#partLabels = true;
      this.#labelsAtMove = this.#snapshot.game.moves.length;
      this.#say(HELP_TEXT);
    }
    this.#render();
  }

  // The carriage wanders while the computer chooses, as if it's thinking.
  #startScan(): void {
    this.#stopScan();
    this.#scan = this.#aim;
    if (prefersReducedMotion()) return;
    this.#scanTimer = window.setInterval(() => {
      const open = legalMoves(this.#snapshot.game).filter((col) => col !== this.#scan);
      this.#scan = open[Math.floor(Math.random() * open.length)] ?? this.#scan;
      this.#render();
    }, SCAN_MS);
  }

  #stopScan(): void {
    window.clearInterval(this.#scanTimer);
    this.#scanTimer = 0;
  }

  readonly #onKeyDown = (event: KeyboardEvent): void => {
    if (
      event.defaultPrevented ||
      event.altKey ||
      this.#dialog.isOpen ||
      this.#stats.isOpen ||
      isTyping(event.target)
    )
      return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      this.#undo();
      return;
    }
    if (event.ctrlKey || event.metaKey) return;

    const onButton = event.target instanceof HTMLButtonElement;
    if (this.#replay) {
      this.#onReplayKey(event, onButton);
      return;
    }
    const digit = Number(event.key);
    if (Number.isInteger(digit) && digit >= 1 && digit <= COLUMNS) {
      event.preventDefault();
      this.#setAim(digit - 1);
      this.#drop(digit - 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      this.#setAim(this.#aim + (event.key === 'ArrowLeft' ? -1 : 1), true);
    } else if (
      !onButton &&
      (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown')
    ) {
      event.preventDefault();
      this.#drop(this.#aim);
    } else if (event.key === 'u' || event.key === 'U') {
      this.#undo();
    } else if (event.key === 'n' || event.key === 'N') {
      this.#newGame();
    } else if (event.key === 'h' || event.key === 'H' || event.key === '?') {
      this.#toggleHelp();
    }
  };

  /** Keys while watching a replay: ← → step, Space plays or pauses, Home and End jump, Esc closes. */
  #onReplayKey(event: KeyboardEvent, onButton: boolean): void {
    const replay = this.#replay;
    if (!replay) return;
    const key = event.key;
    if (key === 'ArrowLeft' || key === 'u' || key === 'U') this.#replayBack();
    else if (key === 'ArrowRight') {
      this.#pauseReplay();
      void this.#replayForward();
    } else if (key === 'Home') this.#replayJump(0);
    else if (key === 'End') this.#replayJump(replay.moves.length);
    else if (key === 'Escape') this.#closeReplay();
    else if (key === 'n' || key === 'N') {
      this.#closeReplay();
      this.#newGame();
    } else if (!onButton && (key === ' ' || key === 'Enter' || key === 'k' || key === 'K')) {
      this.#toggleReplay();
    } else return;
    event.preventDefault();
  }

  dispose(): void {
    this.#stopScan();
    window.clearTimeout(this.#replayTimer);
    window.clearTimeout(this.#sharedTimer);
    document.removeEventListener('keydown', this.#onKeyDown);
    document.removeEventListener('pointerdown', this.#unlockSound, true);
    document.removeEventListener('keydown', this.#unlockSound, true);
    this.#sound.dispose();
    this.#unsubscribe();
    this.#scene.dispose();
  }
}
