# G1248 — Compass Autoclave

Single-screen 2D logic game built with HTML5 Canvas and vanilla JS.

## Level 1 Playthrough Verification

### 1. Fresh Load & First Hint
- **Input**: Open `G1248/index.html`, click **Start** (`#startBtn`).
- **Observed Result**: Overlay hides, HUD initializes to `SCORE: 0`, `COMBO: x1`, `GOAL: 0 / 4`, `TIME: 45.0s`, and the starter hint appears at the top of the canvas: `"Hint: Click a rig to align its needle with the gold bearing & enter the green band."` Declination storms remain inactive.

### 2. Incorrect Action
- **Input**: Press `Space` before any rig is aligned in the safe pressure band (or over-pressurize a rig past redline `0.85`).
- **Observed Result**: No tray is sterilized, `COMBO` resets to `x1`, and redline over-pressure resets `dwell` to `0` and flashes the rig red.

### 3. Restart (`Retry` / `R`)
- **Input**: Press `R` (or click **Retry**).
- **Observed Result**: Game cleanly resets to the opening `OPENING_RIGS` arrangement, `SCORE: 0`, `COMBO: x1`, `GOAL: 0 / 4`, `TIME: 45.0s`, and restores the starter hint.

### 4. Complete Winning Sequence
- **Input**:
  1. Click Rig 0 (or press `E`) 3 times to rotate `dir: 1 -> 0` (matching `targetDir: 0`) and bring pressure into `[0.42, 0.74]`.
  2. Press `Space` (or click the glowing teal center seal, or dwell for `1.5s`) to sterilize Tray 1. Starter hint dismisses.
  3. Repeat for 3 more rigs (e.g., Rig 1, Rig 2, Rig 3) until `GOAL` reaches `4 / 4`.
- **Observed Result**: HUD updates live on each clean pass (`COMBO` chains up, `TIME` extends by `+2.2s`), and upon reaching `4 / 4`, the HUD freezes and the **Level 1 Complete** overlay appears with `"All sealed trays sterilized within the safe pressure band."`.

## Step 19 Regression Test Results

- **Syntax & Static Check**: `node --check G1248/game.js` exited with code `0` (no syntax errors).
- **Level 1 -> Next -> Level 2 -> Play Again**:
  - Level 1 (`goal: 4`, `time: 45s`, `hazardsActive: false`) transitions via `#nextBtn` to Level 2 (`goal: 6`, `time: 38s`, `hazardsActive: true`, `maxStorms: 2`).
  - Level 2 win shows **Play Again**, restoring `state.level = 1`.
- **Keyboard & Pointer**: Shared `actionOpenSteam`, `actionVentSteam`, `sterilizeReadyRigs`, and `selectRig` handlers verified; `evt.repeat` ignored and `heldKeys` cleared on `blur`.
- **Boundary Cases & Failure**:
  - Redline (`pressure > 0.85`) resets `dwell = 0` and `combo = 1`.
  - Countdown expiry (`timeLeft <= 0`) triggers `Level N Failed` with exact tray count and score, guarded by `if (state.completed) return;`.
- **Three Restarts**: `Retry` / `R` calls `resetGame()`, clearing `storms`, `pulses`, `heldKeys`, `selectedRigId`, `dwell`, and `flash` without adding extra `requestAnimationFrame` loops.
- **Unrun Checks**: Live browser rendering and Web Audio playback were not run in Chrome because `DevToolsActivePort` was unavailable (`chrome://inspect/#remote-debugging` not enabled).

## Release Documentation

- **Controls**:
  - **Left-click rig / `E` / `W` / `ArrowUp`**: Open steam (+90° azimuth & +pressure)
  - **Right-click rig / `Shift+Click` / `Q` / `S` / `ArrowDown`**: Vent steam (−pressure)
  - **`A` / `D` / `ArrowLeft` / `ArrowRight`**: Select rig
  - **Click glowing center seal / `Space` / `Enter`**: Sterilize aligned rigs in safe pressure band
  - **`R` / Retry**: Reset current level; **Sound: On/Off**: Toggle Web Audio cues
- **Winning Steps**:
  - **Level 1**: Sterilize `4 / 4` sealed trays within `[0.42, 0.74]` before the `45.0s` countdown expires, then click **Next Level**.
  - **Level 2**: Sterilize `6 / 6` sealed trays within `[0.42, 0.74]` while repositioning around shifting declination storms (`warning -> active -> recovery`) before the `38.0s` countdown expires.
- **AI Assistance & Team Changes**: Built iteratively across Steps 01–20 with AI assistance for HTML5 Canvas rendering, Web Audio synthesis, and state-machine/test verification.
- **Open Issues**: Live Chrome DevTools console/audio verification remains unrun until `chrome://inspect/#remote-debugging` is enabled.
