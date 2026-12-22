// Holo Match — 4×4 holographic memory card game.
import {
  initCore, t, onLangChange, getBest, setBest, recordPlay, sfx, shareResult,
  siteUrl, formatNumber, prefersReducedMotion,
} from '../core.js';
import {
  SYMBOLS, PAIRS, createDeck, createMatchState, reduceFlip, resolveMismatch,
  starRating, formatTime,
} from '../logic/holomatch.js';

initCore();

const boardEl = document.getElementById('holo-board');
const movesEl = document.getElementById('holo-moves');
const timeEl = document.getElementById('holo-time');
const pairsEl = document.getElementById('holo-pairs');
const bestEl = document.getElementById('holo-best');
const overlay = document.getElementById('holo-overlay-win');
const starsEl = document.getElementById('holo-stars');
const finalMovesEl = document.getElementById('holo-final-moves');
const finalTimeEl = document.getElementById('holo-final-time');
const winSubEl = document.getElementById('holo-win-sub');
const overBestEl = document.getElementById('holo-over-best');
const newBestMovesEl = document.getElementById('holo-newbest-moves');
const newBestTimeEl = document.getElementById('holo-newbest-time');
const againBtn = document.getElementById('holo-again-btn');
const restartBtn = document.getElementById('holo-restart-btn');
const shareBtn = document.getElementById('holo-share-btn');
const shareInlineBtn = document.getElementById('holo-share-inline');

const SYMBOL_SVG = {
  star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.4l2.95 6.15 6.75.92-4.92 4.68 1.22 6.7L12 17.63 5.99 20.85l1.23-6.7L2.3 9.47l6.75-.92z"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.4 1.8 4.6 13.6h5.7L9.2 22.2l8.9-12h-5.8l1.1-8.4z"/></svg>',
  leaf: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.6 3.2C11 3.2 4.2 7.2 4.2 13.3c0 1.9.7 3.5 1.8 4.8l-2 2 1.5 1.5 2-2c1.3 1 2.9 1.6 4.6 1.6 6 0 9.7-7.1 8.5-18ZM14 15.9c-2.3 2.3-5.5 2.5-7.7 1.2l8-8-1.4-1.4-8 8c-1.1-2-.1-5.5 4-7.6 2.3-1.2 4.6-1.7 6.8-1.8.4 3.3.3 6.5-1.7 9.6Z"/></svg>',
  crown: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2.8 7.2 7.6 11.4 12 4.6l4.4 6.8 4.8-4.2L19.3 19H4.7L2.8 7.2Zm3.1 9.8h12.2l.9-6.6-3.5 3-3.5-5.4-3.5 5.4-3.5-3 .9 6.6Z"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.6 14.4A8.8 8.8 0 0 1 9.6 3.4a8.6 8.6 0 1 0 11 11Z"/></svg>',
  flame: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.4 2.2c.9 3.6 5.4 6 5.4 11a5.8 5.8 0 0 1-11.6 0c0-2 .9-3.7 2.1-5.1.2 1.5.9 2.5 1.9 3.1-.1-3.9.8-6.5 2.2-9Zm-.4 9.6c-1.4 1.6-2.8 3.1-2.8 5a2.8 2.8 0 0 0 5.6 0c0-1.9-1.4-3.4-2.8-5Z"/></svg>',
  gem: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 3h8l4.6 5.6L12 21.2 3.4 8.6 8 3Zm.8 2L6 7.9h3.6L10.5 5h-1.7Zm4.2 0 .9 2.9H17L14.2 5h-1.2ZM6.9 9.9 12 17.7l5.1-7.8H6.9Z"/></svg>',
  orbit: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="3.6"/><ellipse cx="12" cy="12" rx="9.4" ry="4.4" transform="rotate(-28 12 12)" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
};
const FRONT_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.5v13l10-6.5z" fill="currentColor"/></svg>';

let state = createMatchState(createDeck(SYMBOLS, Math.random));
let best = getBest('holomatch', null) || { moves: null, timeMs: null };
let cardEls = [];
let timerStart = null;
let finalElapsed = 0;
let running = false;
let rafId = null;

/* -------------------------------- rendering ------------------------------ */

function buildBoard() {
  boardEl.innerHTML = '';
  cardEls = state.deck.map((card, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'holo-card';
    btn.dataset.index = String(i);
    btn.dataset.symbol = card.symbol;
    btn.setAttribute('aria-label', t('a11y.card', { n: i + 1 }));
    btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML =
      `<span class="holo-inner">` +
      `<span class="holo-face holo-front">${FRONT_SVG}</span>` +
      `<span class="holo-face holo-back"><span class="symbol-wrap">${SYMBOL_SVG[card.symbol] || ''}</span></span>` +
      `</span>`;
    btn.addEventListener('click', () => flip(i));
    boardEl.appendChild(btn);
    return btn;
  });
}

function syncCard(i) {
  const el = cardEls[i];
  if (!el) return;
  const status = state.status[i];
  el.classList.toggle('is-up', status === 'flipped');
  el.classList.toggle('is-matched', status === 'matched');
  el.disabled = state.complete || status === 'matched';
  el.setAttribute('aria-pressed', status !== 'hidden' ? 'true' : 'false');
}

function updateBestHud() {
  bestEl.textContent = best && best.moves ? String(best.moves) : '—';
  bestEl.title = best && best.moves
    ? t('card.bestHolo', { moves: best.moves, time: formatTime(best.timeMs || 0) })
    : t('common.notPlayed');
}

function updateHud() {
  movesEl.textContent = formatNumber(state.moves);
  pairsEl.textContent = `${state.matched}/${state.totalPairs}`;
  updateBestHud();
}

/* --------------------------------- timer --------------------------------- */

function elapsedMs() {
  if (running && timerStart != null) return performance.now() - timerStart;
  return finalElapsed;
}

function timerLoop() {
  if (!running) return;
  timeEl.textContent = formatTime(elapsedMs());
  rafId = requestAnimationFrame(timerLoop);
}

function startTimer() {
  if (timerStart != null) return;
  running = true;
  timerStart = performance.now();
  finalElapsed = 0;
  timerLoop();
}

function stopTimer() {
  if (running) finalElapsed = performance.now() - timerStart;
  running = false;
  if (rafId) cancelAnimationFrame(rafId);
  rafId = null;
  timeEl.textContent = formatTime(finalElapsed);
}

/* ---------------------------------- game --------------------------------- */

function flip(i) {
  if (state.complete || state.pendingMismatch) return;
  if (state.status[i] !== 'hidden') return;
  if (timerStart == null) startTimer();

  const res = reduceFlip(state, i);
  state = res.state;
  syncCard(i);

  if (res.event === 'first') {
    sfx.play('flip');
    updateHud();
    return;
  }

  if (res.event === 'match') {
    sfx.play('match');
    cardEls[i].classList.remove('is-up');
    for (const idx of state.status.map((s, k) => (s === 'matched' ? k : -1)).filter((k) => k >= 0)) {
      cardEls[idx].classList.add('is-matched');
      cardEls[idx].classList.remove('is-up');
      cardEls[idx].disabled = true;
    }
    updateHud();
    if (state.complete) finishGame();
    return;
  }

  if (res.event === 'mismatch') {
    sfx.play('flip');
    const [a, b] = state.pendingMismatch;
    for (const idx of [a, b]) cardEls[idx].classList.add('is-mismatch');
    updateHud();
    const delay = prefersReducedMotion() ? 250 : 820;
    setTimeout(() => {
      for (const idx of [a, b]) cardEls[idx].classList.remove('is-mismatch');
      state = resolveMismatch(state);
      for (const idx of [a, b]) {
        cardEls[idx].classList.remove('is-up');
        cardEls[idx].setAttribute('aria-pressed', 'false');
      }
    }, delay);
  }
}

function finishGame() {
  stopTimer();
  state = { ...state, complete: true };
  for (const el of cardEls) el.disabled = true;

  const moves = state.moves;
  const timeMs = finalElapsed;
  const prev = getBest('holomatch', null);
  const newBestMoves = !prev || !prev.moves || moves < prev.moves;
  const newBestTime = !prev || !prev.timeMs || timeMs < prev.timeMs;
  const nextBest = {
    moves: newBestMoves ? moves : prev.moves,
    timeMs: newBestTime ? timeMs : prev.timeMs,
  };
  best = setBest('holomatch', nextBest);
  recordPlay('holomatch');
  updateHud();

  const stars = starRating(moves, PAIRS);
  starsEl.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  finalMovesEl.textContent = formatNumber(moves);
  finalTimeEl.textContent = formatTime(timeMs);
  winSubEl.textContent = t('holo.winSub', { moves, time: formatTime(timeMs) });
  overBestEl.textContent = t('card.bestHolo', {
    moves: best.moves,
    time: formatTime(best.timeMs || 0),
  });
  newBestMovesEl.hidden = !newBestMoves;
  newBestTimeEl.hidden = !newBestTime;
  overlay.hidden = false;
  sfx.play('win');
}

function restart() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = null;
  running = false;
  timerStart = null;
  finalElapsed = 0;
  state = createMatchState(createDeck(SYMBOLS, Math.random));
  best = getBest('holomatch', null) || { moves: null, timeMs: null };
  overlay.hidden = true;
  timeEl.textContent = formatTime(0);
  buildBoard();
  updateHud();
  sfx.play('click');
}

function shareRun() {
  const timeMs = state.complete ? finalElapsed : elapsedMs();
  const text = t('holo.share', {
    moves: state.moves,
    time: formatTime(timeMs),
    url: siteUrl('/games/holo-match'),
  });
  return shareResult(text);
}

againBtn.addEventListener('click', restart);
restartBtn.addEventListener('click', restart);
shareBtn.addEventListener('click', shareRun);
shareInlineBtn.addEventListener('click', shareRun);

onLangChange(() => {
  updateHud();
  if (!overlay.hidden) {
    winSubEl.textContent = t('holo.winSub', {
      moves: state.moves,
      time: formatTime(finalElapsed),
    });
    overBestEl.textContent = t('card.bestHolo', {
      moves: best.moves,
      time: formatTime(best.timeMs || 0),
    });
  }
});
document.addEventListener('playmint:lang', () => {
  updateHud();
  if (!overlay.hidden) {
    winSubEl.textContent = t('holo.winSub', {
      moves: state.moves,
      time: formatTime(finalElapsed),
    });
    overBestEl.textContent = t('card.bestHolo', {
      moves: best.moves,
      time: formatTime(best.timeMs || 0),
    });
  }
});

/* ---------------------------------- boot --------------------------------- */

buildBoard();
updateHud();
timeEl.textContent = formatTime(0);

// Small debug/QA hook used by the automated end-to-end verification.
window.__playmintHolo = {
  getState: () => ({
    status: [...state.status],
    deck: state.deck.map((c) => c.symbol),
    moves: state.moves,
    matched: state.matched,
    complete: state.complete,
    elapsed: elapsedMs(),
  }),
  flip,
  restart,
};
