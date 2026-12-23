// BlockMint — classic falling-block puzzle logic (pure functions, no DOM).
//
// Board: 10 columns × 20 rows. Pieces: the seven standard tetrominoes dealt
// from a 7-bag randomizer. Rotation follows the Super Rotation System (SRS)
// with the standard wall-kick tables. No trademarked names are used.

export const COLS = 10;
export const ROWS = 20;
export const PIECES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

export const LOCK_DELAY_MS = 500;
export const MAX_LOCK_RESETS = 15;
export const LINES_PER_LEVEL = 10;
export const SOFT_DROP_POINTS = 1;
export const HARD_DROP_POINTS = 2;
export const COMBO_POINTS = 50;
export const CLEAR_POINTS = { 1: 100, 2: 300, 3: 500, 4: 800 };
export const BACK_TO_BACK_MULTIPLIER = 1.5;

// SRS piece definitions: four rotation states per piece
// (0 = spawn, 1 = clockwise, 2 = 180°, 3 = counter-clockwise).
const SHAPE_SRC = {
  I: [
    ['....', 'IIII', '....', '....'],
    ['..I.', '..I.', '..I.', '..I.'],
    ['....', '....', 'IIII', '....'],
    ['.I..', '.I..', '.I..', '.I..'],
  ],
  O: [
    ['OO', 'OO'],
    ['OO', 'OO'],
    ['OO', 'OO'],
    ['OO', 'OO'],
  ],
  T: [
    ['.T.', 'TTT', '...'],
    ['.T.', '.TT', '.T.'],
    ['...', 'TTT', '.T.'],
    ['.T.', 'TT.', '.T.'],
  ],
  S: [
    ['.SS', 'SS.', '...'],
    ['.S.', '.SS', '..S'],
    ['...', '.SS', 'SS.'],
    ['S..', 'SS.', '.S.'],
  ],
  Z: [
    ['ZZ.', '.ZZ', '...'],
    ['..Z', '.ZZ', '.Z.'],
    ['...', 'ZZ.', '.ZZ'],
    ['.Z.', 'ZZ.', 'Z..'],
  ],
  J: [
    ['J..', 'JJJ', '...'],
    ['.JJ', '.J.', '.J.'],
    ['...', 'JJJ', '..J'],
    ['.J.', '.J.', 'JJ.'],
  ],
  L: [
    ['..L', 'LLL', '...'],
    ['.L.', '.L.', '.LL'],
    ['...', 'LLL', 'L..'],
    ['LL.', '.L.', '.L.'],
  ],
};

function cellsFromMatrix(matrix) {
  const cells = [];
  matrix.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch !== '.') cells.push([x, y]);
    });
  });
  return cells;
}

/** SHAPES[type][rot] → array of [dx, dy] cell offsets from the piece origin. */
export const SHAPES = Object.fromEntries(
  Object.entries(SHAPE_SRC).map(([type, states]) => [type, states.map(cellsFromMatrix)])
);

// SRS wall-kick offsets: [dx, dyUp] with +dyUp meaning "up" (row decreases).
const KICKS_JLSTZ = {
  '0>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '1>0': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '1>2': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '2>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '2>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '3>2': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '3>0': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '0>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
};

const KICKS_I = {
  '0>1': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '1>0': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '1>2': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  '2>1': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '2>3': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '3>2': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '3>0': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '0>3': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
};

export const KICKS = { JLSTZ: KICKS_JLSTZ, I: KICKS_I };

/* --------------------------------- board --------------------------------- */

/** Empty 20×10 board: null for empty cells, otherwise the piece letter. */
export function createBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

/** Cell offsets [col, row] of a piece in its current rotation and position. */
export function getCells(type, rot, x, y) {
  return SHAPES[type][rot].map(([cx, cy]) => [x + cx, y + cy]);
}

/** True if the piece would overlap a wall, the floor, or a locked cell. */
export function collides(board, type, rot, x, y) {
  for (const [cx, cy] of SHAPES[type][rot]) {
    const col = x + cx;
    const row = y + cy;
    if (col < 0 || col >= COLS || row >= ROWS) return true;
    if (row >= 0 && board[row][col] != null) return true;
  }
  return false;
}

/* --------------------------------- 7-bag --------------------------------- */

/** Fisher–Yates shuffled bag containing every piece type exactly once. */
export function createBag(rng = Math.random) {
  const bag = [...PIECES];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}

/**
 * Top up the upcoming-piece queue to at least `min` items.
 * Deals from `bag` until it is exhausted, then opens a fresh 7-bag.
 */
export function fillQueue(queue, bag, rng = Math.random, min = 5) {
  const q = [...queue];
  const b = [...bag];
  while (q.length < min) {
    if (b.length === 0) b.push(...createBag(rng));
    q.push(b.shift());
  }
  return { queue: q, bag: b };
}

/** Deal `count` consecutive pieces (used by tests and simulations). */
export function drawSequence(count, rng = Math.random) {
  let queue = [];
  let bag = [];
  const out = [];
  for (let i = 0; i < count; i++) {
    const filled = fillQueue(queue, bag, rng, 1);
    queue = filled.queue;
    bag = filled.bag;
    out.push(queue.shift());
  }
  return out;
}

/* --------------------------------- pieces -------------------------------- */

/** A fresh piece at its spawn position. */
export function makePiece(type) {
  if (type === 'I') return { type, rot: 0, x: 3, y: -1 };
  if (type === 'O') return { type, rot: 0, x: 4, y: 0 };
  return { type, rot: 0, x: 3, y: 0 };
}

/** Start a new game. The state is plain data and can be copied freely. */
export function createGame(rng = Math.random) {
  const filled = fillQueue([], [], rng, 6);
  const base = {
    board: createBoard(),
    queue: filled.queue,
    bag: filled.bag,
    active: null,
    hold: null,
    canHold: true,
    score: 0,
    lines: 0,
    level: 1,
    combo: 0,
    backToBack: false,
    status: 'playing', // 'playing' | 'gameover'
  };
  return spawnNext(base, rng);
}

/** Move the next queued piece onto the board (or end the game if blocked). */
export function spawnNext(state, rng = Math.random) {
  const filled = fillQueue(state.queue, state.bag, rng, 6);
  const queue = [...filled.queue];
  const type = queue.shift();
  const toppedUp = fillQueue(queue, filled.bag, rng, 5);
  const piece = makePiece(type);
  const next = { ...state, queue: toppedUp.queue, bag: toppedUp.bag, active: piece, canHold: true };
  if (collides(next.board, piece.type, piece.rot, piece.x, piece.y)) {
    return { ...next, active: null, status: 'gameover' };
  }
  return next;
}

/* --------------------------------- moves --------------------------------- */

/** Shift the active piece by (dx, dy). Returns the same state object if blocked. */
export function tryMove(state, dx, dy) {
  if (!state.active || state.status !== 'playing') return state;
  const a = state.active;
  if (collides(state.board, a.type, a.rot, a.x + dx, a.y + dy)) return state;
  return { ...state, active: { ...a, x: a.x + dx, y: a.y + dy } };
}

/**
 * Rotate the active piece. dir = 1 clockwise, dir = -1 counter-clockwise.
 * Tries the SRS wall-kick offsets in order; returns the same state if none fit.
 */
export function tryRotate(state, dir) {
  if (!state.active || state.status !== 'playing') return state;
  const a = state.active;
  if (a.type === 'O') return state;
  const from = a.rot;
  const to = (from + (dir > 0 ? 1 : 3)) % 4;
  const table = a.type === 'I' ? KICKS_I : KICKS_JLSTZ;
  const kicks = table[`${from}>${to}`] || [[0, 0]];
  for (const [dx, dyUp] of kicks) {
    const nx = a.x + dx;
    const ny = a.y - dyUp;
    if (!collides(state.board, a.type, to, nx, ny)) {
      return { ...state, active: { ...a, rot: to, x: nx, y: ny } };
    }
  }
  return state;
}

/** One gravity step down (no points). Same state if the piece is resting. */
export function stepDown(state) {
  if (!state.active || state.status !== 'playing') return state;
  const a = state.active;
  if (collides(state.board, a.type, a.rot, a.x, a.y + 1)) return state;
  return { ...state, active: { ...a, y: a.y + 1 } };
}

/** Player soft drop: one cell down for 1 point. Same state if blocked. */
export function softDrop(state) {
  const moved = stepDown(state);
  if (moved === state) return state;
  return { ...moved, score: state.score + SOFT_DROP_POINTS };
}

/** Row the active piece would land on if dropped straight down (ghost). */
export function ghostY(state) {
  if (!state.active) return null;
  const a = state.active;
  let y = a.y;
  while (!collides(state.board, a.type, a.rot, a.x, y + 1)) y += 1;
  return y;
}

/* ------------------------------ line clears ------------------------------ */

/** Remove every full row and add empty rows to the top. */
export function clearLines(board) {
  const remaining = [];
  const rows = [];
  for (let r = 0; r < board.length; r++) {
    if (board[r].every((cell) => cell != null)) rows.push(r);
    else remaining.push(board[r]);
  }
  const cleared = rows.length;
  if (cleared === 0) return { board, cleared: 0, rows: [] };
  const empty = Array.from({ length: cleared }, () => Array(COLS).fill(null));
  return { board: [...empty, ...remaining], cleared, rows };
}

/** Level grows by one every 10 cleared lines (level 1 until 10 lines). */
export function levelForLines(totalLines) {
  return Math.floor(Math.max(0, totalLines) / LINES_PER_LEVEL) + 1;
}

/** Gravity interval in milliseconds — faster with each level (floor 70 ms). */
export function gravityInterval(level) {
  const lv = Math.max(1, level || 1);
  return Math.max(70, Math.round(800 * Math.pow(0.82, lv - 1)));
}

/**
 * Pure line-clear scoring.
 *   Base: single 100, double 300, triple 500, QUAD 800 (× level).
 *   Back-to-back: chained QUADs get ×1.5.
 *   Combo: consecutive line-clearing drops add 50 × (combo − 1) × level.
 * `combo` is the streak length carried into this clear (0 = no active combo).
 * The returned `combo` is the streak after this clear (0 when nothing cleared).
 */
export function scoreClear({ lines = 0, level = 1, combo = 0, backToBack = false }) {
  if (lines <= 0) {
    return { points: 0, combo: 0, comboBonus: 0, backToBack: false, backToBackBonus: 0 };
  }
  const clamped = Math.min(4, lines);
  const base = CLEAR_POINTS[clamped] || 0;
  const basePoints = base * level;
  const isBackToBack = clamped === 4 && backToBack;
  const b2bBonus = isBackToBack ? Math.floor(basePoints * (BACK_TO_BACK_MULTIPLIER - 1)) : 0;
  const nextCombo = combo + 1;
  const comboBonus = nextCombo > 1 ? COMBO_POINTS * (nextCombo - 1) * level : 0;
  return {
    points: basePoints + b2bBonus + comboBonus,
    combo: nextCombo,
    comboBonus,
    backToBack: clamped === 4,
    backToBackBonus: b2bBonus,
  };
}

/* --------------------------------- locking -------------------------------- */

/**
 * Merge the active piece into the board, clear lines, update score/level/combo
 * and spawn the next piece. Returns { state, cleared, rows, points, combo,
 * comboBonus, backToBackBonus, levelUp, quad }.
 */
export function lockPiece(state, rng = Math.random) {
  if (!state.active || state.status !== 'playing') {
    return {
      state,
      cleared: 0,
      rows: [],
      points: 0,
      comboBonus: 0,
      backToBackBonus: 0,
      levelUp: false,
      quad: false,
    };
  }
  const a = state.active;
  const board = state.board.map((row) => [...row]);
  let topOut = false;
  for (const [cx, cy] of SHAPES[a.type][a.rot]) {
    const col = a.x + cx;
    const row = a.y + cy;
    if (row < 0) {
      topOut = true;
      continue;
    }
    board[row][col] = a.type;
  }

  const cleared = clearLines(board);
  const scored = scoreClear({
    lines: cleared.cleared,
    level: state.level,
    combo: state.combo,
    backToBack: state.backToBack,
  });
  const totalLines = state.lines + cleared.cleared;
  const level = levelForLines(totalLines);

  let next = {
    ...state,
    board: cleared.board,
    active: null,
    score: state.score + scored.points,
    lines: totalLines,
    level,
    combo: scored.combo,
    backToBack: scored.backToBack,
  };

  const result = {
    cleared: cleared.cleared,
    rows: cleared.rows,
    points: scored.points,
    comboBonus: scored.comboBonus,
    backToBackBonus: scored.backToBackBonus,
    levelUp: level > state.level,
    quad: cleared.cleared === 4,
  };

  if (topOut) {
    return { ...result, state: { ...next, status: 'gameover' } };
  }
  next = spawnNext(next, rng);
  return { ...result, state: next };
}

/** Hard drop: fall straight down (2 points per cell) and lock immediately. */
export function hardDrop(state, rng = Math.random) {
  if (!state.active || state.status !== 'playing') {
    return {
      state,
      distance: 0,
      cleared: 0,
      rows: [],
      points: 0,
      comboBonus: 0,
      backToBackBonus: 0,
      levelUp: false,
      quad: false,
    };
  }
  const a = state.active;
  let distance = 0;
  while (!collides(state.board, a.type, a.rot, a.x, a.y + distance + 1)) distance += 1;
  const dropped = {
    ...state,
    active: { ...a, y: a.y + distance },
    score: state.score + distance * HARD_DROP_POINTS,
  };
  const res = lockPiece(dropped, rng);
  return { ...res, distance };
}

/**
 * Swap the active piece with the hold slot (once per drop).
 * Returns the same state object if hold is not available.
 */
export function holdPiece(state, rng = Math.random) {
  if (!state.active || !state.canHold || state.status !== 'playing') return state;
  const currentType = state.active.type;
  if (state.hold == null) {
    const next = spawnNext({ ...state, hold: currentType, canHold: false }, rng);
    return { ...next, canHold: false };
  }
  const swapped = makePiece(state.hold);
  if (collides(state.board, swapped.type, swapped.rot, swapped.x, swapped.y)) {
    return { ...state, hold: currentType, active: null, status: 'gameover', canHold: false };
  }
  return { ...state, active: swapped, hold: currentType, canHold: false };
}
