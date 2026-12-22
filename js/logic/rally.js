// Rally 60 — 60-second arcade tennis physics & scoring (pure functions, no DOM).

export const RALLY_DURATION = 60; // seconds

export const FIELD = {
  w: 400,
  h: 560,
  ballR: 8,
  racketW: 96,
  racketH: 14,
  racketY: 518,
  minSpeed: 270,
  maxSpeed: 940,
  speedUp: 1.045,
  smashThreshold: 360, // px/s racket speed needed for a smash
  smashBoost: 1.28,
  maxComboMultiplier: 15,
};

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/** Serve: ball starts above the middle and falls toward the player. */
export function createBall(field = FIELD, rng = Math.random, speed = field.minSpeed) {
  const angle = (rng() * 2 - 1) * 0.55; // radians from straight down
  return {
    x: field.w / 2,
    y: field.h * 0.34,
    vx: Math.sin(angle) * speed,
    vy: Math.cos(angle) * speed,
    r: field.ballR,
    speed,
  };
}

/**
 * Advance the ball by dt seconds. Bounces off the left, right and top walls.
 * Returns a new ball plus wall-hit events and whether it fell past the bottom.
 */
export function stepBall(ball, dt, field = FIELD) {
  let { x, y, vx, vy } = ball;
  const r = ball.r ?? field.ballR;
  const events = [];

  x += vx * dt;
  if (x - r < 0) {
    x = r + (r - x);
    vx = Math.abs(vx);
    events.push('wall');
  } else if (x + r > field.w) {
    x = field.w - r - (x + r - field.w);
    vx = -Math.abs(vx);
    events.push('wall');
  }

  y += vy * dt;
  if (y - r < 0) {
    y = r + (r - y);
    vy = Math.abs(vy);
    events.push('wall');
  }

  const missed = y - r > field.h;
  return { ...ball, x, y, vx, vy, r, events, missed };
}

/**
 * Try to return the ball with the racket.
 * A fast-moving racket turns a normal return into a SMASH (bonus points + speed).
 * Returns { hit: false } or the new ball / combo / points.
 */
export function tryRacketHit(ball, racket, racketVx, combo, field = FIELD) {
  const r = ball.r ?? field.ballR;
  if (ball.vy <= 0) return { hit: false };

  const halfW = racket.w / 2;
  const top = racket.y - racket.h / 2;
  const bottom = racket.y + racket.h / 2 + 10;
  const withinX = Math.abs(ball.x - racket.x) <= halfW + r;
  const withinY = ball.y + r >= top && ball.y - r <= bottom;
  if (!withinX || !withinY) return { hit: false };

  const offset = clamp((ball.x - racket.x) / halfW, -1, 1);
  const angle = offset * (Math.PI / 3); // up to ±60° from vertical
  const currentSpeed = Math.hypot(ball.vx, ball.vy) || field.minSpeed;
  let speed = Math.min(field.maxSpeed, currentSpeed * field.speedUp + 8);
  const smash = Math.abs(racketVx) >= field.smashThreshold;
  if (smash) speed = Math.min(field.maxSpeed, speed * field.smashBoost);

  let vx = Math.sin(angle) * speed;
  let vy = -Math.cos(angle) * speed;
  if (vy > -40) vy = -40; // always send it upward

  const newCombo = combo + 1;
  const multiplier = comboMultiplier(newCombo);
  const points = 10 * multiplier + (smash ? 15 : 0);

  return {
    hit: true,
    ball: {
      ...ball,
      x: ball.x,
      y: top - r,
      vx,
      vy,
      r,
      speed,
    },
    smash,
    combo: newCombo,
    multiplier,
    points,
    speed,
    angle,
  };
}

/** Combo multiplier grows with the rally, capped so scores stay readable. */
export function comboMultiplier(combo, field = FIELD) {
  if (combo <= 0) return 0;
  return Math.min(combo, field.maxComboMultiplier);
}

/** Move the racket toward targetX (pointer) or by velocity (keyboard). */
export function moveRacket(racket, targetX, field = FIELD) {
  const half = racket.w / 2;
  const lo = half + 4;
  const hi = field.w - half - 4;
  return clamp(targetX, lo, hi);
}

/** Tick down the 60-second clock. */
export function tickTimer(timeLeft, dt) {
  return Math.max(0, timeLeft - dt);
}

/** Is the ball low enough that the player should be ready? */
export function ballApproaching(ball, field = FIELD) {
  return ball.vy > 0 && ball.y > field.h * 0.55;
}
