// Rally 60 — 60-second arcade tennis (canvas game loop + input handling).
import {
  initCore, t, onLangChange, getBest, setBest, recordPlay, sfx, shareResult,
  siteUrl, formatNumber,
} from '../core.js';
import {
  FIELD, RALLY_DURATION, createBall, stepBall, tryRacketHit, comboMultiplier,
  moveRacket, tickTimer, clamp,
} from '../logic/rally.js';

initCore();

const canvas = document.getElementById('rally-canvas');
const ctx = canvas.getContext('2d');
const wrap = document.getElementById('rally-wrap');
const overlayStart = document.getElementById('rally-overlay-start');
const overlayPause = document.getElementById('rally-overlay-pause');
const overlayOver = document.getElementById('rally-overlay-over');
const flashEl = document.getElementById('rally-flash');
const timeEl = document.getElementById('rally-time');
const scoreEl = document.getElementById('rally-score');
const comboEl = document.getElementById('rally-combo');
const comboBox = document.getElementById('rally-combo-box');
const bestEl = document.getElementById('rally-best');
const finalEl = document.getElementById('rally-final');
const finalComboEl = document.getElementById('rally-final-combo');
const overBestEl = document.getElementById('rally-over-best');
const newBestEl = document.getElementById('rally-newbest');
const startBtn = document.getElementById('rally-start-btn');
const resumeBtn = document.getElementById('rally-resume-btn');
const restartBtn = document.getElementById('rally-restart-btn');
const againBtn = document.getElementById('rally-again-btn');
const pauseBtn = document.getElementById('rally-pause-btn');
const shareBtn = document.getElementById('rally-share-btn');
const shareInlineBtn = document.getElementById('rally-share-inline');

const W = FIELD.w;
const H = FIELD.h;

const state = {
  mode: 'idle', // idle | playing | paused | over
  timeLeft: RALLY_DURATION,
  score: 0,
  combo: 0,
  bestCombo: 0,
  best: Number(getBest('rally60', 0)) || 0,
  newBest: false,
  racket: {
    x: W / 2, y: FIELD.racketY, w: FIELD.racketW, h: FIELD.racketH,
    targetX: W / 2, vx: 0, prevX: W / 2,
  },
  ball: createBall(FIELD, () => 0.5),
  ballVisible: false,
  serveDelay: 0,
  particles: [],
  rings: [],
  floats: [],
  trail: [],
  shake: 0,
  hitFlash: 0,
  keys: { left: false, right: false },
  lastTick: RALLY_DURATION,
};

function resizeCanvas() {
  const rect = wrap.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
}

/* ------------------------------ HUD helpers ------------------------------ */

function pulse(el) {
  if (!el) return;
  el.classList.remove('is-pulse');
  void el.offsetWidth;
  el.classList.add('is-pulse');
}

function refreshHud(pop = {}) {
  timeEl.textContent = String(Math.ceil(state.timeLeft));
  scoreEl.textContent = formatNumber(state.score);
  comboEl.textContent = `×${comboMultiplier(state.combo)}`;
  bestEl.textContent = formatNumber(state.best);
  comboBox.classList.toggle('is-hot', state.combo >= 3);
  if (pop.score) pulse(scoreEl);
  if (pop.combo) pulse(comboEl);
}

function showFlash(text, smash = false) {
  flashEl.textContent = text;
  flashEl.classList.remove('show', 'smash');
  void flashEl.offsetWidth;
  if (smash) flashEl.classList.add('smash');
  flashEl.classList.add('show');
  state.hitFlash = 0.55;
}

function showOverlay(which) {
  overlayStart.hidden = which !== 'start';
  overlayPause.hidden = which !== 'pause';
  overlayOver.hidden = which !== 'over';
}

function updateOverBest() {
  overBestEl.textContent = `${t('common.best')}: ${formatNumber(state.best)} ${t('common.points')}`;
  finalEl.textContent = formatNumber(state.score);
  finalComboEl.textContent = `×${state.bestCombo}`;
}

/* ------------------------------- game flow ------------------------------- */

function startGame() {
  state.mode = 'playing';
  state.timeLeft = RALLY_DURATION;
  state.score = 0;
  state.combo = 0;
  state.bestCombo = 0;
  state.newBest = false;
  state.racket.x = W / 2;
  state.racket.targetX = W / 2;
  state.racket.prevX = W / 2;
  state.racket.vx = 0;
  state.ballVisible = false;
  state.serveDelay = 0.55;
  state.ball = createBall(FIELD);
  state.particles = [];
  state.rings = [];
  state.floats = [];
  state.trail = [];
  state.shake = 0;
  state.lastTick = RALLY_DURATION;
  state.keys.left = false;
  state.keys.right = false;
  showOverlay(null);
  refreshHud();
  sfx.play('go');
  showFlash(t('rally.go'));
  resizeCanvas();
}

function serveBall() {
  const speed = Math.min(FIELD.minSpeed + 40, FIELD.minSpeed + Math.max(0, state.bestCombo) * 4 + Math.min(120, state.score * 0.08));
  state.ball = createBall(FIELD, Math.random, speed);
  state.ballVisible = true;
  state.trail = [];
}

function onHit(hit) {
  state.combo = hit.combo;
  state.bestCombo = Math.max(state.bestCombo, hit.combo);
  state.score += hit.points;
  state.ball = hit.ball;
  state.hitFlash = 0.12;
  if (hit.smash) {
    state.shake = 0.2;
    showFlash(t('rally.smash'), true);
    sfx.play('smash');
    spawnBurst(hit.ball.x, hit.ball.y, '#ffd43b', 18, 260);
  } else {
    if (hit.combo >= 3 && hit.combo % 3 === 0) showFlash(`×${hit.multiplier}`);
    sfx.play('hit', { combo: hit.combo });
    spawnBurst(hit.ball.x, hit.ball.y, '#b8f03c', 9, 170);
  }
  state.rings.push({ x: hit.ball.x, y: hit.ball.y, r: 6, max: hit.smash ? 78 : 46, life: 0.35, t: 0.35, color: hit.smash ? '#ffd43b' : '#b8f03c' });
  state.floats.push({ x: hit.ball.x, y: hit.ball.y - 14, text: `+${hit.points}`, life: 0.8, t: 0.8, color: hit.smash ? '#ffd43b' : '#eafff4' });
  refreshHud({ score: true, combo: true });
}

function onMiss() {
  state.combo = 0;
  state.ballVisible = false;
  state.serveDelay = 0.8;
  state.trail = [];
  showFlash(t('rally.miss'));
  sfx.play('miss');
  spawnBurst(state.ball.x, H - 12, '#ff7a59', 10, 150);
  refreshHud({ combo: true });
}

function togglePause(force) {
  if (state.mode === 'playing' && force !== false) {
    state.mode = 'paused';
    showOverlay('pause');
    sfx.play('click');
  } else if (state.mode === 'paused' && force !== true) {
    state.mode = 'playing';
    showOverlay(null);
    sfx.play('click');
  }
}

function endGame() {
  if (state.mode !== 'playing' && state.mode !== 'paused') return;
  state.mode = 'over';
  state.timeLeft = 0;
  state.ballVisible = false;
  const isNewBest = state.score > state.best;
  if (isNewBest) {
    state.best = state.score;
    state.newBest = true;
    setBest('rally60', state.best);
  }
  if (state.score > 0) recordPlay('rally60');
  refreshHud();
  updateOverBest();
  newBestEl.hidden = !state.newBest;
  showOverlay('over');
  pulse(finalEl);
  sfx.play(state.newBest ? 'win' : 'lose');
  wrap.classList.remove('shake');
}

function shareRun() {
  const text = t('rally.share', {
    score: formatNumber(state.score),
    combo: state.bestCombo,
    url: siteUrl('/games/rally60'),
  });
  return shareResult(text);
}

/* ------------------------------- main update ----------------------------- */

function spawnBurst(x, y, color, count, speed) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.65);
    state.particles.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 40,
      life: 0.45 + Math.random() * 0.25,
      t: 0.45 + Math.random() * 0.25,
      r: 1.8 + Math.random() * 2.4,
      color,
    });
  }
}

function updateEffects(dt) {
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 420 * dt;
    p.vx *= 0.985;
    p.t -= dt;
  }
  state.particles = state.particles.filter((p) => p.t > 0);
  for (const r of state.rings) {
    r.t -= dt;
    r.r += (r.max - r.r) * Math.min(1, dt * 9);
  }
  state.rings = state.rings.filter((r) => r.t > 0);
  for (const f of state.floats) {
    f.y -= 42 * dt;
    f.t -= dt;
  }
  state.floats = state.floats.filter((f) => f.t > 0);
  if (state.shake > 0) {
    state.shake = Math.max(0, state.shake - dt);
    wrap.classList.toggle('shake', state.shake > 0);
  }
  if (state.hitFlash > 0) state.hitFlash = Math.max(0, state.hitFlash - dt);
}

function update(dt) {
  // 1. Clock
  state.timeLeft = tickTimer(state.timeLeft, dt);
  const sec = Math.ceil(state.timeLeft);
  if (sec !== state.lastTick) {
    state.lastTick = sec;
    if (sec <= 5 && sec > 0) sfx.play('tick');
  }
  if (state.timeLeft <= 0) {
    endGame();
    return;
  }

  // 2. Racket
  const r = state.racket;
  if (state.keys.left || state.keys.right) {
    const dir = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
    r.targetX = moveRacket(r, r.targetX + dir * 620 * dt, FIELD);
  }
  r.prevX = r.x;
  const follow = Math.min(1, dt * 26);
  r.x += (r.targetX - r.x) * follow;
  r.x = clamp(r.x, r.w / 2 + 4, W - r.w / 2 - 4);
  r.vx = dt > 0 ? (r.x - r.prevX) / dt : 0;

  // 3. Serve wait
  if (state.serveDelay > 0) {
    state.serveDelay -= dt;
    if (state.serveDelay <= 0) serveBall();
    return;
  }
  if (!state.ballVisible) {
    serveBall();
  }

  // 4. Ball physics in small substeps (prevents tunneling at high speed)
  let remaining = dt;
  while (remaining > 0) {
    const step = Math.min(remaining, 1 / 120);
    remaining -= step;
    const res = stepBall(state.ball, step, FIELD);
    state.ball = { x: res.x, y: res.y, vx: res.vx, vy: res.vy, r: res.r, speed: Math.hypot(res.vx, res.vy) };
    if (res.events.includes('wall')) {
      sfx.play('wall');
      spawnBurst(res.x, res.y, 'rgba(255,255,255,0.8)', 3, 80);
    }
    const hit = tryRacketHit(state.ball, r, r.vx, state.combo, FIELD);
    if (hit.hit) {
      onHit(hit);
      break;
    }
    if (res.missed) {
      onMiss();
      break;
    }
  }

  // 5. Trail
  state.trail.push({ x: state.ball.x, y: state.ball.y });
  if (state.trail.length > 12) state.trail.shift();

  refreshHud();
}

/* --------------------------------- draw ---------------------------------- */

function roundRect(x, y, w, h, radius) {
  const rr = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawCourt() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0a241d');
  g.addColorStop(0.55, '#0f3a2e');
  g.addColorStop(1, '#12493a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W / 2, H * 0.2, 10, W / 2, H * 0.2, W * 0.85);
  glow.addColorStop(0, 'rgba(184, 240, 60, 0.16)');
  glow.addColorStop(1, 'rgba(184, 240, 60, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // top wall band
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fillRect(0, 0, W, 10);

  // court lines
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(26, 10);
  ctx.lineTo(26, H - 26);
  ctx.moveTo(W - 26, 10);
  ctx.lineTo(W - 26, H - 26);
  ctx.moveTo(26, H - 26);
  ctx.lineTo(W - 26, H - 26);
  ctx.moveTo(26, H * 0.46);
  ctx.lineTo(W - 26, H * 0.46);
  ctx.moveTo(W / 2, H * 0.46);
  ctx.lineTo(W / 2, H - 26);
  ctx.stroke();

  // subtle baseline net strip
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(26, H - 32, W - 52, 3);
}

function drawBall(ts) {
  if (!state.ballVisible && state.mode !== 'idle') return;
  let bx = state.ball.x;
  let by = state.ball.y;
  if (state.mode === 'idle') {
    bx = W / 2 + Math.sin(ts / 900) * 70;
    by = H * 0.4 + Math.cos(ts / 700) * 26;
  }
  const r = FIELD.ballR;

  // trail
  if (state.mode === 'playing') {
    state.trail.forEach((p, i) => {
      const k = i / state.trail.length;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * (0.25 + k * 0.75), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(200, 245, 90, ${0.05 + k * 0.22})`;
      ctx.fill();
    });
  }

  // glow
  const glow = ctx.createRadialGradient(bx, by, 2, bx, by, r * 3.2);
  glow.addColorStop(0, 'rgba(214, 255, 120, 0.5)');
  glow.addColorStop(1, 'rgba(214, 255, 120, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(bx, by, r * 3.2, 0, Math.PI * 2);
  ctx.fill();

  // ball body
  const body = ctx.createRadialGradient(bx - r * 0.35, by - r * 0.4, r * 0.2, bx, by, r);
  body.addColorStop(0, '#f8ffb8');
  body.addColorStop(1, '#b8e83a');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  ctx.fill();

  // seams
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(bx - r * 1.05, by, r * 1.35, -0.85, 0.85);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(bx + r * 1.05, by, r * 1.35, Math.PI - 0.85, Math.PI + 0.85);
  ctx.stroke();
}

function drawRacket(ts) {
  const r = state.racket;
  let rx = r.x;
  if (state.mode === 'idle') rx = W / 2 + Math.sin(ts / 1100) * 60;
  const top = r.y - r.h / 2;
  const charging = Math.abs(r.vx) >= FIELD.smashThreshold && state.mode === 'playing';

  // motion streak for smash-ready racket
  if (state.mode === 'playing' && Math.abs(r.vx) > 160) {
    ctx.fillStyle = 'rgba(184, 240, 60, 0.18)';
    roundRect(rx - r.w / 2 - r.vx * 0.02, top - 2, r.w, r.h + 4, 8);
    ctx.fill();
  }

  ctx.save();
  ctx.shadowColor = charging ? 'rgba(255, 212, 59, 0.9)' : 'rgba(184, 240, 60, 0.7)';
  ctx.shadowBlur = charging ? 26 : 14;
  const grad = ctx.createLinearGradient(rx - r.w / 2, top, rx + r.w / 2, top + r.h);
  if (charging) {
    grad.addColorStop(0, '#fff3a8');
    grad.addColorStop(1, '#ffb81f');
  } else {
    grad.addColorStop(0, '#d9fb6a');
    grad.addColorStop(1, '#57c84d');
  }
  ctx.fillStyle = grad;
  roundRect(rx - r.w / 2, top, r.w, r.h, 7);
  ctx.fill();
  ctx.restore();

  // grip center mark
  ctx.fillStyle = 'rgba(10, 40, 28, 0.35)';
  roundRect(rx - 10, top + r.h / 2 - 1.5, 20, 3, 1.5);
  ctx.fill();
}

function drawEffects() {
  for (const ring of state.rings) {
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
    ctx.strokeStyle = ring.color;
    ctx.globalAlpha = Math.max(0, ring.t / ring.life);
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.t / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.font = '700 16px "Space Grotesk", Inter, sans-serif';
  for (const f of state.floats) {
    ctx.globalAlpha = Math.max(0, f.t / f.life);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

function draw(ts) {
  ctx.clearRect(0, 0, W, H);
  drawCourt();
  drawBall(ts);
  drawEffects();
  drawRacket(ts);

  if (state.mode === 'playing' && state.timeLeft <= 10) {
    ctx.fillStyle = 'rgba(255, 122, 89, 0.9)';
    ctx.font = '700 20px "Space Grotesk", Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.ceil(state.timeLeft)), W / 2, 42);
  }
}

/* --------------------------------- loop ---------------------------------- */

let lastTs = 0;
function frame(ts) {
  const dt = lastTs ? Math.min(0.033, (ts - lastTs) / 1000) : 0;
  lastTs = ts;
  if (state.mode === 'playing') {
    update(dt);
  }
  updateEffects(dt);
  draw(ts);
  requestAnimationFrame(frame);
}

/* -------------------------------- inputs --------------------------------- */

function pointerToField(evt) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width) return null;
  const x = ((evt.clientX - rect.left) / rect.width) * W;
  return clamp(x, 0, W);
}

canvas.addEventListener('pointermove', (evt) => {
  const x = pointerToField(evt);
  if (x == null) return;
  state.racket.targetX = moveRacket(state.racket, x, FIELD);
});

canvas.addEventListener('pointerdown', (evt) => {
  const x = pointerToField(evt);
  if (x != null) state.racket.targetX = moveRacket(state.racket, x, FIELD);
  if (state.mode === 'idle') startGame();
  try {
    canvas.setPointerCapture(evt.pointerId);
  } catch {
    /* ignore */
  }
});

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

window.addEventListener('keydown', (evt) => {
  if (isTypingTarget(evt.target)) return;
  const key = evt.key;
  if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
    state.keys.left = true;
    evt.preventDefault();
  } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
    state.keys.right = true;
    evt.preventDefault();
  } else if (key === ' ' || key === 'Spacebar') {
    if (state.mode === 'idle' || state.mode === 'over') {
      startGame();
      evt.preventDefault();
    }
  } else if (key === 'p' || key === 'P' || key === 'Escape') {
    togglePause();
  }
});

window.addEventListener('keyup', (evt) => {
  const key = evt.key;
  if (key === 'ArrowLeft' || key === 'a' || key === 'A') state.keys.left = false;
  if (key === 'ArrowRight' || key === 'd' || key === 'D') state.keys.right = false;
});

window.addEventListener('blur', () => {
  state.keys.left = false;
  state.keys.right = false;
  if (state.mode === 'playing') togglePause(true);
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.mode === 'playing') togglePause(true);
});

startBtn.addEventListener('click', startGame);
againBtn.addEventListener('click', startGame);
resumeBtn.addEventListener('click', () => togglePause(false));
restartBtn.addEventListener('click', startGame);
pauseBtn.addEventListener('click', () => {
  if (state.mode === 'playing' || state.mode === 'paused') togglePause();
  else if (state.mode === 'idle' || state.mode === 'over') startGame();
});
shareBtn.addEventListener('click', shareRun);
shareInlineBtn.addEventListener('click', shareRun);

onLangChange(() => {
  refreshHud();
  updateOverBest();
});
document.addEventListener('playmint:lang', () => {
  refreshHud();
  updateOverBest();
});

if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(resizeCanvas).observe(wrap);
}
window.addEventListener('resize', resizeCanvas);

/* --------------------------------- boot ---------------------------------- */

resizeCanvas();
refreshHud();
updateOverBest();
showOverlay('start');
requestAnimationFrame(frame);

// Small debug/QA hook used by the automated end-to-end verification.
window.__playmintRally = {
  getState: () => ({
    mode: state.mode,
    timeLeft: state.timeLeft,
    score: state.score,
    combo: state.combo,
    bestCombo: state.bestCombo,
    best: state.best,
    ball: { x: state.ball.x, y: state.ball.y, vx: state.ball.vx, vy: state.ball.vy },
    racket: { x: state.racket.x, targetX: state.racket.targetX },
    field: { w: W, h: H, racketY: FIELD.racketY },
  }),
  start: startGame,
  finish: endGame,
};
