# Connect Four

A Connect Four implementation in TypeScript featuring a Three.js 3D mechanical apparatus, an SVG fallback renderer, synthesized Web Audio sound effects, and an exact bitboard-based AI solver.

The interface is styled after a labelled technical diagram: a monochrome physical machine (perforated aluminium linear actuator, sliding carriage, chip dispenser, 7×6 board, and 7-segment control panel) where `#EBDB49` annotation yellow is reserved strictly for interactive state and callouts.

![Connect Four mid-game desktop view](docs/screenshots/desktop-gameplay.png)

## Features

- **Dual Renderers (`WebGLMachine` & `SvgMachine`)**: Loads the Three.js 3D scene asynchronously in a separate chunk and fades it in over a transparent canvas; automatically falls back to a front-on flat SVG drawing (`?renderer=svg` or when WebGL is unavailable).
- **Four-Level AI Opponent**: Ranges from beginner-friendly play to an exact solver backed by 49-bit split bitboards, alpha-beta negamax, transposition tables, and a 5,301-position opening book running inside a Web Worker.
- **Tactile & Synthesized Audio**: Procedural Web Audio sound effects (`step`, `release`, `land`, `win`, `draw`, `refuse`, `click`, `clear`) with zero external audio assets.
- **Accessible by Design (WCAG 2.2 AA)**: Roving `tabindex` keyboard board navigation, polite `aria-live` move and status announcements, touch two-tap aim/drop protection, `prefers-reduced-motion` support, and Windows forced-colors compatibility. See [ACCESSIBILITY.md](ACCESSIBILITY.md).
- **Local Persistence & Shareable Replays**: Saves setup, active game state, and per-difficulty statistics (wins, streaks, quickest win) in `localStorage`, plus zero-backend URL replay links (`?replay=4453`).

## Screenshots

|                 First-game part callouts                  |                Diagonal win & callout box                 |
| :-------------------------------------------------------: | :-------------------------------------------------------: |
| ![First-game labels](docs/screenshots/desktop-labels.png) | ![Winning line callout](docs/screenshots/desktop-win.png) |

|                        Setup dialog                         |                   Mobile portrait layout                    |
| :---------------------------------------------------------: | :---------------------------------------------------------: |
| ![Setup sheet dialog](docs/screenshots/settings-dialog.png) | ![Mobile portrait layout](docs/screenshots/mobile-game.png) |

## Getting Started

Requires **Node.js `^20.19.0` or `>=22.12.0`** (`.nvmrc` targets `22`).

```sh
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`):

- Append `?renderer=svg` to force the flat SVG apparatus instead of 3D WebGL.
- Open `/design.html` (or `/design.html?screen=win`) to inspect the Phase 2 design system tokens, typography specimens, and mockup artboards.

### Scripts

| Command                           | Description                                                  |
| --------------------------------- | ------------------------------------------------------------ |
| `npm run dev`                     | Start the Vite development server                            |
| `npm run build`                   | Type-check (`tsc -b`) and build static assets to `dist/`     |
| `npm run preview`                 | Serve the production `dist/` build locally                   |
| `npm test`                        | Run Vitest unit tests (`npm run test:watch` for watch mode)  |
| `npm run e2e`                     | Run Playwright browser and axe-core accessibility tests      |
| `npm run typecheck`               | Run TypeScript project references check (`tsc -b`)           |
| `npm run lint`                    | Run ESLint with type-aware TypeScript rules                  |
| `npm run format` / `format:check` | Format or verify formatting with Prettier                    |
| `npm run check`                   | Run `typecheck`, `lint`, `format:check`, and `test` together |

For E2E tests, install Playwright's Chromium (`npx playwright install chromium`) or point `PLAYWRIGHT_CHROMIUM_PATH` at an existing Chrome/Chromium binary.

## Controls

- **Mouse**: Hover a column to move the carriage and preview the landing ring; click to drop.
- **Touch**: First tap aims the carriage at a column; second tap on the same column drops the disc.
- **Keyboard**:
  - `1`–`7` drops directly into columns 1–7.
  - `←` / `→` moves the aim carriage (`Home` / `End` jump to edges when focused on the board); `Enter`, `Space`, or `↓` drops.
  - `U` or `Ctrl`/`Cmd+Z` undoes (against the computer, steps back to your previous turn).
  - `N` starts a new game; `H` or `?` toggles the machine part labels.
- **Control Panel**: Physical-style `Left`, `Right`, and `Drop` buttons with a 7-segment column readout (`-` chasing animation while the computer thinks).
- **Replay Mode**: `←` / `→` steps through moves, `Space` plays/pauses, `Home` / `End` jumps to start/end, `Esc` closes the replay.

## Technical Architecture

```text
src/
├── engine/     Pure, DOM-free game rules, immutable state, win/draw detection, "4453" notation
├── ai/         49-bit split bitboards, alpha-beta solver, heuristic search, opening book, Web Worker
├── app/        GameController state machine, generation guards, stats, replay links, localStorage
├── design/     Design tokens, SVG apparatus, callouts, 7-segment display, responsive Scene & review/
├── render3d/   Three.js 3D apparatus, procedural textures, spring/gravity motion, screen projection
├── audio/      Procedural Web Audio synthesizer & SoundBoard
└── ui/         DOM helpers, reduced-motion checks, screen-reader copy & live announcements
tools/          Offline C opening-book generator (book.c) and base-36 packer (pack-book.mjs)
e2e/            Playwright gameplay, design review, and WCAG/axe-core accessibility tests
```

### 1. Rules Engine (`src/engine/`)

`engine` has zero browser or DOM dependencies. `GameState` is immutable: `play()`, `undo()`, and `replay()` return new states, `outcome` records wins (including multi-line or >4-in-a-row wins) and draws, and `notation.ts` serializes/parses games as 1-based column digit strings (`"4453"`).

### 2. AI Engine & Exact Solver (`src/ai/`)

| Level       | Strategy                                                                                                 |
| ----------- | -------------------------------------------------------------------------------------------------------- |
| **Easy**    | Always takes immediate wins, blocks opponent's immediate wins 70% of the time, and mixes in loose moves. |
| **Medium**  | Depth-4 `HeuristicSearch`, randomly selecting among moves within a 3-point score band of the best.       |
| **Hard**    | Iterative heuristic search (~1s budget) switching to exact play from move 14 (`HARD_EXACT_FROM = 14`).   |
| **Perfect** | Exact play from move 1 using `openingBook.json` through 11 plies, then the live exact solver.            |

- **Bitboard Representation (`src/ai/position.ts`)**: Uses Pascal Pons's 7-bits-per-column layout (6 rows + 1 empty sentinel bit = 49 bits total). Because JavaScript bitwise operators operate on 32-bit integers, each bitboard is split into two 32-bit integers (`lo` for bits `0–31`, `hi` for bits `32–48`), writing results into a shared `out` object to avoid inner-loop allocations.
- **Exact Solver (`src/ai/solver.ts`)**: Negamax with alpha-beta pruning, null-window binary search on the score, centre-first (`[3, 2, 4, 1, 5, 0, 6]`) and threat-count move ordering, immediate-loss avoidance, and a prime-sized `TranspositionTable` storing low-32-bit keys and upper/lower score bounds.
- **Web Worker & Cancellation (`src/ai/worker.ts`, `src/ai/opponent.ts`)**: Search runs off the main thread in a Web Worker. Cancelling a pending move terminates the worker; environments without workers fall back to main-thread search with shorter deadlines.
- **Opening Book (`src/ai/openingBook.json`, `tools/`)**: Holds 5,301 canonical positions (deduplicated by `min(key, mirrorKey)`) packed as base-36 `key * 8 + column` tokens. To regenerate:

  ```sh
  cc -O3 -march=native -o book tools/book.c
  ./book first 11 > book-first.txt
  ./book second 10 > book-second.txt
  node tools/pack-book.mjs 11 book-first.txt book-second.txt > src/ai/openingBook.json
  ```

### 3. Controller & Race-Free Async Flow (`src/app/controller.ts`)

`GameController` tracks explicit phases (`human-turn` → `computer-turn` → `animating` → `over`) alongside a monotonic **generation counter**. Every asynchronous AI search and disc-drop animation promise captures the generation in which it started; resetting, undoing, or changing settings increments the generation, ensuring late responses or animations are ignored cleanly.

### 4. Dual-Renderer Scene & Projection (`src/design/`, `src/render3d/`)

Both `WebGLMachine` (`src/render3d/machine3d.ts`) and `SvgMachine` (`src/design/machineView.ts`) implement the `MachineView` contract (`render`, `drop`, `partRect`, `columnRect`, `cellPoint`, `unitsToClient`) derived from a single geometry specification (`src/design/geometry.ts`).

- In 3D mode, `WebGLMachine` uses a 22° FOV perspective camera with a 6° downward tilt (`TILT`), frames the apparatus into the CSS layout box (`src/render3d/framing.ts`), renders only on state or animation changes, drives the carriage with a critically damped spring (`SPRING = 190`), and animates disc drops with gravity and bounce (`GRAVITY = 150`, `BOUNCE = 0.28`).
- `Scene` (`src/design/scene.ts`) queries `partRect` / `columnRect` / `cellPoint` in client pixels so the SVG annotation overlay (aim boxes, landing rings, part callouts, winning line boxes) and invisible accessible column `<button>` targets stay pixel-aligned across `wide`, `narrow`, and `short` container-query layouts regardless of renderer.

### 5. Build, Security & Deployment

`npm run build` outputs a purely static bundle to `dist/` using relative paths (`base: './'` in `vite.config.ts`) and injects a strict Content Security Policy `<meta>` tag at build time (`default-src 'self'`, `script-src 'self'`, `worker-src 'self'`, `style-src 'self' 'unsafe-inline'`). No backend, cookies, or analytics are required.

## License

Released under the [MIT License](LICENSE).
