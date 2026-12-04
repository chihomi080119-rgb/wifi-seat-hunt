(() => {
  "use strict";

  const DURATION = 30;
  const SIGNAL_LABELS = ["圏外", "弱い", "圏内", "圏内", "安定"];
  const CLEAR_NEED = 2; // level >= 2 = 圏内
  const TOASTS = {
    stolen: ["先に座られた…", "隣の席、消えた", "満席スタンプ迫る"],
    outage: ["ピコン…圏外", "電波、どこ？", "圏外ぴこん"],
    weak: ["電波ふらつき中", "弱い…でも希望"],
    seatedWeak: ["座れた。電波はまだ", "席OK・圏外NG"],
    clear: ["接続＆着席！", "圏内で一息", "席と電波、両方ゲット"],
  };

  const TABLE_LAYOUT = [
    { x: 0.22, y: 0.28, seats: [{ dx: -0.07, dy: 0.02, quality: 70 }, { dx: 0.07, dy: 0.02, quality: 70 }], cups: [{ x: 35, y: 40 }] },
    { x: 0.5, y: 0.26, seats: [{ dx: -0.07, dy: 0.02, quality: 90 }, { dx: 0.07, dy: 0.02, quality: 95 }], cups: [{ x: 28, y: 38 }, { x: 62, y: 42 }], window: true },
    { x: 0.78, y: 0.28, seats: [{ dx: -0.07, dy: 0.02, quality: 75 }, { dx: 0.07, dy: 0.02, quality: 72 }], cups: [{ x: 48, y: 36 }] },
    { x: 0.28, y: 0.52, seats: [{ dx: -0.07, dy: 0.02, quality: 55 }, { dx: 0.07, dy: 0.02, quality: 58 }], cups: [{ x: 40, y: 44 }] },
    { x: 0.58, y: 0.54, seats: [{ dx: -0.07, dy: 0.02, quality: 62 }, { dx: 0.07, dy: 0.02, quality: 60 }], cups: [{ x: 30, y: 40 }, { x: 68, y: 38 }] },
    { x: 0.82, y: 0.56, seats: [{ dx: -0.07, dy: 0.02, quality: 50 }, { dx: 0.07, dy: 0.02, quality: 52 }], cups: [{ x: 45, y: 42 }] },
    { x: 0.38, y: 0.76, seats: [{ dx: -0.07, dy: 0.02, quality: 40 }, { dx: 0.07, dy: 0.02, quality: 42 }], cups: [{ x: 50, y: 40 }] },
    { x: 0.68, y: 0.78, seats: [{ dx: -0.07, dy: 0.02, quality: 45 }, { dx: 0.07, dy: 0.02, quality: 48 }], cups: [{ x: 36, y: 38 }] },
  ];

  const ROUTERS = [
    { x: 0.5, y: 0.18, strong: 0.16, weak: 0.32 },
    { x: 0.18, y: 0.62, strong: 0.14, weak: 0.28 },
    { x: 0.86, y: 0.7, strong: 0.13, weak: 0.26 },
  ];

  const app = document.getElementById("app");
  const stage = document.getElementById("stage");
  const tablesEl = document.getElementById("tables");
  const routersEl = document.getElementById("routers");
  const rivalsEl = document.getElementById("rivals");
  const playerEl = document.getElementById("player");
  const hud = document.getElementById("hud");
  const timerEl = document.getElementById("timer");
  const signalLabel = document.getElementById("signalLabel");
  const seatStatus = document.getElementById("seatStatus");
  const playHint = document.getElementById("playHint");
  const toastEl = document.getElementById("toast");
  const titlePanel = document.getElementById("titlePanel");
  const resultPanel = document.getElementById("resultPanel");
  const btnStart = document.getElementById("btnStart");
  const btnRetry = document.getElementById("btnRetry");
  const btnTitle = document.getElementById("btnTitle");
  const resultKicker = document.getElementById("resultKicker");
  const resultTitle = document.getElementById("resultTitle");
  const resultLine = document.getElementById("resultLine");
  const statTime = document.getElementById("statTime");
  const statSignal = document.getElementById("statSignal");
  const statSeat = document.getElementById("statSeat");
  const signalMeter = document.querySelector(".signal-meter");

  const state = {
    playing: false,
    elapsed: 0,
    player: { x: 0.5, y: 0.9 },
    target: null,
    seated: false,
    seatId: null,
    seats: [],
    rivals: [],
    signalLevel: 0,
    signalIntegral: 0,
    samples: 0,
    nextRivalAt: 4,
    lastToastAt: -10,
    lastOutageAt: -10,
    raf: 0,
    lastTs: 0,
    keys: { up: false, down: false, left: false, right: false },
  };

  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function dist(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.hypot(dx, dy);
  }

  function showToast(text, kind = "") {
    toastEl.hidden = false;
    toastEl.textContent = text;
    toastEl.className = `toast${kind ? ` ${kind}` : ""}`;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      toastEl.hidden = true;
    }, 1400);
  }

  function buildWorld() {
    tablesEl.innerHTML = "";
    routersEl.innerHTML = "";
    rivalsEl.innerHTML = "";
    state.seats = [];

    TABLE_LAYOUT.forEach((table, ti) => {
      const t = document.createElement("div");
      t.className = "table";
      t.style.left = `${table.x * 100}%`;
      t.style.top = `${table.y * 100}%`;
      const top = document.createElement("div");
      top.className = "table-top";
      (table.cups || []).forEach((c) => {
        const cup = document.createElement("div");
        cup.className = "cup";
        cup.style.left = `${c.x}%`;
        cup.style.top = `${c.y}%`;
        top.appendChild(cup);
      });
      t.appendChild(top);
      tablesEl.appendChild(t);

      table.seats.forEach((s, si) => {
        const id = `t${ti}s${si}`;
        const seat = document.createElement("div");
        seat.className = "seat taken";
        seat.dataset.id = id;
        const sx = table.x + s.dx;
        const sy = table.y + s.dy;
        seat.style.left = `${sx * 100}%`;
        seat.style.top = `${sy * 100}%`;
        const occ = document.createElement("div");
        occ.className = "occupant";
        seat.appendChild(occ);
        tablesEl.appendChild(seat);

        state.seats.push({
          id,
          el: seat,
          x: sx,
          y: sy,
          quality: s.quality + (table.window ? 10 : 0),
          empty: false,
          reservedByRival: false,
        });
      });
    });

    ROUTERS.forEach((r) => {
      const el = document.createElement("div");
      el.className = "router";
      el.style.left = `${r.x * 100}%`;
      el.style.top = `${r.y * 100}%`;
      el.innerHTML = `<div class="router-pulse" style="--r:${Math.round(r.weak * 2 * stage.clientWidth || 140)}px"></div><div class="router-box"></div>`;
      routersEl.appendChild(el);
    });
  }

  function seedEmptySeats() {
    // Prefer at least one empty seat in 圏内 so clear is learnable
    const ranked = state.seats
      .map((seat, i) => ({ i, level: computeSignal(seat.x, seat.y), q: seat.quality }))
      .sort((a, b) => b.level - a.level || b.q - a.q);
    const chosen = new Set();
    const inRange = ranked.filter((r) => r.level >= CLEAR_NEED);
    if (inRange.length) chosen.add(inRange[0].i);
    const rest = ranked.map((r) => r.i).filter((i) => !chosen.has(i));
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    while (chosen.size < 3 && rest.length) chosen.add(rest.pop());
    chosen.forEach((i) => setSeatEmpty(state.seats[i], true));
  }

  function setSeatEmpty(seat, empty) {
    seat.empty = empty;
    seat.reservedByRival = false;
    seat.el.classList.toggle("empty", empty);
    seat.el.classList.toggle("taken", !empty);
    seat.el.classList.remove("claimed-by-player");
    const occ = seat.el.querySelector(".occupant");
    if (empty) {
      if (occ) occ.remove();
    } else if (!occ) {
      const o = document.createElement("div");
      o.className = "occupant";
      seat.el.appendChild(o);
    }
  }

  function freeEmptyCount() {
    return state.seats.filter((s) => s.empty && !s.reservedByRival && s.id !== state.seatId).length;
  }

  function computeSignal(px, py) {
    let best = 0;
    for (const r of ROUTERS) {
      const d = dist({ x: px, y: py }, r);
      if (d <= r.strong) best = Math.max(best, 4);
      else if (d <= r.strong * 1.35) best = Math.max(best, 3);
      else if (d <= r.weak * 0.75) best = Math.max(best, 2);
      else if (d <= r.weak) best = Math.max(best, 1);
    }
    return best;
  }

  function syncSignalUI(level) {
    state.signalLevel = level;
    signalMeter.dataset.level = String(level);
    signalLabel.textContent = SIGNAL_LABELS[level] || "圏外";
    app.dataset.signal = String(level);
    if (level === 0 && state.playing && state.elapsed - state.lastOutageAt > 4) {
      state.lastOutageAt = state.elapsed;
      if (state.elapsed > 1.5) showToast(pick(TOASTS.outage), "bad");
    }
  }

  function placePlayer() {
    playerEl.style.left = `${state.player.x * 100}%`;
    playerEl.style.top = `${state.player.y * 100}%`;
  }

  function trySit(seat) {
    if (!state.playing || state.seated || !seat.empty || seat.reservedByRival) return;
    const d = dist(state.player, seat);
    if (d > 0.09) {
      state.target = { x: seat.x, y: seat.y, seatId: seat.id };
      return;
    }
    claimSeat(seat);
  }

  function standUp() {
    if (!state.seated || !state.seatId) return;
    const seat = state.seats.find((s) => s.id === state.seatId);
    state.seated = false;
    state.seatId = null;
    seatStatus.textContent = "立";
    if (seat) {
      seat.el.classList.remove("claimed-by-player");
      setSeatEmpty(seat, true);
    }
  }

  function claimSeat(seat) {
    state.seated = true;
    state.seatId = seat.id;
    state.target = null;
    seat.empty = false;
    seat.el.classList.remove("empty");
    seat.el.classList.add("claimed-by-player");
    seatStatus.textContent = "着";
    const level = computeSignal(seat.x, seat.y);
    syncSignalUI(level);
    if (level >= CLEAR_NEED) {
      endGame(true);
    } else {
      showToast(pick(TOASTS.seatedWeak) + "（再タップで立つ）", "bad");
    }
  }

  function spawnRival() {
    const empties = state.seats.filter((s) => s.empty && !s.reservedByRival && s.id !== state.seatId);
    if (!empties.length) return;
    const target = pick(empties);
    target.reservedByRival = true;
    const edge = Math.random() < 0.5;
    const rival = {
      id: `r${Date.now()}${Math.random()}`,
      x: edge ? (Math.random() < 0.5 ? 0.05 : 0.95) : rand(0.15, 0.85),
      y: edge ? rand(0.2, 0.9) : (Math.random() < 0.5 ? 0.08 : 0.95),
      target,
      speed: rand(0.14, 0.22),
      el: null,
    };
    const el = document.createElement("div");
    el.className = "rival";
    el.innerHTML = `<div class="rival-body"></div><div class="rival-label">客</div>`;
    rivalsEl.appendChild(el);
    rival.el = el;
    state.rivals.push(rival);
    updateRivalEl(rival);
  }

  function updateRivalEl(rival) {
    rival.el.style.left = `${rival.x * 100}%`;
    rival.el.style.top = `${rival.y * 100}%`;
  }

  function updateRivals(dt) {
    for (let i = state.rivals.length - 1; i >= 0; i--) {
      const rival = state.rivals[i];
      const t = rival.target;
      if (!t.empty || state.seatId === t.id) {
        rival.el.remove();
        state.rivals.splice(i, 1);
        t.reservedByRival = false;
        continue;
      }
      const d = dist(rival, t);
      if (d < 0.04) {
        if (state.seated && state.seatId === t.id) {
          rival.el.remove();
          state.rivals.splice(i, 1);
          continue;
        }
        setSeatEmpty(t, false);
        showToast(pick(TOASTS.stolen), "bad");
        rival.el.remove();
        state.rivals.splice(i, 1);
        if (!state.seated && freeEmptyCount() === 0 && !state.seats.some((s) => s.empty)) {
          endGame(false, "full");
        }
        continue;
      }
      const step = rival.speed * dt;
      rival.x += ((t.x - rival.x) / d) * Math.min(step, d);
      rival.y += ((t.y - rival.y) / d) * Math.min(step, d);
      updateRivalEl(rival);
    }
  }

  function maybeOpenSeat() {
    const taken = state.seats.filter((s) => !s.empty && s.id !== state.seatId);
    if (!taken.length) return;
    if (freeEmptyCount() >= 2) return;
    if (Math.random() > 0.35) return;
    const seat = pick(taken);
    setSeatEmpty(seat, true);
    showToast("空席が出た！", "good");
  }

  function movePlayer(dt) {
    const speed = 0.55;
    let dx = 0;
    let dy = 0;
    if (state.keys.left) dx -= 1;
    if (state.keys.right) dx += 1;
    if (state.keys.up) dy -= 1;
    if (state.keys.down) dy += 1;

    if (dx || dy) {
      state.target = null;
      const len = Math.hypot(dx, dy) || 1;
      state.player.x = clamp(state.player.x + (dx / len) * speed * dt, 0.06, 0.94);
      state.player.y = clamp(state.player.y + (dy / len) * speed * dt, 0.12, 0.92);
      playerEl.classList.add("moving");
      placePlayer();
      return;
    }

    if (state.seated) return;

    if (state.target) {
      const t = state.target;
      const d = dist(state.player, t);
      const step = speed * dt;
      if (d <= step + 0.01) {
        state.player.x = t.x;
        state.player.y = t.y;
        placePlayer();
        const seatId = t.seatId;
        state.target = null;
        playerEl.classList.remove("moving");
        if (seatId) {
          const seat = state.seats.find((s) => s.id === seatId);
          if (seat && seat.empty && !seat.reservedByRival) claimSeat(seat);
        }
        return;
      }
      state.player.x += ((t.x - state.player.x) / d) * step;
      state.player.y += ((t.y - state.player.y) / d) * step;
      playerEl.classList.add("moving");
      placePlayer();
    } else {
      playerEl.classList.remove("moving");
    }
  }

  function pointerToNorm(clientX, clientY) {
    const rect = stage.getBoundingClientRect();
    return {
      x: clamp((clientX - rect.left) / rect.width, 0, 1),
      y: clamp((clientY - rect.top) / rect.height, 0, 1),
    };
  }

  function onStagePointer(e) {
    if (!state.playing) return;
    const point = e.touches ? e.touches[0] : e;
    if (!point) return;
    e.preventDefault();
    const p = pointerToNorm(point.clientX, point.clientY);

    if (state.seated) {
      const level = state.signalLevel;
      if (level < CLEAR_NEED) {
        standUp();
        state.target = { x: p.x, y: p.y, seatId: null };
      }
      return;
    }

    let nearest = null;
    let nearestD = 0.1;
    for (const seat of state.seats) {
      if (!seat.empty) continue;
      const d = dist(p, seat);
      if (d < nearestD) {
        nearest = seat;
        nearestD = d;
      }
    }
    if (nearest) {
      trySit(nearest);
      return;
    }
    state.target = { x: p.x, y: p.y, seatId: null };
  }

  function loop(ts) {
    if (!state.playing) return;
    if (!state.lastTs) state.lastTs = ts;
    const dt = Math.min(0.05, (ts - state.lastTs) / 1000);
    state.lastTs = ts;
    state.elapsed += dt;

    const remain = Math.max(0, DURATION - state.elapsed);
    timerEl.textContent = remain.toFixed(1);

    movePlayer(dt);

    const px = state.seated
      ? state.seats.find((s) => s.id === state.seatId)?.x ?? state.player.x
      : state.player.x;
    const py = state.seated
      ? state.seats.find((s) => s.id === state.seatId)?.y ?? state.player.y
      : state.player.y;
    const level = computeSignal(px, py);
    syncSignalUI(level);
    state.signalIntegral += level;
    state.samples += 1;

    if (state.seated && level >= CLEAR_NEED) {
      endGame(true);
      return;
    }

    updateRivals(dt);

    if (state.elapsed >= state.nextRivalAt) {
      spawnRival();
      state.nextRivalAt = state.elapsed + rand(2.8, 4.6);
      if (Math.random() < 0.4) maybeOpenSeat();
    }

    if (remain <= 0) {
      endGame(false, "time");
      return;
    }

    state.raf = requestAnimationFrame(loop);
  }

  function scoreSignal() {
    if (!state.samples) return 0;
    return Math.round((state.signalIntegral / state.samples) * 25);
  }

  function scoreSeat() {
    if (!state.seated) return 0;
    const seat = state.seats.find((s) => s.id === state.seatId);
    return seat ? Math.min(100, seat.quality) : 0;
  }

  function endGame(win, reason = "") {
    if (!state.playing) return;
    state.playing = false;
    cancelAnimationFrame(state.raf);
    state.raf = 0;
    hud.hidden = true;
    playHint.hidden = true;
    resultPanel.hidden = false;

    const timeUsed = Math.min(DURATION, state.elapsed);
    const sig = scoreSignal();
    const seat = scoreSeat();
    statTime.textContent = timeUsed.toFixed(1);
    statSignal.textContent = String(sig);
    statSeat.textContent = String(seat);

    if (win) {
      resultKicker.textContent = "クリア";
      resultTitle.textContent = "圏内で着席！";
      resultLine.textContent = pick([
        "満席の隙間を縫った。接続、安定。コーヒー注文できる。",
        "電波と席、両方ゲット。朝の勝ち。",
        "隣客より0.3秒早かった。それが全て。",
      ]);
      showToast(pick(TOASTS.clear), "good");
      return;
    }

    resultKicker.textContent = "残念";
    if (reason === "full") {
      resultTitle.textContent = "満席スタンプ";
      resultLine.textContent = "空席、全部消えた。スマホ握ったまま立ち尽くす朝。";
    } else if (state.seated) {
      resultTitle.textContent = "席だけ圏外";
      resultLine.textContent = "座れたのに圏外。メールは送れない。あるある。";
    } else if (state.signalLevel >= CLEAR_NEED) {
      resultTitle.textContent = "電波だけ満席";
      resultLine.textContent = "圏内なのに座る場所がない。悲劇の二択。";
    } else {
      resultTitle.textContent = "圏外のまま…";
      resultLine.textContent = pick([
        "ピコン…のままタイムアップ。席も電波も遠い。",
        "満席と圏外、ダブルで詰んだ朝。",
      ]);
    }
  }

  function startGame() {
    cancelAnimationFrame(state.raf);
    state.playing = true;
    state.elapsed = 0;
    state.lastTs = 0;
    state.player = { x: 0.5, y: 0.9 };
    state.target = null;
    state.seated = false;
    state.seatId = null;
    state.rivals = [];
    state.signalIntegral = 0;
    state.samples = 0;
    state.nextRivalAt = 5.5;
    state.lastToastAt = -10;
    state.lastOutageAt = -10;
    seatStatus.textContent = "立";

    titlePanel.hidden = true;
    resultPanel.hidden = true;
    hud.hidden = false;
    playHint.hidden = false;
    playerEl.hidden = false;
    toastEl.hidden = true;

    buildWorld();
    seedEmptySeats();
    placePlayer();
    syncSignalUI(computeSignal(state.player.x, state.player.y));
    timerEl.textContent = DURATION.toFixed(1);
    state.raf = requestAnimationFrame(loop);
  }

  function toTitle() {
    cancelAnimationFrame(state.raf);
    state.playing = false;
    hud.hidden = true;
    playHint.hidden = true;
    playerEl.hidden = true;
    resultPanel.hidden = true;
    titlePanel.hidden = false;
    toastEl.hidden = true;
    rivalsEl.innerHTML = "";
  }

  stage.addEventListener("pointerdown", onStagePointer, { passive: false });
  stage.addEventListener(
    "click",
    (e) => {
      const seatEl = e.target.closest?.(".seat.empty");
      if (!seatEl || !state.playing) return;
      const seat = state.seats.find((s) => s.id === seatEl.dataset.id);
      if (seat) trySit(seat);
    },
    true
  );

  window.addEventListener("keydown", (e) => {
    if (!state.playing) return;
    if (["ArrowLeft", "a", "A"].includes(e.key)) state.keys.left = true;
    if (["ArrowRight", "d", "D"].includes(e.key)) state.keys.right = true;
    if (["ArrowUp", "w", "W"].includes(e.key)) state.keys.up = true;
    if (["ArrowDown", "s", "S"].includes(e.key)) state.keys.down = true;
  });
  window.addEventListener("keyup", (e) => {
    if (["ArrowLeft", "a", "A"].includes(e.key)) state.keys.left = false;
    if (["ArrowRight", "d", "D"].includes(e.key)) state.keys.right = false;
    if (["ArrowUp", "w", "W"].includes(e.key)) state.keys.up = false;
    if (["ArrowDown", "s", "S"].includes(e.key)) state.keys.down = false;
  });

  btnStart.addEventListener("click", startGame);
  btnRetry.addEventListener("click", startGame);
  btnTitle.addEventListener("click", toTitle);

  // Prefill cafe furniture behind title for atmosphere
  buildWorld();
  seedEmptySeats();
})();
