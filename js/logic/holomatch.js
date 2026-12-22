// Holo Match — 4×4 holographic memory match logic (pure functions, no DOM).

// Eight original geometric symbols (all drawn as inline SVG in the UI).
export const SYMBOLS = ['star', 'bolt', 'leaf', 'crown', 'moon', 'flame', 'gem', 'orbit'];
export const PAIRS = SYMBOLS.length; // 8 pairs → 16 cards → 4×4 grid

/** Fisher–Yates shuffle (returns a new array). */
export function shuffle(items, rng = Math.random) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Build a shuffled deck: every symbol appears exactly twice. */
export function createDeck(symbols = SYMBOLS, rng = Math.random) {
  const raw = [];
  let id = 1;
  for (const symbol of symbols) {
    raw.push({ id: id++, symbol });
    raw.push({ id: id++, symbol });
  }
  return shuffle(raw, rng).map((card, index) => ({ ...card, index }));
}

/** A valid pair = two different cards showing the same symbol. */
export function isPair(a, b) {
  return !!a && !!b && a.index !== b.index && a.symbol === b.symbol;
}

/** Check deck integrity: 1 symbol per card slot, every symbol appearing exactly twice. */
export function validateDeck(deck, symbols = SYMBOLS) {
  if (!Array.isArray(deck) || deck.length !== symbols.length * 2) return false;
  const counts = {};
  const ids = new Set();
  for (const card of deck) {
    if (!card || !symbols.includes(card.symbol)) return false;
    if (ids.has(card.id)) return false;
    ids.add(card.id);
    counts[card.symbol] = (counts[card.symbol] || 0) + 1;
  }
  return symbols.every((s) => counts[s] === 2);
}

export function createMatchState(deck) {
  return {
    deck,
    status: Array(deck.length).fill('hidden'), // 'hidden' | 'flipped' | 'matched'
    flipped: [],          // indices currently waiting for a second flip
    pendingMismatch: null, // [i, j] waiting to flip back
    moves: 0,
    matched: 0,
    totalPairs: new Set(deck.map((c) => c.symbol)).size,
    complete: false,
  };
}

/**
 * Pure flip reducer. Returns { state, event } where event is one of
 * 'first' | 'match' | 'mismatch' | 'ignored' | 'locked'.
 */
export function reduceFlip(state, index) {
  if (state.complete) return { state, event: 'ignored' };
  if (state.pendingMismatch) return { state, event: 'locked' };
  if (!state.deck[index] || state.status[index] !== 'hidden') return { state, event: 'ignored' };

  const status = [...state.status];
  status[index] = 'flipped';

  if (state.flipped.length === 0) {
    return { state: { ...state, status, flipped: [index] }, event: 'first' };
  }

  const first = state.flipped[0];
  const moves = state.moves + 1;

  if (isPair(state.deck[first], state.deck[index])) {
    status[first] = 'matched';
    status[index] = 'matched';
    const matched = state.matched + 1;
    const complete = matched >= state.totalPairs;
    return {
      state: { ...state, status, flipped: [], moves, matched, complete },
      event: 'match',
    };
  }

  return {
    state: { ...state, status, flipped: [], moves, pendingMismatch: [first, index] },
    event: 'mismatch',
  };
}

/** Flip a mismatched pair back down after its reveal delay. */
export function resolveMismatch(state) {
  if (!state.pendingMismatch) return state;
  const status = [...state.status];
  for (const i of state.pendingMismatch) {
    if (status[i] === 'flipped') status[i] = 'hidden';
  }
  return { ...state, status, pendingMismatch: null };
}

export function isCompleteState(state) {
  return state.status.every((s) => s === 'matched');
}

/** 1–3 stars for a clean run. Perfect memory (8 moves) earns three stars. */
export function starRating(moves, pairs = PAIRS) {
  if (moves <= pairs + 2) return 3;
  if (moves <= pairs * 2) return 2;
  return 1;
}

/** Format elapsed milliseconds as m:ss.d */
export function formatTime(ms) {
  const clamped = Math.max(0, ms);
  const totalSec = clamped / 1000;
  const m = Math.floor(totalSec / 60);
  const s = totalSec - m * 60;
  const whole = Math.floor(s);
  const tenth = Math.floor((s - whole) * 10);
  return `${m}:${String(whole).padStart(2, '0')}.${tenth}`;
}
