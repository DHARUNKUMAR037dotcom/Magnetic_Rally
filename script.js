"use strict";

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const W = 480;
const H = 720;
const roadTop = 88;
const laneDividers = [1 / 3, 2 / 3];
const magneticZoneSpacing = 590;
const magneticZoneHeight = 110;

const ui = {
  distance: document.getElementById("distanceValue"),
  best: document.getElementById("bestValue"),
  charge: document.getElementById("chargeValue"),
  polarity: document.getElementById("polarityValue"),
  level: document.getElementById("levelValue"),
  timer: document.getElementById("timerValue"),
  magnetButton: document.getElementById("magnetButton"),
  magnetPole: document.getElementById("magnetPole"),
  magnetSign: document.getElementById("magnetSign"),
  startOverlay: document.getElementById("startOverlay"),
  instructionsOverlay: document.getElementById("instructionsOverlay"),
  pauseOverlay: document.getElementById("pauseOverlay"),
  gameOverOverlay: document.getElementById("gameOverOverlay"),
  victoryOverlay: document.getElementById("victoryOverlay"),
  victoryTitle: document.getElementById("victoryTitle"),
  victoryScore: document.getElementById("victoryScore"),
  victoryBest: document.getElementById("victoryBest"),
  nextLevelButton: document.getElementById("nextLevelButton"),
  finalDistance: document.getElementById("finalDistance"),
  finalBest: document.getElementById("finalBest")
};

const keys = { left: false, right: false, magnet: false };
let state = "menu";
let lastTime = 0;
let distance = 0;
let score = 0;
let level = 1;
let levelBannerTimer = 0;
let level2Timer = 0;
let speed = 260;
let charge = 100;
let polarity = 1;
let polarityBlend = 1;
let roadOffset = 0;
let shake = 0;
let spawnTimer = 0;
let pickupTimer = 0;
let obstacleTimer = 0;
let bestDistance = Number(localStorage.getItem("magneticRallyBest") || 0);

const player = {
  x: W / 2,
  y: 610,
  width: 48,
  height: 82,
  collisionWidth: 36,
  collisionHeight: 66,
  vx: 0,
  lean: 0,
  invulnerable: 0,
  hitFlash: 0,
  attached: false,
  attachedSide: null,
  attachFlash: 0,
  stability: 100,
  mismatchWarning: false
};

let traffic = [];
let pickups = [];
let obstacles = [];
let particles = [];
let polarityWaves = [];

const trafficColors = ["#ef3159", "#20b9c9", "#f2a63b", "#7e64eb", "#e7edf7"];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function roadWidthAt(y) {
  const t = clamp((y - roadTop) / (H - roadTop), 0, 1);
  const shift = level >= 2 ? Math.sin((roadOffset + y) * 0.007) * 18 * t : 0;
  return 210 + t * 164 - shift;
}

function roadCenterAt(y) {
  const t = clamp((y - roadTop) / (H - roadTop), 0, 1);
  if (level >= 2) {
    return W / 2 + (Math.sin((roadOffset + y) * 0.009) * 30 + Math.sin((roadOffset + y) * 0.0035) * 14) * t;
  }
  return W / 2 + Math.sin((roadOffset + y) * 0.006) * 18 * t;
}

function roadBoundsAt(y) {
  const width = roadWidthAt(y);
  const center = roadCenterAt(y);
  return { left: center - width / 2, right: center + width / 2 };
}

function traceTrackShape(top, bottom, expansion = 0) {
  const steps = Math.max(2, Math.ceil((bottom - top) / 12));
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const y = top + (bottom - top) * i / steps;
    const bounds = roadBoundsAt(y);
    const x = bounds.left - expansion;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const y = top + (bottom - top) * i / steps;
    ctx.lineTo(roadBoundsAt(y).right + expansion, y);
  }
  ctx.closePath();
}

function fillTrackArea(top, bottom, expansion, color) {
  if (bottom <= top) return;
  traceTrackShape(top, bottom, expansion);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawEdgeStripe(side, top, bottom, width, color) {
  if (bottom <= top) return;
  const first = roadBoundsAt(top);
  const last = roadBoundsAt(bottom);
  const leftSide = side === "left";
  const x1 = leftSide ? first.left - width : first.right;
  const x2 = leftSide ? first.left : first.right + width;
  const x3 = leftSide ? last.left : last.right + width;
  const x4 = leftSide ? last.left - width : last.right;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, top);
  ctx.lineTo(x2, top);
  ctx.lineTo(x3, bottom);
  ctx.lineTo(x4, bottom);
  ctx.closePath();
  ctx.fill();
}

function drawTree(x, y, scale, flip = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip ? -scale : scale, scale);

  ctx.fillStyle = "rgba(4, 12, 19, 0.32)";
  ctx.beginPath();
  ctx.ellipse(4, 2, 15, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#392f37";
  ctx.fillRect(-2, -11, 4, 15);

  ctx.fillStyle = "#123c3b";
  ctx.beginPath();
  ctx.moveTo(0, -39);
  ctx.lineTo(-14, -12);
  ctx.lineTo(14, -12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#17604f";
  ctx.beginPath();
  ctx.moveTo(0, -31);
  ctx.lineTo(-12, -6);
  ctx.lineTo(12, -6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#2ba985";
  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.lineTo(-9, 0);
  ctx.lineTo(9, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRoadsidePost(side, y, scale, accent) {
  const bounds = roadBoundsAt(y);
  const offset = 19 + scale * 15;
  const x = side === "left" ? bounds.left - offset : bounds.right + offset;
  const postHeight = 17 + scale * 18;

  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = 8 * scale;
  ctx.fillStyle = "#192333";
  ctx.fillRect(x - 2, y - postHeight, 4, postHeight);
  ctx.fillStyle = accent;
  ctx.fillRect(x - 4, y - postHeight, 8, 4 + scale * 2);
  ctx.restore();
}

function updatePolarityUI() {
  const isPositive = polarity === 1;
  ui.polarity.textContent = isPositive ? "+ POSITIVE" : "- NEGATIVE";
  ui.polarity.classList.toggle("is-negative", !isPositive);
  ui.magnetPole.textContent = isPositive ? "N" : "S";
  ui.magnetSign.textContent = isPositive ? "+" : "-";
  ui.magnetButton.setAttribute("aria-pressed", String(isPositive));
}

function polarityColor(alpha = 1) {
  const r = Math.round(255 + (102 - 255) * polarityBlend);
  const g = Math.round(85 + (237 - 85) * polarityBlend);
  const b = Math.round(113 + (255 - 113) * polarityBlend);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function togglePolarity() {
  if (state === "playing" && charge <= 0) return;
  polarity = -polarity;
  updatePolarityUI();
  if (state === "playing") {
    charge = Math.max(0, charge - 6);
    score += 25;
    playSound("polarity");
    const color = polarity === 1 ? "#66edff" : "#ff5571";
    burst(player.x, player.y, color, 12);
    for (let i = 0; i < 3; i++) {
      polarityWaves.push({
        x: player.x,
        y: player.y,
        radius: 18 + i * 10,
        maxRadius: 115 + i * 28,
        speed: 240 + i * 45,
        alpha: 0.9 - i * 0.15,
        color,
        lineWidth: 3.5 - i * 0.7
      });
    }
  }
}

function resetGame() {
  distance = 0;
  score = 0;
  level = 1;
  levelBannerTimer = 2.5;
  level2Timer = 0;
  speed = 260;
  charge = 100;
  polarity = 1;
  polarityBlend = 1;
  roadOffset = 0;
  shake = 0;
  spawnTimer = 0.8;
  pickupTimer = 3;
  obstacleTimer = 1.6;
  traffic = [];
  pickups = [];
  obstacles = [];
  particles = [];
  polarityWaves = [];
  player.x = W / 2;
  player.vx = 0;
  player.lean = 0;
  player.invulnerable = 0;
  player.hitFlash = 0;
  player.attached = false;
  player.attachedSide = null;
  player.attachFlash = 0;
  player.stability = 100;
  player.mismatchWarning = false;
  updatePolarityUI();
  ui.best.textContent = `${Math.floor(bestDistance)}`;
  ui.level.textContent = "LVL 1";
  ui.timer.textContent = "--";
}

function startGame() {
  resetGame();
  state = "playing";
  document.querySelector(".game-shell").classList.add("is-racing");
  ui.startOverlay.classList.add("overlay-hidden");
  ui.instructionsOverlay.classList.add("overlay-hidden");
  ui.gameOverOverlay.classList.add("overlay-hidden");
  ui.victoryOverlay.classList.add("overlay-hidden");
  ui.pauseOverlay.classList.add("overlay-hidden");
  lastTime = performance.now();
  startMusic();
}

function pauseGame() {
  if (state === "playing") {
    state = "paused";
    stopMusic();
    ui.pauseOverlay.classList.remove("overlay-hidden");
  }
}

function resumeGame() {
  if (state === "paused") {
    state = "playing";
    ui.pauseOverlay.classList.add("overlay-hidden");
    lastTime = performance.now();
    startMusic();
  }
}

let audioCtx = null;
let lastScrapeTime = 0;
let lastMoveTime = 0;
let isMuted = false;
let musicInterval = null;
let musicStep = 0;

function ensureAudio() {
  if (isMuted) return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}

function startMusic() {
  if (musicInterval || isMuted) return;
  const bassNotes = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83];
  musicInterval = setInterval(() => {
    if (state !== "playing" || isMuted) return;
    const ctxAudio = ensureAudio();
    if (!ctxAudio) return;
    const now = ctxAudio.currentTime;
    const osc = ctxAudio.createOscillator();
    const gain = ctxAudio.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(bassNotes[musicStep % bassNotes.length], now);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctxAudio.destination);
    osc.start(now);
    osc.stop(now + 0.17);
    musicStep++;
  }, 190);
}

function stopMusic() {
  if (musicInterval) {
    clearInterval(musicInterval);
    musicInterval = null;
  }
}

function playSound(type) {
  try {
    const ctxAudio = ensureAudio();
    if (!ctxAudio) return;

    const now = ctxAudio.currentTime;
    const osc = ctxAudio.createOscillator();
    const gain = ctxAudio.createGain();
    osc.connect(gain);
    gain.connect(ctxAudio.destination);

    if (type === "collision") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.24);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.25);
    } else if (type === "scrape") {
      if (now - lastScrapeTime < 0.14) return;
      lastScrapeTime = now;
      osc.type = "triangle";
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(90, now + 0.08);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.09);
    } else if (type === "move") {
      if (now - lastMoveTime < 0.18) return;
      lastMoveTime = now;
      osc.type = "sine";
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.06);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.start(now);
      osc.stop(now + 0.07);
    } else if (type === "polarity") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(380, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.09);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (type === "pickup") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (type === "levelup") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(554.37, now + 0.09);
      osc.frequency.setValueAtTime(659.25, now + 0.18);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.start(now);
      osc.stop(now + 0.35);
    } else if (type === "gameover") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.45);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
      osc.start(now);
      osc.stop(now + 0.46);
    }
  } catch (_) {
    // Ignore audio errors when blocked by browser autoplay policy
  }
}

function damagePlayer(amount, hitX, hitY) {
  player.stability = Math.max(0, player.stability - amount);
  player.invulnerable = 1.05;
  player.hitFlash = 0.35;
  shake = 14;
  burst(hitX, hitY, "#ff5571", 22);
  playSound("collision");
  if (player.stability <= 0) {
    endGame();
  }
}

function winLevel() {
  if (state !== "playing") return;
  state = "victory";
  stopMusic();
  playSound("levelup");
  const finalScore = Math.floor(score);
  if (finalScore > bestDistance) {
    bestDistance = finalScore;
    localStorage.setItem("magneticRallyBest", String(bestDistance));
  }
  ui.victoryTitle.textContent = level === 1 ? "LEVEL 1 COMPLETE" : "VICTORY!";
  ui.victoryScore.textContent = `${finalScore}`;
  ui.victoryBest.textContent = `${Math.floor(bestDistance)}`;
  ui.nextLevelButton.style.display = level === 1 ? "inline-flex" : "none";
  ui.victoryOverlay.classList.remove("overlay-hidden");
}

function startNextLevel() {
  level = 2;
  level2Timer = 45;
  levelBannerTimer = 2.6;
  traffic = [];
  obstacles = [];
  pickups = [];
  particles = [];
  polarityWaves = [];
  player.x = W / 2;
  player.vx = 0;
  player.lean = 0;
  player.invulnerable = 0;
  player.hitFlash = 0;
  player.stability = 100;
  charge = 100;
  ui.victoryOverlay.classList.add("overlay-hidden");
  state = "playing";
  lastTime = performance.now();
  startMusic();
}

function endGame() {
  if (state !== "playing") return;
  state = "gameover";
  stopMusic();
  playSound("gameover");
  shake = 16;
  const finalScore = Math.floor(score);
  if (finalScore > bestDistance) {
    bestDistance = finalScore;
    localStorage.setItem("magneticRallyBest", String(bestDistance));
  }
  ui.finalDistance.textContent = `${finalScore}`;
  ui.finalBest.textContent = `${Math.floor(bestDistance)}`;
  ui.gameOverOverlay.classList.remove("overlay-hidden");
  burst(player.x, player.y, "#ffb12b", 28);
}

function spawnTraffic() {
  const y = roadTop - 90;
  const bounds = roadBoundsAt(y);
  const lanes = [0.27, 0.5, 0.73];
  const lane = lanes[Math.floor(Math.random() * lanes.length)];
  traffic.push({
    x: bounds.left + (bounds.right - bounds.left) * lane,
    y,
    width: 43,
    height: 76,
    speed: 70 + Math.random() * 110,
    color: trafficColors[Math.floor(Math.random() * trafficColors.length)],
    wobble: Math.random() * Math.PI * 2
  });
}

function spawnPickup() {
  const y = roadTop - 50;
  const bounds = roadBoundsAt(y);
  pickups.push({
    x: bounds.left + (bounds.right - bounds.left) * (0.25 + Math.random() * 0.5),
    y,
    radius: 16,
    spin: 0
  });
}

function spawnObstacle() {
  const types = level === 1 ? ["barrier", "rock"] : ["barrier", "rock", "movingBlock", "magneticHazard"];
  const type = types[Math.floor(Math.random() * types.length)];
  const bounds = roadBoundsAt(roadTop);
  const margin = 34;
  const x = bounds.left + margin + Math.random() * (bounds.right - bounds.left - margin * 2);

  if (type === "barrier") {
    obstacles.push({ type, x, y: roadTop - 30, width: 58, height: 22, speed: 0, vx: 0 });
  } else if (type === "rock") {
    obstacles.push({ type, x, y: roadTop - 30, width: 34, height: 30, speed: 0, vx: 0 });
  } else if (type === "movingBlock") {
    obstacles.push({
      type,
      x,
      y: roadTop - 30,
      width: 44,
      height: 28,
      speed: 40 + Math.random() * 50,
      vx: (Math.random() < 0.5 ? -1 : 1) * (85 + Math.random() * 55)
    });
  } else {
    obstacles.push({
      type,
      x,
      y: roadTop - 30,
      width: 36,
      height: 36,
      speed: 70 + Math.random() * 60,
      vx: 0,
      polarity: Math.random() < 0.5 ? 1 : -1,
      pulse: Math.random() * Math.PI * 2
    });
  }
}

function burst(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const velocity = 60 + Math.random() * 220;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity,
      life: 0.4 + Math.random() * 0.7,
      maxLife: 1.1,
      size: 2 + Math.random() * 5,
      color
    });
  }
}

function rectsOverlap(a, b) {
  return (
    Math.abs(a.x - b.x) * 2 < a.width + b.width &&
    Math.abs(a.y - b.y) * 2 < a.height + b.height
  );
}

function update(dt) {
  if (state !== "playing") return;

  const maxSpeed = level === 1 ? 310 : 560;
  speed = clamp(speed + dt * (level === 1 ? 1.8 : 4.2), 260, maxSpeed);
  const distDelta = speed * dt * 0.035;
  distance += distDelta;
  score += distDelta * 3;
  if (level === 1 && distance >= 250) {
    winLevel();
    return;
  }
  if (level === 2) {
    level2Timer = Math.max(0, level2Timer - dt);
    if (level2Timer <= 0) {
      winLevel();
      return;
    }
  }
  levelBannerTimer = Math.max(0, levelBannerTimer - dt);
  roadOffset += speed * dt;
  shake = Math.max(0, shake - dt * 30);
  player.invulnerable = Math.max(0, player.invulnerable - dt);
  player.hitFlash = Math.max(0, player.hitFlash - dt);
  player.attachFlash = Math.max(0, player.attachFlash - dt);
  const targetPolarityBlend = polarity === 1 ? 1 : 0;
  polarityBlend += (targetPolarityBlend - polarityBlend) * (1 - Math.exp(-12 * dt));

  for (let i = polarityWaves.length - 1; i >= 0; i--) {
    const wave = polarityWaves[i];
    wave.x = player.x;
    wave.y = player.y;
    wave.radius += wave.speed * dt;
    wave.alpha = Math.max(0, (1 - wave.radius / wave.maxRadius) * 0.85);
    if (wave.radius >= wave.maxRadius || wave.alpha <= 0.02) {
      polarityWaves.splice(i, 1);
    }
  }

  const steering = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  if (steering !== 0) playSound("move");
  const targetVelocity = steering * 310;
  const response = 1 - Math.exp(-10 * dt);
  player.vx += (targetVelocity - player.vx) * response;
  player.x += player.vx * dt;
  const targetLean = clamp(player.vx / 310, -1, 1) * 0.075;
  player.lean += (targetLean - player.lean) * (1 - Math.exp(-9 * dt));

  const magnetActive = keys.magnet && charge > 0;
  if (polarityWaves.length > 0 && state === "playing") {
    ctx.save();
    for (const wave of polarityWaves) {
      ctx.strokeStyle = wave.color;
      ctx.shadowColor = wave.color;
      ctx.shadowBlur = 18;
      ctx.globalAlpha = wave.alpha;
      ctx.lineWidth = wave.lineWidth;
      ctx.beginPath();
      ctx.arc(wave.x, wave.y, wave.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (player.mismatchWarning && state === "playing") {
    const warnPulse = 0.6 + Math.sin(performance.now() * 0.03) * 0.4;
    ctx.save();
    ctx.strokeStyle = `rgba(255, 179, 71, ${warnPulse})`;
    ctx.shadowColor = "#ff5571";
    ctx.shadowBlur = 16;
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.ellipse(player.x, player.y, 38, 56, player.lean, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#ffb347";
    ctx.font = "900 13px Segoe UI";
    ctx.textAlign = "center";
    ctx.fillText("! POLARITY MISMATCH", player.x, player.y - 62);
    ctx.restore();
  }

  if (player.stability < 100 && state === "playing") {
    const barW = 46;
    const barH = 5;
    const bx = player.x - barW / 2;
    const by = player.y + 54;
    ctx.save();
    ctx.fillStyle = "rgba(8, 12, 22, 0.75)";
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = player.stability > 40 ? "#ffb347" : "#ff3158";
    ctx.fillRect(bx, by, barW * (player.stability / 100), barH);
    ctx.restore();
  }

  if (magnetActive) {
    charge = Math.max(0, charge - dt * 25);
  } else {
    charge = Math.min(100, charge + dt * 10);
  }

  const leanMagnitude = Math.abs(player.lean);
  const cosLean = Math.cos(leanMagnitude);
  const sinLean = Math.sin(leanMagnitude);
  const visualHalfWidth = player.width / 2 * cosLean + player.height / 2 * sinLean;
  const visualHalfHeight = player.height / 2 * cosLean + player.width / 2 * sinLean;
  let trackLeft = -Infinity;
  let trackRight = Infinity;
  const carTop = player.y - visualHalfHeight;
  const carBottom = player.y + visualHalfHeight;
  for (let y = carTop; y < carBottom; y += 8) {
    const bounds = roadBoundsAt(y);
    trackLeft = Math.max(trackLeft, bounds.left);
    trackRight = Math.min(trackRight, bounds.right);
  }
  const rearBounds = roadBoundsAt(carBottom);
  trackLeft = Math.max(trackLeft, rearBounds.left);
  trackRight = Math.min(trackRight, rearBounds.right);
  const safeLeft = trackLeft + visualHalfWidth + 3;
  const safeRight = trackRight - visualHalfWidth - 3;
  if (player.x < safeLeft) {
    player.x = safeLeft;
    if (player.vx < 0) player.vx = -player.vx * 0.35;
    if (!player.attached) {
      player.stability = Math.max(0, player.stability - dt * 22);
      shake = Math.max(shake, 3.5);
      playSound("scrape");
      if (Math.random() < dt * 20) {
        burst(safeLeft - 12, player.y + (Math.random() - 0.5) * 30, "#ffb347", 2);
      }
      if (player.stability <= 0) {
        endGame();
        return;
      }
    }
  } else if (player.x > safeRight) {
    player.x = safeRight;
    if (player.vx > 0) player.vx = -player.vx * 0.35;
    if (!player.attached) {
      player.stability = Math.max(0, player.stability - dt * 22);
      shake = Math.max(shake, 3.5);
      playSound("scrape");
      if (Math.random() < dt * 20) {
        burst(safeRight + 12, player.y + (Math.random() - 0.5) * 30, "#ffb347", 2);
      }
      if (player.stability <= 0) {
        endGame();
        return;
      }
    }
  }

  const zonePhase = ((player.y - roadTop + roadOffset) % magneticZoneSpacing + magneticZoneSpacing) % magneticZoneSpacing;
  const zoneIndex = Math.floor((player.y - roadTop + roadOffset) / magneticZoneSpacing);
  const leftIsPositive = !(level >= 2 && Math.abs(zoneIndex) % 2 === 1);
  const inMagneticZone = zonePhase <= magneticZoneHeight;
  if (inMagneticZone) {
    const matchingSide = (polarity === 1) === leftIsPositive ? "left" : "right";
    const wrongSide = matchingSide === "left" ? "right" : "left";
    const padWidth = (trackRight - trackLeft) * 0.28;
    const onLeftPad = player.x <= trackLeft + padWidth + 10;
    const onRightPad = player.x >= trackRight - padWidth - 10;
    const onWrongPad = (wrongSide === "left" && onLeftPad) || (wrongSide === "right" && onRightPad);

    if (onWrongPad) {
      player.attached = false;
      player.attachedSide = null;
      player.mismatchWarning = true;
      player.stability = Math.max(0, player.stability - dt * 28);
      shake = Math.max(shake, 2.5);
      if (Math.random() < dt * 16) {
        particles.push({
          x: player.x + (Math.random() - 0.5) * 32,
          y: player.y + (Math.random() - 0.5) * 40,
          vx: (Math.random() - 0.5) * 90,
          vy: (Math.random() - 0.5) * 90,
          life: 0.22 + Math.random() * 0.15,
          color: "#ffb347",
          size: 2.8
        });
      }
      if (player.stability <= 0) {
        endGame();
        return;
      }
    } else {
      player.mismatchWarning = false;
      const targetX = matchingSide === "left" ? safeLeft + 6 : safeRight - 6;
      player.x += (targetX - player.x) * (1 - Math.exp(-11 * dt));
      if (Math.abs(player.x - targetX) < 18) {
        const justAttached = !player.attached || player.attachedSide !== matchingSide;
        player.attached = true;
        player.attachedSide = matchingSide;
        if (justAttached) {
          player.attachFlash = 0.35;
          burst(player.x, player.y, polarity === 1 ? "#66edff" : "#ff5571", 16);
        }
        charge = Math.max(0, charge - dt * 8);
        player.stability = Math.min(100, player.stability + dt * 20);
        if (Math.random() < dt * 18) {
          const edgeX = matchingSide === "left" ? trackLeft : trackRight;
          particles.push({
            x: (player.x + edgeX) * 0.5 + (Math.random() - 0.5) * 10,
            y: player.y + (Math.random() - 0.5) * 28,
            vx: (Math.random() - 0.5) * 40,
            vy: (Math.random() - 0.5) * 40,
            life: 0.25 + Math.random() * 0.2,
            color: polarity === 1 ? "#66edff" : "#ff5571",
            size: 2.5
          });
        }
      } else {
        player.attached = false;
        player.attachedSide = null;
      }
    }
  } else {
    player.attached = false;
    player.attachedSide = null;
    player.mismatchWarning = false;
    player.stability = Math.min(100, player.stability + dt * 12);
  }

  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnTraffic();
    spawnTimer = level === 1
      ? 2.2 + Math.random() * 0.8
      : clamp(1.15 - distance / 4000, 0.48, 1.15) * (0.75 + Math.random() * 0.5);
  }

  pickupTimer -= dt;
  if (pickupTimer <= 0) {
    spawnPickup();
    pickupTimer = level === 1 ? 2.8 + Math.random() * 1.2 : 5 + Math.random() * 4;
  }

  obstacleTimer -= dt;
  if (obstacleTimer <= 0) {
    spawnObstacle();
    if (level >= 2 && Math.random() < 0.35) {
      spawnObstacle();
    }
    obstacleTimer = level === 1
      ? 2.6 + Math.random() * 0.9
      : clamp(1.35 - distance / 4500, 0.55, 1.35) * (0.8 + Math.random() * 0.4);
  }

  const playerHitbox = {
    x: player.x,
    y: player.y,
    width: player.collisionWidth * cosLean + player.collisionHeight * sinLean,
    height: player.collisionHeight * cosLean + player.collisionWidth * sinLean
  };
  for (let i = traffic.length - 1; i >= 0; i--) {
    const car = traffic[i];
    car.y += (speed - car.speed) * dt;
    car.wobble += dt * 2;
    car.x += Math.sin(car.wobble) * 8 * dt;

    if (polarityWaves.length > 0 && state === "playing") {
    ctx.save();
    for (const wave of polarityWaves) {
      ctx.strokeStyle = wave.color;
      ctx.shadowColor = wave.color;
      ctx.shadowBlur = 18;
      ctx.globalAlpha = wave.alpha;
      ctx.lineWidth = wave.lineWidth;
      ctx.beginPath();
      ctx.arc(wave.x, wave.y, wave.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (player.mismatchWarning && state === "playing") {
    const warnPulse = 0.6 + Math.sin(performance.now() * 0.03) * 0.4;
    ctx.save();
    ctx.strokeStyle = `rgba(255, 179, 71, ${warnPulse})`;
    ctx.shadowColor = "#ff5571";
    ctx.shadowBlur = 16;
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.ellipse(player.x, player.y, 38, 56, player.lean, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#ffb347";
    ctx.font = "900 13px Segoe UI";
    ctx.textAlign = "center";
    ctx.fillText("! POLARITY MISMATCH", player.x, player.y - 62);
    ctx.restore();
  }

  if (player.stability < 100 && state === "playing") {
    const barW = 46;
    const barH = 5;
    const bx = player.x - barW / 2;
    const by = player.y + 54;
    ctx.save();
    ctx.fillStyle = "rgba(8, 12, 22, 0.75)";
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = player.stability > 40 ? "#ffb347" : "#ff3158";
    ctx.fillRect(bx, by, barW * (player.stability / 100), barH);
    ctx.restore();
  }

  if (magnetActive) {
      const pull = clamp((player.y - car.y) / 300, 0.15, 1);
      car.x += (player.x - car.x) * dt * 0.22 * pull;
    }

    if (rectsOverlap(playerHitbox, car) && player.invulnerable <= 0) {
      traffic.splice(i, 1);
      damagePlayer(35, car.x, car.y);
      if (state !== "playing") break;
      continue;
    }
    if (car.y > H + 120) {
      traffic.splice(i, 1);
      score += 40;
    }
  }

  for (let i = obstacles.length - 1; i >= 0; i--) {
    const obs = obstacles[i];
    obs.y += (speed - obs.speed) * dt;
    if (obs.type === "movingBlock") {
      obs.x += obs.vx * dt;
      const b = roadBoundsAt(obs.y);
      const halfW = obs.width / 2 + 6;
      if (obs.x < b.left + halfW) {
        obs.x = b.left + halfW;
        obs.vx = Math.abs(obs.vx);
      } else if (obs.x > b.right - halfW) {
        obs.x = b.right - halfW;
        obs.vx = -Math.abs(obs.vx);
      }
    } else if (obs.type === "magneticHazard") {
      obs.pulse += dt * 6;
      if (magnetActive) {
        const dir = obs.polarity === polarity ? -1 : 1;
        obs.x += Math.sign(player.x - obs.x) * dir * 45 * dt;
      }
    }

    if (rectsOverlap(playerHitbox, obs) && player.invulnerable <= 0) {
      obstacles.splice(i, 1);
      const dmg = obs.type === "barrier" || obs.type === "movingBlock" ? 35 : 25;
      damagePlayer(dmg, obs.x, obs.y);
      if (state !== "playing") break;
      continue;
    }
    if (obs.y > H + 80) {
      obstacles.splice(i, 1);
      score += 50;
    }
  }

  for (let i = pickups.length - 1; i >= 0; i--) {
    const pickup = pickups[i];
    pickup.y += speed * dt;
    pickup.spin += dt * 4;

    const dx = player.x - pickup.x;
    const dy = player.y - pickup.y;
    const distanceToPlayer = Math.hypot(dx, dy);
    if (magnetActive && distanceToPlayer < 210) {
      pickup.x += dx * dt * 4.2;
      pickup.y += dy * dt * 2.5;
    }
    if (distanceToPlayer < player.collisionWidth * 0.6 + pickup.radius) {
      charge = Math.min(100, charge + 38);
      score += 100;
      playSound("pickup");
      burst(pickup.x, pickup.y, "#66e9ff", 12);
      pickups.splice(i, 1);
    } else if (pickup.y > H + 40) {
      pickups.splice(i, 1);
    }
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.pow(0.05, dt);
    p.vy *= Math.pow(0.05, dt);
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
  if (particles.length > 160) {
    particles.splice(0, particles.length - 160);
  }

  ui.distance.textContent = `${Math.floor(score)}`;
  ui.charge.textContent = `${Math.floor(charge)}%`;
  ui.level.textContent = `LVL ${level}`;
  ui.timer.textContent = level === 2 ? `${level2Timer.toFixed(1)}s` : "--";
}

function drawBackground() {
  const terrain = ctx.createLinearGradient(0, roadTop, 0, H);
  terrain.addColorStop(0, "#184b45");
  terrain.addColorStop(0.45, "#123b36");
  terrain.addColorStop(1, "#0b292c");
  ctx.fillStyle = terrain;
  ctx.fillRect(0, 0, W, H);

  const sky = ctx.createLinearGradient(0, 0, 0, roadTop + 12);
  sky.addColorStop(0, "#101c35");
  sky.addColorStop(0.72, "#1c4560");
  sky.addColorStop(1, "#55c7c0");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, roadTop + 8);

  const hills = ctx.createLinearGradient(0, 34, 0, roadTop);
  hills.addColorStop(0, "#1b3949");
  hills.addColorStop(1, "#1d6259");
  ctx.fillStyle = hills;
  ctx.beginPath();
  ctx.moveTo(0, roadTop);
  ctx.lineTo(0, 66);
  ctx.lineTo(42, 51);
  ctx.lineTo(75, 63);
  ctx.lineTo(120, 38);
  ctx.lineTo(169, 68);
  ctx.lineTo(205, 55);
  ctx.lineTo(242, roadTop);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#1a504c";
  ctx.beginPath();
  ctx.moveTo(W, roadTop);
  ctx.lineTo(W, 48);
  ctx.lineTo(438, 62);
  ctx.lineTo(404, 39);
  ctx.lineTo(360, 65);
  ctx.lineTo(326, 50);
  ctx.lineTo(286, 70);
  ctx.lineTo(248, roadTop);
  ctx.closePath();
  ctx.fill();

  const horizonGlow = ctx.createRadialGradient(W / 2, roadTop, 2, W / 2, roadTop, 145);
  horizonGlow.addColorStop(0, "rgba(151, 255, 242, 0.28)");
  horizonGlow.addColorStop(1, "rgba(74, 199, 193, 0)");
  ctx.fillStyle = horizonGlow;
  ctx.fillRect(0, 0, W, roadTop + 42);

  for (let y = roadTop - (roadOffset * 0.42) % 126; y < H; y += 126) {
    if (y < roadTop) continue;
    const perspective = (y - roadTop) / (H - roadTop);
    const bounds = roadBoundsAt(y);
    const scale = 0.38 + perspective * 0.9;
    drawTree(bounds.left - 19 - perspective * 17, y + 3, scale);
    drawTree(bounds.right + 19 + perspective * 17, y + 3, scale, true);
  }

  let postIndex = 0;
  for (let y = roadTop - (roadOffset * 0.72) % 128; y < H; y += 128) {
    if (y < roadTop) continue;
    const perspective = clamp((y - roadTop) / (H - roadTop), 0, 1);
    const accent = postIndex % 2 === 0 ? "#66edff" : "#ff5571";
    drawRoadsidePost("left", y, 0.45 + perspective * 0.8, accent);
    drawRoadsidePost("right", y, 0.45 + perspective * 0.8, accent);
    postIndex++;
  }
}

function drawMagneticSections() {
  const offset = roadOffset % magneticZoneSpacing;
  for (let y = roadTop - offset; y < H; y += magneticZoneSpacing) {
    const top = Math.max(roadTop, y);
    const bottom = Math.min(H, y + magneticZoneHeight);
    if (bottom <= top) continue;

    const zoneIndex = Math.round((y - roadTop + roadOffset) / magneticZoneSpacing);
    const leftIsPositive = !(level >= 2 && Math.abs(zoneIndex) % 2 === 1);
    const leftColor = leftIsPositive ? "rgba(41, 195, 255, 0.34)" : "rgba(255, 65, 113, 0.34)";
    const leftMid = leftIsPositive ? "rgba(57, 223, 255, 0.22)" : "rgba(255, 49, 88, 0.22)";
    const rightColor = leftIsPositive ? "rgba(255, 65, 113, 0.34)" : "rgba(41, 195, 255, 0.34)";
    const rightMid = leftIsPositive ? "rgba(255, 49, 88, 0.22)" : "rgba(57, 223, 255, 0.22)";
    const leftStripe = leftIsPositive ? "rgba(112, 239, 255, 0.65)" : "rgba(255, 110, 145, 0.65)";
    const rightStripe = leftIsPositive ? "rgba(255, 110, 145, 0.65)" : "rgba(112, 239, 255, 0.65)";

    ctx.save();
    traceTrackShape(top, bottom);
    ctx.clip();

    // Left-side magnetic track section
    const steps = Math.max(2, Math.ceil((bottom - top) / 12));
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const sy = top + (bottom - top) * i / steps;
      const b = roadBoundsAt(sy);
      if (i === 0) ctx.moveTo(b.left, sy);
      else ctx.lineTo(b.left, sy);
    }
    for (let i = steps; i >= 0; i--) {
      const sy = top + (bottom - top) * i / steps;
      const b = roadBoundsAt(sy);
      const padW = (b.right - b.left) * 0.28;
      ctx.lineTo(b.left + padW, sy);
    }
    ctx.closePath();
    const leftGrad = ctx.createLinearGradient(0, top, 0, bottom);
    leftGrad.addColorStop(0, leftColor);
    leftGrad.addColorStop(0.5, leftMid);
    leftGrad.addColorStop(1, leftColor);
    ctx.fillStyle = leftGrad;
    ctx.fill();

    // Right-side magnetic track section
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const sy = top + (bottom - top) * i / steps;
      const b = roadBoundsAt(sy);
      const padW = (b.right - b.left) * 0.28;
      if (i === 0) ctx.moveTo(b.right - padW, sy);
      else ctx.lineTo(b.right - padW, sy);
    }
    for (let i = steps; i >= 0; i--) {
      const sy = top + (bottom - top) * i / steps;
      const b = roadBoundsAt(sy);
      ctx.lineTo(b.right, sy);
    }
    ctx.closePath();
    const rightGrad = ctx.createLinearGradient(0, top, 0, bottom);
    rightGrad.addColorStop(0, rightColor);
    rightGrad.addColorStop(0.5, rightMid);
    rightGrad.addColorStop(1, rightColor);
    ctx.fillStyle = rightGrad;
    ctx.fill();

    // Energy stripes on both side sections
    ctx.lineWidth = 1.5;
    for (let stripeY = top + 8; stripeY < bottom; stripeY += 13) {
      const b = roadBoundsAt(stripeY);
      const padW = (b.right - b.left) * 0.28;
      ctx.strokeStyle = leftStripe;
      ctx.beginPath();
      ctx.moveTo(b.left, stripeY);
      ctx.lineTo(b.left + padW, stripeY);
      ctx.stroke();

      ctx.strokeStyle = rightStripe;
      ctx.beginPath();
      ctx.moveTo(b.right - padW, stripeY);
      ctx.lineTo(b.right, stripeY);
      ctx.stroke();
    }

    const centerY = (top + bottom) / 2;
    const bounds = roadBoundsAt(centerY);
    const padW = (bounds.right - bounds.left) * 0.28;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `900 ${9 + clamp((centerY - roadTop) / (H - roadTop), 0, 1) * 5}px Segoe UI`;
    ctx.fillStyle = leftIsPositive ? "rgba(224, 252, 255, 0.95)" : "rgba(255, 220, 229, 0.95)";
    ctx.shadowColor = leftIsPositive ? "#46dfff" : "#ff5571";
    ctx.shadowBlur = 12;
    ctx.fillText(leftIsPositive ? "N+" : "S-", bounds.left + padW * 0.5, centerY);
    ctx.fillStyle = leftIsPositive ? "rgba(255, 220, 229, 0.95)" : "rgba(224, 252, 255, 0.95)";
    ctx.shadowColor = leftIsPositive ? "#ff5571" : "#46dfff";
    ctx.fillText(leftIsPositive ? "S-" : "N+", bounds.right - padW * 0.5, centerY);
    ctx.restore();

    // Glowing magnetic rails along both road edges
    const leftMatch = (polarity === 1) === leftIsPositive;
    const leftRail = leftIsPositive
      ? (leftMatch ? "#66edff" : "rgba(102, 237, 255, 0.5)")
      : (leftMatch ? "#ff5571" : "rgba(255, 85, 113, 0.5)");
    const rightRail = leftIsPositive
      ? (!leftMatch ? "#ff5571" : "rgba(255, 85, 113, 0.5)")
      : (!leftMatch ? "#66edff" : "rgba(102, 237, 255, 0.5)");
    drawEdgeStripe("left", top, bottom, 7, leftRail);
    drawEdgeStripe("right", top, bottom, 7, rightRail);
  }
}

function drawRoad() {
  const asphalt = ctx.createLinearGradient(0, roadTop, W, H);
  asphalt.addColorStop(0, "#293340");
  asphalt.addColorStop(0.48, "#202936");
  asphalt.addColorStop(1, "#151d29");

  fillTrackArea(roadTop, H, 16, "#101a20");
  fillTrackArea(roadTop, H, 11, "#63717a");
  fillTrackArea(roadTop, H, 0, asphalt);

  ctx.save();
  traceTrackShape(roadTop, H);
  ctx.clip();

  for (let y = roadTop - roadOffset % 116; y < H; y += 116) {
    const top = Math.max(roadTop, y);
    const bottom = Math.min(H, y + 44);
    fillTrackArea(top, bottom, 0, "rgba(255, 255, 255, 0.025)");
  }

  drawMagneticSections();

  const dashPeriod = 96;
  for (let y = roadTop - (roadOffset * 0.95) % dashPeriod; y < H; y += dashPeriod) {
    const top = Math.max(roadTop, y);
    const bottom = Math.min(H, y + 42);
    if (bottom <= top) continue;

    for (const divider of laneDividers) {
    const first = roadBoundsAt(top);
    const last = roadBoundsAt(bottom);
    const firstX = first.left + (first.right - first.left) * divider;
    const lastX = last.left + (last.right - last.left) * divider;
    const width = 2 + clamp((top - roadTop) / (H - roadTop), 0, 1) * 2.5;
    ctx.fillStyle = "rgba(232, 247, 255, 0.78)";
    ctx.beginPath();
    ctx.moveTo(firstX - width, top);
    ctx.lineTo(firstX + width, top);
    ctx.lineTo(lastX + width, bottom);
    ctx.lineTo(lastX - width, bottom);
    ctx.closePath();
    ctx.fill();
    }
  }
  ctx.restore();

  const curbWidth = 7;
  for (let y = roadTop - roadOffset % 62; y < H; y += 62) {
    const top = Math.max(roadTop, y);
    const bottom = Math.min(H, y + 31);
    if (bottom <= top) continue;
    const color = Math.floor((y + roadOffset) / 62) % 2 === 0 ? "#e8f2f4" : "#ff4968";
    drawEdgeStripe("left", top, bottom, curbWidth, color);
    drawEdgeStripe("right", top, bottom, curbWidth, color);
  }

  for (const side of ["left", "right"]) {
    ctx.save();
    ctx.strokeStyle = "rgba(222, 247, 255, 0.86)";
    ctx.lineWidth = 2;
    ctx.shadowColor = "#54e8ff";
    ctx.shadowBlur = 7;
    ctx.beginPath();
    for (let y = roadTop; y <= H; y += 8) {
    const x = roadBoundsAt(y)[side];
    if (y === roadTop) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawCar(car) {
  ctx.save();
  ctx.translate(car.x, car.y);

  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(0, car.height * 0.42, car.width * 0.52, car.height * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.moveTo(-car.width * 0.43, car.height * 0.38);
  ctx.lineTo(-car.width * 0.36, -car.height * 0.28);
  ctx.lineTo(-car.width * 0.22, -car.height * 0.5);
  ctx.lineTo(car.width * 0.22, -car.height * 0.5);
  ctx.lineTo(car.width * 0.36, -car.height * 0.28);
  ctx.lineTo(car.width * 0.43, car.height * 0.38);
  ctx.lineTo(car.width * 0.34, car.height * 0.5);
  ctx.lineTo(-car.width * 0.34, car.height * 0.5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#111827";
  ctx.beginPath();
  ctx.moveTo(-car.width * 0.22, -car.height * 0.25);
  ctx.lineTo(-car.width * 0.28, car.height * 0.12);
  ctx.lineTo(car.width * 0.28, car.height * 0.12);
  ctx.lineTo(car.width * 0.22, -car.height * 0.25);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#ffcdd8";
  ctx.fillRect(-car.width * 0.27, -car.height * 0.43, car.width * 0.15, 5);
  ctx.fillRect(car.width * 0.12, -car.height * 0.43, car.width * 0.15, 5);

  ctx.fillStyle = "#ff263f";
  ctx.fillRect(-car.width * 0.31, car.height * 0.34, car.width * 0.16, 5);
  ctx.fillRect(car.width * 0.15, car.height * 0.34, car.width * 0.16, 5);

  ctx.fillStyle = "#070a10";
  ctx.fillRect(-car.width * 0.52, -car.height * 0.22, 7, 18);
  ctx.fillRect(car.width * 0.52 - 7, -car.height * 0.22, 7, 18);
  ctx.fillRect(-car.width * 0.52, car.height * 0.22, 7, 18);
  ctx.fillRect(car.width * 0.52 - 7, car.height * 0.22, 7, 18);

  ctx.restore();
}

function drawPlayer() {
  const magnetActive = keys.magnet && charge > 0 && state === "playing";
  const attachColor = polarity === 1 ? "#66edff" : "#ff5571";
  const attachGlow = polarity === 1 ? "rgba(102, 237, 255, 0.55)" : "rgba(255, 85, 113, 0.55)";

  if (player.attached && state === "playing") {
    const now = performance.now();
    const bounds = roadBoundsAt(player.y);
    const railX = player.attachedSide === "left" ? bounds.left : bounds.right;
    const carSideX = player.x + (player.attachedSide === "left" ? -20 : 20);

    ctx.save();
    ctx.strokeStyle = attachColor;
    ctx.shadowColor = attachColor;
    ctx.shadowBlur = 16;

    // Animated magnetic tether arcs connecting car to track rail
    for (let arc = 0; arc < 3; arc++) {
      const yOffset = (arc - 1) * 18;
      const midX = (carSideX + railX) * 0.5;
      const wave = Math.sin(now * 0.025 + arc * 2.1) * 7;
      ctx.lineWidth = arc === 1 ? 2.8 : 1.6;
      ctx.globalAlpha = arc === 1 ? 0.95 : 0.65;
      ctx.beginPath();
      ctx.moveTo(carSideX, player.y + yOffset);
      ctx.quadraticCurveTo(midX, player.y + yOffset + wave, railX, player.y + yOffset);
      ctx.stroke();
    }

    // Pulsing magnetic aura around the car
    const auraPulse = 1 + Math.sin(now * 0.018) * 0.08;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(player.x, player.y, 34 * auraPulse, 52 * auraPulse, player.lean, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (player.attachFlash > 0 && state === "playing") {
    const progress = 1 - player.attachFlash / 0.35;
    ctx.save();
    ctx.strokeStyle = attachColor;
    ctx.globalAlpha = (1 - progress) * 0.85;
    ctx.lineWidth = 3 * (1 - progress) + 1;
    ctx.beginPath();
    ctx.arc(player.x, player.y, 32 + progress * 46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (polarityWaves.length > 0 && state === "playing") {
    ctx.save();
    for (const wave of polarityWaves) {
      ctx.strokeStyle = wave.color;
      ctx.shadowColor = wave.color;
      ctx.shadowBlur = 18;
      ctx.globalAlpha = wave.alpha;
      ctx.lineWidth = wave.lineWidth;
      ctx.beginPath();
      ctx.arc(wave.x, wave.y, wave.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (player.mismatchWarning && state === "playing") {
    const warnPulse = 0.6 + Math.sin(performance.now() * 0.03) * 0.4;
    ctx.save();
    ctx.strokeStyle = `rgba(255, 179, 71, ${warnPulse})`;
    ctx.shadowColor = "#ff5571";
    ctx.shadowBlur = 16;
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.ellipse(player.x, player.y, 38, 56, player.lean, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#ffb347";
    ctx.font = "900 13px Segoe UI";
    ctx.textAlign = "center";
    ctx.fillText("! POLARITY MISMATCH", player.x, player.y - 62);
    ctx.restore();
  }

  if (player.stability < 100 && state === "playing") {
    const barW = 46;
    const barH = 5;
    const bx = player.x - barW / 2;
    const by = player.y + 54;
    ctx.save();
    ctx.fillStyle = "rgba(8, 12, 22, 0.75)";
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = player.stability > 40 ? "#ffb347" : "#ff3158";
    ctx.fillRect(bx, by, barW * (player.stability / 100), barH);
    ctx.restore();
  }

  if (magnetActive) {
    ctx.save();
    ctx.translate(player.x, player.y);
    const pulse = 0.7 + Math.sin(performance.now() * 0.012) * 0.12;
    ctx.strokeStyle = "rgba(102,233,255,0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 88 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,49,88,0.28)";
    ctx.beginPath();
    ctx.arc(0, 0, 72 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (player.hitFlash > 0 && state === "playing") {
    const progress = 1 - player.hitFlash / 0.35;
    ctx.save();
    ctx.strokeStyle = `rgba(255, 65, 85, ${1 - progress})`;
    ctx.shadowColor = "#ff3158";
    ctx.shadowBlur = 20;
    ctx.lineWidth = 4 * (1 - progress) + 1;
    ctx.beginPath();
    ctx.arc(player.x, player.y, 28 + progress * 48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  if (player.invulnerable > 0 && Math.floor(player.invulnerable * 16) % 2 === 0) {
    ctx.globalAlpha = 0.45;
  }
  const bob = Math.sin(performance.now() * 0.008) * 0.45;
  ctx.translate(player.x, player.y + bob);
  ctx.rotate(player.lean);

  ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
  ctx.beginPath();
  ctx.ellipse(2, 8, 24, 37, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.28;
  ctx.shadowColor = polarityColor(1);
  ctx.shadowBlur = 18;
  ctx.fillStyle = polarityColor(1);
  ctx.beginPath();
  ctx.ellipse(0, 5, 19, 31, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;

  ctx.fillStyle = "#080d16";
  for (const wheelY of [-23, 21]) {
    ctx.fillRect(-21, wheelY - 8, 8, 17);
    ctx.fillRect(13, wheelY - 8, 8, 17);
    ctx.fillStyle = "#4a5667";
    ctx.fillRect(-20, wheelY - 5, 2, 10);
    ctx.fillRect(18, wheelY - 5, 2, 10);
    ctx.fillStyle = "#080d16";
  }

  const body = ctx.createLinearGradient(-22, 0, 22, 0);
  body.addColorStop(0, "#cbd8e8");
  body.addColorStop(0.18, "#f7fbff");
  body.addColorStop(0.5, "#e5f0ff");
  body.addColorStop(0.82, "#f7fbff");
  body.addColorStop(1, "#b8c8dc");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -41);
  ctx.quadraticCurveTo(10, -40, 14, -32);
  ctx.lineTo(20, -12);
  ctx.quadraticCurveTo(23, -2, 21, 12);
  ctx.lineTo(18, 33);
  ctx.quadraticCurveTo(16, 40, 9, 41);
  ctx.lineTo(-9, 41);
  ctx.quadraticCurveTo(-16, 40, -18, 33);
  ctx.lineTo(-21, 12);
  ctx.quadraticCurveTo(-23, -2, -20, -12);
  ctx.lineTo(-14, -32);
  ctx.quadraticCurveTo(-10, -40, 0, -41);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(82, 225, 255, 0.9)";
  ctx.lineWidth = 1.5;
  ctx.shadowColor = "#3ce4ff";
  ctx.shadowBlur = 7;
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.fillStyle = "#176bff";
  ctx.beginPath();
  ctx.moveTo(0, -38);
  ctx.lineTo(-8, -27);
  ctx.lineTo(-10, -17);
  ctx.lineTo(10, -17);
  ctx.lineTo(8, -27);
  ctx.closePath();
  ctx.fill();

  const glass = ctx.createLinearGradient(0, -17, 0, 2);
  glass.addColorStop(0, "#19304b");
  glass.addColorStop(0.55, "#467b9c");
  glass.addColorStop(1, "#162a42");
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(-11, -14);
  ctx.quadraticCurveTo(0, -18, 11, -14);
  ctx.lineTo(13, -2);
  ctx.lineTo(10, 2);
  ctx.lineTo(-10, 2);
  ctx.lineTo(-13, -2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(178, 242, 255, 0.65)";
  ctx.beginPath();
  ctx.moveTo(-8, -13);
  ctx.lineTo(-3, -15);
  ctx.lineTo(-4, -4);
  ctx.lineTo(-10, -3);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#26374b";
  ctx.beginPath();
  ctx.moveTo(-10, 5);
  ctx.lineTo(10, 5);
  ctx.lineTo(12, 17);
  ctx.lineTo(8, 22);
  ctx.lineTo(-8, 22);
  ctx.lineTo(-12, 17);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(118, 206, 232, 0.45)";
  ctx.fillRect(-8, 8, 16, 2);
  ctx.fillStyle = "#b5d3e6";
  ctx.font = "900 5px Segoe UI";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("MR", 0, 14);

  ctx.fillStyle = "#20bfdc";
  ctx.fillRect(-17, -8, 3, 24);
  ctx.fillRect(14, -8, 3, 24);
  ctx.fillStyle = "#ff456b";
  ctx.fillRect(-17, 16, 3, 12);
  ctx.fillRect(14, 16, 3, 12);

  ctx.fillStyle = "#dffcff";
  ctx.shadowColor = "#76f5ff";
  ctx.shadowBlur = 10;
  ctx.fillRect(-13, -37, 7, 3);
  ctx.fillRect(6, -37, 7, 3);
  ctx.shadowBlur = 0;

  ctx.fillStyle = "#ff3d61";
  ctx.shadowColor = "#ff3158";
  ctx.shadowBlur = 8;
  ctx.fillRect(-13, 35, 7, 3);
  ctx.fillRect(6, 35, 7, 3);
  ctx.shadowBlur = 0;

  ctx.fillStyle = "#263446";
  ctx.fillRect(-15, 30, 30, 4);
  ctx.fillStyle = "#64eaff";
  ctx.fillRect(-12, 30, 24, 1);

  ctx.fillStyle = "#52e6ff";
  ctx.fillRect(-22, -15, 4, 5);
  ctx.fillRect(18, -15, 4, 5);
  ctx.restore();
}

function drawPickup(pickup) {
  ctx.save();
  ctx.translate(pickup.x, pickup.y);
  ctx.rotate(pickup.spin);

  ctx.shadowColor = "#66e9ff";
  ctx.shadowBlur = 18;
  ctx.fillStyle = "#dffaff";
  ctx.beginPath();
  ctx.arc(0, 0, pickup.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = "#1b66ff";
  ctx.fillRect(-13, -5, 26, 10);
  ctx.fillStyle = "#ff3158";
  ctx.fillRect(2, -5, 11, 10);
  ctx.fillStyle = "#07101d";
  ctx.font = "900 10px Segoe UI";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("N", -6, 0);
  ctx.restore();
}

function drawParticles() {
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

function drawObstacles() {
  for (const obs of obstacles) {
    ctx.save();
    ctx.translate(obs.x, obs.y);

    if (obs.type === "barrier") {
      const w = obs.width;
      const h = obs.height;
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.fillRect(-w / 2 + 2, -h / 2 + 4, w, h);
      ctx.fillStyle = "#e8344c";
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = "#f4f7fb";
      for (let sx = -w / 2 + 6; sx < w / 2 - 6; sx += 16) {
        ctx.fillRect(sx, -h / 2 + 3, 8, h - 6);
      }
      ctx.strokeStyle = "#161d29";
      ctx.lineWidth = 2;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
    } else if (obs.type === "rock") {
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.beginPath();
      ctx.ellipse(2, 5, 17, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#626d7e";
      ctx.beginPath();
      ctx.moveTo(-15, 6);
      ctx.lineTo(-11, -12);
      ctx.lineTo(3, -15);
      ctx.lineTo(16, -5);
      ctx.lineTo(14, 11);
      ctx.lineTo(-4, 14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#8794a8";
      ctx.beginPath();
      ctx.moveTo(-9, -9);
      ctx.lineTo(2, -13);
      ctx.lineTo(8, -2);
      ctx.lineTo(-4, 2);
      ctx.closePath();
      ctx.fill();
    } else if (obs.type === "movingBlock") {
      const w = obs.width;
      const h = obs.height;
      ctx.fillStyle = "#1a2436";
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeStyle = "#f2a63b";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = "#f2a63b";
      ctx.fillRect(-w / 2 + 6, -3, w - 12, 6);
    } else {
      const color = obs.polarity === 1 ? "#66edff" : "#ff5571";
      const r = 17 + Math.sin(obs.pulse) * 2;
      ctx.shadowColor = color;
      ctx.shadowBlur = 16;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(12, 18, 30, 0.9)";
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.font = "900 13px Segoe UI";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(obs.polarity === 1 ? "N" : "S", 0, 1);
    }

    ctx.restore();
  }
}

function drawLevelGuide() {
  if (state !== "playing") return;

  let text = "";
  if (level === 1) {
    if (distance < 55) text = "LEVEL 1: TRAINING · STEER WITH ← / → OR A / D";
    else if (distance < 120) text = "PRESS SPACE TO SWITCH POLARITY (N+ / S-)";
    else if (distance < 185) text = "MATCH POLARITY TO ATTACH TO SIDE MAGNETIC RAILS";
    else text = "COLLECT ENERGY ORBS & DODGE SIMPLE OBSTACLES";
  } else if (levelBannerTimer > 0) {
    text = "LEVEL 2 · 45s CHALLENGE — BEAT THE CLOCK!";
  }
  if (!text) return;

  const bannerY = 96;
  ctx.save();
  ctx.fillStyle = "rgba(8, 12, 22, 0.78)";
  ctx.strokeStyle = level === 1 ? "rgba(102, 237, 255, 0.55)" : "rgba(255, 179, 71, 0.7)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(24, bannerY, W - 48, 30, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = level === 1 ? "#e6fbff" : "#ffd27d";
  ctx.font = "700 11px Segoe UI";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, W / 2, bannerY + 15);
  ctx.restore();
}

function render() {
  ctx.save();
  if (shake > 0) {
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  }

  drawBackground();
  drawRoad();

  for (const pickup of pickups) drawPickup(pickup);
  drawObstacles();
  for (const car of traffic) drawCar(car);
  drawPlayer();
  drawParticles();
  drawLevelGuide();

  ctx.restore();
}

function loop(timestamp) {
  const dt = Math.min((timestamp - lastTime) / 1000 || 0, 0.033);
  lastTime = timestamp;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

function setKey(code, pressed) {
  if (code === "ArrowLeft" || code === "KeyA") keys.left = pressed;
  if (code === "ArrowRight" || code === "KeyD") keys.right = pressed;
  if (code === "Space" || code === "KeyM") keys.magnet = pressed;
}

function closeInstructions() {
  ui.instructionsOverlay.classList.add("overlay-hidden");
  document.getElementById("instructionsButton").focus();
}

window.addEventListener("keydown", (event) => {
  if (["ArrowLeft", "ArrowRight", "KeyA", "KeyD", "Space"].includes(event.code)) {
    event.preventDefault();
  }
  setKey(event.code, true);
  if ((event.code === "Space" || event.code === "KeyM") && !event.repeat && state === "playing") {
    togglePolarity();
  }
  if (event.code === "Escape" && !ui.instructionsOverlay.classList.contains("overlay-hidden")) {
    closeInstructions();
    return;
  }
  if (event.code === "Enter") {
    if (state === "menu" || state === "gameover") startGame();
    else if (state === "paused") resumeGame();
  }
  if (event.code === "Escape" || event.code === "KeyP") {
    if (state === "playing") pauseGame();
    else if (state === "paused") resumeGame();
  }
});

window.addEventListener("keyup", (event) => setKey(event.code, false));
window.addEventListener("blur", () => {
  keys.left = false;
  keys.right = false;
  keys.magnet = false;
  if (state === "playing") pauseGame();
});

function bindHold(buttonId, keyName) {
  const button = document.getElementById(buttonId);
  const press = (event) => {
    event.preventDefault();
    keys[keyName] = true;
    if (keyName === "magnet" && state === "playing") {
      togglePolarity();
    }
    button.setPointerCapture(event.pointerId);
  };
  const release = (event) => {
    if (event.cancelable) event.preventDefault();
    keys[keyName] = false;
  };
  button.addEventListener("pointerdown", press);
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  button.addEventListener("lostpointercapture", release);
}

bindHold("leftButton", "left");
bindHold("rightButton", "right");
bindHold("magnetButton", "magnet");

document.getElementById("startButton").addEventListener("click", startGame);
document.getElementById("instructionsButton").addEventListener("click", () => {
  ui.instructionsOverlay.classList.remove("overlay-hidden");
  document.getElementById("closeInstructionsButton").focus();
});
document.getElementById("closeInstructionsButton").addEventListener("click", closeInstructions);
document.getElementById("instructionsStartButton").addEventListener("click", startGame);
document.getElementById("restartButton").addEventListener("click", startGame);
document.getElementById("nextLevelButton").addEventListener("click", startNextLevel);
document.getElementById("victoryRestartButton").addEventListener("click", startGame);
document.getElementById("resetBestButton").addEventListener("click", () => {
  bestDistance = 0;
  localStorage.removeItem("magneticRallyBest");
  ui.best.textContent = "0";
  ui.finalBest.textContent = "0";
  ui.victoryBest.textContent = "0";
});
document.getElementById("pauseButton").addEventListener("click", () => {
  if (state === "playing") pauseGame();
  else if (state === "paused") resumeGame();
});
document.getElementById("muteButton").addEventListener("click", () => {
  isMuted = !isMuted;
  const btn = document.getElementById("muteButton");
  btn.textContent = isMuted ? "🔇" : "🔊";
  btn.setAttribute("aria-label", isMuted ? "Unmute audio" : "Mute audio");
  if (isMuted) stopMusic();
  else if (state === "playing") startMusic();
});
document.getElementById("resumeButton").addEventListener("click", resumeGame);

ui.best.textContent = `${Math.floor(bestDistance)}`;
requestAnimationFrame(loop);
