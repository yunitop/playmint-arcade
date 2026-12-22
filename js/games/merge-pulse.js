// Merge Pulse — 4×4 mini 2048 with smooth slide animations and one Undo.
import {
  initCore, t, onLangChange, getBest, setBest, recordPlay, sfx, shareResult,
  siteUrl, formatNumber, prefersReducedMotion,
} from '../core.js';
import {
  move, newGame, addRandomTile, cloneBoard, toNumbers, fromNumbers, canMove,
  hasWon, maxTile, SIZE,
} from '../logic/merge.js';

initCore();

const boardEl = document.getElementById('merge-board');
const tilesEl = document.getElementById('merge-tiles');
const scoreEl = document.getElementById('merge-score');
const bestEl = document.getElementById('merge-best');
const movesEl = document.getElementById('merge-moves');
const undoBtn = document.getElementById('merge-undo-btn');
const undoCountEl = document.getElementById('merge-undo-count');
const overlayWin = document.getElementById('merge-overlay-win');
const overlayOver = document.getElementById('merge-overlay-over');
const finalEl = document.getElementById('merge-final');
const finalMaxEl = document.getElementById('merge-final-max');
const overBestEl = document.getElementById('merge-over-best');
const newBestEl = document.getElementById('merge-newbest');
const keepBtn = document.getElementById('merge-keep-btn');
const newWinBtn = document.getElementById('merge-new-win-btn');
const againBtn = document.getElementById('merge-again-btn');
const restartBtn = document.getElementById('merge-restart-btn');
const shareBtn = document.getElementById('merge-share-btn');
const shareInlineBtn = document.getElementById('merge-share-inline');

let board = newGame().board;
let nextId = 3;
let score = 0;
let moves = 0;
let best = Number(getBest('merge', 0)) || 0;
let undoSnapshot = null;
let undoUsed = false;
let mode = 'playing'; // playing | won | over
let animating = false;
let counted = false;
let newBest = false;

const tileEls = new Map();
const SLIDE_MS = 110;

/* ------------------------------ geometry/render -------------------------- */

function geometry() {
  const cs = getComputedStyle(boardEl);
  const pad = parseFloat(cs.getPropertyValue('--merge-pad')) || 12;
  const gap = parseFloat(cs.getPropertyValue('--merge-gap')) || 10;
  const inner = boardEl.clientWidth - pad * 2;
  const cell = Math.max(10, (inner - gap * (SIZE - 1)) / SIZE);
  return { pad, gap, cell };
}

function cellXY(r, c, geo) {
  return {
    x: geo.pad + c * (geo.cell + geo.gap),
    y: geo.pad + r * (geo.cell + geo.gap),
  };
}

function tileFont(cell, val) {
  const digits = String(val).length;
  const factor = digits <= 2 ? 0.44 : digits === 3 ? 0.36 : digits === 4 ? 0.29 : 0.23;
  return `${Math.round(cell * factor)}px`;
}

function makeTileEl(tile, r, c, geo, extraClass = '') {
  const el = document.createElement('div');
  el.className = 'tile' + (extraClass ? ` ${extraClass}` : '');
  el.dataset.val = String(Math.min(tile.val, 2048));
  el.dataset.id = String(tile.id);
  if (tile.val > 2048) el.classList.add('is-max');
  el.textContent = String(tile.val);
  el.style.width = `${geo.cell}px`;
  el.style.height = `${geo.cell}px`;
  el.style.fontSize = tileFont(geo.cell, tile.val);
  const { x, y } = cellXY(r, c, geo);
  el.style.transform = `translate(${x}px, ${y}px)`;
  return el;
}

function renderBoardInstant() {
  const geo = geometry();
  tilesEl.innerHTML = '';
  tileEls.clear();
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const tile = board[r][c];
      if (!tile) continue;
      const el = makeTileEl(tile, r, c, geo);
      tilesEl.appendChild(el);
      tileEls.set(tile.id, el);
    }
  }
}

function updateHud(pop = {}) {
  scoreEl.textContent = formatNumber(score);
  bestEl.textContent = formatNumber(best);
  movesEl.textContent = formatNumber(moves);
  if (pop.score) {
    scoreEl.classList.remove('is-pulse');
    void scoreEl.offsetWidth;
    scoreEl.classList.add('is-pulse');
  }
  updateUndoButton();
}

function updateUndoButton() {
  const available = !undoUsed && !!undoSnapshot && mode === 'playing' && !animating;
  undoBtn.disabled = !available;
  undoCountEl.textContent = undoUsed ? '—' : '×1';
  undoBtn.title = undoUsed ? t('merge.undoUsed') : t('merge.undoLeft');
  undoBtn.setAttribute('aria-label', undoBtn.title);
  undoBtn.closest('.hud-item').style.opacity = available || undoUsed ? '' : '0.55';
}

function updateOverText() {
  finalEl.textContent = formatNumber(score);
  finalMaxEl.textContent = formatNumber(maxTile(board));
  overBestEl.textContent = `${t('common.best')}: ${formatNumber(best)} ${t('common.points')}`;
}

function showOverlay(name) {
  overlayWin.hidden = name !== 'win';
  overlayOver.hidden = name !== 'over';
}

/* -------------------------------- game flow ------------------------------ */

function startGame() {
  const game = newGame(Math.random);
  board = game.board;
  nextId = game.nextId;
  score = 0;
  moves = 0;
  undoSnapshot = null;
  undoUsed = false;
  mode = 'playing';
  animating = false;
  counted = false;
  newBest = false;
  winAcknowledged = false;
  best = Number(getBest('merge', 0)) || 0;
  showOverlay(null);
  renderBoardInstant();
  updateHud();
}

function countPlay() {
  if (counted) return;
  counted = true;
  recordPlay('merge');
}

function checkState() {
  if (hasWon(board) && !winAcknowledged) {
    winAcknowledged = true;
    mode = 'won';
    countPlay();
    finishBest();
    updateOverText();
    showOverlay('win');
    sfx.play('win');
    return;
  }
  if (!canMove(board)) {
    mode = 'over';
    countPlay();
    finishBest();
    updateOverText();
    newBestEl.hidden = !newBest;
    showOverlay('over');
    sfx.play(newBest ? 'win' : 'lose');
  }
}

let winAcknowledged = false;

function finishBest() {
  if (score > best) {
    best = score;
    newBest = true;
    setBest('merge', best);
  }
  updateHud();
}

function handleMove(dir) {
  if (mode !== 'playing' || animating) return;
  const res = move(board, dir, nextId);
  if (!res.moved) {
    boardEl.classList.remove('shake');
    void boardEl.offsetWidth;
    boardEl.classList.add('shake');
    sfx.play('error');
    return;
  }

  if (!undoUsed) {
    undoSnapshot = { board: cloneBoard(board), score, nextId, moves };
  }

  board = res.board;
  nextId = res.nextId;
  score += res.gained;
  moves += 1;
  updateHud({ score: res.gained > 0 });

  animating = true;
  const geo = geometry();
  const reduced = prefersReducedMotion();

  // Slide the original tiles toward their destination cells.
  for (const slide of res.slides) {
    const el = tileEls.get(slide.id);
    if (!el) continue;
    const { x, y } = cellXY(slide.toR, slide.toC, geo);
    el.style.transform = `translate(${x}px, ${y}px)`;
  }

  const delay = reduced ? 0 : SLIDE_MS;
  setTimeout(() => {
    // Remove merged-away source tiles, then add the new merged tiles with a pop.
    const alive = new Set();
    for (const row of board) for (const tile of row) if (tile) alive.add(tile.id);
    for (const [id, el] of [...tileEls.entries()]) {
      if (!alive.has(id)) {
        el.remove();
        tileEls.delete(id);
      }
    }
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const tile = board[r][c];
        if (!tile || tileEls.has(tile.id)) continue;
        const el = makeTileEl(tile, r, c, geo, tile.mergedFrom ? 'is-merged' : '');
        tilesEl.appendChild(el);
        tileEls.set(tile.id, el);
      }
    }
    if (res.merges.length > 0) {
      const top = Math.max(...res.merges.map((m) => m.val));
      sfx.play('merge', { step: Math.log2(top) });
    }

    // Spawn the next random tile.
    const spawned = addRandomTile(board, nextId, Math.random);
    board = spawned.board;
    nextId = spawned.nextId;
    if (spawned.tile) {
      const el = makeTileEl(spawned.tile, spawned.tile.r, spawned.tile.c, geo, 'is-new');
      tilesEl.appendChild(el);
      tileEls.set(spawned.tile.id, el);
      sfx.play('spawn');
    }

    animating = false;
    updateUndoButton();
    checkState();
  }, delay + (delay ? 8 : 0));
}

function undo() {
  if (mode !== 'playing' || animating || undoUsed || !undoSnapshot) return;
  const snap = undoSnapshot;
  board = cloneBoard(snap.board);
  score = snap.score;
  nextId = snap.nextId;
  moves = snap.moves;
  undoUsed = true;
  undoSnapshot = null;
  renderBoardInstant();
  updateHud();
  sfx.play('click');
}

function keepGoing() {
  if (mode !== 'won') return;
  mode = 'playing';
  showOverlay(null);
  updateUndoButton();
  checkState();
}

function shareRun() {
  const text = t('merge.share', {
    score: formatNumber(score),
    max: formatNumber(maxTile(board)),
    moves,
    url: siteUrl('/games/merge-pulse'),
  });
  return shareResult(text);
}

/* --------------------------------- inputs -------------------------------- */

const KEY_DIRS = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
  a: 'left', d: 'right', w: 'up', s: 'down',
  A: 'left', D: 'right', W: 'up', S: 'down',
};

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

window.addEventListener('keydown', (evt) => {
  if (isTypingTarget(evt.target)) return;
  if (evt.metaKey || evt.ctrlKey || evt.altKey) return;
  const dir = KEY_DIRS[evt.key];
  if (dir) {
    evt.preventDefault();
    handleMove(dir);
    return;
  }
  if (evt.key === 'z' || evt.key === 'Z' || evt.key === 'u' || evt.key === 'U') {
    undo();
  }
});

let pointerStart = null;
boardEl.addEventListener('pointerdown', (evt) => {
  if (mode !== 'playing') return;
  pointerStart = { x: evt.clientX, y: evt.clientY, id: evt.pointerId };
  try {
    boardEl.setPointerCapture(evt.pointerId);
  } catch {
    /* ignore */
  }
});

function finishSwipe(evt) {
  if (!pointerStart) return;
  const dx = evt.clientX - pointerStart.x;
  const dy = evt.clientY - pointerStart.y;
  pointerStart = null;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (Math.max(ax, ay) < 24) return;
  if (ax > ay) handleMove(dx > 0 ? 'right' : 'left');
  else handleMove(dy > 0 ? 'down' : 'up');
}

boardEl.addEventListener('pointerup', finishSwipe);
boardEl.addEventListener('pointercancel', () => {
  pointerStart = null;
});

undoBtn.addEventListener('click', undo);
keepBtn.addEventListener('click', keepGoing);
newWinBtn.addEventListener('click', startGame);
againBtn.addEventListener('click', startGame);
restartBtn.addEventListener('click', startGame);
shareBtn.addEventListener('click', shareRun);
shareInlineBtn.addEventListener('click', shareRun);

onLangChange(() => {
  updateHud();
  updateOverText();
  updateUndoButton();
});
document.addEventListener('playmint:lang', () => {
  updateHud();
  updateOverText();
  updateUndoButton();
});

if (typeof ResizeObserver !== 'undefined') {
  let raf = null;
  new ResizeObserver(() => {
    if (animating) return;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(renderBoardInstant);
  }).observe(boardEl);
}

/* ---------------------------------- boot --------------------------------- */

startGame();

// Small debug/QA hook used by the automated end-to-end verification.
window.__playmintMerge = {
  getState: () => ({
    board: toNumbers(board),
    score,
    best,
    moves,
    mode,
    undoUsed,
    undoAvailable: !undoUsed && !!undoSnapshot && mode === 'playing' && !animating,
    animating,
  }),
  move: handleMove,
  setBoard: (numbers) => {
    board = fromNumbers(numbers, 500);
    nextId = 600;
    undoSnapshot = null;
    undoUsed = false;
    mode = 'playing';
    winAcknowledged = false;
    animating = false;
    showOverlay(null);
    renderBoardInstant();
    updateHud();
  },
  check: checkState,
};
