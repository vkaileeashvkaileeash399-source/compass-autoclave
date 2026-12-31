(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayDesc = document.getElementById("overlayDesc");
  const startBtn = document.getElementById("startBtn");
  const nextBtn = document.getElementById("nextBtn");
  const retryBtn = document.getElementById("retryBtn");
  const muteBtn = document.getElementById("muteBtn");

  const scoreVal = document.getElementById("scoreVal");
  const comboVal = document.getElementById("comboVal");
  const traysVal = document.getElementById("traysVal");
  const timeVal = document.getElementById("timeVal");

  const COLS = 4;
  const ROWS = 2;
  const SAFE_MIN = 0.42;
  const SAFE_MAX = 0.74;
  const REDLINE = 0.85;
  const DWELL_TARGET = 1.5;
  const GOAL_TRAYS = 4;
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const OPENING_RIGS = [
    { dir: 1, targetDir: 0, pressure: 0.30 },
    { dir: 2, targetDir: 1, pressure: 0.48 },
    { dir: 0, targetDir: 2, pressure: 0.28 },
    { dir: 3, targetDir: 1, pressure: 0.52 },
    { dir: 2, targetDir: 0, pressure: 0.35 },
    { dir: 1, targetDir: 3, pressure: 0.44 },
    { dir: 3, targetDir: 2, pressure: 0.26 },
    { dir: 0, targetDir: 3, pressure: 0.50 },
  ];

  const LEVEL2_RIGS = [
    { dir: 2, targetDir: 1, pressure: 0.24 },
    { dir: 0, targetDir: 3, pressure: 0.36 },
    { dir: 3, targetDir: 0, pressure: 0.58 },
    { dir: 1, targetDir: 2, pressure: 0.30 },
    { dir: 0, targetDir: 2, pressure: 0.46 },
    { dir: 3, targetDir: 1, pressure: 0.22 },
    { dir: 2, targetDir: 0, pressure: 0.54 },
    { dir: 1, targetDir: 3, pressure: 0.34 },
  ];

  const LEVEL2_CONSTRAINTS = {
    stormBlocksRig: true,
    stormDwellDrain: 1.8,
  };

  const LEVELS = {
    1: { goal: 4, time: 45, timeBonus: 2.2, maxStorms: 0, stormInterval: 99, hazardsActive: false, rigs: OPENING_RIGS },
    2: { goal: 6, time: 38, timeBonus: 2.0, maxStorms: 2, stormInterval: 9, hazardsActive: true, rigs: LEVEL2_RIGS },
  };

  const state = {
    level: 1,
    running: false,
    completed: false,
    muted: false,
    audioCtx: null,
    score: 0,
    combo: 1,
    trays: 0,
    timeLeft: 45,
    lastTime: 0,
    selectedRigId: null,
    heldKeys: new Set(),
    rigs: [],
    storms: [],
    pulses: [],
    stormTimer: 0,
    hazardsActive: false,
    hintDismissed: false,
  };

  function ensureAudio() {
    if (!state.audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      state.audioCtx = new Ctx();
    }
    if (state.audioCtx && state.audioCtx.state === "suspended") {
      state.audioCtx.resume();
    }
  }

  function playCue(type) {
    if (state.muted) return;
    ensureAudio();
    const ctxAudio = state.audioCtx;
    if (!ctxAudio) return;

    const now = ctxAudio.currentTime;
    const osc = ctxAudio.createOscillator();
    const gain = ctxAudio.createGain();
    osc.connect(gain);
    gain.connect(ctxAudio.destination);

    if (type === "action") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(540, now + 0.07);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (type === "warning") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(130, now + 0.14);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.start(now);
      osc.stop(now + 0.15);
    } else if (type === "complete") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(523, now);
      osc.frequency.setValueAtTime(659, now + 0.07);
      osc.frequency.setValueAtTime(784, now + 0.14);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.24);
    }
  }

  function createRigs() {
    const rigs = [];
    const marginX = 145;
    const marginY = 155;
    const spacingX = (canvas.width - marginX * 2) / (COLS - 1);
    const spacingY = (canvas.height - marginY * 2) / (ROWS - 1);

    const cfg = LEVELS[state.level] || LEVELS[1];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const idx = r * COLS + c;
        const init = cfg.rigs[idx];
        rigs.push({
          id: idx,
          x: marginX + c * spacingX,
          y: marginY + r * spacingY,
          shape: "circle",
          radius: 54,
          status: "idle",
          dir: init.dir,
          visualAngle: (init.dir * Math.PI) / 2 - Math.PI / 2,
          targetDir: init.targetDir,
          pressure: init.pressure,
          dwell: 0,
          blocked: false,
          flash: 0,
          shakeTimer: 0,
          reset: {
            dir: init.dir,
            targetDir: init.targetDir,
            pressure: init.pressure,
            dwell: 0,
            status: "idle",
          },
        });
      }
    }
    return rigs;
  }

  function createStorm() {
    const fromLeft = Math.random() < 0.5;
    return {
      x: fromLeft ? 120 : canvas.width - 120,
      y: 130 + Math.random() * (canvas.height - 260),
      vx: (fromLeft ? 1 : -1) * (45 + Math.random() * 35),
      vy: (Math.random() - 0.5) * 26,
      radius: 68,
      angle: 0,
      phase: "warning",
      phaseTimer: 1.5,
    };
  }

  function resetGame() {
    const cfg = LEVELS[state.level] || LEVELS[1];
    state.completed = false;
    state.score = 0;
    state.combo = 1;
    state.trays = 0;
    state.timeLeft = cfg.time;
    state.selectedRigId = null;
    state.heldKeys.clear();
    state.rigs = createRigs();
    state.storms = cfg.hazardsActive ? [createStorm()] : [];
    state.pulses = [];
    state.stormTimer = 0;
    state.hazardsActive = cfg.hazardsActive;
    state.hintDismissed = state.level > 1;
    nextBtn.classList.add("hidden");
    updateHud();
  }

  function updateHud() {
    if (state.completed) return;
    const goal = (LEVELS[state.level] || LEVELS[1]).goal;
    scoreVal.textContent = String(state.score);
    comboVal.textContent = `x${state.combo}`;
    traysVal.textContent = `${Math.min(state.trays, goal)} / ${goal}`;
    timeVal.textContent = `${Math.max(0, state.timeLeft).toFixed(1)}s`;
    timeVal.style.color = state.timeLeft <= 10 ? "#e85d5d" : "#3dd6b5";
  }

  function completeLevel(won, reason) {
    if (state.completed) return;
    const goal = (LEVELS[state.level] || LEVELS[1]).goal;
    updateHud();
    state.running = false;
    state.completed = true;
    overlayTitle.textContent = won ? `Level ${state.level} Complete` : `Level ${state.level} Failed`;
    overlayDesc.textContent = `${reason} (${state.trays} / ${goal} trays, Score: ${state.score}).`;
    startBtn.textContent = won && state.level === 2 ? "Play Again" : "Retry";
    if (won && state.level === 1) {
      nextBtn.classList.remove("hidden");
    } else {
      nextBtn.classList.add("hidden");
    }
    overlay.classList.remove("hidden");
  }

  function isRigReady(rig) {
    return (
      !rig.blocked &&
      rig.dir === rig.targetDir &&
      rig.pressure >= SAFE_MIN &&
      rig.pressure <= SAFE_MAX
    );
  }

  function sterilizeReadyRigs() {
    if (!state.running) return;
    const ready = state.rigs.filter(isRigReady);
    if (ready.length === 0) {
      state.combo = 1;
      updateHud();
      return;
    }

    const gained = ready.length * 100 * state.combo;
    state.score += gained;
    state.trays += ready.length;
    state.hintDismissed = true;
    playCue("complete");
    const cfg = LEVELS[state.level] || LEVELS[1];
    state.combo = Math.min(8, state.combo + ready.length);
    state.timeLeft = Math.min(60, state.timeLeft + ready.length * cfg.timeBonus);

    for (const rig of ready) {
      rig.dwell = 0;
      rig.status = "completed";
      rig.flash = 1;
      rig.targetDir = (rig.targetDir + 1) % 4;
      rig.dir = (rig.targetDir + 2) % 4;
      rig.pressure = 0.28;
      state.pulses.push({ x: rig.x, y: rig.y, r: rig.radius, alpha: 1 });
    }
    updateHud();
    if (state.trays >= (LEVELS[state.level] || LEVELS[1]).goal) {
      completeLevel(true, "All sealed trays sterilized within the safe pressure band.");
    }
  }

  function selectRig(rigId) {
    for (const r of state.rigs) {
      if (r.status === "selected") r.status = "idle";
    }
    state.selectedRigId = rigId;
    const rig = state.rigs[rigId];
    if (rig) rig.status = "selected";
    return rig;
  }

  function getActiveRig() {
    if (state.selectedRigId !== null && state.rigs[state.selectedRigId]) {
      return state.rigs[state.selectedRigId];
    }
    return selectRig(0);
  }

  function actionOpenSteam(rig) {
    if (!state.running || !rig || rig.blocked) return;
    selectRig(rig.id);
    rig.dir = (rig.dir + 1) % 4;
    rig.pressure = Math.min(1.0, rig.pressure + 0.14);
    if (rig.pressure >= 0.96) {
      rig.pressure = 0.18;
      state.combo = 1;
      rig.flash = -1;
    }
    updateHud();
    if (state.trays >= (LEVELS[state.level] || LEVELS[1]).goal) {
      completeLevel(true, "All sealed trays sterilized within the safe pressure band.");
    }
  }

  function actionVentSteam(rig) {
    if (!state.running || !rig || rig.blocked) return;
    selectRig(rig.id);
    rig.pressure = Math.max(0.08, rig.pressure - 0.16);
    updateHud();
    if (state.trays >= (LEVELS[state.level] || LEVELS[1]).goal) {
      completeLevel(true, "All sealed trays sterilized within the safe pressure band.");
    }
  }

  function getCanvasPoint(evt) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (evt.clientX - rect.left) * scaleX,
      y: (evt.clientY - rect.top) * scaleY,
    };
  }

  canvas.addEventListener("click", (evt) => {
    if (!state.running) return;
    const pt = getCanvasPoint(evt);

    for (const rig of state.rigs) {
      const dx = pt.x - rig.x;
      const dy = pt.y - rig.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= rig.radius) {
        if (isRigReady(rig) && dist <= 22 && !evt.shiftKey) {
          sterilizeReadyRigs();
        } else if (evt.shiftKey) {
          actionVentSteam(rig);
        } else {
          actionOpenSteam(rig);
        }
        return;
      }
    }
  });

  canvas.addEventListener("contextmenu", (evt) => {
    evt.preventDefault();
    if (!state.running) return;
    const pt = getCanvasPoint(evt);
    for (const rig of state.rigs) {
      if (Math.hypot(pt.x - rig.x, pt.y - rig.y) <= rig.radius) {
        actionVentSteam(rig);
        return;
      }
    }
  });

  window.addEventListener("keydown", (evt) => {
    if (evt.repeat) return;
    if (evt.code === "KeyR") {
      evt.preventDefault();
      resetGame();
      state.running = true;
      overlay.classList.add("hidden");
      return;
    }
    if (!state.running) return;
    state.heldKeys.add(evt.code);

    if (evt.code === "Space" || evt.code === "Enter") {
      evt.preventDefault();
      sterilizeReadyRigs();
    } else if (evt.code === "KeyE" || evt.code === "KeyW" || evt.code === "ArrowUp") {
      evt.preventDefault();
      actionOpenSteam(getActiveRig());
    } else if (evt.code === "KeyQ" || evt.code === "KeyS" || evt.code === "ArrowDown") {
      evt.preventDefault();
      actionVentSteam(getActiveRig());
    } else if (evt.code === "KeyD" || evt.code === "ArrowRight") {
      evt.preventDefault();
      const cur = state.selectedRigId ?? -1;
      selectRig((cur + 1) % state.rigs.length);
    } else if (evt.code === "KeyA" || evt.code === "ArrowLeft") {
      evt.preventDefault();
      const cur = state.selectedRigId ?? 0;
      selectRig((cur - 1 + state.rigs.length) % state.rigs.length);
    }
  });

  window.addEventListener("keyup", (evt) => {
    state.heldKeys.delete(evt.code);
  });

  window.addEventListener("blur", () => {
    state.heldKeys.clear();
  });

  startBtn.addEventListener("click", () => {
    if (state.completed && startBtn.textContent === "Play Again") {
      state.level = 1;
    }
    resetGame();
    state.running = true;
    overlay.classList.add("hidden");
  });

  nextBtn.addEventListener("click", () => {
    state.level = 2;
    resetGame();
    state.running = true;
    overlay.classList.add("hidden");
  });

  muteBtn.addEventListener("click", () => {
    state.muted = !state.muted;
    muteBtn.textContent = state.muted ? "Sound: Off" : "Sound: On";
    muteBtn.setAttribute("aria-pressed", String(state.muted));
  });

  retryBtn.addEventListener("click", () => {
    resetGame();
    state.running = true;
    overlay.classList.add("hidden");
  });

  function update(dt) {
    if (!state.running) return;

    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      completeLevel(false, "Countdown expired before all sealed trays were sterilized.");
      return;
    }

    if (state.hazardsActive) {
      const cfg = LEVELS[state.level] || LEVELS[1];
      state.stormTimer += dt;
      if (state.stormTimer >= cfg.stormInterval && state.storms.length < cfg.maxStorms) {
        state.stormTimer = 0;
        state.storms.push(createStorm());
      }
    }

    for (const rig of state.rigs) {
      rig.blocked = false;
      rig.pressure = Math.max(0.05, rig.pressure - dt * 0.015);
      if (rig.flash > 0) rig.flash = Math.max(0, rig.flash - dt * 2.5);
      if (rig.flash < 0) rig.flash = Math.min(0, rig.flash + dt * 2.5);
      if (rig.shakeTimer > 0) rig.shakeTimer = Math.max(0, rig.shakeTimer - dt);

      const targetAngle = (rig.dir * Math.PI) / 2 - Math.PI / 2;
      if (prefersReducedMotion) {
        rig.visualAngle = targetAngle;
      } else {
        let diff = targetAngle - rig.visualAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        rig.visualAngle += diff * Math.min(1, dt * 14);
      }

      if (rig.blocked && state.level === 2 && LEVEL2_CONSTRAINTS.stormBlocksRig) {
        rig.dwell = Math.max(0, rig.dwell - dt * LEVEL2_CONSTRAINTS.stormDwellDrain);
        continue;
      }

      if (rig.pressure > REDLINE) {
        // Stop immediately above redline
        rig.dwell = 0;
        rig.flash = -1;
        state.combo = 1;
        continue;
      }

      if (rig.dir === rig.targetDir && rig.pressure >= SAFE_MIN && rig.pressure <= SAFE_MAX) {
        rig.dwell += dt;
        if (rig.dwell >= DWELL_TARGET) {
          rig.dwell = 0;
          rig.status = "completed";
          rig.flash = 1;
          state.score += 100 * state.combo;
          state.trays += 1;
          state.hintDismissed = true;
          state.combo = Math.min(8, state.combo + 1);
          state.timeLeft = Math.min(60, state.timeLeft + (LEVELS[state.level] || LEVELS[1]).timeBonus);
          rig.targetDir = (rig.targetDir + 1) % 4;
          rig.dir = (rig.targetDir + 2) % 4;
          rig.pressure = 0.28;
          state.pulses.push({ x: rig.x, y: rig.y, r: rig.radius, alpha: 1 });
        }
      } else {
        rig.dwell = Math.max(0, rig.dwell - dt * 0.8);
      }
    }

    for (let i = state.storms.length - 1; i >= 0; i--) {
      const s = state.storms[i];
      s.angle += dt * 1.4;
      s.phaseTimer -= dt;

      if (s.phase === "warning") {
        if (s.phaseTimer <= 0) {
          s.phase = "active";
          s.phaseTimer = 4.5;
        }
        continue;
      }

      if (s.phase === "recovery") {
        if (s.phaseTimer <= 0) {
          state.storms.splice(i, 1, createStorm());
        }
        continue;
      }

      // Active interval
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.y < 95 || s.y > canvas.height - 95) s.vy *= -1;
      if (s.x < 60 || s.x > canvas.width - 60) s.vx *= -1;

      for (const rig of state.rigs) {
        if (Math.hypot(rig.x - s.x, rig.y - s.y) < rig.radius + s.radius * 0.55) {
          rig.blocked = true;
        }
      }

      if (s.phaseTimer <= 0) {
        s.phase = "recovery";
        s.phaseTimer = 2.0;
      }
    }

    for (let i = state.pulses.length - 1; i >= 0; i--) {
      const p = state.pulses[i];
      p.r += dt * 90;
      p.alpha -= dt * 1.8;
      if (p.alpha <= 0) state.pulses.splice(i, 1);
    }

    updateHud();
    if (state.trays >= (LEVELS[state.level] || LEVELS[1]).goal) {
      completeLevel(true, "All sealed trays sterilized within the safe pressure band.");
    }
  }

  function drawChartBackground() {
    ctx.fillStyle = "#07111b";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle sea-chart graticule
    ctx.strokeStyle = "rgba(61, 214, 181, 0.06)";
    ctx.lineWidth = 1;
    for (let x = 40; x < canvas.width; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 40; y < canvas.height; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    // Muted compass rose watermark in center
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.strokeStyle = "rgba(224, 179, 84, 0.08)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 120, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 86, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 24, Math.sin(a) * 24);
      ctx.lineTo(Math.cos(a) * 120, Math.sin(a) * 120);
      ctx.stroke();
    }
    ctx.restore();

    // Route lines connecting rigs
    ctx.strokeStyle = "rgba(224, 179, 84, 0.14)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    for (let r = 0; r < ROWS; r++) {
      const left = state.rigs[r * COLS];
      const right = state.rigs[r * COLS + COLS - 1];
      if (left && right) {
        ctx.beginPath();
        ctx.moveTo(left.x, left.y);
        ctx.lineTo(right.x, right.y);
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
  }

  function drawStarterHint() {
    if (!state.running || state.hintDismissed) return;
    const anyReady = state.rigs.some(isRigReady);
    const text = anyReady
      ? "Press Space or click the glowing center seal to sterilize!"
      : "Hint: Click a rig to align its needle with the gold bearing & enter the green band.";

    ctx.save();
    ctx.font = "600 13px 'Segoe UI', system-ui, sans-serif";
    const padX = 16;
    const w = ctx.measureText(text).width + padX * 2;
    const x = (canvas.width - w) / 2;
    const y = 18;

    ctx.fillStyle = "rgba(16, 33, 49, 0.92)";
    ctx.strokeStyle = anyReady ? "#3dd6b5" : "#e0b354";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, 30, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#e6f0f5";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, canvas.width / 2, y + 15);
    ctx.restore();
  }

  function drawRig(rig) {
    const ready = isRigReady(rig);
    const angle = rig.visualAngle;
    const targetAngle = (rig.targetDir * Math.PI) / 2 - Math.PI / 2;
    const shakeX = !prefersReducedMotion && rig.shakeTimer > 0 ? Math.sin(rig.shakeTimer * 48) * 4 : 0;

    ctx.save();
    ctx.translate(rig.x + shakeX, rig.y);

    // Outer brass/teal ring (distinct idle, selected, completed states)
    if (rig.status === "selected") {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, rig.radius + 7, 0, Math.PI * 2);
      ctx.strokeStyle = "#e0b354";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(0, 0, rig.radius, 0, Math.PI * 2);
    ctx.fillStyle = rig.blocked
      ? "rgba(232, 93, 93, 0.15)"
      : rig.status === "completed"
      ? "rgba(61, 214, 181, 0.18)"
      : rig.status === "selected"
      ? "#142c42"
      : "#0f2233";
    ctx.fill();
    ctx.lineWidth = ready || rig.status === "completed" ? 3.5 : rig.status === "selected" ? 3 : 2;
    ctx.strokeStyle = rig.blocked
      ? "#e85d5d"
      : ready || rig.status === "completed"
      ? "#3dd6b5"
      : rig.status === "selected"
      ? "#e0b354"
      : rig.flash < 0
      ? "#e85d5d"
      : "#2d516d";
    ctx.stroke();

    // Target bearing marker
    ctx.beginPath();
    ctx.arc(
      Math.cos(targetAngle) * (rig.radius - 7),
      Math.sin(targetAngle) * (rig.radius - 7),
      6,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = "#e0b354";
    ctx.fill();

    // Azimuth needle
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(angle) * (rig.radius - 16), Math.sin(angle) * (rig.radius - 16));
    ctx.strokeStyle = ready ? "#3dd6b5" : "#e6f0f5";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.stroke();

    // Center seal
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fillStyle = ready ? "#3dd6b5" : "#1c3850";
    ctx.fill();

    // Dwell progress ring around center seal
    if (rig.dwell > 0) {
      const pct = Math.min(1, rig.dwell / DWELL_TARGET);
      ctx.beginPath();
      ctx.arc(0, 0, 17, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.strokeStyle = "#3dd6b5";
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Pressure bar below rig
    const barW = 84;
    const barH = 8;
    const bx = -barW / 2;
    const by = rig.radius + 12;

    ctx.fillStyle = "#13293d";
    ctx.fillRect(bx, by, barW, barH);

    // Safe band highlight
    ctx.fillStyle = "rgba(61, 214, 181, 0.28)";
    ctx.fillRect(bx + barW * SAFE_MIN, by, barW * (SAFE_MAX - SAFE_MIN), barH);

    // Current pressure fill
    const inSafe = rig.pressure >= SAFE_MIN && rig.pressure <= SAFE_MAX;
    ctx.fillStyle = rig.pressure > SAFE_MAX ? "#e85d5d" : inSafe ? "#3dd6b5" : "#e0b354";
    ctx.fillRect(bx, by, barW * rig.pressure, barH);

    ctx.restore();
  }

  function drawStorms() {
    for (const s of state.storms) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);

      const isWarning = s.phase === "warning";
      const isRecovery = s.phase === "recovery";
      const color = isWarning
        ? "224, 179, 84"
        : isRecovery
        ? "143, 176, 199"
        : "232, 93, 93";

      const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, s.radius);
      grad.addColorStop(0, `rgba(${color}, ${isRecovery ? 0.14 : isWarning ? 0.24 : 0.42})`);
      grad.addColorStop(1, `rgba(${color}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, s.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(${color}, ${isRecovery ? 0.3 : 0.65})`;
      ctx.lineWidth = isWarning ? 2.5 : 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, s.radius * 0.68, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPulses() {
    for (const p of state.pulses) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(61, 214, 181, ${p.alpha})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  function loop(timestamp) {
    if (!state.lastTime) state.lastTime = timestamp;
    const dt = Math.min(0.05, (timestamp - state.lastTime) / 1000);
    state.lastTime = timestamp;

    update(dt);
    drawChartBackground();
    for (const rig of state.rigs) drawRig(rig);
    if (state.hazardsActive) drawStorms();
    drawPulses();
    drawStarterHint();

    requestAnimationFrame(loop);
  }

  resetGame();
  requestAnimationFrame(loop);
})();
