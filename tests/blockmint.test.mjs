import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLS, ROWS, PIECES, SHAPES, KICKS, LOCK_DELAY_MS, MAX_LOCK_RESETS,
  CLEAR_POINTS, LINES_PER_LEVEL, gravityInterval, levelForLines,
  createBoard, createBag, fillQueue, drawSequence, makePiece, createGame, spawnNext,
  getCells, collides, tryMove, tryRotate, stepDown, softDrop, ghostY, hardDrop,
  clearLines, scoreClear, lockPiece, holdPiece,
} from '../js/logic/blockmint.js';

function seeded(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Build a board from ten-character row specs ('.' = empty). */
function boardWith(rowsSpec) {
  const board = createBoard();
  for (const [r, spec] of Object.entries(rowsSpec)) {
    const row = Number(r);
    [...spec].forEach((ch, c) => {
      board[row][c] = ch === '.' ? null : ch;
    });
  }
  return board;
}

function withBoard(state, board, active = null) {
  const next = { ...state, board };
  if (active) next.active = active;
  return next;
}

test('board constants: 10×20 and seven standard pieces', () => {
  assert.equal(COLS, 10);
  assert.equal(ROWS, 20);
  assert.deepEqual([...PIECES].sort(), ['I', 'J', 'L', 'O', 'S', 'T', 'Z']);
  assert.equal(new Set(PIECES).size, 7);
  assert.equal(LOCK_DELAY_MS, 500);
  assert.equal(MAX_LOCK_RESETS, 15);
  assert.equal(LINES_PER_LEVEL, 10);
  assert.deepEqual(CLEAR_POINTS, { 1: 100, 2: 300, 3: 500, 4: 800 });
});

test('every piece has four rotation states of exactly four cells', () => {
  for (const type of PIECES) {
    assert.equal(SHAPES[type].length, 4, `${type} needs 4 rotation states`);
    for (let rot = 0; rot < 4; rot++) {
      assert.equal(SHAPES[type][rot].length, 4, `${type}[${rot}] has 4 cells`);
    }
  }
  // O rotates in place
  for (let rot = 1; rot < 4; rot++) {
    assert.deepEqual(SHAPES.O[rot], SHAPES.O[0]);
  }
  // I spawns as a horizontal bar
  assert.deepEqual(getCells('I', 0, 0, 0), [[0, 1], [1, 1], [2, 1], [3, 1]]);
  assert.equal(KICKS.I['0>1'].length, 5);
  assert.equal(KICKS.JLSTZ['0>1'].length, 5);
});

test('SRS rotation states are genuine 90° turns of the spawn shape', () => {
  const rotate = (cells) => cells.map(([x, y]) => [3 - y, x]); // CW in a 4×4 box
  for (const type of PIECES) {
    if (type === 'O') continue;
    const size = type === 'I' ? 4 : 3;
    const cw = (cells) => cells.map(([x, y]) => [size - 1 - y, x]).sort();
    let cells = [...SHAPES[type][0]];
    for (let rot = 1; rot < 4; rot++) {
      cells = cw(cells);
      assert.deepEqual(
        [...SHAPES[type][rot]].sort(),
        cells.sort(),
        `${type} state ${rot} should be a clockwise turn of state ${rot - 1}`
      );
    }
    assert.ok(rotate);
  }
});

test('7-bag: every bag is a permutation of the seven pieces', () => {
  const rng = seeded(11);
  const bags = [createBag(rng), createBag(rng), createBag(rng)];
  for (const bag of bags) {
    assert.deepEqual([...bag].sort(), [...PIECES].sort());
  }
  // deterministic with the same seed
  assert.deepEqual(createBag(seeded(5)), createBag(seeded(5)));
  assert.notDeepEqual(createBag(seeded(5)), createBag(seeded(6)));
});

test('7-bag: a dealt sequence of 70 pieces repeats the bag in order', () => {
  const seq = drawSequence(70, seeded(23));
  assert.equal(seq.length, 70);
  for (let i = 0; i < 70; i += 7) {
    const chunk = seq.slice(i, i + 7);
    assert.deepEqual([...chunk].sort(), [...PIECES].sort(), `chunk ${i / 7} is one full bag`);
  }
  // queue topping-up keeps the same order as a straight draw
  let q = [];
  let bag = [];
  let n = 0;
  for (let i = 0; i < 20; i++) {
    const f = fillQueue(q, bag, seeded(23), 5);
    q = f.queue;
    bag = f.bag;
    assert.ok(q.length >= 5);
    if (i === 0) assert.equal(q[0], seq[0]);
    n++;
  }
  assert.equal(n, 20);
});

test('createGame starts a clean 10×20 game with an active piece and 5 upcoming pieces', () => {
  const state = createGame(seeded(3));
  assert.equal(state.board.length, ROWS);
  assert.ok(state.board.every((row) => row.length === COLS && row.every((c) => c == null)));
  assert.equal(state.status, 'playing');
  assert.equal(state.score, 0);
  assert.equal(state.lines, 0);
  assert.equal(state.level, 1);
  assert.equal(state.combo, 0);
  assert.equal(state.backToBack, false);
  assert.equal(state.hold, null);
  assert.equal(state.canHold, true);
  assert.ok(state.active);
  assert.ok(PIECES.includes(state.active.type));
  assert.equal(state.queue.length, 5);
  assert.equal(collides(state.board, state.active.type, state.active.rot, state.active.x, state.active.y), false);
});

test('spawn positions: I at row 0 cols 3-6, O in the middle, T centered', () => {
  const ib = createBoard();
  assert.deepEqual(getCells('I', 0, makePiece('I').x, makePiece('I').y), [[3, 0], [4, 0], [5, 0], [6, 0]]);
  assert.deepEqual(getCells('O', 0, makePiece('O').x, makePiece('O').y).sort(), [[4, 0], [4, 1], [5, 0], [5, 1]]);
  assert.deepEqual(getCells('T', 0, makePiece('T').x, makePiece('T').y).sort(), [[3, 1], [4, 0], [4, 1], [5, 1]]);
  assert.equal(collides(ib, 'I', 0, 3, -1), false);
});

test('movement: left/right/soft drop, walls, floor and ghost piece', () => {
  const base = withBoard(createGame(seeded(2)), createBoard(), { type: 'T', rot: 0, x: 3, y: 5 });
  const left = tryMove(base, -1, 0);
  assert.equal(left.active.x, 2);
  assert.equal(base.active.x, 3, 'input state is not mutated');
  const right = tryMove(base, 1, 0);
  assert.equal(right.active.x, 4);
  assert.equal(tryMove(base, 0, 1).active.y, 6);
  assert.equal(tryMove(base, 0, 1).score, base.score);

  // wall: T flush against the left edge cannot move further left
  const wall = withBoard(base, createBoard(), { type: 'T', rot: 0, x: 0, y: 5 });
  assert.equal(tryMove(wall, -1, 0), wall);
  const rightWall = withBoard(base, createBoard(), { type: 'T', rot: 0, x: 7, y: 5 });
  assert.equal(tryMove(rightWall, 1, 0), rightWall);

  // soft drop scores 1 point per cell; blocked soft drop is a no-op
  const dropped = softDrop(base);
  assert.equal(dropped.active.y, 6);
  assert.equal(dropped.score, 1);
  const floor = withBoard(base, createBoard(), { type: 'T', rot: 0, x: 3, y: 18 });
  assert.equal(stepDown(floor), floor);
  assert.equal(softDrop(floor), floor);
  assert.equal(ghostY(floor), 18);
  assert.equal(ghostY(base), 18);
  assert.equal(ghostY(withBoard(base, createBoard(), { type: 'I', rot: 0, x: 3, y: -1 })), 18);
});

test('hard drop falls to the floor, scores 2 points per cell and locks', () => {
  const state = withBoard(createGame(seeded(4)), createBoard(), { type: 'O', rot: 0, x: 4, y: 0 });
  const res = hardDrop(state, seeded(4));
  assert.equal(res.distance, 18);
  assert.equal(res.state.active.type === 'O', false, 'a new piece spawned');
  assert.equal(res.state.board[19][4], 'O');
  assert.equal(res.state.board[19][5], 'O');
  assert.equal(res.state.board[18][4], 'O');
  assert.equal(res.state.board[18][5], 'O');
  assert.equal(res.state.score, 18 * 2);
  assert.equal(res.cleared, 0);
});

test('SRS wall kicks: T kicked right off the left wall', () => {
  const state = withBoard(createGame(seeded(5)), createBoard(), { type: 'T', rot: 1, x: -1, y: 5 });
  assert.equal(collides(state.board, 'T', 1, -1, 5), false);
  const rotated = tryRotate(state, 1); // 1 (R) → 2
  assert.equal(rotated.active.rot, 2);
  assert.equal(rotated.active.x, 0, 'kicked +1 column');
  assert.equal(rotated.active.y, 5);
  assert.equal(collides(rotated.board, 'T', 2, 0, 5), false);
});

test('SRS wall kicks: T floor kick lifts the piece', () => {
  const state = withBoard(createGame(seeded(6)), createBoard(), { type: 'T', rot: 0, x: 3, y: 18 });
  const rotated = tryRotate(state, 1); // 0 → 1
  assert.equal(rotated.active.rot, 1);
  assert.equal(rotated.active.x, 2, 'kicked left');
  assert.equal(rotated.active.y, 17, 'kicked up');
  assert.equal(collides(rotated.board, 'T', 1, 2, 17), false);
});

test('SRS wall kicks: I piece kicked two columns off the left wall', () => {
  const state = withBoard(createGame(seeded(7)), createBoard(), { type: 'I', rot: 1, x: -2, y: 2 });
  assert.equal(collides(state.board, 'I', 1, -2, 2), false);
  const rotated = tryRotate(state, 1); // 1 → 2
  assert.equal(rotated.active.rot, 2);
  assert.equal(rotated.active.x, 0, 'kicked +2 columns');
  assert.equal(rotated.active.y, 2);
  assert.equal(collides(rotated.board, 'I', 2, 0, 2), false);
});

test('rotation is refused when every kick collides (one-wide well)', () => {
  const board = createBoard();
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (c !== 4) board[r][c] = 'X';
    }
  }
  const state = withBoard(createGame(seeded(8)), board, { type: 'I', rot: 1, x: 2, y: 0 });
  assert.equal(collides(state.board, 'I', 1, 2, 0), false);
  assert.equal(tryRotate(state, 1), state, 'no clockwise kick fits');
  assert.equal(tryRotate(state, -1), state, 'no counter-clockwise kick fits');
});

test('counter-clockwise rotation and O no-op', () => {
  const base = withBoard(createGame(seeded(9)), createBoard(), { type: 'T', rot: 0, x: 3, y: 5 });
  const ccw = tryRotate(base, -1);
  assert.equal(ccw.active.rot, 3);
  assert.equal(tryRotate(ccw, 1).active.rot, 0);
  const oPiece = withBoard(base, createBoard(), { type: 'O', rot: 0, x: 4, y: 5 });
  assert.equal(tryRotate(oPiece, 1), oPiece);
  assert.equal(tryRotate(oPiece, -1), oPiece);
});

test('clearLines: single, triple and non-adjacent full rows collapse the stack', () => {
  const board = createBoard();
  for (let c = 0; c < COLS; c++) board[19][c] = 'X';
  board[18][0] = 'T';
  board[15][3] = 'L';
  let res = clearLines(board);
  assert.equal(res.cleared, 1);
  assert.deepEqual(res.rows, [19]);
  assert.equal(res.board.length, ROWS);
  assert.ok(res.board[0].every((c) => c == null));
  assert.equal(res.board[19][0], 'T', 'rows above shift down one');
  assert.equal(res.board[16][3], 'L', 'rows above shift down one');
  assert.equal(res.board[18][0], null);
  assert.equal(board[19][1], 'X', 'input board is untouched');

  const triple = createBoard();
  for (const r of [10, 17, 19]) for (let c = 0; c < COLS; c++) triple[r][c] = 'X';
  triple[18][4] = 'S';
  res = clearLines(triple);
  assert.equal(res.cleared, 3);
  assert.deepEqual(res.rows, [10, 17, 19]);
  assert.equal(res.board.length, ROWS);
  assert.equal(res.board[19][4], 'S', 'row 18 moved down over one cleared row below it');
  assert.ok(res.board.slice(0, 3).every((row) => row.every((c) => c == null)));

  const none = clearLines(createBoard());
  assert.equal(none.cleared, 0);
  assert.deepEqual(none.rows, []);
});

test('lockPiece clears a completed row, awards 100 points and spawns the next piece', () => {
  const rng = seeded(12);
  const start = createGame(rng);
  const board = boardWith({ 19: 'XXX....XXX' });
  const state = withBoard(start, board, { type: 'I', rot: 0, x: 3, y: 18 });
  const res = lockPiece(state, rng);
  assert.equal(res.cleared, 1);
  assert.deepEqual(res.rows, [19]);
  assert.equal(res.points, 100);
  assert.equal(res.state.score, 100);
  assert.equal(res.state.lines, 1);
  assert.equal(res.state.level, 1);
  assert.equal(res.state.combo, 1);
  assert.equal(res.state.backToBack, false);
  assert.ok(res.state.board[19].every((c) => c == null));
  assert.equal(res.state.status, 'playing');
  assert.ok(res.state.active, 'next piece spawned');
  assert.equal(res.state.queue.length, 5);
  assert.equal(res.state.canHold, true);
});

test('scoring: single / double / triple / QUAD scale with level', () => {
  assert.equal(scoreClear({ lines: 1, level: 1 }).points, 100);
  assert.equal(scoreClear({ lines: 2, level: 1 }).points, 300);
  assert.equal(scoreClear({ lines: 3, level: 1 }).points, 500);
  assert.equal(scoreClear({ lines: 4, level: 1 }).points, 800);
  assert.equal(scoreClear({ lines: 1, level: 3 }).points, 300);
  assert.equal(scoreClear({ lines: 4, level: 2 }).points, 1600);
  const none = scoreClear({ lines: 0, level: 4, combo: 5, backToBack: true });
  assert.equal(none.points, 0);
  assert.equal(none.combo, 0, 'a drop without a clear resets the combo');
  assert.equal(none.backToBack, false);
});

test('scoring: combo bonus grows on consecutive line clears', () => {
  const first = scoreClear({ lines: 1, level: 1, combo: 0 });
  assert.equal(first.points, 100);
  assert.equal(first.combo, 1);
  assert.equal(first.comboBonus, 0);
  const second = scoreClear({ lines: 1, level: 1, combo: 1 });
  assert.equal(second.points, 150);
  assert.equal(second.combo, 2);
  assert.equal(second.comboBonus, 50);
  const third = scoreClear({ lines: 2, level: 2, combo: 2 });
  assert.equal(third.points, 300 * 2 + 50 * 2 * 2);
  assert.equal(third.combo, 3);
  assert.equal(third.comboBonus, 200);
});

test('scoring: back-to-back QUAD gets ×1.5 and resets after a lesser clear', () => {
  const quad1 = scoreClear({ lines: 4, level: 1, combo: 0 });
  assert.equal(quad1.points, 800);
  assert.equal(quad1.backToBack, true);
  const quad2 = scoreClear({ lines: 4, level: 1, combo: 1, backToBack: true });
  assert.equal(quad2.backToBackBonus, 400);
  assert.equal(quad2.points, 1200 + 50);
  assert.equal(quad2.backToBack, true);
  const single = scoreClear({ lines: 1, level: 1, combo: 2, backToBack: true });
  assert.equal(single.points, 100 + 100);
  assert.equal(single.backToBack, false);
});

test('integration: two QUADs in a row, then a combo reset', () => {
  const rng = seeded(14);
  const quadRow = 'XX.XXXXXXX';
  let state = withBoard(
    createGame(rng),
    boardWith({ 16: quadRow, 17: quadRow, 18: quadRow, 19: quadRow }),
    { type: 'I', rot: 1, x: 0, y: 16 }
  );
  let res = hardDrop(state, rng);
  assert.equal(res.cleared, 4);
  assert.equal(res.quad, true);
  assert.equal(res.points, 800);
  state = res.state;
  assert.equal(state.score, 800);
  assert.equal(state.lines, 4);
  assert.equal(state.combo, 1);
  assert.equal(state.backToBack, true);

  state = withBoard(state, boardWith({ 16: quadRow, 17: quadRow, 18: quadRow, 19: quadRow }), { type: 'I', rot: 1, x: 0, y: 16 });
  res = hardDrop(state, rng);
  assert.equal(res.cleared, 4);
  assert.equal(res.backToBackBonus, 400);
  assert.equal(res.points, 1200 + 50);
  state = res.state;
  assert.equal(state.lines, 8);
  assert.equal(state.combo, 2);
  assert.equal(state.score, 800 + 1250);

  // next drop clears nothing → combo and back-to-back reset
  state = withBoard(state, createBoard(), { type: 'O', rot: 0, x: 4, y: 0 });
  res = hardDrop(state, rng);
  assert.equal(res.cleared, 0);
  assert.equal(res.state.combo, 0);
  assert.equal(res.state.backToBack, false);
  assert.equal(res.state.score, 800 + 1250 + 36);
});

test('level rises every 10 lines and gravity speeds up with a floor', () => {
  assert.equal(levelForLines(0), 1);
  assert.equal(levelForLines(9), 1);
  assert.equal(levelForLines(10), 2);
  assert.equal(levelForLines(25), 3);
  let prev = gravityInterval(1);
  for (let lv = 2; lv <= 20; lv++) {
    const cur = gravityInterval(lv);
    assert.ok(cur <= prev, `level ${lv} is not slower than level ${lv - 1}`);
    prev = cur;
  }
  assert.ok(gravityInterval(1) > gravityInterval(2));
  assert.equal(gravityInterval(99), 70);
  assert.equal(gravityInterval(0), gravityInterval(1));
});

test('lockPiece levels up and reports levelUp after 10 lines', () => {
  const rng = seeded(15);
  const state = withBoard(
    { ...createGame(rng), lines: 9, level: 1 },
    boardWith({ 19: 'XXX....XXX' }),
    { type: 'I', rot: 0, x: 3, y: 18 }
  );
  const res = lockPiece(state, rng);
  assert.equal(res.cleared, 1);
  assert.equal(res.levelUp, true);
  assert.equal(res.state.lines, 10);
  assert.equal(res.state.level, 2);
  assert.equal(res.points, 100, 'points use the level before the level-up');
});

test('hold: swaps once per drop, then re-enables after the piece locks', () => {
  const rng = seeded(16);
  const state = createGame(rng);
  const firstType = state.active.type;
  const firstQueued = state.queue[0];
  const held = holdPiece(state, rng);
  assert.equal(held.hold, firstType);
  assert.equal(held.canHold, false);
  assert.equal(held.active.type, firstQueued, 'next queued piece became active');
  assert.equal(held.queue[0], state.queue[1]);
  assert.equal(holdPiece(held, rng), held, 'hold is locked until the piece locks');

  const dropped = hardDrop(held, rng).state;
  assert.equal(dropped.canHold, true);
  const activeBefore = dropped.active.type;
  const swapped = holdPiece(dropped, rng);
  assert.equal(swapped.active.type, firstType, 'held piece comes back out');
  assert.equal(swapped.hold, activeBefore);
  assert.equal(swapped.canHold, false);
  assert.equal(swapped.active.x, makePiece(firstType).x);
  assert.equal(swapped.active.y, makePiece(firstType).y);
});

test('game over: spawnNext reports game over when the spawn area is blocked', () => {
  const rng = seeded(17);
  const full = 'XXXXXXXXXX';
  const board = boardWith({ 0: full, 1: full });
  const state = withBoard(createGame(rng), board);
  const over = spawnNext(state, rng);
  assert.equal(over.status, 'gameover');
  assert.equal(over.active, null);
  assert.equal(over.queue[0], state.queue[1], 'the queue advanced by the piece that could not enter');
});

test('game over: stacking pieces without moving tops out the board', () => {
  const rng = seeded(18);
  let state = createGame(rng);
  let drops = 0;
  while (state.status === 'playing' && drops < 100) {
    const res = hardDrop(state, rng);
    state = res.state;
    drops += 1;
    assert.equal(res.cleared, 0, 'center stack never completes a row');
  }
  assert.equal(state.status, 'gameover');
  assert.equal(state.active, null);
  assert.ok(drops > 10 && drops < 100);
  // further inputs are ignored once the game is over
  assert.equal(hardDrop(state, rng).distance, 0);
  assert.equal(tryMove(state, 1, 0), state);
  assert.equal(tryRotate(state, 1), state);
  assert.equal(holdPiece(state, rng), state);
  const locked = lockPiece(state, rng);
  assert.equal(locked.state, state);
});

test('collision treats rows above the board as empty', () => {
  const board = createBoard();
  assert.equal(collides(board, 'I', 1, 2, -2), false);
  board[0][4] = 'X';
  assert.equal(collides(board, 'I', 1, 2, -2), true, 'board cell at row 0 blocks a vertical I');
  assert.equal(collides(board, 'O', 0, -1, 0), true);
  assert.equal(collides(board, 'O', 0, 9, 0), true);
  assert.equal(collides(board, 'O', 0, 4, 19), true);
});
