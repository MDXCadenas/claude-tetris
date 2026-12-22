# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Tetris in vanilla JS + HTML5 Canvas. No dependencies, no build, no tests, no linter. README.md (Spanish) documents controls and customization. UI strings are in Spanish.

## Run

Open `index.html` directly, or serve locally (e.g. `python -m http.server`). No other commands exist.

## Architecture

Three files: `index.html` (DOM ids the script binds to: `board`, `next-canvas`, `score`, `lines`, `level`, `overlay*`, `restart-btn`, `skin-picker`), `style.css`, and `game.js` (all logic, loaded as a classic script with `'use strict'`).

`game.js` is a single global-state module (`board`, `current`, `next`, `score`, `lines`, `level`, ... declared with one `let`). Key points that span functions:

- Board is a `ROWS×COLS` matrix of ints; 0 = empty, 1–8 index into both the active skin's `colors` and `PIECES` (same index = same piece type).
- Piece lifecycle: `spawn()` (promotes `next`, detects game over via `collide`) → input/gravity moves → `lockPiece()` = `merge()` + `clearLines()` + `spawn()`.
- Gravity runs in `loop(ts)` via `requestAnimationFrame` with `dropAccum` vs `dropInterval`; `clearLines()` recalculates `level` and `dropInterval` (`max(100, 1000 - (level-1)*90)`). Pause/game over cancel the rAF (`animId`) and `togglePause()` restarts `loop`; `init()` doubles as restart.
- Rotation is clockwise-only with simple horizontal kicks (`[0,-1,1,-2,2]`), not SRS. Pieces are random per spawn (no 7-bag): type 8 (3x3 ring, `RING_CHANCE` 5%), otherwise uniform 1–7.
- Scoring: `LINE_SCORES[cleared] * level`, +1 per soft-drop cell, +2 per hard-drop cell, +`RING_BONUS * level` when the ring piece locks.
- Rendering: `draw()` redraws everything each frame (grid, board, ghost at the skin's `ghostAlpha`, current piece); `drawNext()` only runs on spawn and skin change.
- Skins: `SKINS` (retro default, neon, pastel, pixel) holds piece colors, grid color, `ghostAlpha` and block drawing; `drawBlock()` delegates to the active `skin`. `applySkin(name)` also sets `body[data-skin]`, which overrides the CSS color variables in `style.css` (use those variables, not literal colors, for new UI). Saved in `localStorage` `tetris.skin`. A new skin needs an entry in `SKINS`, a CSS block and a button in `#skin-picker`.
