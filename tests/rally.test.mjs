import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RALLY_DURATION, FIELD, clamp, createBall, stepBall, tryRacketHit,
  comboMultiplier, moveRacket, tickTimer, ballApproaching,
} from '../js/logic/rally.js';

function seeded(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function racketAt(x) {
  return { x, y: FIELD.racketY, w: FIELD.racketW, h: FIELD.racketH };
}

test('field constants and clamp', () => {
  assert.equal(RALLY_DURATION, 60);
  assert.ok(FIELD.w > 0 && FIELD.h > FIELD.racketY);
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(50, 0, 10), 10);
});

test('createBall serves toward the player with a valid speed', () => {
  for (const seed of [0, 0.25, 0.5, 0.75, 0.99]) {
    const ball = createBall(FIELD, seeded(seed * 1000 + 1));
    assert.ok(ball.x > 0 && ball.x < FIELD.w);
    assert.ok(ball.y > 0 && ball.y < FIELD.racketY);
    assert.ok(ball.vy > 0, 'serve falls toward the racket');
    const speed = Math.hypot(ball.vx, ball.vy);
    assert.ok(Math.abs(speed - FIELD.minSpeed) < 1e-6, `speed ${speed}`);
    assert.equal(ball.r, FIELD.ballR);
  }
});

test('stepBall bounces off left, right and top walls', () => {
  const left = stepBall({ x: 4, y: 200, vx: -300, vy: 100, r: 8 }, 0.02);
  assert.equal(left.vx, 300);
  assert.ok(left.x >= 8);
  assert.deepEqual(left.events, ['wall']);
  assert.equal(left.missed, false);

  const right = stepBall({ x: FIELD.w - 4, y: 200, vx: 300, vy: 100, r: 8 }, 0.02);
  assert.equal(right.vx, -300);
  assert.ok(right.x <= FIELD.w - 8);

  const top = stepBall({ x: 200, y: 3, vx: 100, vy: -400, r: 8 }, 0.02);
  assert.equal(top.vy, 400);
  assert.ok(top.y >= 8);

  const wall2 = stepBall({ x: 3, y: 2, vx: -300, vy: -300, r: 8 }, 0.02);
  assert.equal(wall2.events.length, 2, 'corner hits both walls');
});

test('stepBall flags a miss only when the ball passes the bottom', () => {
  const low = stepBall({ x: 200, y: FIELD.h - 4, vx: 0, vy: 300, r: 8 }, 0.05);
  assert.equal(low.missed, true);
  const high = stepBall({ x: 200, y: 100, vx: 0, vy: 300, r: 8 }, 0.05);
  assert.equal(high.missed, false);
});

test('ball stays inside the side walls over a long simulation', () => {
  let ball = createBall(FIELD, seeded(3));
  for (let i = 0; i < 2000; i++) {
    const next = stepBall(ball, 1 / 120, FIELD);
    if (next.missed) break;
    assert.ok(next.x - next.r >= -0.001 && next.x + next.r <= FIELD.w + 0.001, 'x out of bounds');
    assert.ok(next.y - next.r >= -0.001, 'y out of bounds');
    ball = next;
  }
});

test('tryRacketHit ignores balls that are not arriving at the racket', () => {
  const racket = racketAt(200);
  // moving upward
  assert.equal(tryRacketHit({ x: 200, y: FIELD.racketY - 4, vx: 0, vy: -300, r: 8 }, racket, 0, 0).hit, false);
  // too far left
  assert.equal(tryRacketHit({ x: 50, y: FIELD.racketY - 4, vx: 0, vy: 300, r: 8 }, racket, 0, 0).hit, false);
  // still high above the racket
  assert.equal(tryRacketHit({ x: 200, y: 100, vx: 0, vy: 300, r: 8 }, racket, 0, 0).hit, false);
});

test('tryRacketHit returns the ball upward and boosts the combo', () => {
  const racket = racketAt(200);
  const ball = { x: 200, y: FIELD.racketY - 6, vx: 0, vy: 300, r: 8 };
  const res = tryRacketHit(ball, racket, 0, 0);
  assert.equal(res.hit, true);
  assert.equal(res.smash, false);
  assert.equal(res.combo, 1);
  assert.equal(res.points, 10);
  assert.ok(res.ball.vy < 0, 'ball is sent back upward');
  assert.ok(Math.abs(res.ball.vx) < 1e-6, 'center hit goes straight back');
  assert.ok(res.ball.speed > 300, 'ball speeds up after a hit');
  assert.equal(res.ball.y, FIELD.racketY - FIELD.racketH / 2 - 8);

  const second = tryRacketHit(ball, racket, 0, 4);
  assert.equal(second.combo, 5);
  assert.equal(second.points, 50);
});

test('racket edge controls the return angle', () => {
  const racket = racketAt(200);
  const ball = { x: 200, y: FIELD.racketY - 6, vx: 0, vy: 300, r: 8 };
  const left = tryRacketHit({ ...ball, x: 200 - 44 }, racket, 0, 0);
  assert.equal(left.hit, true);
  assert.ok(left.ball.vx < 0, 'left edge sends the ball left');
  const right = tryRacketHit({ ...ball, x: 200 + 44 }, racket, 0, 0);
  assert.ok(right.ball.vx > 0, 'right edge sends the ball right');
  assert.ok(Math.abs(left.ball.vx) < Math.abs(right.ball.vx) + 1e-6);
});

test('a fast-moving racket produces a SMASH with bonus points and speed', () => {
  const racket = racketAt(200);
  const ball = { x: 200, y: FIELD.racketY - 6, vx: 0, vy: 300, r: 8 };
  const normal = tryRacketHit(ball, racket, 100, 2);
  const smash = tryRacketHit(ball, racket, FIELD.smashThreshold, 2);
  assert.equal(smash.smash, true);
  assert.equal(normal.smash, false);
  assert.equal(smash.combo, 3);
  assert.equal(smash.points, 10 * 3 + 15);
  assert.ok(smash.speed > normal.speed, 'smash adds speed');
  assert.equal(tryRacketHit(ball, racket, -FIELD.smashThreshold, 2).smash, true, 'either direction counts');
});

test('ball speed never exceeds the cap, and combo multiplier caps at 15', () => {
  const racket = racketAt(200);
  const ball = { x: 200, y: FIELD.racketY - 6, vx: 0, vy: FIELD.maxSpeed, r: 8 };
  const res = tryRacketHit(ball, racket, 999, 14);
  assert.ok(res.speed <= FIELD.maxSpeed + 1e-6);
  assert.ok(Math.hypot(res.ball.vx, res.ball.vy) <= FIELD.maxSpeed + 1e-6);
  assert.equal(res.multiplier, 15);
  assert.equal(res.points, 10 * 15 + 15);
  assert.equal(comboMultiplier(0), 0);
  assert.equal(comboMultiplier(1), 1);
  assert.equal(comboMultiplier(14), 14);
  assert.equal(comboMultiplier(15), 15);
  assert.equal(comboMultiplier(99), 15);
});

test('moveRacket keeps the racket inside the field', () => {
  const r = { w: FIELD.racketW, y: FIELD.racketY };
  assert.equal(moveRacket(r, -500, FIELD), FIELD.racketW / 2 + 4);
  assert.equal(moveRacket(r, 9999, FIELD), FIELD.w - FIELD.racketW / 2 - 4);
  assert.equal(moveRacket(r, 200, FIELD), 200);
});

test('timer ticks down to zero and never negative', () => {
  assert.equal(tickTimer(60, 1 / 60), 60 - 1 / 60);
  assert.equal(tickTimer(0.01, 0.02), 0);
  assert.equal(tickTimer(0, 0.5), 0);
});

test('ballApproaching detects a ball descending into the lower court', () => {
  const highBall = { x: 200, y: FIELD.h * 0.3, vx: 0, vy: 200, r: 8 };
  const rising = { x: 200, y: FIELD.h * 0.8, vx: 0, vy: -200, r: 8 };
  const descending = { x: 200, y: FIELD.h * 0.8, vx: 0, vy: 200, r: 8 };
  assert.equal(ballApproaching(highBall), false);
  assert.equal(ballApproaching(rising), false);
  assert.equal(ballApproaching(descending), true);
});
