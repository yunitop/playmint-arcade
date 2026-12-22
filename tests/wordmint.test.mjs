import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORD_LENGTH, MAX_GUESSES, LAUNCH_DATE, ANSWERS, ALLOWED_SET,
  utcDateString, dayNumber, hashString, dailyAnswer, randomAnswer,
  normalizeGuess, isValidWord, evaluateGuess, patternEmoji, keyboardState,
  shareText, msUntilNextUtcMidnight, formatCountdown,
} from '../js/logic/wordmint.js';

test('word data: curated answers are all valid allowed guesses', () => {
  assert.ok(ANSWERS.length > 1500, `expected a large answer list, got ${ANSWERS.length}`);
  assert.ok(ALLOWED_SET.size > 10000);
  for (const w of ANSWERS) {
    assert.equal(w.length, WORD_LENGTH);
    assert.ok(ALLOWED_SET.has(w), `${w} missing from allowed list`);
  }
  assert.equal(new Set(ANSWERS).size, ANSWERS.length, 'answers must be unique');
});

test('utcDateString uses the UTC calendar day (not local time)', () => {
  assert.equal(utcDateString(new Date(Date.UTC(2026, 11, 22, 0, 0, 0))), '2026-12-22');
  assert.equal(utcDateString(new Date(Date.UTC(2026, 11, 22, 23, 59, 59))), '2026-12-22');
  assert.equal(utcDateString(new Date(Date.UTC(2026, 11, 23, 0, 0, 0))), '2026-12-23');
  assert.equal(utcDateString(new Date(Date.UTC(2027, 0, 1, 12, 0, 0))), '2027-01-01');
});

test('dayNumber starts at #1 on launch day', () => {
  assert.equal(LAUNCH_DATE, '2026-12-22');
  assert.equal(dayNumber('2026-12-22'), 1);
  assert.equal(dayNumber('2026-12-23'), 2);
  assert.equal(dayNumber('2027-01-01'), 11);
  assert.equal(dayNumber('2026-12-21'), 0);
});

test('hashString is the FNV-1a 32-bit hash and stable', () => {
  assert.equal(hashString('a'), 0xe40c292c);
  assert.equal(hashString('foobar'), 0xbf9cf968);
  assert.equal(hashString('wordmint:2026-12-22'), hashString('wordmint:2026-12-22'));
});

test('dailyAnswer is deterministic per UTC date and returns a real answer', () => {
  const d1 = dailyAnswer('2026-12-22');
  const d2 = dailyAnswer('2026-12-22');
  assert.equal(d1, d2);
  assert.ok(ANSWERS.includes(d1));
  assert.equal(dailyAnswer('2026-12-22'), ANSWERS[hashString('wordmint:2026-12-22') % ANSWERS.length]);

  const seen = new Set();
  for (let i = 0; i < 30; i++) {
    const day = new Date(Date.UTC(2026, 11, 22 + i));
    seen.add(dailyAnswer(utcDateString(day)));
  }
  assert.equal(seen.size, 30, '30 consecutive days should not repeat');
});

test('randomAnswer excludes the given word and is deterministic with rng', () => {
  const picked = ANSWERS[Math.floor(0.1 * ANSWERS.length)];
  assert.ok(picked !== ANSWERS[0]);
  const w = randomAnswer(() => 0.1, ANSWERS[0]);
  assert.ok(ANSWERS.includes(w));
  assert.equal(w, picked, 'index comes from rng()');

  const excluded = randomAnswer(() => 0.1, picked);
  assert.notEqual(excluded, picked, 'never repeats the excluded word');
  assert.equal(excluded, ANSWERS[(Math.floor(0.1 * ANSWERS.length) + 1) % ANSWERS.length]);
  assert.equal(randomAnswer(() => 0.5, ''), randomAnswer(() => 0.5, ''));
});

test('normalizeGuess + isValidWord', () => {
  assert.equal(normalizeGuess(' Crane! '), 'crane');
  assert.equal(normalizeGuess(null), '');
  assert.equal(isValidWord('crane'), ALLOWED_SET.has('crane'));
  assert.equal(isValidWord(' CRANE '), ALLOWED_SET.has('crane'));
  assert.equal(isValidWord('zzzzz'), false);
  assert.equal(isValidWord('abcd'), false);
  assert.equal(isValidWord('abcdef'), false);
  assert.equal(isValidWord('12345'), false);
});

test('evaluateGuess: exact match and simple cases', () => {
  assert.deepEqual(evaluateGuess('crane', 'crane'), ['correct', 'correct', 'correct', 'correct', 'correct']);
  assert.deepEqual(evaluateGuess('slate', 'crane'), ['absent', 'absent', 'correct', 'absent', 'correct']);
  assert.deepEqual(evaluateGuess('adieu', 'crane'), ['present', 'absent', 'absent', 'present', 'absent']);
});

test('evaluateGuess: duplicate letters in the answer are counted once', () => {
  // answer "there" has two E's: one is green (pos 4), one remains for a yellow
  assert.deepEqual(
    evaluateGuess('eerie', 'there'),
    ['present', 'absent', 'present', 'absent', 'correct']
  );
  // answer "abide" has a single E: the first E in "speed" takes it, the second is gray
  assert.deepEqual(
    evaluateGuess('speed', 'abide'),
    ['absent', 'absent', 'present', 'absent', 'present']
  );
  // answer "eagle" has two E's, both already used (one green), so the extra E's are gray
  assert.deepEqual(
    evaluateGuess('geese', 'eagle'),
    ['present', 'present', 'absent', 'absent', 'correct']
  );
});

test('evaluateGuess: duplicate letters in the guess never over-count', () => {
  // answer "crane" has one E, and it is already green at pos 4 → the E's at pos 0/1 are gray
  assert.deepEqual(
    evaluateGuess('eerie', 'crane'),
    ['absent', 'absent', 'present', 'absent', 'correct']
  );
  // answer "apple" has two P's: pos 2 is green, pos 0 takes the second P, pos 3 is gray
  assert.deepEqual(
    evaluateGuess('puppy', 'apple'),
    ['present', 'absent', 'correct', 'absent', 'absent']
  );
  // answer "crane" has one R, and it is green at pos 1 → the other R is gray
  assert.deepEqual(
    evaluateGuess('array', 'crane'),
    ['present', 'correct', 'absent', 'absent', 'absent']
  );
});

test('evaluateGuess: greens are assigned before yellows', () => {
  // answer "llama": guess "shall" → S gray? let's verify deterministic expectations
  const pattern = evaluateGuess('alley', 'llama');
  // a(pos0) present, l(pos1) correct, l(pos2) present? answer llama: l l a m a
  // pos0 a vs l no; pos1 l vs l correct; pos2 l vs a no; pos3 e vs m no; pos4 y vs a no
  // remaining answer letters: l, a, m, a ; guess non-green: a, l, e, y
  // pos0 a → present (a count 2→1); pos2 l → present (l 1→0); e absent; y absent
  assert.deepEqual(pattern, ['present', 'correct', 'present', 'absent', 'absent']);
  assert.equal(pattern.filter((s) => s === 'correct').length, 1);
});

test('patternEmoji renders the emoji grid row', () => {
  assert.equal(
    patternEmoji(['correct', 'present', 'absent', 'absent', 'correct']),
    '🟩🟨⬜⬜🟩'
  );
  assert.equal(patternEmoji(evaluateGuess('crane', 'crane')), '🟩🟩🟩🟩🟩');
});

test('keyboardState keeps the best status per letter', () => {
  const k = keyboardState(['apple', 'crane'], 'crane');
  assert.equal(k.a, 'correct', 'a upgrades from present to correct');
  assert.equal(k.e, 'correct');
  assert.equal(k.c, 'correct');
  assert.equal(k.r, 'correct');
  assert.equal(k.n, 'correct');
  assert.equal(k.p, 'absent');
  assert.equal(k.l, 'absent');

  const k2 = keyboardState(['apple', 'eerie'], 'there');
  assert.equal(k2.e, 'correct', 'e upgrades from present to correct');
  assert.equal(k2.r, 'present');
  assert.equal(k2.a, 'absent');
  assert.equal(k2.l, 'absent');
  assert.equal(k2.i, 'absent');

  const k3 = keyboardState(['eerie', 'there'], 'there');
  assert.equal(k3.e, 'correct');
  assert.equal(k3.r, 'correct', 'r upgrades from present to correct');
  assert.equal(k3.t, 'correct');
  assert.equal(k3.h, 'correct');
  assert.equal(k3.i, 'absent');
});

test('shareText formats daily and practice results', () => {
  const won = shareText({
    day: 1,
    guesses: ['slate', 'crane'],
    answer: 'crane',
    won: true,
    mode: 'daily',
    url: 'https://playmint-arcade.vercel.app/games/wordmint.html',
  });
  const lines = won.split('\n');
  assert.equal(lines[0], 'PlayMint WordMint Daily #1 2/6');
  assert.equal(lines[1], '⬜⬜🟩⬜🟩');
  assert.equal(lines[2], '🟩🟩🟩🟩🟩');
  assert.equal(lines[3], 'https://playmint-arcade.vercel.app/games/wordmint.html');

  const lost = shareText({ day: 12, guesses: ['slate'], answer: 'crane', won: false, mode: 'daily' });
  assert.ok(lost.startsWith('PlayMint WordMint Daily #12 X/6\n'));
  assert.ok(!lost.includes('https://'));

  const practice = shareText({ guesses: ['slate', 'crane'], answer: 'crane', won: true, mode: 'practice' });
  assert.ok(practice.startsWith('PlayMint WordMint Practice 2/6\n'));
  assert.equal(MAX_GUESSES, 6);
});

test('countdown helpers for the next UTC daily', () => {
  const beforeMidnight = new Date(Date.UTC(2026, 11, 22, 23, 59, 0));
  assert.equal(msUntilNextUtcMidnight(beforeMidnight), 60_000);
  const midnight = new Date(Date.UTC(2026, 11, 22, 0, 0, 0));
  assert.equal(msUntilNextUtcMidnight(midnight), 86_400_000);
  assert.equal(formatCountdown(3_661_000), '01:01:01');
  assert.equal(formatCountdown(0), '00:00:00');
  assert.equal(formatCountdown(-5), '00:00:00');
  assert.equal(formatCountdown(59_000), '00:00:59');
});
