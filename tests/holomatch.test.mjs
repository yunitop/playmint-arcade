import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SYMBOLS, PAIRS, shuffle, createDeck, isPair, validateDeck, createMatchState,
  reduceFlip, resolveMismatch, isCompleteState, starRating, formatTime,
} from '../js/logic/holomatch.js';

function seeded(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('symbol constants: 8 original symbols → 16 cards', () => {
  assert.equal(SYMBOLS.length, 8);
  assert.equal(PAIRS, 8);
  assert.equal(new Set(SYMBOLS).size, 8);
});

test('createDeck builds 8 valid pairs with unique ids and indices', () => {
  const deck = createDeck(SYMBOLS, seeded(7));
  assert.equal(deck.length, 16);
  assert.equal(validateDeck(deck), true);
  assert.equal(new Set(deck.map((c) => c.id)).size, 16);
  assert.deepEqual(deck.map((c) => c.index), [...Array(16).keys()]);
  const counts = {};
  for (const c of deck) counts[c.symbol] = (counts[c.symbol] || 0) + 1;
  for (const s of SYMBOLS) assert.equal(counts[s], 2, `${s} appears twice`);
  assert.equal(validateDeck(deck.slice(0, 14)), false, 'truncated deck is invalid');
  assert.equal(validateDeck([...deck.slice(0, 15), deck[0]]), false, 'duplicate id is invalid');
});

test('shuffle is deterministic with a seeded rng and preserves items', () => {
  const base = [...Array(16).keys()];
  const a = shuffle(base, seeded(3));
  const b = shuffle(base, seeded(3));
  const c = shuffle(base, seeded(4));
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.deepEqual([...a].sort((x, y) => x - y), base);
  assert.deepEqual(base, [...Array(16).keys()], 'does not mutate input');

  const d1 = createDeck(SYMBOLS, seeded(11));
  const d2 = createDeck(SYMBOLS, seeded(11));
  assert.deepEqual(d1, d2);
  // deck should not accidentally stay in pair order
  const pairAdjacent = d1.every((card, i) => i % 2 === 1 || card.symbol !== d1[i + 1]?.symbol) === false;
  assert.ok(pairAdjacent, 'shuffle should mix pairs');
});

test('isPair compares different cards with the same symbol', () => {
  const deck = createDeck(SYMBOLS, seeded(5));
  const first = deck.find((c) => c.symbol === 'star');
  const second = deck.filter((c) => c.symbol === 'star')[1];
  const other = deck.find((c) => c.symbol === 'bolt');
  assert.equal(isPair(first, second), true);
  assert.equal(isPair(first, first), false);
  assert.equal(isPair(first, other), false);
  assert.equal(isPair(first, null), false);
  assert.equal(isPair(null, null), false);
});

test('reduceFlip: first flip, ignored repeats, mismatch, lock and resolve', () => {
  const deck = createDeck(SYMBOLS, seeded(9));
  let state = createMatchState(deck);
  const i0 = deck.findIndex((c) => c.symbol === 'star');
  const i1 = deck.findIndex((c, i) => i !== i0 && c.symbol === 'bolt');

  let r = reduceFlip(state, i0);
  assert.equal(r.event, 'first');
  state = r.state;
  assert.equal(state.status[i0], 'flipped');
  assert.deepEqual(state.flipped, [i0]);
  assert.equal(state.moves, 0);

  r = reduceFlip(state, i0);
  assert.equal(r.event, 'ignored', 'cannot flip the same card twice');
  assert.equal(r.state, state);

  r = reduceFlip(state, i1);
  assert.equal(r.event, 'mismatch');
  state = r.state;
  assert.equal(state.moves, 1);
  assert.deepEqual(state.pendingMismatch, [i0, i1]);
  assert.equal(state.status[i0], 'flipped');
  assert.equal(state.status[i1], 'flipped');
  assert.equal(state.matched, 0);

  r = reduceFlip(state, deck.findIndex((c) => c.index !== i0 && c.index !== i1));
  assert.equal(r.event, 'locked', 'input is locked while a mismatch is showing');

  state = resolveMismatch(state);
  assert.equal(state.status[i0], 'hidden');
  assert.equal(state.status[i1], 'hidden');
  assert.equal(state.pendingMismatch, null);
  assert.equal(state.moves, 1);
  assert.equal(resolveMismatch(state), state, 'no-op without pending mismatch');
});

test('reduceFlip: a matching pair stays face up', () => {
  const deck = createDeck(SYMBOLS, seeded(13));
  const first = deck.findIndex((c) => c.symbol === 'leaf');
  const second = deck.findIndex((c, i) => i !== first && c.symbol === 'leaf');
  let state = createMatchState(deck);
  state = reduceFlip(state, first).state;
  const r = reduceFlip(state, second);
  assert.equal(r.event, 'match');
  state = r.state;
  assert.equal(state.status[first], 'matched');
  assert.equal(state.status[second], 'matched');
  assert.equal(state.moves, 1);
  assert.equal(state.matched, 1);
  assert.equal(state.flipped.length, 0);
  assert.equal(state.complete, false);

  const again = reduceFlip(state, second);
  assert.equal(again.event, 'ignored', 'matched cards cannot be flipped again');
});

test('clearing all eight pairs completes the game in exactly 8 moves', () => {
  const deck = createDeck(SYMBOLS, seeded(21));
  let state = createMatchState(deck);
  assert.equal(state.totalPairs, 8);
  for (const symbol of SYMBOLS) {
    const idxs = deck.map((c, i) => (c.symbol === symbol ? i : -1)).filter((i) => i >= 0);
    assert.equal(idxs.length, 2);
    let r = reduceFlip(state, idxs[0]);
    assert.equal(r.event, 'first');
    r = reduceFlip(r.state, idxs[1]);
    assert.equal(r.event, 'match');
    state = r.state;
  }
  assert.equal(state.moves, 8);
  assert.equal(state.matched, 8);
  assert.equal(state.complete, true);
  assert.equal(isCompleteState(state), true);
  assert.equal(state.pendingMismatch, null);
  assert.equal(reduceFlip(state, 0).event, 'ignored');
});

test('starRating rewards fewer moves', () => {
  assert.equal(starRating(8), 3);
  assert.equal(starRating(10), 3);
  assert.equal(starRating(11), 2);
  assert.equal(starRating(16), 2);
  assert.equal(starRating(17), 1);
  assert.equal(starRating(8, 6), 3);
});

test('formatTime renders m:ss.d', () => {
  assert.equal(formatTime(0), '0:00.0');
  assert.equal(formatTime(999), '0:00.9');
  assert.equal(formatTime(65_400), '1:05.4');
  assert.equal(formatTime(59_999), '0:59.9');
  assert.equal(formatTime(-500), '0:00.0');
});
