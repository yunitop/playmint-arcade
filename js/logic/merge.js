// Merge Pulse — mini 2048 game logic (pure functions, no DOM).
export const SIZE = 4;
export const WIN_VALUE = 2048;

export const DIRECTIONS = {
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 },
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 },
};

export function emptyBoard(n = SIZE) {
  return Array.from({ length: n }, () => Array(n).fill(null));
}

export function cloneBoard(board) {
  return board.map((row) =>
    row.map((tile) => (tile ? { id: tile.id, val: tile.val } : null))
  );
}

/** Numeric view of a board (for tests / debugging): 0 means empty. */
export function toNumbers(board) {
  return board.map((row) => row.map((tile) => (tile ? tile.val : 0)));
}

/** Build a tile board from numbers; ids are assigned row-major from 1. */
export function fromNumbers(numbers, startId = 1) {
  let id = startId;
  return numbers.map((row) =>
    row.map((val) => (val ? { id: id++, val } : null))
  );
}

export function maxTile(board) {
  let max = 0;
  for (const row of board) for (const tile of row) if (tile && tile.val > max) max = tile.val;
  return max;
}

/** Any empty cell, or any two orthogonally adjacent equal tiles. */
export function canMove(board) {
  const n = board.length;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const tile = board[r][c];
      if (!tile) return true;
      if (c + 1 < n) {
        const right = board[r][c + 1];
        if (right && right.val === tile.val) return true;
      }
      if (r + 1 < n) {
        const down = board[r + 1][c];
        if (down && down.val === tile.val) return true;
      }
    }
  }
  return false;
}

export function hasWon(board) {
  return maxTile(board) >= WIN_VALUE;
}

/**
 * Slide every tile in `dir` and merge equal neighbours once each.
 * Returns { board, moved, gained, nextId, slides, merges }.
 * `slides` describe every original tile that changed cell (for animation);
 * `merges` describe the new tiles created by combining two source tiles.
 */
export function move(board, dir, nextId = 1) {
  const delta = DIRECTIONS[dir];
  if (!delta) throw new Error(`Invalid direction: ${dir}`);
  const n = board.length;
  const out = emptyBoard(n);
  const slides = [];
  const merges = [];
  let moved = false;
  let gained = 0;
  let idCounter = nextId;

  const lines = [];
  const forward = [...Array(n).keys()];
  const backward = [...Array(n).keys()].reverse();
  if (dir === 'left' || dir === 'right') {
    const cols = dir === 'left' ? forward : backward;
    for (let r = 0; r < n; r++) lines.push(cols.map((c) => ({ r, c })));
  } else {
    const rows = dir === 'up' ? forward : backward;
    for (let c = 0; c < n; c++) lines.push(rows.map((r) => ({ r, c })));
  }

  for (const line of lines) {
    const items = [];
    for (const cell of line) {
      const tile = board[cell.r][cell.c];
      if (tile) items.push({ r: cell.r, c: cell.c, tile });
    }
    let target = 0;
    let i = 0;
    while (i < items.length) {
      const first = items[i];
      const second = items[i + 1];
      const dest = line[target];
      if (second && second.tile.val === first.tile.val) {
        const val = first.tile.val * 2;
        const newTile = { id: idCounter++, val, mergedFrom: [first.tile.id, second.tile.id] };
        out[dest.r][dest.c] = newTile;
        slides.push({ id: first.tile.id, val: first.tile.val, fromR: first.r, fromC: first.c, toR: dest.r, toC: dest.c, merged: true, mergeId: newTile.id });
        slides.push({ id: second.tile.id, val: second.tile.val, fromR: second.r, fromC: second.c, toR: dest.r, toC: dest.c, merged: true, mergeId: newTile.id });
        merges.push({ id: newTile.id, val, r: dest.r, c: dest.c, fromIds: newTile.mergedFrom });
        gained += val;
        moved = true;
        target += 1;
        i += 2;
      } else {
        out[dest.r][dest.c] = first.tile;
        if (first.r !== dest.r || first.c !== dest.c) {
          slides.push({ id: first.tile.id, val: first.tile.val, fromR: first.r, fromC: first.c, toR: dest.r, toC: dest.c, merged: false });
          moved = true;
        }
        target += 1;
        i += 1;
      }
    }
  }

  return { board: moved ? out : board, moved, gained, nextId: idCounter, slides, merges };
}

/** Add one random tile (90% 2, 10% 4) to an empty cell. */
export function addRandomTile(board, nextId, rng = Math.random) {
  const empty = [];
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board.length; c++) {
      if (!board[r][c]) empty.push({ r, c });
    }
  }
  if (empty.length === 0) return { board, tile: null, nextId };
  const pick = empty[Math.min(empty.length - 1, Math.floor(rng() * empty.length))];
  const val = rng() < 0.9 ? 2 : 4;
  const tile = { id: nextId, val };
  const next = cloneBoard(board);
  next[pick.r][pick.c] = tile;
  return { board: next, tile: { ...tile, r: pick.r, c: pick.c }, nextId: nextId + 1 };
}

/** Fresh game: empty board with two starting tiles. */
export function newGame(rng = Math.random) {
  let board = emptyBoard();
  let nextId = 1;
  let res = addRandomTile(board, nextId, rng);
  board = res.board;
  nextId = res.nextId;
  res = addRandomTile(board, nextId, rng);
  board = res.board;
  nextId = res.nextId;
  return { board, nextId, score: 0 };
}
