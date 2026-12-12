# Plan

Rebuilding the single-file Three.js game as a TypeScript project, working on the
design, the UX and the game itself. Each phase ends with something that runs.

## Style guide: Figure 1

A labelled photograph of a Connect Four machine (a board, a linear actuator with
a sliding carriage, a chip dispenser and a control panel).

- **Mostly greyscale.** A black board, a grey concrete background, an off-white
  table and a silver aluminium rail. No glow, no neon, no fog.
- **One accent colour, used only for marking things.** Thin yellow boxes and
  arrows point at parts, like a figure in a technical paper. The same yellow marks
  the column being aimed at, the landing spot and the winning four.
- **Plain Helvetica-style text** in sentence case. Game status reads like a
  figure caption: "Fig. 1 — Move 9. Player two to drop."
- **The machine's parts are the controls.** The carriage slides along the rail
  to aim, the dispenser drops the disc, and the control panel's two buttons and
  single-digit number display give a second way to play.

## Decisions

- 3D with Three.js and a fixed front-on camera, with the plain HTML board kept
  as the fallback and the accessible structure.
- Grey discs (light and dark, with different rims) that can be told apart
  without colour. Yellow is kept for marking things.
- Plain TypeScript for the on-screen UI, with no framework.
- Online multiplayer is out of scope.

## Phase 0: Project setup ✅

- [x] Vite + TypeScript (strict), Three.js from npm
- [x] ESLint (type-aware), Prettier, Vitest, Playwright
- [x] Folders for the rules, computer player, app state, UI and styles
- [x] Font bundled with the project (Inter), no Google Fonts request
- [x] `npm run dev` and `npm test` work

## Phase 1: Game rules and a plain playable board ✅

- [x] Rules with no rendering code: play, undo, legal moves, draws, win
      detection that returns every winning cell (including five in a row and two
      lines at once)
- [x] Games recorded as column strings ("4453"): parse, write, replay
- [x] Controller states: human turn → computer turn → animating → over
- [x] Computer moves cancelled when the game changes (fixes the stray-move bug)
- [x] Original minimax ported as a stopgap opponent, playing either colour
- [x] Plain HTML board: column buttons with readable labels, arrow-key
      navigation, live announcements
- [x] Full games against a person or the computer, with tests for every win
      direction, edges, draws and undo

Done early, from later phases: undo, rematch where the loser starts, score, a
simple falling-disc animation, input queued during an animation (not dropped),
a shake when a column refuses a disc, and respect for reduced-motion settings.

## Phase 2: Design system and mockups ✅

- [x] Design settings measured from the Figure 1 photo (the yellow is #EBDB49):
      greys, the yellow, type sizes, line weights, arrow style, spacing, motion.
      In `src/design/tokens.ts` and `tokens.css`; a test keeps them in step and
      checks contrast
- [x] Reusable pieces: figure title and caption, label (box + arrow + text, in
      yellow or ink), push buttons, the single-digit display, control panel,
      results table, setup sheet
- [x] Final disc design: light (smooth, one fine ring) and dark (pale rim, two
      ridges), different in brightness and pattern
- [x] The machine drawn front-on from shared geometry, which Phase 3's 3D scene
      will use too (and the fallback when WebGL isn't available)
- [x] Mockups: first game with labels, your turn, the computer's turn, win and
      setup on desktop; your turn and a loss on a phone. In `design.html` and
      on the Design canvas
- [x] Mockups approved before any 3D work

Decisions made while designing:

- Discs never dim after a win: a dimmed light disc looks dark. The yellow box
  marks the winning line instead.
- Part names are Title Case, as in the photo ("Chip Dispenser"); everything
  else is sentence case.
- The control panel has Left, Right and Drop buttons, and its display shows the
  column the carriage is over. While the computer thinks, the display chases.
- The dispenser has a window showing the next disc: a turn indicator built into
  the machine.
- Players are named by disc: Light and Dark.
- On phones, the board fills the width and the rail runs off both edges; Play
  again replaces the control panel. Phase 4 gave phones two shorter labels and
  a caption that explains tapping.

## Phase 3: The 3D machine ✅

- [x] The board (with recessed discs between its plates), perforated rail and
      belt, carriage, dispenser tube with its window, uprights, base and feet,
      laid out from `src/design/geometry.ts`. The wall and table stay CSS behind
      a transparent canvas
- [x] Fixed front-on camera, tilted down 6°, framed to put the machine in the
      layout's box at any screen shape; no spinning between turns
- [x] The carriage glides on a spring to the aimed column; a disc falls under
      gravity, seen through the holes as it drops, and settles with a bounce
- [x] Labels and marks placed from where the 3D parts actually appear
- [x] Shared geometry and materials, everything disposed, and drawing only
      while something moves (no frames at all when idle)
- [x] The Figure 1 scene is now the live game screen: invisible column buttons
      over the board for pointer, keyboard and screen readers, working control
      panel, toolbar (a Menu on phones), caption, results and Play again
- [x] Falls back to the flat drawing without WebGL or if the graphics context
      is lost; `?renderer=svg` forces it

## Phase 4: Controls and game flow ✅

- [x] One way of aiming for every input (hover, arrow keys, panel buttons
      move the carriage; click, Enter or Space drops) (from Phase 3)
- [x] Touch: the first tap aims (carriage moves, landing ring shows), a second
      tap on the same column drops, a tap elsewhere moves the aim. A mouse
      still drops on the first click
- [x] Input made during an animation is queued
- [x] Setup sheet in a dialog: opponent, your colour, who starts or taking
      turns (from Phase 3; difficulty arrives with Phase 5)
- [x] Winning four marked with a label (from Phase 3)
- [x] Rematch where the loser starts, or the same player when not taking turns
- [x] Part labels on a first visit, fading after the first move, and
      remembered so they don't come back on the next visit
- [x] Phones get two short labels (Chip Dispenser, Linear Actuator) that fit
      the width, and the caption says how tapping works
- [x] Help (toolbar or H) brings the labels back until the next move
- [x] Landscape phones and short windows: the machine on the left, the control
      panel, Play again and caption in a column on the right
- [x] The control panel and results shrink on shorter laptop windows instead of
      running off the table
- [x] Focus returns to the board after Play again and after starting a game
- Dropped: the score on the control panel's display. The results table and the
  score line already show it, and the display reads better kept to one job
  (the column)

## Phase 5: Stronger computer opponent ✅

- [x] Bitboards (as pairs of 32-bit integers) and an exact solver: alpha-beta
      with null windows, remembered positions, centre-first and threat-first
      ordering, never handing over an immediate win
- [x] A heuristic search for the lower levels: iterative deepening to a time
      limit, scored by threats and which rows they're on
- [x] Search in a Web Worker; a cancelled move terminates it; falls back to the
      page if workers aren't available
- [x] Easy, Medium, Hard and Perfect levels, in the setup sheet; changing level
      resets the score
- [x] Perfect: an opening book for every position it can face before move 12
      (5,301 positions, built by `tools/book.c`), then live solving; in a lost
      position it puts the loss as far away as it can
- [x] Short minimum thinking pause (450 ms)
- [x] The level is named under the title, and the setup is remembered between
      visits
- [x] The setup sheet fits a phone without scrolling, and Start game stays in
      view on short screens

## Phase 6: Accessibility, performance and reliability ✅

- [x] Screen reader announcements for each move (from Phase 1)
- [x] Keyboard-only play (from Phase 1)
- [x] Column buttons over the 3D board name their contents (from Phase 3)
- [x] Audit of what screen readers get: axe-core in the browser tests (no
      violations), the accessibility tree reviewed, and fixes: a main landmark,
      a heading that names the game, a description of how to play on the board,
      option hints read as descriptions, and spoken feedback for Help, the
      control panel, undo, new games and refused drops
- [ ] A pass with VoiceOver and NVDA themselves: needs a person; the script is
      in ACCESSIBILITY.md
- [x] Reduced motion respected: no travel, falling, chasing or fading
- [x] Contrast measured against the real pixels behind every piece of text;
      the one failure (landscape Change settings, on the wall) fixed
- [x] Visible focus everywhere, including a ring on the board itself; tested
- [x] Windows high contrast: the chosen options and the panel's display stay
      visible
- [x] Every control at least 24 × 24 px; works from 320 px wide and at 200% zoom
- [x] 2D fallback when WebGL isn't available or its context is lost (from Phase 3)
- [x] Settings, score and the current game saved between visits
- [x] The page paints before Three.js loads: the 3D machine is its own chunk and
      fades in (first paint on a throttled phone: 3.7 s → 0.9 s)
- [x] Fixed: the column buttons and labels could sit in the wrong place after
      the 3D view's camera moved, until something else redrew the scene
- [x] The game carries on if a disc's landing is never reported; no memory or
      DOM growth over 75 games

## Phase 7: Extras ✅

- [x] Mechanical sound effects, synthesised with Web Audio (no audio files):
      the carriage ticking past each column, the latch, the disc's clack and
      bounces, a bell for a win, a knock for a refused drop, discs clattering out
      for a new game. A Sound switch in the toolbar, remembered
- [x] Shareable replay links (`?replay=4453`, `&first=dark`): Share replay after
      a game copies the link (the share sheet on phones); opening one plays the
      game back with Back, Play/Pause, Forward and the keyboard, and the game in
      progress waits untouched
- [x] Statistics: results per difficulty and for two players, winning streaks,
      the quickest win; undo-aware; a Statistics sheet with a two-press reset
- [x] Ready to deploy: the build works from any folder on any static host, with
      a Content Security Policy
- Not doing: an installable or offline version
