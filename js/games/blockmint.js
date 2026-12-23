// BlockMint — classic falling-block puzzle (canvas rendering + keyboard / touch input).
import {
  initCore, t, onLangChange, getBest, setBest, recordPlay, sfx, shareResult,
  siteUrl, formatNumber, prefersReducedMotion,
} from '../core.js';
import {
  COLS, ROWS, LOCK_DELAY_MS, MAX_LOCK_RESETS, SHAPES,
  createBoard, createGame, getCells, tryMove, tryRotate, stepDown, softDrop, ghostY,
  hardDrop, lockPiece, holdPiece, gravityInterval,
} from '../logic/blockmint.js';

initCore();

/* --------------------------------- refs ---------------------------------- */

const canvas = document.getElementById('bm-canvas');
const ctx = canvas.getContext('2d');
const stageEl = document.getElementById('bm-stage');
const holdCanvas = document.getElementById('bm-hold');
const nextCanvases = [0, 1, 2].map((i) => document.getElementById(`bm-next-${i}`));

const scoreEl = document.getElementById('bm-score');
const levelEl = document.getElementById('bm-level');
const linesEl = document.getElementById('bm-lines');
const bestEl = document.getElementById('bm-best');

const calloutEl = document.getElementById('bm-callout');
const pauseOverlay = document.getElementById('bm-overlay-pause');
const overOverlay = document.getElementById('bm-overlay-over');
const finalScoreEl = document.getElementById('bm-final-score');
const finalLinesEl = document.getElementById('bm-final-lines');
const overBestEl = document.getElementById('bm-over-best');
const newBestEl = document.getElementById('bm-newbest');

const pauseBtn = document.getElementById('bm-pause-btn');
const pauseLabelEl = document.getElementById('bm-pause-label');
const restartBtn = document.getElementById('bm-restart-btn');
const shareInlineBtn = document.getElementById('bm-share-inline');
const resumeBtn = document.getElementById('bm-resume-btn');
const restartOverBtn = document.getElementById('bm-restart-over-btn');
const againBtn = document.getElementById('bm-again-btn');
const shareBtn = document.getElementById('bm-share-btn');

const padButtons = {
  left: document.getElementById('bm-btn-left'),
  down: document.getElementById('bm-btn-down'),
  right: document.getElementById('bm-btn-right'),
  cw: document.getElementById('bm-btn-cw'),
  ccw: document.getElementById('bm-btn-ccw'),
  hold: document.getElementById('bm-btn-hold'),
  drop: document.getElementById('bm-btn-drop'),
};

const PIECE_COLORS = {
  I: '#26c6e8',
  O: '#ffd43b',
  T: '#9c8dff',
  S: '#3ddc97',
  Z: '#ff7a6b',
  J: '#5b8cff',
  L: '#ffa94d',
};

const DAS_DELAY = 150;
const ARR = 45;
const SOFT_REPEAT = 40;

/* --------------------------------- state --------------------------------- */

let state = createGame(Math.random);
let best = Number(getBest('blockmint', 0)) || 0;

let lastTs = performance.now();
let dropAcc = 0;
let lockTimer = 0;
let lockResets = 0;
let flash = null; // { rows, start, until }
let flashUntil = 0;
let repeat = { dir: 0, timer: 0, charged: false };
let soft = { active: false, timer: 0 };
let drag = null;
let calloutTimer = null;

/* -------------------------------- drawing -------------------------------- */

function rr(c, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  if (typeof c.roundRect === 'function') {
    c.roundRect(x, y, w, h, rad);
    return;
  }
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}

function rgba(hex, alpha) {
  const h = String(hex).replace('#', '');
  const full = h.length === 3 ? h.split('').map((ch) => ch + ch).join('') : h;
  const num = parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawBlock(c, x, y, size, color, alpha = 1) {
  const pad = Math.max(1, size * 0.07);
  const s = size - pad * 2;
  c.globalAlpha = alpha;
  rr(c, x + pad, y + pad, s, s, s * 0.2);
  c.fillStyle = color;
  c.fill();
  c.globalAlpha = alpha * 0.34;
  rr(c, x + pad + s * 0.13, y + pad + s * 0.1, s * 0.74, s * 0.3, s * 0.12);
  c.fillStyle = '#ffffff';
  c.fill();
  c.globalAlpha = alpha * 0.16;
  rr(c, x + pad + s * 0.13, y + pad + s * 0.68, s * 0.74, s * 0.2, s * 0.1);
  c.fillStyle = '#000000';
  c.fill();
  c.globalAlpha = 1;
}

function drawGhostBlock(c, x, y, size, color) {
  const pad = Math.max(1, size * 0.07);
  const s = size - pad * 2;
  rr(c, x + pad, y + pad, s, s, s * 0.2);
  c.fillStyle = rgba(color, 0.15);
  c.fill();
  c.lineWidth = Math.max(1.5, size * 0.06);
  c.strokeStyle = rgba(color, 0.72);
  c.stroke();
}

function draw(ts) {
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.round(rect.width) || 300;
  const cssH = Math.round(rect.height) || 600;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const needW = Math.round(cssW * dpr);
  const needH = Math.round(cssH * dpr);
  if (canvas.width !== needW || canvas.height !== needH) {
    canvas.width = needW;
    canvas.height = needH;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cell = cssW / COLS;
  const dark = document.documentElement.dataset.theme === 'dark';

  ctx.clearRect(0, 0, cssW, cssH);
  ctx.fillStyle = dark ? '#0b1526' : '#14243a';
  ctx.fillRect(0, 0, cssW, cssH);

  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.065)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let c = 1; c < COLS; c++) {
    ctx.moveTo(Math.round(c * cell) + 0.5, 0);
    ctx.lineTo(Math.round(c * cell) + 0.5, cssH);
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.moveTo(0, Math.round(r * cell) + 0.5);
    ctx.lineTo(cssW, Math.round(r * cell) + 0.5);
  }
  ctx.stroke();

  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, cssW - 2, cssH - 2);

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const type = state.board[r][c];
      if (type) drawBlock(ctx, c * cell, r * cell, cell, PIECE_COLORS[type] || '#9aa7b4');
    }
  }

  if (state.active && state.status === 'playing') {
    const a = state.active;
    const color = PIECE_COLORS[a.type] || '#9aa7b4';
    const gy = ghostY(state);
    if (gy != null && gy !== a.y) {
      for (const [c, r] of getCells(a.type, a.rot, a.x, gy)) {
        if (r >= 0 && r < ROWS && c >= 0 && c < COLS) drawGhostBlock(ctx, c * cell, r * cell, cell, color);
      }
    }
    for (const [c, r] of getCells(a.type, a.rot, a.x, a.y)) {
      if (r >= 0 && r < ROWS && c >= 0 && c < COLS) drawBlock(ctx, c * cell, r * cell, cell, color);
    }
  }

  if (flash) {
    if (ts < flash.until) {
      const span = Math.max(1, flash.until - flash.start);
      const p = Math.min(1, Math.max(0, (ts - flash.start) / span));
      const alpha = (1 - p) * 0.88;
      for (const r of flash.rows) {
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.fillRect(0, r * cell, cssW, cell);
      }
    } else {
      flash = null;
    }
  }
}

/* ------------------------------- previews -------------------------------- */

function drawMini(canvasEl, type, dim = false) {
  if (!canvasEl) return;
  const rect = canvasEl.getBoundingClientRect();
  const w = Math.round(rect.width) || 60;
  const h = Math.round(rect.height) || 46;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvasEl.width !== Math.round(w * dpr) || canvasEl.height !== Math.round(h * dpr)) {
    canvasEl.width = Math.round(w * dpr);
    canvasEl.height = Math.round(h * dpr);
  }
  const c = canvasEl.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  if (!type || !SHAPES[type]) return;
  const cells = SHAPES[type][0];
  const xs = cells.map((p) => p[0]);
  const ys = cells.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const size = Math.min(w / (bw + 0.5), h / (bh + 0.5), 18);
  const offX = (w - bw * size) / 2;
  const offY = (h - bh * size) / 2;
  for (const [cx, cy] of cells) {
    drawBlock(c, offX + (cx - minX) * size, offY + (cy - minY) * size, size, PIECE_COLORS[type], dim ? 0.45 : 1);
  }
}

function updatePreviews() {
  drawMini(holdCanvas, state.hold, !state.canHold);
  for (let i = 0; i < nextCanvases.length; i++) {
    drawMini(nextCanvases[i], state.queue[i] || null);
  }
}

function updateHud() {
  scoreEl.textContent = formatNumber(state.score);
  levelEl.textContent = formatNumber(state.level);
  linesEl.textContent = formatNumber(state.lines);
  bestEl.textContent = formatNumber(Math.max(best, state.score));
}

function updateOverlayTexts() {
  if (!overOverlay.hidden) {
    overBestEl.textContent = t('card.bestScore', { v: formatNumber(Math.max(best, state.score)) });
  }
}

function updatePauseUi() {
  const paused = state.status === 'paused';
  pauseOverlay.hidden = !paused;
  pauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
  pauseBtn.disabled = state.status === 'gameover';
  pauseLabelEl.textContent = t(paused ? 'common.resume' : 'common.pause');
}

/* -------------------------------- callout -------------------------------- */

function showCallout(res) {
  const parts = [];
  if (res.cleared > 0) parts.push(t(`bm.clear${res.cleared}`));
  if (res.backToBackBonus > 0) parts.push(t('bm.backToBack'));
  if (res.state.combo > 1) parts.push(t('bm.combo', { n: res.state.combo }));
  if (res.levelUp) parts.push(t('bm.levelUp'));
  if (parts.length === 0) return;
  calloutEl.textContent = parts.join(' · ');
  calloutEl.classList.remove('is-on');
  void calloutEl.offsetWidth;
  calloutEl.classList.add('is-on');
  clearTimeout(calloutTimer);
  calloutTimer = setTimeout(() => calloutEl.classList.remove('is-on'), prefersReducedMotion() ? 500 : 1200);
}

/* -------------------------------- actions -------------------------------- */

function grounded() {
  if (!state.active) return false;
  return blockedBelow(state.active);
}

function blockedBelow(a) {
  for (const [cx, cy] of SHAPES[a.type][a.rot]) {
    const col = a.x + cx;
    const row = a.y + cy + 1;
    if (col < 0 || col >= COLS || row >= ROWS) return true;
    if (row >= 0 && state.board[row][col] != null) return true;
  }
  return false;
}

function resetLockOnAction() {
  if (grounded()) {
    if (lockResets < MAX_LOCK_RESETS) {
      lockTimer = 0;
      lockResets += 1;
    }
  } else {
    lockTimer = 0;
  }
}

function actMove(dir) {
  if (state.status !== 'playing') return;
  const next = tryMove(state, dir, 0);
  if (next === state) return;
  state = next;
  resetLockOnAction();
  sfx.play('bmMove');
}

function actRotate(dir) {
  if (state.status !== 'playing') return;
  const next = tryRotate(state, dir);
  if (next === state) return;
  state = next;
  resetLockOnAction();
  sfx.play('bmRotate');
}

function actSoftDrop() {
  if (state.status !== 'playing') return;
  const next = softDrop(state);
  if (next === state) return;
  state = next;
  dropAcc = 0;
  updateHud();
  sfx.play('bmMove');
}

function afterLock(res) {
  if (res.cleared > 0) {
    const now = performance.now();
    const dur = prefersReducedMotion() ? 80 : 260;
    flash = { rows: res.rows, start: now, until: now + dur };
    flashUntil = now + dur;
    sfx.play(res.cleared === 4 ? 'bmQuad' : 'bmClear', { lines: res.cleared });
    if (res.levelUp) sfx.play('bmLevelUp');
    showCallout(res);
  }
  updatePreviews();
  updateHud();
  if (state.status === 'gameover') finishGame();
}

function lockAndSpawn() {
  const res = lockPiece(state, Math.random);
  state = res.state;
  dropAcc = 0;
  lockTimer = 0;
  lockResets = 0;
  if (res.cleared === 0) sfx.play('bmLock');
  afterLock(res);
}

function actHardDrop() {
  if (state.status !== 'playing') return;
  const res = hardDrop(state, Math.random);
  state = res.state;
  dropAcc = 0;
  lockTimer = 0;
  lockResets = 0;
  sfx.play('bmDrop');
  afterLock(res);
}

function actHold() {
  if (state.status !== 'playing') return;
  const next = holdPiece(state, Math.random);
  if (next === state) return;
  state = next;
  dropAcc = 0;
  lockTimer = 0;
  lockResets = 0;
  sfx.play('bmHold');
  updatePreviews();
  updateHud();
  if (state.status === 'gameover') finishGame();
}

/* --------------------------------- flow ---------------------------------- */

function finishGame() {
  const finalScore = state.score;
  const prevBest = Number(getBest('blockmint', 0)) || 0;
  const isNewBest = finalScore > prevBest && finalScore > 0;
  if (isNewBest) {
    best = setBest('blockmint', finalScore);
  } else {
    best = Math.max(best, prevBest);
  }
  recordPlay('blockmint');
  finalScoreEl.textContent = formatNumber(finalScore);
  finalLinesEl.textContent = formatNumber(state.lines);
  overBestEl.textContent = t('card.bestScore', { v: formatNumber(Math.max(prevBest, finalScore)) });
  newBestEl.hidden = !isNewBest;
  overOverlay.hidden = false;
  releaseInputs();
  updatePauseUi();
  updateHud();
  sfx.play('bmGameOver');
}

function setPaused(paused) {
  if (paused) {
    if (state.status !== 'playing') return;
    state = { ...state, status: 'paused' };
    releaseInputs();
    updatePauseUi();
    sfx.play('click');
  } else {
    if (state.status !== 'paused') return;
    state = { ...state, status: 'playing' };
    lastTs = performance.now();
    updatePauseUi();
    sfx.play('click');
  }
}

function togglePause() {
  if (state.status === 'playing') setPaused(true);
  else if (state.status === 'paused') setPaused(false);
}

function restart() {
  state = createGame(Math.random);
  dropAcc = 0;
  lockTimer = 0;
  lockResets = 0;
  flash = null;
  flashUntil = 0;
  releaseInputs();
  clearTimeout(calloutTimer);
  calloutEl.classList.remove('is-on');
  calloutEl.textContent = '';
  pauseOverlay.hidden = true;
  overOverlay.hidden = true;
  newBestEl.hidden = true;
  updatePreviews();
  updateHud();
  updatePauseUi();
  lastTs = performance.now();
  sfx.play('click');
}

function shareRun() {
  const text = t('bm.share', {
    score: formatNumber(state.score),
    lines: state.lines,
    level: state.level,
    url: siteUrl('/games/blockmint'),
  });
  return shareResult(text);
}

/* --------------------------------- input --------------------------------- */

function releaseInputs() {
  repeat = { dir: 0, timer: 0, charged: false };
  soft = { active: false, timer: 0 };
  drag = null;
}

function startRepeat(dir) {
  if (state.status !== 'playing') return;
  actMove(dir);
  repeat = { dir, timer: 0, charged: false };
}

function stopRepeat(dir) {
  if (repeat.dir === dir) repeat = { dir: 0, timer: 0, charged: false };
}

function startSoft() {
  if (state.status !== 'playing') return;
  actSoftDrop();
  soft = { active: true, timer: 0 };
}

function stopSoft() {
  soft.active = false;
}

document.addEventListener('playmint:lang', updatePauseUi);

window.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) || '';
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  switch (e.key) {
    case 'ArrowLeft':
      e.preventDefault();
      if (!e.repeat) startRepeat(-1);
      break;
    case 'ArrowRight':
      e.preventDefault();
      if (!e.repeat) startRepeat(1);
      break;
    case 'ArrowDown':
      e.preventDefault();
      if (!e.repeat) startSoft();
      break;
    case 'ArrowUp':
    case 'x':
    case 'X':
      e.preventDefault();
      if (!e.repeat) actRotate(1);
      break;
    case 'z':
    case 'Z':
      e.preventDefault();
      if (!e.repeat) actRotate(-1);
      break;
    case ' ':
      e.preventDefault();
      if (!e.repeat) actHardDrop();
      break;
    case 'c':
    case 'C':
    case 'Shift':
      e.preventDefault();
      if (!e.repeat) actHold();
      break;
    case 'p':
    case 'P':
    case 'Escape':
      e.preventDefault();
      if (!e.repeat) togglePause();
      break;
    case 'r':
    case 'R':
      e.preventDefault();
      if (!e.repeat) restart();
      break;
    default:
      break;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft') stopRepeat(-1);
  else if (e.key === 'ArrowRight') stopRepeat(1);
  else if (e.key === 'ArrowDown') stopSoft();
});

window.addEventListener('blur', releaseInputs);

/* touch pad buttons */

function bindPad(el, { down, up, repeatable = false }) {
  if (!el) return;
  const release = () => {
    el.classList.remove('is-pressed');
    if (up) up();
  };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    el.classList.add('is-pressed');
    down();
  });
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('lostpointercapture', release);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  if (repeatable) el.addEventListener('dragstart', (e) => e.preventDefault());
}

bindPad(padButtons.left, { down: () => startRepeat(-1), up: () => stopRepeat(-1), repeatable: true });
bindPad(padButtons.right, { down: () => startRepeat(1), up: () => stopRepeat(1), repeatable: true });
bindPad(padButtons.down, { down: () => startSoft(), up: () => stopSoft(), repeatable: true });
bindPad(padButtons.cw, { down: () => actRotate(1) });
bindPad(padButtons.ccw, { down: () => actRotate(-1) });
bindPad(padButtons.hold, { down: () => actHold() });
bindPad(padButtons.drop, { down: () => actHardDrop() });

/* canvas swipe / tap gestures */

canvas.addEventListener('pointerdown', (e) => {
  if (state.status !== 'playing') return;
  e.preventDefault();
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
  drag = {
    id: e.pointerId,
    sx: e.clientX,
    sy: e.clientY,
    x: e.clientX,
    y: e.clientY,
    t: performance.now(),
    moved: false,
  };
});

canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const rect = canvas.getBoundingClientRect();
  const cell = Math.max(18, rect.width / COLS);
  let dx = e.clientX - drag.x;
  while (Math.abs(dx) >= cell) {
    const dir = dx > 0 ? 1 : -1;
    actMove(dir);
    drag.x += dir * cell;
    dx = e.clientX - drag.x;
    drag.moved = true;
  }
  const dy = e.clientY - drag.y;
  if (dy >= cell) {
    const steps = Math.floor(dy / cell);
    for (let i = 0; i < steps; i++) actSoftDrop();
    drag.y += steps * cell;
    drag.moved = true;
  }
});

function endDrag(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const dt = performance.now() - drag.t;
  const dx = e.clientX - drag.sx;
  const dy = e.clientY - drag.sy;
  if (!drag.moved && Math.hypot(dx, dy) < 12 && dt < 320) {
    actRotate(1);
  } else if (dy > 60 && dt < 280 && dy > Math.abs(dx) * 1.4) {
    actHardDrop();
  }
  drag = null;
}

canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', () => {
  drag = null;
});

/* buttons */

function blurActive() {
  const el = document.activeElement;
  if (el && typeof el.blur === 'function' && el !== document.body) el.blur();
}

pauseBtn.addEventListener('click', () => {
  blurActive();
  togglePause();
});
resumeBtn.addEventListener('click', () => {
  blurActive();
  setPaused(false);
});
restartBtn.addEventListener('click', () => {
  blurActive();
  restart();
});
restartOverBtn.addEventListener('click', () => {
  blurActive();
  restart();
});
againBtn.addEventListener('click', () => {
  blurActive();
  restart();
});
shareBtn.addEventListener('click', shareRun);
shareInlineBtn.addEventListener('click', shareRun);

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.status === 'playing') setPaused(true);
});

document.addEventListener('playmint:theme', () => updatePreviews());
window.addEventListener('resize', () => updatePreviews());

onLangChange(() => {
  updateHud();
  updatePauseUi();
  updateOverlayTexts();
});

/* --------------------------------- loop ---------------------------------- */

function frame(ts) {
  const dt = Math.min(100, Math.max(0, ts - lastTs));
  lastTs = ts;

  if (state.status === 'playing') {
    if (repeat.dir !== 0) {
      repeat.timer += dt;
      if (!repeat.charged) {
        if (repeat.timer >= DAS_DELAY) {
          repeat.charged = true;
          repeat.timer = 0;
          actMove(repeat.dir);
        }
      } else {
        while (repeat.timer >= ARR) {
          repeat.timer -= ARR;
          actMove(repeat.dir);
        }
      }
    }

    if (soft.active && state.status === 'playing') {
      soft.timer += dt;
      while (soft.timer >= SOFT_REPEAT) {
        soft.timer -= SOFT_REPEAT;
        actSoftDrop();
      }
    }

    if (ts >= flashUntil && state.status === 'playing' && state.active) {
      if (grounded()) {
        lockTimer += dt;
        if (lockTimer >= LOCK_DELAY_MS) lockAndSpawn();
      } else {
        lockTimer = 0;
        const interval = gravityInterval(state.level);
        dropAcc += dt;
        while (dropAcc >= interval) {
          dropAcc -= interval;
          const next = stepDown(state);
          if (next === state) break;
          state = next;
        }
      }
    }
  }

  draw(ts);
  requestAnimationFrame(frame);
}

/* --------------------------------- boot ---------------------------------- */

updatePreviews();
updateHud();
updatePauseUi();
requestAnimationFrame((ts) => {
  lastTs = ts;
  requestAnimationFrame(frame);
});

// Small debug/QA hook used by the automated end-to-end verification.
window.__playmintBlock = {
  getState: () => ({
    status: state.status,
    score: state.score,
    lines: state.lines,
    level: state.level,
    combo: state.combo,
    backToBack: state.backToBack,
    active: state.active ? { ...state.active } : null,
    hold: state.hold,
    canHold: state.canHold,
    queue: [...state.queue],
    best,
    board: state.board.map((row) => [...row]),
  }),
  restart,
  pause: () => setPaused(true),
  resume: () => setPaused(false),
  togglePause,
  move: actMove,
  rotate: actRotate,
  softDrop: actSoftDrop,
  hardDrop: actHardDrop,
  hold: actHold,
  ghostY: () => ghostY(state),
  gravityInterval: () => gravityInterval(state.level),
  // deterministic setup helpers for the end-to-end verification
  setBoard: (rows) => {
    const board = createBoard();
    rows.forEach((spec, r) => {
      [...spec].forEach((ch, c) => {
        board[r][c] = ch === '.' ? null : ch;
      });
    });
    state = { ...state, board };
    dropAcc = 0;
    lockTimer = 0;
    lockResets = 0;
    updatePreviews();
    updateHud();
  },
  setActive: (piece) => {
    if (!state.active) return;
    state = { ...state, active: { ...state.active, ...piece } };
    dropAcc = 0;
    lockTimer = 0;
    lockResets = 0;
  },
  setScore: (score) => {
    state = { ...state, score };
    updateHud();
  },
  stage: stageEl,
};
