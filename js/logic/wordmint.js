// WordMint Daily — pure game logic (no DOM), unit-tested with node --test.
import { ANSWERS, ALLOWED_SET } from './words.js';

export const WORD_LENGTH = 5;
export const MAX_GUESSES = 6;
export const LAUNCH_DATE = '2026-12-22'; // Daily #1

export const EMOJI = { correct: '🟩', present: '🟨', absent: '⬜' };
export const STATUS_RANK = { absent: 1, present: 2, correct: 3 };

/** UTC calendar date as YYYY-MM-DD, e.g. 2026-12-22. */
export function utcDateString(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Puzzle number: launch day (2026-12-22 UTC) is #1. */
export function dayNumber(dateStr = utcDateString()) {
  const today = Date.parse(`${dateStr}T00:00:00Z`);
  const launch = Date.parse(`${LAUNCH_DATE}T00:00:00Z`);
  if (Number.isNaN(today)) return 1;
  return Math.floor((today - launch) / 86400000) + 1;
}

/** FNV-1a 32-bit hash — deterministic across platforms. */
export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The same five-letter answer for everyone on a given UTC date. */
export function dailyAnswer(dateStr = utcDateString(), answers = ANSWERS) {
  const idx = hashString(`wordmint:${dateStr}`) % answers.length;
  return answers[idx];
}

/** Random answer for practice mode. `exclude` avoids repeating a given word. */
export function randomAnswer(rng = Math.random, exclude = '', answers = ANSWERS) {
  if (answers.length <= 1) return answers[0];
  let word = answers[Math.floor(rng() * answers.length) % answers.length];
  if (word === exclude) {
    const idx = (answers.indexOf(word) + 1) % answers.length;
    word = answers[idx];
  }
  return word;
}

export function normalizeGuess(value) {
  return String(value == null ? '' : value).toLowerCase().replace(/[^a-z]/g, '');
}

export function isValidWord(guess, allowed = ALLOWED_SET) {
  const g = normalizeGuess(guess);
  return g.length === WORD_LENGTH && allowed.has(g);
}

/**
 * Wordle-style scoring with correct duplicate-letter handling.
 * Returns an array of 'correct' | 'present' | 'absent', one per letter.
 */
export function evaluateGuess(guess, answer) {
  const g = normalizeGuess(guess);
  const a = normalizeGuess(answer);
  const result = Array(WORD_LENGTH).fill('absent');
  const remaining = {};

  for (let i = 0; i < WORD_LENGTH; i++) {
    if (g[i] === a[i]) {
      result[i] = 'correct';
    } else {
      remaining[a[i]] = (remaining[a[i]] || 0) + 1;
    }
  }
  for (let i = 0; i < WORD_LENGTH; i++) {
    if (result[i] === 'correct') continue;
    const ch = g[i];
    if (remaining[ch] > 0) {
      result[i] = 'present';
      remaining[ch] -= 1;
    }
  }
  return result;
}

export function patternEmoji(pattern) {
  return pattern.map((s) => EMOJI[s] || EMOJI.absent).join('');
}

/** Best-known status for every letter used so far (for the on-screen keyboard). */
export function keyboardState(guesses, answer) {
  const state = {};
  for (const raw of guesses) {
    const g = normalizeGuess(raw);
    const pattern = evaluateGuess(g, answer);
    for (let i = 0; i < g.length; i++) {
      const ch = g[i];
      if (!state[ch] || STATUS_RANK[pattern[i]] > STATUS_RANK[state[ch]]) {
        state[ch] = pattern[i];
      }
    }
  }
  return state;
}

/** One-click share text: header line + emoji grid + optional URL. */
export function shareText({ day, guesses, answer, won, mode = 'daily', url = '' }) {
  const rows = guesses
    .map((g) => patternEmoji(evaluateGuess(g, answer)))
    .join('\n');
  const tries = won ? guesses.length : 'X';
  const label = mode === 'daily'
    ? `PlayMint WordMint Daily #${day}`
    : 'PlayMint WordMint Practice';
  const lines = [`${label} ${tries}/${MAX_GUESSES}`, rows];
  if (url) lines.push(url);
  return lines.join('\n');
}

/** Milliseconds until the next UTC midnight (when the daily puzzle resets). */
export function msUntilNextUtcMidnight(now = new Date()) {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0);
  return Math.max(0, next - now.getTime());
}

export function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export { ANSWERS, ALLOWED_SET };
