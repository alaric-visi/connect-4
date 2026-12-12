import '@fontsource-variable/inter';
import './design/design.css';
import './app.css';
import { createComputerOpponent } from './ai/computer';
import { GameController } from './app/controller';
import { GameScreen } from './app/gameScreen';
import { readReplayLink } from './app/replayLink';
import { StatsRecorder } from './app/stats';
import { loadSaved, save } from './app/storage';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Missing #app element in index.html');

// ?renderer=svg forces the flat drawing of the machine instead of the 3D one.
const renderer = new URLSearchParams(location.search).get('renderer') === 'svg' ? 'svg' : 'webgl';

// Carry on where the last visit left off: setup, score and the game in progress.
// A replay link shows its game first; the game in progress waits until it's closed.
const saved = loadSaved();
const replay = readReplayLink(location.search);
const controller = new GameController({
  opponent: createComputerOpponent(),
  ...saved,
  waitToStart: replay !== null,
});
controller.subscribe(save);
const stats = new StatsRecorder();
controller.subscribe((snapshot) => {
  stats.observe(snapshot);
});
new GameScreen(root, controller, { renderer, replay });
