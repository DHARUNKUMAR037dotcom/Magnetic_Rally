"use strict";

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const W = 480;
const H = 720;
const roadTop = 88;
const roadLeft = 54;
const roadRight = 426;

const ui = {
  distance: document.getElementById("distanceValue"),
  best: document.getElementById("bestValue"),
  charge: document.getElementById("chargeValue"),
  startOverlay: document.getElementById("startOverlay"),
  instructionsOverlay: document.getElementById("instructionsOverlay"),
  pauseOverlay: document.getElementById("pauseOverlay"),
  gameOverOverlay: document.getElementById("gameOverOverlay"),
  finalDistance: document.getElementById("finalDistance"),
  finalBest: document.getElementById("finalBest")
};

const keys = { left: false, right: false, magnet: false };
let state = "menu";
let lastTime = 0;
let distance = 0;
let speed = 260;
let charge = 100;
let roadOffset = 0;
let shake = 0;
let spawnTimer = 0;
let pickupTimer = 0;
let bestDistance = Number(localStorage.getItem("magneticRallyBest") || 0);

const player = {
  x: W / 2,
  y: 610,
  width: 48,
  height: 82,
  vx: 0,
  invulnerable: 0
};

let traffic = [];
let pickups = [];
let particles = [];

const trafficColors = ["#ef3159", "#20b9c9", "#f2a63b", "#7e64eb", "#e7edf7"];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function roadWidthAt(y) {
  const t = clamp((y - roadTop) / (H - roadTop), 0, 1);
  return 210 + t * 164;
}

function roadCenterAt(y) {
  const t = clamp((y - roadTop) / (H - roadTop), 0, 1);
  return W / 2 + Math.sin((roadOffset + y) * 0.006) * 18 * t;
}

function roadBoundsAt(y) {
  const width = roadWidthAt(y);
  const center = roadCenterAt(y);
  return { left: center - width / 2, right: center + width / 2 };
}

function resetGame() {
  distance = 0;
  speed = 260;
  charge = 100;
  roadOffset = 0;
  shake = 0;
  spawnTimer = 0.8;
  pickupTimer = 3;
  traffic = [];
  pickups = [];
  particles = [];
  player.x = W / 2;
  player.vx = 0;
  player.invulnerable = 0;
  ui.best.textContent = `${Math.floor(bestDistance)} m`;
}

function startGame() {
  resetGame();
  state = "playing";
  document.querySelector(".game-shell").classList.add("is-racing");
  ui.startOverlay.classList.add("overlay-hidden");
  ui.instructionsOverlay.classList.add("overlay-hidden");
  ui.gameOverOverlay.classList.add("overlay-hidden");
  ui.pauseOverlay.classList.add("overlay-hidden");
  lastTime = performance.now();
}

function pauseGame() {
  if (state === "playing") {
    state = "paused";
    ui.pauseOverlay.classList.remove("overlay-hidden");
  }
}

function resumeGame() {
  if (state === "paused") {
    state = "playing";
    ui.pauseOverlay.classList.add("overlay-hidden");
    lastTime = performance.now();
  }
}

function endGame() {
  if (state !== "playing") return;
  state = "gameover";
  shake = 16;
  const finalDistance = Math.floor(distance);
  if (finalDistance > bestDistance) {
    bestDistance = finalDistance;
    localStorage.setItem("magneticRallyBest", String(bestDistance));
  }
  ui.finalDistance.textContent = `${finalDistance} m`;
  ui.finalBest.textContent = `${Math.floor(bestDistance)} m`;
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

  speed = clamp(speed + dt * 3.5, 260, 520);
  distance += speed * dt * 0.035;
  roadOffset += speed * dt;
  shake = Math.max(0, shake - dt * 30);
  player.invulnerable = Math.max(0, player.invulnerable - dt);

  const steering = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  player.vx += steering * 1250 * dt;
  player.vx *= Math.pow(0.002, dt);
  player.x += player.vx * dt;

  const magnetActive = keys.magnet && charge > 0;
  if (magnetActive) {
    charge = Math.max(0, charge - dt * 25);
  } else {
    charge = Math.min(100, charge + dt * 10);
  }

  const playerBounds = roadBoundsAt(player.y);
  if (player.x - player.width / 2 < playerBounds.left + 4) {
    player.x = playerBounds.left + player.width / 2 + 4;
    player.vx *= -0.25;
  }
  if (player.x + player.width / 2 > playerBounds.right - 4) {
    player.x = playerBounds.right - player.width / 2 - 4;
    player.vx *= -0.25;
  }

  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnTraffic();
    spawnTimer = clamp(1.15 - distance / 4000, 0.48, 1.15) * (0.75 + Math.random() * 0.5);
  }

  pickupTimer -= dt;
  if (pickupTimer <= 0) {
    spawnPickup();
    pickupTimer = 5 + Math.random() * 4;
  }

  for (let i = traffic.length - 1; i >= 0; i--) {
    const car = traffic[i];
    car.y += (speed - car.speed) * dt;
    car.wobble += dt * 2;
    car.x += Math.sin(car.wobble) * 8 * dt;

    if (magnetActive) {
      const pull = clamp((player.y - car.y) / 300, 0.15, 1);
      car.x += (player.x - car.x) * dt * 0.22 * pull;
    }

    if (rectsOverlap(player, car) && player.invulnerable <= 0) {
      traffic.splice(i, 1);
      endGame();
      break;
    }
    if (car.y > H + 120) traffic.splice(i, 1);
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
    if (distanceToPlayer < player.width * 0.7 + pickup.radius) {
      charge = Math.min(100, charge + 38);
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

  ui.distance.textContent = `${Math.floor(distance)} m`;
  ui.charge.textContent = `${Math.floor(charge)}%`;
}

function drawBackground() {
  ctx.fillStyle = "#17202c";
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#1d5c3d";
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#174932";
  for (let y = -60 + (roadOffset * 0.15) % 80; y < H + 80; y += 80) {
    ctx.fillRect(0, y, W, 36);
  }

  ctx.fillStyle = "#b8c2c3";
  ctx.beginPath();
  ctx.moveTo(0, roadTop);
  ctx.lineTo(W, roadTop);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#9ba7a8";
  ctx.fillRect(0, roadTop, W, 3);

  ctx.fillStyle = "#6f7d7f";
  for (let y = roadTop - ((roadOffset * 0.8) % 100); y < H; y += 100) {
    ctx.fillRect(0, y, roadLeft, 8);
    ctx.fillRect(roadRight, y, W - roadRight, 8);
  }

  ctx.fillStyle = "#cbd3d4";
  ctx.fillRect(roadLeft - 8, roadTop, 8, H - roadTop);
  ctx.fillRect(roadRight, roadTop, 8, H - roadTop);

  ctx.fillStyle = "#eef4f4";
  for (let y = roadTop - ((roadOffset * 0.95) % 90); y < H; y += 90) {
    const left = roadLeft + 2;
    const right = roadRight - 10;
    ctx.fillRect(left, y, 5, 38);
    ctx.fillRect(right, y, 5, 38);
  }
}

function drawRoad() {
  ctx.save();

  ctx.beginPath();
  ctx.moveTo(roadLeft, roadTop);
  ctx.lineTo(roadRight, roadTop);
  ctx.lineTo(roadBoundsAt(H).right, H);
  ctx.lineTo(roadBoundsAt(H).left, H);
  ctx.closePath();
  ctx.clip();

  ctx.fillStyle = "#252b32";
  ctx.fillRect(0, roadTop, W, H - roadTop);

  for (let y = roadTop - ((roadOffset) % 110); y < H + 110; y += 110) {
    ctx.fillStyle = "rgba(255,255,255,0.025)";
    ctx.fillRect(0, y, W, 54);
  }

  ctx.fillStyle = "rgba(255,255,255,0.18)";
  for (let y = roadTop - ((roadOffset * 1.1) % 180); y < H; y += 180) {
    const b1 = roadBoundsAt(y);
    const b2 = roadBoundsAt(y + 70);
    ctx.beginPath();
    ctx.moveTo(roadCenterAt(y) - 2, y);
    ctx.lineTo(roadCenterAt(y) + 2, y);
    ctx.lineTo(roadCenterAt(y + 70) + 2, y + 70);
    ctx.lineTo(roadCenterAt(y + 70) - 2, y + 70);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = 0.35;
    ctx.fillRect(b1.left + 18, y, 3, 70);
    ctx.fillRect(b2.right - 21, y, 3, 70);
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  ctx.fillStyle = "#eef4f4";
  for (let y = roadTop - ((roadOffset * 0.95) % 90); y < H; y += 90) {
    const left = roadBoundsAt(y).left - 6;
    const right = roadBoundsAt(y).right - 2;
    ctx.fillRect(left, y, 5, 38);
    ctx.fillRect(right, y, 5, 38);
  }
}

function drawCar(car, isPlayer = false) {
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

  ctx.fillStyle = isPlayer ? "#dffcff" : "#ffcdd8";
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
  drawCar({ ...player, width: player.width, height: player.height, color: "#e9eff7" }, true);

  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.fillStyle = "#1b66ff";
  ctx.beginPath();
  ctx.moveTo(-12, -4);
  ctx.lineTo(0, -38);
  ctx.lineTo(12, -4);
  ctx.lineTo(7, 8);
  ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fill();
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

function render() {
  ctx.save();
  if (shake > 0) {
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  }

  drawBackground();
  drawRoad();

  for (const pickup of pickups) drawPickup(pickup);
  for (const car of traffic) drawCar(car);
  drawPlayer();
  drawParticles();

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
  if (["ArrowLeft", "ArrowRight", "Space"].includes(event.code)) event.preventDefault();
  setKey(event.code, true);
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
  };
  const release = (event) => {
    event.preventDefault();
    keys[keyName] = false;
  };
  button.addEventListener("pointerdown", press);
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  button.addEventListener("pointerleave", release);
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
document.getElementById("pauseButton").addEventListener("click", () => {
  if (state === "playing") pauseGame();
  else if (state === "paused") resumeGame();
});
document.getElementById("resumeButton").addEventListener("click", resumeGame);

ui.best.textContent = `${Math.floor(bestDistance)} m`;
requestAnimationFrame(loop);
