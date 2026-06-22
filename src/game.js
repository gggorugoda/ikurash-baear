const canvas = document.querySelector("#game");
const ctx = canvas.getContext("2d");
const scoreEl = document.querySelector("#score");
const lifeEl = document.querySelector("#life");
const comboEl = document.querySelector("#combo");
const stageEl = document.querySelector("#stage");
const bossEl = document.querySelector("#boss");
const bestEl = document.querySelector("#best");
const toastEl = document.querySelector("#toast");
const overlay = document.querySelector("#overlay");
const startButton = document.querySelector("#startButton");

const W = canvas.width;
const H = canvas.height;
const DPR = Math.min(window.devicePixelRatio || 1, 2);
const params = new URLSearchParams(window.location.search);
const DEBUG_MODE = params.has("debug");
const AUTO_PLAY = params.has("autoplay");

canvas.width = W * DPR;
canvas.height = H * DPR;
ctx.scale(DPR, DPR);

const assets = await loadImages({
  kuma: "assets/kuma.webp",
  salmon: "assets/salmon.webp",
  salmon0: "assets/salmon_swim_0.webp",
  salmon1: "assets/salmon_swim_1.webp",
  salmon2: "assets/salmon_swim_2.webp",
  salmon3: "assets/salmon_swim_3.webp",
  bossWave: "assets/boss_wave.png",
  bossEmber: "assets/boss_ember.png",
  bossIce: "assets/boss_ice.png",
  stage: "assets/river_stage.webp",
  foreground: "assets/river_foreground.webp",
});

const keys = new Set();
const pointer = { active: false, x: 160, y: H / 2 };
const bestKey = "kuma-shake-shooting-best";
const stageDefs = [
  {
    name: "清流の一番瀬",
    short: "1-1",
    goal: 9000,
    bossName: "荒波キングシャケ",
    bossStyle: "wave",
    bossAsset: "bossWave",
    bossSize: [320, 214],
    bossRadius: 92,
    bossHp: 180,
    river: ["rgba(70, 205, 224, 0.78)", "rgba(18, 151, 197, 0.9)", "rgba(8, 91, 143, 0.96)"],
    foam: "rgba(239, 254, 255, 0.74)",
    speed: 1,
    tempo: 1,
  },
  {
    name: "夕焼けイクラ瀬",
    short: "2-1",
    goal: 23000,
    bossName: "紅蓮イクラ親方",
    bossStyle: "ember",
    bossAsset: "bossEmber",
    bossSize: [350, 234],
    bossRadius: 104,
    bossHp: 260,
    river: ["rgba(255, 176, 87, 0.58)", "rgba(28, 146, 190, 0.9)", "rgba(13, 83, 136, 0.98)"],
    foam: "rgba(255, 242, 210, 0.72)",
    speed: 1.25,
    tempo: 1.18,
  },
  {
    name: "氷雪ベア滝",
    short: "3-1",
    goal: 40000,
    bossName: "暴君イクラキングシャケ",
    bossStyle: "ice",
    bossAsset: "bossIce",
    bossSize: [380, 254],
    bossRadius: 116,
    bossHp: 330,
    river: ["rgba(181, 238, 255, 0.72)", "rgba(43, 148, 215, 0.92)", "rgba(20, 61, 128, 0.98)"],
    foam: "rgba(245, 253, 255, 0.84)",
    speed: 1.48,
    tempo: 1.36,
  },
];

const player = {
  x: 180,
  y: H / 2,
  r: 27,
  speed: 430,
  shotTimer: 0,
  invincible: 0,
  power: 1,
  grazePulse: 0,
};

const state = {
  mode: "ready",
  time: 0,
  score: 0,
  displayScore: 0,
  best: readBest(),
  life: 6,
  maxLife: 6,
  combo: 1,
  comboTimer: 0,
  spawn: 0,
  wave: 1,
  stageIndex: 0,
  stageBanner: 0,
  bossWarning: 0,
  bossIntro: false,
  finalClear: false,
  screenShake: 0,
  message: "",
  messageTimer: 0,
  clearTimer: 0,
};

const playerShots = [];
const enemyBullets = [];
const enemies = [];
const sparks = [];
const powerups = [];
const bossDefeats = [];
let boss = null;
let last = performance.now();
let lastFrameAt = performance.now();
let testPilot = false;

startButton.addEventListener("click", () => {
  if (state.mode === "paused") {
    resumeGame();
    return;
  }
  startGame();
});
window.addEventListener("keydown", (event) => {
  keys.add(event.code);
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
    event.preventDefault();
  }
  if ((state.mode === "ready" || state.mode === "over") && event.code === "Enter") {
    startGame();
  }
  if ((event.code === "KeyP" || event.code === "Escape") && state.mode !== "ready") {
    togglePause();
  }
});
window.addEventListener("keyup", (event) => keys.delete(event.code));
canvas.addEventListener("pointerdown", updatePointer);
canvas.addEventListener("pointermove", updatePointer);
canvas.addEventListener("pointerup", () => (pointer.active = false));
canvas.addEventListener("pointercancel", () => (pointer.active = false));

updateHud();
if (DEBUG_MODE) {
  window.__kumaDebug = debugSnapshot;
  window.__kumaSetTestPilot = (enabled = true) => {
    testPilot = Boolean(enabled);
    return debugSnapshot();
  };
  window.__kumaManualTick = (frames = 1) => {
    for (let i = 0; i < frames; i += 1) {
      if (state.mode === "playing") update(1 / 60);
      draw();
    }
    window.__kumaDebug = debugSnapshot;
    return debugSnapshot();
  };
  window.__kumaQaRun = (seconds = 120) => {
    return runQaRound(seconds);
  };
}
requestAnimationFrame(loop);
setInterval(() => {
  if (performance.now() - lastFrameAt > 120) loop(performance.now(), false);
}, 1000 / 30);
if (AUTO_PLAY) {
  window.setTimeout(startGame, 450);
}
if (DEBUG_MODE && params.has("qaautorun")) {
  window.setTimeout(() => {
    document.body.dataset.qaResult = JSON.stringify(runQaSeries(10, 180));
  }, 500);
}

function startGame() {
  state.mode = "playing";
  state.time = 0;
  state.score = 0;
  state.displayScore = 0;
  state.life = state.maxLife;
  state.combo = 1;
  state.comboTimer = 0;
  state.spawn = 0.25;
  state.wave = 1;
  state.stageIndex = 0;
  state.stageBanner = 2.4;
  state.bossWarning = 0;
  state.bossIntro = false;
  state.finalClear = false;
  state.screenShake = 0;
  state.clearTimer = 0;
  player.x = 180;
  player.y = H / 2;
  player.shotTimer = 0;
  player.invincible = 1.5;
  player.power = 3;
  if (AUTO_PLAY) {
    player.power = 4;
  }
  boss = null;
  playerShots.length = 0;
  enemyBullets.length = 0;
  enemies.length = 0;
  sparks.length = 0;
  powerups.length = 0;
  bossDefeats.length = 0;
  showMessage(AUTO_PLAY ? `AUTO PLAY - ${currentStage().name}` : `${currentStage().name} 開始`);
  overlay.classList.add("is-hidden");
  updateHud();
}

function togglePause() {
  if (state.mode === "playing") {
    state.mode = "paused";
    overlay.classList.remove("is-hidden");
    overlay.querySelector("h1").innerHTML = "<span>ポーズ</span>";
    overlay.querySelector("p").textContent = "落ち着いて弾筋を見よう。P またはボタンで再開。";
    startButton.textContent = "再開";
  } else if (state.mode === "paused") {
    resumeGame();
  }
}

function resumeGame() {
  state.mode = "playing";
  overlay.classList.add("is-hidden");
}

function runQaSeries(rounds, secondsPerRound) {
  const results = [];
  for (let i = 0; i < rounds; i += 1) {
    results.push({ round: i + 1, ...runQaRound(secondsPerRound) });
  }
  return results;
}

function runQaRound(seconds) {
  testPilot = true;
  startGame();
  const frames = Math.max(1, Math.floor(seconds * 60));
  let hits = 0;
  let lastLife = state.life;
  const samples = [];
  for (let i = 0; i < frames; i += 1) {
    update(1 / 60);
    if (state.life < lastLife) {
      hits += lastLife - state.life;
      lastLife = state.life;
    }
    if (i % 600 === 0 || state.mode === "over") samples.push(debugSnapshot());
    if (state.mode === "over") break;
  }
  draw();
  return { ...debugSnapshot(), hits, samples };
}

function loop(now = performance.now(), scheduleNext = true) {
  lastFrameAt = now;
  const dt = Math.min((now - last) / 1000, 0.033);
  last = now;
  if (state.mode === "playing") update(dt);
  if (DEBUG_MODE) window.__kumaDebug = debugSnapshot;
  draw();
  if (scheduleNext) requestAnimationFrame(loop);
}

function update(dt) {
  state.time += dt;
  state.screenShake = Math.max(0, state.screenShake - dt * 16);
  state.messageTimer = Math.max(0, state.messageTimer - dt);
  state.comboTimer = Math.max(0, state.comboTimer - dt);
  state.stageBanner = Math.max(0, state.stageBanner - dt);
  if (state.finalClear) {
    state.clearTimer = Math.max(0, state.clearTimer - dt);
    if (state.clearTimer <= 0) endGame("clear");
  }
  if (state.comboTimer <= 0) state.combo = Math.max(1, Math.floor(state.combo * 0.72));
  player.invincible = Math.max(0, player.invincible - dt);
  player.grazePulse = Math.max(0, player.grazePulse - dt);
  if (AUTO_PLAY || testPilot) runAutopilot(dt);
  movePlayer(dt);
  state.score += dt * (AUTO_PLAY ? 180 : 3);
  autoShoot(dt);
  spawnEnemies(dt);
  updatePlayerShots(dt);
  updateEnemyBullets(dt);
  updateEnemies(dt);
  updatePowerups(dt);
  updateBoss(dt);
  updateBossDefeats(dt);
  updateSparks(dt);
  handleGraze();
  handleCollisions();
  state.displayScore += (state.score - state.displayScore) * Math.min(1, dt * 9);
  updateHud();
}

function movePlayer(dt) {
  let dx = 0;
  let dy = 0;
  if (keys.has("ArrowLeft") || keys.has("KeyA")) dx -= 1;
  if (keys.has("ArrowRight") || keys.has("KeyD")) dx += 1;
  if (keys.has("ArrowUp") || keys.has("KeyW")) dy -= 1;
  if (keys.has("ArrowDown") || keys.has("KeyS")) dy += 1;
  const focusing = keys.has("ShiftLeft") || keys.has("ShiftRight");
  const speed = player.speed * (focusing ? 0.48 : 1);
  if (pointer.active) {
    player.x = pointer.x;
    player.y = pointer.y;
  }
  if (dx || dy) {
    const len = Math.hypot(dx, dy) || 1;
    player.x += (dx / len) * speed * dt;
    player.y += (dy / len) * speed * dt;
  }
  player.x = clamp(player.x, 58, W - 58);
  player.y = clamp(player.y, 82, H - 72);
}

function runAutopilot(dt) {
  let targetX = boss ? W * 0.23 : W * 0.28;
  let targetY = H * 0.5 + Math.sin(state.time * 1.9) * 155;
  let dangerX = 0;
  let dangerY = 0;
  let nearestDanger = Infinity;

  for (const roe of enemyBullets) {
    const dx = player.x - roe.x;
    const dy = player.y - roe.y;
    const d = Math.max(1, Math.hypot(dx, dy));
    const closing = Math.max(0, -(dx * roe.vx + dy * roe.vy) / d);
    const influence = d < 190 ? (190 - d) / 190 + closing / 420 : 0;
    if (influence <= 0) continue;
    dangerX += (dx / d) * influence * 420;
    dangerY += (dy / d) * influence * 420;
    nearestDanger = Math.min(nearestDanger, d - roe.r);
  }

  for (const enemy of enemies) {
    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const d = Math.max(1, Math.hypot(dx, dy));
    if (d < 160) {
      const influence = (160 - d) / 160;
      dangerX += (dx / d) * influence * 380;
      dangerY += (dy / d) * influence * 380;
      nearestDanger = Math.min(nearestDanger, d - enemy.r);
    }
  }

  if (boss) {
    targetY = boss.y + Math.sin(state.time * 2.8) * 110;
  } else if (enemies.length > 0) {
    const lead = enemies.reduce((best, enemy) => {
      if (enemy.x < player.x) return best;
      if (!best || enemy.x < best.x) return enemy;
      return best;
    }, null);
    if (lead) targetY = lead.y;
  }

  targetX += dangerX * dt;
  targetY += dangerY * dt;
  targetX = clamp(targetX, 72, W * 0.55);
  targetY = clamp(targetY, 92, H - 86);

  const responsiveness = nearestDanger < 70 ? 13 : 7.5;
  player.x += (targetX - player.x) * Math.min(1, responsiveness * dt);
  player.y += (targetY - player.y) * Math.min(1, responsiveness * dt);
  if (nearestDanger < 42) {
    player.grazePulse = 0.12;
  }
}

function autoShoot(dt) {
  player.shotTimer -= dt;
  if (player.shotTimer > 0) return;
  player.shotTimer = 0.1;
  const spread = player.power >= 3 ? 16 : 9;
  const shots = player.power >= 2 ? [-1, 0, 1] : [-0.5, 0.5];
  const baseAngle = getShotAngle();
  for (const lane of shots) {
    const angle = baseAngle + lane * 0.055;
    const speed = 790 + player.power * 20;
    playerShots.push({
      x: player.x + 35,
      y: player.y + lane * spread,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: lane === 0 ? 7 : 5.5,
      power: player.power >= 4 && lane === 0 ? 2 : 1,
    });
  }
}

function getShotAngle() {
  let target = boss;
  let bestDist = boss ? Math.hypot(boss.x - player.x, boss.y - player.y) : Infinity;
  for (const enemy of enemies) {
    if (enemy.x < player.x) continue;
    const d = Math.hypot(enemy.x - player.x, enemy.y - player.y);
    if (d < bestDist) {
      target = enemy;
      bestDist = d;
    }
  }
  if (!target || bestDist > 760) return 0;
  const angle = Math.atan2(target.y - player.y, target.x - player.x);
  return clamp(angle, -0.34, 0.34);
}

function spawnEnemies(dt) {
  if (state.finalClear) return;
  const stage = currentStage();
  if (!state.bossIntro && state.score >= stage.goal) {
    if (state.bossWarning <= 0) {
      state.bossWarning = 3;
      showMessage(`警告: ${stage.bossName} 接近`);
      enemyBullets.length = 0;
      state.screenShake = 7;
    }
    state.bossWarning -= dt;
    if (state.bossWarning <= 0) spawnBoss();
    return;
  }
  if (boss) return;
  state.spawn -= dt;
  if (state.spawn > 0) return;
  state.wave = Math.min(7, 1 + state.stageIndex * 2 + Math.floor((state.score - stageStartScore()) / 620));
  const tempo = (1 + state.wave * 0.1) * stage.tempo;
  state.spawn = rand(0.48, 0.9) / tempo;
  const typeRoll = Math.random();
  const type =
    state.wave >= 6 && typeRoll > 0.7 ? "burst" :
    state.wave >= 4 && typeRoll > 0.48 ? "guard" :
    state.wave >= 3 && typeRoll < 0.18 ? "burst" :
    "scout";
  const y = rand(98, H - 95);
  enemies.push(makeEnemy(type, W + 90, y));
}

function makeEnemy(type, x, y) {
  const specs = {
    scout: { hp: 3, speed: rand(150, 230), r: 35, score: 130, amp: rand(16, 50), shot: rand(0.55, 1.05) },
    guard: { hp: 6, speed: rand(94, 145), r: 44, score: 220, amp: rand(10, 34), shot: rand(0.3, 0.7) },
    burst: { hp: 4, speed: rand(185, 250), r: 32, score: 180, amp: rand(38, 76), shot: rand(0.18, 0.44) },
  };
  return {
    ...specs[type],
    type,
    x,
    y,
    baseY: y,
    t: 0,
    flash: 0,
  };
}

function spawnBoss() {
  state.bossIntro = true;
  const stage = currentStage();
  const hp = stage.bossHp;
  boss = {
    name: stage.bossName,
    style: stage.bossStyle,
    stageIndex: state.stageIndex,
    asset: stage.bossAsset,
    size: stage.bossSize,
    x: W + 205,
    y: H / 2,
    r: stage.bossRadius,
    hp,
    maxHp: hp,
    t: 0,
    shot: 0.9,
    phase: 0,
    flash: 0,
  };
  enemies.length = 0;
  showMessage(boss.name);
}

function updatePlayerShots(dt) {
  for (const shot of playerShots) {
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
  }
  removeOffscreen(playerShots, 90);
}

function updateEnemyBullets(dt) {
  for (const roe of enemyBullets) {
    roe.t += dt;
    roe.x += roe.vx * dt;
    roe.y += roe.vy * dt;
    if (roe.home) {
      const angle = Math.atan2(player.y - roe.y, player.x - roe.x);
      roe.vx += Math.cos(angle) * 33 * dt;
      roe.vy += Math.sin(angle) * 33 * dt;
    }
  }
  removeOffscreen(enemyBullets, 130);
}

function updateEnemies(dt) {
  for (const enemy of enemies) {
    enemy.t += dt;
    enemy.flash = Math.max(0, enemy.flash - dt);
    enemy.x -= enemy.speed * dt;
    enemy.y = enemy.baseY + Math.sin(enemy.t * (enemy.type === "burst" ? 4.1 : 2.8)) * enemy.amp;
    enemy.shot -= dt;
    if (enemy.shot <= 0) {
      fireEnemyPattern(enemy);
    }
  }
  for (let i = enemies.length - 1; i >= 0; i--) {
    if (enemies[i].x < -120) enemies.splice(i, 1);
  }
}

function fireEnemyPattern(enemy) {
  if (enemy.type === "scout") {
    enemy.shot = rand(0.86, 1.34);
    fireRoeFan(enemy.x - 35, enemy.y, Math.PI, 3, 168, 0.34, "small");
  } else if (enemy.type === "guard") {
    enemy.shot = rand(1.0, 1.45);
    fireRoeFan(enemy.x - 42, enemy.y, Math.PI, 5, 150, 0.62, "large");
  } else {
    enemy.shot = rand(1.15, 1.6);
    fireAimedRoe(enemy.x - 32, enemy.y, 205, "small");
    fireAimedRoe(enemy.x - 32, enemy.y, 245, "small", 0.22);
  }
}

function updatePowerups(dt) {
  for (const item of powerups) {
    item.t += dt;
    item.x += item.vx * dt;
    item.y += item.vy * dt + Math.sin(item.t * 7) * 0.35;
    item.vx -= 18 * dt;
  }
  for (let i = powerups.length - 1; i >= 0; i--) {
    if (powerups[i].x < -80 || powerups[i].t > 9) powerups.splice(i, 1);
  }
}

function updateBoss(dt) {
  if (!boss) return;
  boss.t += dt;
  boss.flash = Math.max(0, boss.flash - dt);
  const anchorX = boss.style === "ice" ? W - 190 : W - 180;
  boss.x += (anchorX - boss.x) * 1.65 * dt;
  if (boss.style === "ember") {
    boss.y = H / 2 + Math.sin(boss.t * 1.65) * 116 + Math.sin(boss.t * 3.2) * 28;
  } else if (boss.style === "ice") {
    boss.y = H / 2 + Math.sin(boss.t * 0.82) * 96;
  } else {
    boss.y = H / 2 + Math.sin(boss.t * 1.18) * 126;
  }
  boss.shot -= dt;
  const hpRate = boss.hp / boss.maxHp;
  if (boss.shot <= 0) {
    fireBossPattern(hpRate);
  }
  if (hpRate < 0.42 && Math.floor(boss.t * 3) % 2 === 0) {
    boss.r = currentStage().bossRadius + 6;
  } else {
    boss.r = currentStage().bossRadius;
  }
}

function fireBossPattern(hpRate) {
  boss.phase = (boss.phase + 1) % (boss.style === "wave" ? 4 : 5);
  if (boss.style === "ember") {
    boss.shot = hpRate < 0.42 ? 0.6 : 0.84;
    if (boss.phase === 0) {
      fireRoeFan(boss.x - 78, boss.y - 42, Math.PI, hpRate < 0.42 ? 8 : 6, 194, 0.76, "ember");
      fireRoeFan(boss.x - 78, boss.y + 42, Math.PI, hpRate < 0.42 ? 8 : 6, 194, 0.76, "ember");
    } else if (boss.phase === 1) {
      for (let i = 0; i < 6; i += 1) {
        const y = 122 + i * 82 + Math.sin(boss.t * 2 + i) * 16;
        enemyBullets.push(makeRoe(boss.x - 90, y, -rand(118, 165), Math.sin(i * 1.7) * 44, "ember", 9 + (i % 2) * 3));
      }
    } else if (boss.phase === 2) {
      for (let i = 0; i < 4; i += 1) fireAimedRoe(boss.x - 88, boss.y + (i - 1.5) * 24, rand(150, 198), "ember", (i - 1.5) * 0.08);
    } else if (boss.phase === 3) {
      fireRoeSpiral(hpRate < 0.42 ? 12 : 9, -boss.t * 3.8, hpRate < 0.42 ? 184 : 156, "ember");
    } else {
      fireRoeFan(boss.x - 84, boss.y, Math.PI, hpRate < 0.42 ? 9 : 7, 160, 0.92, "large");
    }
    return;
  }

  if (boss.style === "ice") {
    boss.shot = hpRate < 0.42 ? 0.64 : 0.92;
    if (boss.phase === 0) {
      for (let i = 0; i < 5; i += 1) {
        const y = 126 + i * 108;
        enemyBullets.push(makeRoe(boss.x - 94, y, -112, (i % 2 ? 1 : -1) * 20, "ice", 15, true));
      }
    } else if (boss.phase === 1) {
      fireRoeFan(boss.x - 82, boss.y, Math.PI, hpRate < 0.42 ? 10 : 8, 150, 1.45, "ice");
    } else if (boss.phase === 2) {
      for (let i = 0; i < 5; i += 1) fireAimedRoe(boss.x - 86, boss.y + (i - 2) * 28, rand(126, 178), "ice", (i - 2) * 0.06);
    } else if (boss.phase === 3) {
      fireRoeSpiral(hpRate < 0.42 ? 14 : 10, boss.t * 2.6, hpRate < 0.42 ? 162 : 140, "ice");
    } else {
      for (let i = 0; i < 7; i += 1) {
        const angle = Math.PI + Math.sin(i * 0.9 + boss.t) * 0.32;
        enemyBullets.push(makeRoe(boss.x - 90, 108 + i * 70, Math.cos(angle) * 162, Math.sin(angle) * 162, "ice", 10));
      }
    }
    return;
  }

  boss.shot = hpRate < 0.42 ? 0.72 : 0.98;
  if (boss.phase === 0) {
    fireRoeFan(boss.x - 78, boss.y, Math.PI, hpRate < 0.42 ? 7 : 5, 150, 0.68, "boss");
  } else if (boss.phase === 1) {
    fireRoeSpiral(hpRate < 0.42 ? 9 : 7, boss.t * 4.3, hpRate < 0.42 ? 160 : 136, "boss");
  } else if (boss.phase === 2) {
    for (let i = 0; i < 3; i += 1) {
      fireAimedRoe(boss.x - 76, boss.y + (i - 1) * 32, rand(132, 178), "large", (i - 1) * 0.06);
    }
  } else {
    for (let i = 0; i < 3; i += 1) {
      enemyBullets.push(makeRoe(boss.x - 85, boss.y + (i - 1) * 36, -rand(118, 165), rand(-38, 38), "boss", rand(9, 12), false));
    }
  }
}

function updateBossDefeats(dt) {
  for (const effect of bossDefeats) {
    effect.t += dt;
    effect.x -= effect.drift * dt;
    for (const shard of effect.shards) {
      shard.x += shard.vx * dt;
      shard.y += shard.vy * dt;
      shard.vy += shard.gravity * dt;
      shard.spin += shard.spinSpeed * dt;
    }
  }
  for (let i = bossDefeats.length - 1; i >= 0; i -= 1) {
    if (bossDefeats[i].t > bossDefeats[i].life) bossDefeats.splice(i, 1);
  }
}

function createBossDefeatEffect(defeatedBoss) {
  const style = defeatedBoss.style;
  const colors = style === "ice"
    ? ["#e8fbff", "#87dfff", "#4ba4ff"]
    : style === "ember"
      ? ["#fff0a0", "#ff9b35", "#e95522"]
      : ["#fff7bd", "#ffcf48", "#ff7a38"];
  const shards = [];
  for (let i = 0; i < 38; i += 1) {
    const angle = rand(-Math.PI * 0.82, Math.PI * 0.82) + Math.PI;
    const speed = rand(110, 430);
    shards.push({
      x: defeatedBoss.x + rand(-70, 70),
      y: defeatedBoss.y + rand(-48, 48),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - rand(20, 140),
      gravity: style === "ice" ? 35 : 140,
      size: rand(8, 22),
      spin: rand(0, Math.PI * 2),
      spinSpeed: rand(-6, 6),
      color: colors[i % colors.length],
    });
  }
  bossDefeats.push({
    x: defeatedBoss.x,
    y: defeatedBoss.y,
    t: 0,
    life: 2.35,
    drift: 46,
    name: defeatedBoss.name,
    style,
    colors,
    shards,
  });
}

function drawBossDefeat(effect) {
  const p = clamp(effect.t / effect.life, 0, 1);
  const fade = 1 - p;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(effect.x, effect.y);
  for (let i = 0; i < 3; i += 1) {
    const r = 34 + p * (150 + i * 58);
    ctx.strokeStyle = effect.colors[i % effect.colors.length];
    ctx.lineWidth = 8 - i * 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.24, r * 0.64, -0.08, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = effect.style === "ice" ? "rgba(232, 251, 255, 0.78)" : "rgba(255, 240, 160, 0.68)";
  ctx.beginPath();
  ctx.arc(0, 0, 68 + p * 80, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  for (const shard of effect.shards) {
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(shard.x, shard.y);
    ctx.rotate(shard.spin);
    ctx.fillStyle = shard.color;
    ctx.strokeStyle = "rgba(255,255,255,0.72)";
    ctx.lineWidth = 2;
    if (effect.style === "ice") {
      ctx.beginPath();
      ctx.moveTo(0, -shard.size);
      ctx.lineTo(shard.size * 0.5, shard.size * 0.3);
      ctx.lineTo(0, shard.size);
      ctx.lineTo(-shard.size * 0.5, shard.size * 0.3);
      ctx.closePath();
    } else {
      ctx.beginPath();
      ctx.ellipse(0, 0, shard.size * 0.7, shard.size * 0.42, 0, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  if (effect.t < 1.55) {
    ctx.save();
    ctx.globalAlpha = clamp(1 - effect.t / 1.55, 0, 1);
    ctx.fillStyle = "#fffaf0";
    ctx.strokeStyle = "rgba(17, 28, 31, 0.72)";
    ctx.lineWidth = 6;
    ctx.font = "900 28px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.strokeText(`${effect.name} 撃破`, W * 0.55, H * 0.5 + 118);
    ctx.fillText(`${effect.name} 撃破`, W * 0.55, H * 0.5 + 118);
    ctx.restore();
  }
}

function updateSparks(dt) {
  for (const spark of sparks) {
    spark.t += dt;
    spark.x += spark.vx * dt;
    spark.y += spark.vy * dt;
    spark.vy += 180 * dt;
  }
  for (let i = sparks.length - 1; i >= 0; i--) {
    if (sparks[i].t > sparks[i].life) sparks.splice(i, 1);
  }
}

function handleGraze() {
  for (const roe of enemyBullets) {
    if (roe.grazed) continue;
    const d = Math.hypot(player.x - roe.x, player.y - roe.y);
    if (d > player.r + roe.r * 0.85 && d < player.r + roe.r + 28) {
      roe.grazed = true;
      player.grazePulse = 0.18;
      addScore(18);
      addCombo(1);
      burst(player.x + 18, player.y, "#b8fff6", 4);
      if (state.combo % 10 === 0) showMessage(`かすりコンボ x${state.combo}`);
    }
  }
}

function handleCollisions() {
  for (let si = playerShots.length - 1; si >= 0; si--) {
    const shot = playerShots[si];
    let spent = false;
    for (let ei = enemies.length - 1; ei >= 0; ei--) {
      const enemy = enemies[ei];
      if (!hit(shot, enemy, shot.r + enemy.r * 0.66)) continue;
      spent = true;
      enemy.hp -= shot.power;
      enemy.flash = 0.08;
      burst(shot.x, shot.y, "#ffd36f", 4);
      if (enemy.hp <= 0) defeatEnemy(enemy, ei);
      break;
    }
    if (!spent && boss && hit(shot, boss, boss.r * 0.86)) {
      spent = true;
      boss.hp -= shot.power * 1.45;
      boss.flash = 0.06;
      addScore(4);
      burst(shot.x, shot.y, "#ffcf48", 4);
      if (boss.hp <= 0) defeatBoss();
    }
    if (spent) playerShots.splice(si, 1);
  }

  for (let i = powerups.length - 1; i >= 0; i--) {
    const item = powerups[i];
    if (!hit(player, item, player.r + item.r)) continue;
    collectPowerup(item);
    powerups.splice(i, 1);
  }

  if (player.invincible > 0) return;
  for (const enemy of enemies) {
    if (hit(player, enemy, player.r * 0.58 + enemy.r * 0.48)) return damage();
  }
  if (boss && hit(player, boss, player.r * 0.58 + boss.r * 0.58)) return damage();
  for (let i = enemyBullets.length - 1; i >= 0; i--) {
    const roe = enemyBullets[i];
    if (hit(player, roe, player.r * 0.34 + roe.r * 0.62)) {
      enemyBullets.splice(i, 1);
      return damage();
    }
  }
}

function defeatEnemy(enemy, index) {
  enemies.splice(index, 1);
  addScore(enemy.score);
  addCombo(2);
  state.screenShake = Math.max(state.screenShake, enemy.type === "guard" ? 4 : 2);
  burst(enemy.x, enemy.y, enemy.type === "guard" ? "#ffcf48" : "#ff7a38", enemy.type === "guard" ? 22 : 15);
  if (Math.random() < (enemy.type === "guard" ? 0.42 : 0.18)) {
    spawnPowerup(enemy.x, enemy.y, Math.random() < 0.72 ? "power" : "heart");
  } else if (state.combo >= 12 && Math.random() < 0.22) {
    spawnPowerup(enemy.x, enemy.y, "bonus");
  }
}

function defeatBoss() {
  addScore(1600 + state.stageIndex * 900);
  addCombo(8);
  burst(boss.x, boss.y, "#ff7a38", 105);
  createBossDefeatEffect(boss);
  const defeatedName = boss.name;
  boss = null;
  state.screenShake = 14;
  enemyBullets.length = Math.floor(enemyBullets.length * 0.28);
  if (state.stageIndex >= stageDefs.length - 1) {
    state.finalClear = true;
    showMessage(`${defeatedName} 撃破`);
    state.clearTimer = 2.15;
    return;
  }
  state.stageIndex += 1;
  state.stageBanner = 3.0;
  state.bossIntro = false;
  state.bossWarning = 0;
  state.spawn = 2.2;
  player.power = Math.min(4, player.power + 1);
  state.life = Math.min(state.maxLife, state.life + 1);
  showMessage(`${defeatedName} 撃破 - ${currentStage().name}へ`);
}

function damage() {
  if (AUTO_PLAY) {
    player.invincible = 0.75;
    state.combo = Math.max(1, Math.floor(state.combo * 0.55));
    state.screenShake = 5;
    burst(player.x, player.y, "#b8fff6", 18);
    showMessage("AUTO AVOID");
    return;
  }
  state.life -= 1;
  state.combo = 1;
  state.comboTimer = 0;
  player.invincible = 2.5;
  state.screenShake = 11;
  enemyBullets.length = Math.floor(enemyBullets.length * 0.18);
  player.x = Math.max(120, player.x - 24);
  burst(player.x, player.y, "#e95522", 38);
  showMessage(state.life > 0 ? "被弾: 立て直せ" : "力尽きた");
  if (state.life <= 0) endGame("over");
}

function collectPowerup(item) {
  if (item.type === "power") {
    player.power = Math.min(4, player.power + 1);
    showMessage(`鮭おにぎりショット Lv.${player.power}`);
    addScore(120);
  } else if (item.type === "heart") {
    state.life = Math.min(state.maxLife, state.life + 1);
    showMessage("山の湧き水で回復");
    addScore(80);
  } else {
    addScore(360);
    addCombo(3);
    showMessage("イクラ勘定ボーナス");
  }
  burst(item.x, item.y, item.color, 16);
}

function endGame(kind) {
  if (state.mode !== "playing") return;
  state.mode = "over";
  state.best = Math.max(state.best, Math.floor(state.score));
  writeBest(state.best);
  overlay.classList.remove("is-hidden");
  overlay.querySelector("h1").innerHTML = `<span>${kind === "clear" ? "完全討伐" : "ゲームオーバー"}</span>`;
  const rank = resultRank();
  overlay.querySelector("p").textContent =
    kind === "clear"
      ? `全ステージ突破。RANK ${rank} / SCORE ${Math.floor(state.score)} / BEST ${state.best}`
      : `RANK ${rank} / SCORE ${Math.floor(state.score)} / BEST ${state.best}。かすりと強化で次は伸びる。`;
  startButton.textContent = "もう一度";
  updateHud();
}

function draw() {
  ctx.save();
  if (state.screenShake > 0) {
    ctx.translate(rand(-state.screenShake, state.screenShake), rand(-state.screenShake, state.screenShake));
  }
  drawBackground();
  drawWorld();
  drawVignette();
  ctx.restore();
  drawPauseTint();
  drawToast();
}

function drawBackground() {
  const stage = currentStage();
  ctx.save();
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, stage.river[0]);
  g.addColorStop(0.34, stage.river[1]);
  g.addColorStop(1, stage.river[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  ctx.globalAlpha = 0.2;
  for (let i = 0; i < 18; i += 1) {
    const y = positiveModulo(i * 58 + state.time * stage.speed * 180, H + 100) - 50;
    ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.08)" : "rgba(5,68,112,0.1)";
    ctx.beginPath();
    ctx.ellipse(W * 0.5, y, W * 0.8, 17, -0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 0.62;
  for (let i = 0; i < 34; i += 1) {
    const x = positiveModulo(i * 83 - state.time * stage.speed * (188 + (i % 5) * 24), W + 190) - 90;
    const y = positiveModulo(i * 47 + state.time * stage.speed * (70 + (i % 4) * 18), H + 120) - 60;
    ctx.strokeStyle = i % 3 === 0 ? stage.foam : "rgba(176, 237, 255, 0.44)";
    ctx.lineWidth = i % 3 === 0 ? 4 : 2;
    ctx.beginPath();
    ctx.ellipse(x, y, 54 + (i % 4) * 16, 7, -0.42, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.globalAlpha = 0.44;
  for (let i = 0; i < 18; i += 1) {
    const x = positiveModulo(i * 130 - state.time * stage.speed * 260, W + 180) - 90;
    const y = positiveModulo(i * 91 + state.time * stage.speed * 120, H + 140) - 70;
    ctx.fillStyle = stage.foam;
    ctx.beginPath();
    ctx.ellipse(x, y, 22 + (i % 3) * 8, 5, -0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  for (let i = 0; i < 11; i += 1) {
    const x = positiveModulo(i * 145 - state.time * stage.speed * 360, W + 260) - 130;
    const y = 54 + (i % 6) * 110;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 170, y - 56);
    ctx.stroke();
  }
  if (state.bossWarning > 0) {
    ctx.globalAlpha = 0.18 + Math.sin(state.time * 18) * 0.08;
    ctx.fillStyle = "#e95522";
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
  drawStageBanner();
}

function drawWorld() {
  for (const shot of playerShots) drawKumaShot(shot);
  for (const item of powerups) drawPowerup(item);
  for (const enemy of enemies) drawEnemy(enemy);
  if (boss) drawBoss();
  for (const effect of bossDefeats) drawBossDefeat(effect);
  for (const roe of enemyBullets) drawRoe(roe);
  for (const spark of sparks) drawSpark(spark);
  drawPlayer();
}

function drawPlayer() {
  drawPlayerWake();
  drawPlayerMount();

  ctx.save();
  ctx.translate(player.x, player.y);
  if (player.invincible > 0 && Math.floor(player.invincible * 16) % 2 === 0) ctx.globalAlpha = 0.46;
  ctx.rotate(-0.18 + Math.sin(state.time * 7) * 0.08);
  drawImageCentered(assets.kuma, 0, -18 + Math.sin(state.time * 9) * 2, 72, 104);
  drawGripHands();
  ctx.restore();

  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.strokeStyle = keys.has("ShiftLeft") || keys.has("ShiftRight") ? "#ffffff" : "rgba(255,255,255,0.5)";
  ctx.fillStyle = player.grazePulse > 0 ? "#b8fff6" : "#fff1a8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 6, 5.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (keys.has("ShiftLeft") || keys.has("ShiftRight")) {
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    ctx.arc(0, 6, player.r + 29, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPlayerWake() {
  const stage = currentStage();
  ctx.save();
  ctx.translate(player.x - 36, player.y + 28);
  ctx.globalAlpha = 0.72;
  ctx.strokeStyle = stage.foam;
  ctx.lineWidth = 5;
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.ellipse(-18 - i * 18, i * 7 - 8, 32 + i * 10, 7, -0.28, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.34;
  ctx.fillStyle = "#ffffff";
  for (let i = 0; i < 8; i += 1) {
    ctx.beginPath();
    ctx.arc(-55 - i * 13, -16 + (i % 3) * 13, 2 + (i % 2), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPlayerMount() {
  const stage = state.stageIndex;
  ctx.save();
  ctx.translate(player.x, player.y + 36);
  ctx.rotate(-0.08 + Math.sin(state.time * 5) * 0.04);
  if (stage === 0) {
    const g = ctx.createLinearGradient(-62, 0, 62, 0);
    g.addColorStop(0, "#5c351c");
    g.addColorStop(0.52, "#a9652b");
    g.addColorStop(1, "#4a2817");
    ctx.fillStyle = g;
    ctx.strokeStyle = "#2d180e";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 68, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 223, 160, 0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-45, -7);
    ctx.lineTo(48, -4);
    ctx.stroke();
  } else if (stage === 1) {
    ctx.fillStyle = "#e95522";
    ctx.strokeStyle = "#6d1c12";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-72, 14);
    ctx.quadraticCurveTo(-14, -28, 72, -12);
    ctx.quadraticCurveTo(44, 18, -72, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffcf48";
    ctx.fillRect(-20, -12, 42, 7);
  } else {
    ctx.fillStyle = "rgba(226, 249, 255, 0.92)";
    ctx.strokeStyle = "#87dfff";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-72, 2);
    ctx.lineTo(-36, -22);
    ctx.lineTo(30, -18);
    ctx.lineTo(74, 4);
    ctx.lineTo(26, 22);
    ctx.lineTo(-42, 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawGripHands() {
  ctx.fillStyle = "#8f521f";
  ctx.strokeStyle = "#3f2415";
  ctx.lineWidth = 2;
  for (const x of [-23, 25]) {
    ctx.beginPath();
    ctx.ellipse(x, 25, 8, 6, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

function drawEnemy(enemy) {
  const frames = [assets.salmon0, assets.salmon1, assets.salmon2, assets.salmon3];
  const img = frames[Math.floor(enemy.t * 9) % frames.length];
  ctx.save();
  ctx.translate(enemy.x, enemy.y);
  ctx.rotate(Math.sin(enemy.t * 4) * 0.09);
  const scale = enemy.type === "guard" ? 1.18 : enemy.type === "burst" ? 0.92 : 1;
  drawImageCentered(img, 0, 0, 104 * scale, 72 * scale);
  if (enemy.type === "guard") drawCrown(-2, -48, 30);
  if (enemy.flash > 0) {
    drawEnemyHitFlash(enemy, scale);
  }
  ctx.restore();
}

function drawEnemyHitFlash(enemy, scale) {
  const pulse = clamp(enemy.flash / 0.08, 0, 1);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 0.3 + pulse * 0.55;
  ctx.strokeStyle = "#fff7bd";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(-2, -1, 48 * scale, 30 * scale, -0.12, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 3;
  ctx.strokeStyle = "#ffffff";
  for (let i = 0; i < 5; i += 1) {
    const angle = enemy.t * 5 + i * 1.26;
    const x = Math.cos(angle) * 36 * scale;
    const y = Math.sin(angle) * 23 * scale;
    ctx.beginPath();
    ctx.moveTo(x - 8, y);
    ctx.lineTo(x + 8, y);
    ctx.moveTo(x, y - 8);
    ctx.lineTo(x, y + 8);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBoss() {
  const style = boss.style;
  const bob = Math.sin(boss.t * 5) * 3;
  const img = assets[boss.asset] || assets.salmon;
  const [baseW, baseH] = boss.size || [255, 158];
  const hpRate = boss.hp / boss.maxHp;
  const pulse = hpRate < 0.42 ? 1 + Math.sin(boss.t * 10) * 0.025 : 1;
  ctx.save();
  ctx.translate(boss.x, boss.y + bob);
  ctx.rotate(Math.sin(boss.t * 2.4) * 0.025);
  drawBossAura(style, baseW, baseH, hpRate);
  drawImageCentered(img, 0, 0, baseW * pulse, baseH * pulse);
  if (style === "ember") {
    drawBossHeat(0, 0, baseW, baseH);
  } else if (style === "ice") {
    drawBossFrost(0, 0, baseW, baseH);
  } else {
    drawBossSplash(0, 0, baseW, baseH);
  }
  if (boss.flash > 0) {
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = "rgba(255,255,255,0.48)";
    ctx.fillRect(-baseW / 2, -baseH / 2, baseW, baseH);
  }
  ctx.restore();
  drawBossBar();
}

function drawBossAura(style, w, h, hpRate) {
  ctx.save();
  ctx.globalAlpha = hpRate < 0.42 ? 0.48 : 0.28;
  ctx.strokeStyle = style === "ice" ? "#b8fff6" : style === "ember" ? "#ffcf48" : "#fff7bd";
  ctx.lineWidth = 5;
  for (let i = 0; i < 2; i += 1) {
    ctx.beginPath();
    ctx.ellipse(-8, 0, w * (0.48 + i * 0.08), h * (0.42 + i * 0.08), -0.04, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBossHeat(x, y, w, h) {
  ctx.save();
  ctx.globalAlpha = 0.38 + Math.sin(boss.t * 7) * 0.08;
  ctx.strokeStyle = "#ffcf48";
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i += 1) {
    const ox = -w * 0.42 + i * 42;
    ctx.beginPath();
    ctx.moveTo(x + ox, y - h * 0.46);
    ctx.quadraticCurveTo(x + ox + 18, y - h * 0.62 - i * 5, x + ox + 36, y - h * 0.42);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBossFrost(x, y, w, h) {
  ctx.save();
  ctx.globalAlpha = 0.52;
  ctx.strokeStyle = "#e8fbff";
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i += 1) {
    const ox = x - w * 0.45 + i * (w * 0.18);
    const oy = y - h * 0.45 + (i % 2) * 18;
    ctx.beginPath();
    ctx.moveTo(ox - 12, oy);
    ctx.lineTo(ox + 12, oy);
    ctx.moveTo(ox, oy - 12);
    ctx.lineTo(ox, oy + 12);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBossSplash(x, y, w, h) {
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = "#d8f8ff";
  ctx.lineWidth = 4;
  for (let i = 0; i < 5; i += 1) {
    ctx.beginPath();
    ctx.ellipse(x - w * 0.2 + i * 34, y - h * 0.46 + Math.sin(boss.t * 3 + i) * 6, 20, 6, -0.35, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBossRoeCannon(x, y, r, kind = "boss") {
  const g = ctx.createRadialGradient(x - r * 0.25, y - r * 0.25, 5, x, y, r);
  if (kind === "ice") {
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.28, "#b8fff6");
    g.addColorStop(0.72, "#62b8ff");
    g.addColorStop(1, "#1f5496");
  } else {
    g.addColorStop(0, "#fff5bd");
    g.addColorStop(0.28, kind === "ember" ? "#ffcf48" : "#ff9b35");
    g.addColorStop(0.72, "#e84b25");
    g.addColorStop(1, "#8d1d14");
  }
  ctx.fillStyle = g;
  ctx.strokeStyle = kind === "ice" ? "#e8fbff" : "#fff0a0";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.beginPath();
  ctx.ellipse(x - 15, y - 16, 10, 6, -0.55, 0, Math.PI * 2);
  ctx.fill();
}

function drawFlameCrest(x, y, width) {
  ctx.fillStyle = "#e95522";
  ctx.strokeStyle = "#fff0a0";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x - width / 2, y + 26);
  ctx.quadraticCurveTo(x - width * 0.42, y - 8, x - width * 0.2, y + 12);
  ctx.quadraticCurveTo(x - width * 0.08, y - 32, x + 2, y + 8);
  ctx.quadraticCurveTo(x + width * 0.22, y - 10, x + width * 0.42, y + 26);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffcf48";
  ctx.beginPath();
  ctx.ellipse(x, y + 8, width * 0.18, 18, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawIceCrown(x, y, width) {
  ctx.fillStyle = "rgba(226, 249, 255, 0.94)";
  ctx.strokeStyle = "#70d9ff";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x - width / 2, y + 28);
  ctx.lineTo(x - width * 0.34, y - 4);
  ctx.lineTo(x - width * 0.18, y + 18);
  ctx.lineTo(x, y - 32);
  ctx.lineTo(x + width * 0.18, y + 18);
  ctx.lineTo(x + width * 0.34, y - 4);
  ctx.lineTo(x + width / 2, y + 28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawIceSpikes(x, y) {
  ctx.fillStyle = "rgba(226, 249, 255, 0.8)";
  ctx.strokeStyle = "#70d9ff";
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(x + i * 17, y + 42);
    ctx.lineTo(x + i * 17 + 8, y - 8 - i * 4);
    ctx.lineTo(x + i * 17 + 18, y + 42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function drawCrown(x, y, width) {
  ctx.fillStyle = "#ffcf48";
  ctx.strokeStyle = "#7c3c10";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x - width / 2, y + 24);
  ctx.lineTo(x - width / 3, y - 8);
  ctx.lineTo(x - width / 10, y + 12);
  ctx.lineTo(x, y - 20);
  ctx.lineTo(x + width / 10, y + 12);
  ctx.lineTo(x + width / 3, y - 8);
  ctx.lineTo(x + width / 2, y + 24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawBossBar() {
  const pct = clamp(boss.hp / boss.maxHp, 0, 1);
  ctx.fillStyle = "rgba(17, 28, 31, 0.82)";
  ctx.fillRect(W * 0.29, 76, W * 0.48, 18);
  ctx.fillStyle = pct < 0.42 ? "#e95522" : "#ffb12b";
  ctx.fillRect(W * 0.29, 76, W * 0.48 * pct, 18);
  ctx.strokeStyle = "rgba(255,255,255,0.72)";
  ctx.lineWidth = 2;
  ctx.strokeRect(W * 0.29, 76, W * 0.48, 18);
  ctx.fillStyle = "#fffaf0";
  ctx.font = "900 14px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(boss.name, W * 0.53, 70);
}

function drawRoe(roe) {
  const pulse = 1 + Math.sin(roe.t * 12) * 0.08;
  const r = roe.r * pulse;
  const g = ctx.createRadialGradient(roe.x - r * 0.35, roe.y - r * 0.35, 2, roe.x, roe.y, r);
  if (roe.kind === "ice") {
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.22, "#c9fbff");
    g.addColorStop(0.74, "#62b8ff");
    g.addColorStop(1, "#1f5496");
  } else if (roe.kind === "ember") {
    g.addColorStop(0, "#fff7b4");
    g.addColorStop(0.22, "#ffcf48");
    g.addColorStop(0.74, "#ff7132");
    g.addColorStop(1, "#9d1e12");
  } else {
    g.addColorStop(0, "#fff7b4");
    g.addColorStop(0.22, roe.kind === "large" ? "#ffcf48" : "#ffa33a");
    g.addColorStop(0.74, "#e84b22");
    g.addColorStop(1, "#8e2013");
  }
  ctx.fillStyle = g;
  ctx.strokeStyle = roe.kind === "ice" ? "#e8fbff" : roe.home ? "#fff3a7" : "rgba(96, 36, 12, 0.78)";
  ctx.lineWidth = roe.home ? 3 : 2;
  ctx.beginPath();
  ctx.arc(roe.x, roe.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.beginPath();
  ctx.arc(roe.x - r * 0.28, roe.y - r * 0.32, Math.max(2, r * 0.24), 0, Math.PI * 2);
  ctx.fill();
}

function drawKumaShot(shot) {
  ctx.fillStyle = shot.power > 1 ? "#fff3ad" : "#ffe77a";
  ctx.strokeStyle = "#8a4d15";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(shot.x, shot.y, shot.r * 1.9, shot.r, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawPowerup(item) {
  ctx.save();
  ctx.translate(item.x, item.y);
  ctx.rotate(Math.sin(item.t * 4) * 0.2);
  ctx.fillStyle = item.color;
  ctx.strokeStyle = "#fff7d0";
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (item.type === "heart") {
    ctx.moveTo(0, 14);
    ctx.bezierCurveTo(-26, -6, -10, -24, 0, -10);
    ctx.bezierCurveTo(10, -24, 26, -6, 0, 14);
  } else {
    ctx.arc(0, 0, item.r, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#5b2a13";
  ctx.font = "900 15px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(item.label, 0, 1);
  ctx.restore();
}

function drawSpark(spark) {
  const a = 1 - spark.t / spark.life;
  ctx.globalAlpha = a;
  ctx.fillStyle = spark.color;
  ctx.beginPath();
  ctx.arc(spark.x, spark.y, spark.r * a, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawVignette() {
  const g = ctx.createRadialGradient(W * 0.5, H * 0.45, W * 0.1, W * 0.5, H * 0.5, W * 0.72);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.32)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function drawPauseTint() {
  if (state.mode !== "paused") return;
  ctx.fillStyle = "rgba(5, 13, 18, 0.48)";
  ctx.fillRect(0, 0, W, H);
}

function drawToast() {
  toastEl.textContent = state.message;
  toastEl.classList.toggle("is-visible", state.messageTimer > 0);
}

function drawStageBanner() {
  if (state.stageBanner <= 0) return;
  const a = clamp(state.stageBanner / 2.6, 0, 1);
  ctx.save();
  ctx.globalAlpha = Math.min(1, a * 1.35);
  ctx.fillStyle = "rgba(8, 22, 30, 0.62)";
  ctx.fillRect(0, H * 0.42 - 42, W, 84);
  ctx.fillStyle = "#fff6ce";
  ctx.textAlign = "center";
  ctx.font = "900 34px system-ui, sans-serif";
  ctx.fillText(currentStage().name, W / 2, H * 0.42 + 11);
  ctx.font = "900 15px system-ui, sans-serif";
  ctx.fillText(`STAGE ${state.stageIndex + 1} / ${stageDefs.length}`, W / 2, H * 0.42 + 36);
  ctx.restore();
}

function fireRoeFan(x, y, center, count, speed, spread, kind = "small") {
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const angle = center - spread / 2 + spread * t;
    const r = kind === "large" ? rand(12, 16) : kind === "ice" ? rand(11, 15) : kind === "boss" ? rand(9, 13) : rand(8, 11);
    enemyBullets.push(makeRoe(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, kind, r));
  }
}

function fireAimedRoe(x, y, speed, kind = "small", angleOffset = 0) {
  const angle = Math.atan2(player.y - y, player.x - x) + angleOffset;
  const r = kind === "large" ? rand(12, 15) : kind === "ice" ? rand(11, 15) : rand(8, 12);
  enemyBullets.push(makeRoe(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, kind, r));
}

function fireRoeSpiral(count, offset, speed, kind = "boss") {
  for (let i = 0; i < count; i += 1) {
    const angle = offset + (Math.PI * 2 * i) / count;
    enemyBullets.push(makeRoe(boss.x - 70, boss.y, Math.cos(angle) * speed, Math.sin(angle) * speed, kind, i % 3 === 0 ? 13 : 10));
  }
}

function makeRoe(x, y, vx, vy, kind, r, home = false) {
  return {
    x,
    y,
    vx,
    vy,
    r,
    t: 0,
    kind,
    home,
    grazed: false,
  };
}

function spawnPowerup(x, y, type) {
  const meta = {
    power: { color: "#ffe77a", label: "P", r: 17 },
    heart: { color: "#ff6c8a", label: "L", r: 18 },
    bonus: { color: "#b8fff6", label: "+", r: 16 },
  }[type];
  powerups.push({
    ...meta,
    type,
    x,
    y,
    vx: -90,
    vy: rand(-38, 38),
    t: 0,
  });
}

function burst(x, y, color, count) {
  for (let i = 0; i < count; i += 1) {
    const angle = rand(0, Math.PI * 2);
    const speed = rand(80, 320);
    sparks.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: rand(3, 8),
      t: 0,
      life: rand(0.25, 0.7),
      color,
    });
  }
}

function addScore(value) {
  const multiplier = 1 + Math.min(2.5, (state.combo - 1) * 0.035);
  state.score += Math.round(value * multiplier);
}

function addCombo(value) {
  state.combo = Math.min(99, state.combo + value);
  state.comboTimer = 2.4;
}

function showMessage(text) {
  state.message = text;
  state.messageTimer = 2.2;
}

function updateHud() {
  scoreEl.textContent = Math.floor(state.displayScore).toString();
  lifeEl.textContent = "●".repeat(Math.max(0, state.life)) || "0";
  comboEl.textContent = `x${state.combo}`;
  stageEl.textContent = currentStage().short;
  bossEl.textContent = boss ? `${Math.max(0, Math.ceil((boss.hp / boss.maxHp) * 100))}%` : state.bossWarning > 0 ? "WARN" : "--";
  bestEl.textContent = state.best.toString();
  if (DEBUG_MODE) document.body.dataset.debug = JSON.stringify(debugSnapshot());
}

function debugSnapshot() {
  return {
    mode: state.mode,
    time: Number(state.time.toFixed(2)),
    score: Math.floor(state.score),
    displayScore: Math.floor(state.displayScore),
    life: state.life,
    combo: state.combo,
    enemies: enemies.length,
    enemyBullets: enemyBullets.length,
    playerShots: playerShots.length,
    powerups: powerups.length,
    bossDefeats: bossDefeats.length,
    finalClear: state.finalClear,
    playerX: Math.round(player.x),
    playerY: Math.round(player.y),
    stage: state.stageIndex + 1,
    stageName: currentStage().name,
    bossStyle: boss ? boss.style : null,
    boss: boss ? Math.ceil((boss.hp / boss.maxHp) * 100) : null,
  };
}

function currentStage() {
  return stageDefs[state.stageIndex] || stageDefs[stageDefs.length - 1];
}

function stageStartScore() {
  return state.stageIndex === 0 ? 0 : stageDefs[state.stageIndex - 1].goal;
}

function resultRank() {
  if (state.score >= 12000) return "S";
  if (state.score >= 8500) return "A";
  if (state.score >= 5200) return "B";
  return "C";
}

function updatePointer(event) {
  pointer.active = true;
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * W;
  pointer.y = ((event.clientY - rect.top) / rect.height) * H;
}

function drawCover(img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (img.width - sw) / 2;
  const sy = (img.height - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawImageCentered(img, x, y, w, h) {
  ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
}

function hit(a, b, dist) {
  return Math.hypot(a.x - b.x, a.y - b.y) < dist;
}

function removeOffscreen(list, margin) {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const item = list[i];
    if (item.x < -margin || item.x > W + margin || item.y < -margin || item.y > H + margin) {
      list.splice(i, 1);
    }
  }
}

function readBest() {
  try {
    return Number.parseInt(localStorage.getItem(bestKey) || "0", 10) || 0;
  } catch {
    return 0;
  }
}

function writeBest(value) {
  try {
    localStorage.setItem(bestKey, String(value));
  } catch {
    // The score still works when storage is unavailable, such as strict file previews.
  }
}

function positiveModulo(value, mod) {
  return ((value % mod) + mod) % mod;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function loadImages(manifest) {
  const entries = Object.entries(manifest);
  return Promise.all(
    entries.map(([key, src]) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve([key, img]);
      img.onerror = () => reject(new Error(`Failed to load ${src}`));
      img.src = src;
    })),
  ).then((loaded) => Object.fromEntries(loaded));
}
