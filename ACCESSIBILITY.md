# Accessibility

The game aims to meet WCAG 2.2 AA, and to be fully playable by keyboard alone
and with a screen reader.

## What's checked automatically

`npm run e2e` runs these on desktop and phone sizes (`e2e/accessibility.spec.ts`
and `e2e/game.spec.ts`):

- **axe-core** (WCAG 2.0–2.2 A and AA rules, plus best practice) on the game, the
  menu, the setup sheet and a finished game: no violations.
- **Landmarks and names**: one `main`; the heading reads "Connect Four: Medium
  difficulty"; the board is a group with a short description of how to play.
- **Focus**: every Tab stop has a visible outline at least 2 px wide. On the board
  a light dashed ring sits outside the yellow aim box, because the aim box shows
  where a disc will go even without focus.
- **Announcements**: moves, the computer thinking, undo, new games, and why a drop
  didn't happen ("Column 3 is full.", "Wait for the computer's move.").
- **Windows high contrast** (forced colours): the chosen setup options keep a
  thick border in the system highlight colour.

Checked by hand during Phase 6, and worth repeating after visual changes:

- **Contrast**: text over the scene (the wall, the table, the 3D machine) was
  measured against the actual pixels behind it at five screen sizes, both
  renderers, during and after a game. Everything meets 4.5:1 (3:1 for large
  text). Design tokens are also checked in `src/design/tokens.test.ts`.
- **Target size**: every control is at least 24 × 24 CSS pixels.
- **Reflow and zoom**: the layout works from 320 px wide, and at 200% zoom on a
  laptop (the short layout).
- **Reduced motion**: no carriage travel, falling, chasing or fading.

## Screen reader test script

Automated tools can't tell you what it's like to play. Ten minutes with each
screen reader:

**VoiceOver** (macOS, Safari): Cmd+F5 to start; VO is Ctrl+Option.
**NVDA** (Windows, Firefox or Chrome): Insert or Caps Lock is the NVDA key.

1. Open the game. Navigate by heading (VO+Cmd+H, or H in NVDA). You should hear
   "Connect Four: Medium difficulty, heading level 1".
2. Tab to the board. You should hear the column, that it's empty, and the board's
   description (four in a row, arrow keys, Enter, 1 to 7). In NVDA, press Enter
   or Space here if it doesn't switch to focus mode on its own.
3. Press the right arrow twice. Each column should be read with its contents.
4. Press Enter. You should hear "You played column 6. The computer is choosing…"
   and then "Computer played column N. Your turn."
5. Press 4 while the computer is thinking. You should hear "Wait for the
   computer's move."
6. Press U. You should hear "Move taken back. Your turn."
7. Press H. The help text should be read; press H again for "Labels hidden."
8. Tab to the control panel's Move right button and press it. You should hear the
   new column number.
9. Open Settings. Each option should be read with its hint as a description
   ("Hard, radio button, … Rarely misses a threat"). Escape closes it and puts you
   back where you were.
10. Fill a column (two-player game, press 1 six times) and press 1 again. You
    should hear "Column 1 is full."
11. Play to a win. The win should be announced with the line ("Light wins with a
    column."), and Play again should be reachable by Tab.

On an iPhone with VoiceOver, also try double-tapping a column. On touch screens
the first tap aims and the second drops; VoiceOver should say "Column N. Tap it
again to drop." after the first.

## Sound and replays

Sound only ever adds to what's on screen and in the announcements; nothing
depends on hearing it, and the Sound switch in the toolbar turns it off (and is
remembered). Replays announce each move as it plays, and can be stepped through
with the keyboard (← →, Space, Home, End, Esc).

## Known limits

- The board is read column by column. There's no way yet to move through it as a
  grid, row by row.
- The labels that explain the machine's parts are visual; screen readers get the
  same information from the board's description and the Help announcement.
