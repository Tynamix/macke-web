# AGENTS.md

Guidance for AI coding agents working in this repository.

## Project overview

**macke-web** is a zero-dependency, mobile-first browser game: *Macke* (a variant of the dice game 10.000 / Farkle). Players take turns rolling 6 dice, select scoring dice, and race to 10,000 points. The UI language is German.

## Stack & structure

- Plain HTML/CSS/JS — no build step, no package.json, no frameworks.
- `index.html` — all three screens (setup, game, winner) in one file.
- `game.js` — single IIFE with a central `state` object; all game logic lives here, plus the style picker.
- `dice3d.js` — WebGL2 dice engine (precomputed rigid-body physics, shading, particles) and the audio helper `Snd`. Without WebGL the game falls back to a simple display.
- `style.css` — layout only, shared by all styles.
- `stile/<name>/` — one folder per visual style (`lack`, `comic`, `gummi`, `casino`): `style.css` (look, fonts), `skin.js` (`window.MackeSkin`: shaders, physics tuning, effect hooks), `klang.wav` (sound sprite), `fonts/` (local fonts with licenses).
- The style comes from `?stil=<name>`, else the last choice (`localStorage` key `macke-stil`), else `casino`. An inline script in `index.html` loads the matching files. A new style must be added to its color list there and to the `#styles` buttons.

## Running & testing

- No build or test suite. Open `index.html` directly in a browser or serve statically (e.g. `python3 -m http.server`).
- Verify changes manually in a mobile-sized viewport (the game targets phones; `#app` is max-width 540px).
- `game.js` exposes a debug API on `window.MackeGame` (`getState()`, `forceRoll(values)`) — use it for quick in-browser verification of game logic, and keep it working when touching roll/scoring code.
- `index.html` has a `window.onerror` handler that replaces the body with an error message — if you see that screen during development, check the console for the actual line number.

## Conventions

- Cache busting: `index.html` references all CSS and JS files with `?v=N` (also inside the two inline scripts). **Bump `N` in all of them whenever you change CSS or JS**; for a changed `klang.wav`, bump the `?v=` in `game.js`, otherwise mobile browsers serve stale assets.
- Game constants (`WIN_SCORE`, `DICE_COUNT`) are at the top of `game.js`.
- All user-facing strings are German; keep it that way.
- DOM references use `$` prefix variables; mutations go through small helper functions (`renderDice`, `updateScoreboard`, `updateStats`, `setControls`) — call these after state changes rather than touching the DOM ad hoc.
- The dice are drawn on the `#gl` canvas. The `.die-wrapper` buttons above them are invisible tap targets that the engine positions; keep them for touch and keyboard use.
- The running game is stored in `localStorage` (`macke-spiel`) and resumed by `resumeGame()`. Call `saveGame()` after every new state change; a roll is saved the moment it starts, so reloading cannot undo a bust. When the stored fields change, bump `v` there and in `loadGame()`. The setup rows live in `sessionStorage` (`macke-setup`).
- Use `later()` instead of `setTimeout` for anything that continues a turn; it is dropped when the player ends the game.
- The game decides the numbers, the engine only animates towards them. Never read a result from the physics.
- Sounds: `Snd.play(name, { v, rate, at })` plays a random slice listed in `MackeSkin.klang` and returns `false` if the file is not loaded; then play a `Snd.tone`/`Snd.noise` substitute. Use `Snd.hit` for dice impacts; it limits how many play per roll. Overall volume is `LAUTSTAERKE` in `dice3d.js`. The recordings were generated with ElevenLabs.
- No external requests at runtime: fonts and sounds are always local files.
- Player names are rendered via `escapeHtml()` — use it for any new user-controlled output.
- Commit style: short German conventional commits, e.g. `feat: kompaktes Scoreboard für viele Spieler`.

## Game rules implemented (for reference)

- 1 = 100 pts, 5 = 50 pts; three-of-a-kind: 3×1 = 1000, otherwise face × 100.
- Bust ("Macke") = turn scores 0; rolling all 6 dice scoring grants a fresh set of 6.
- Win at ≥ 10,000 points.
