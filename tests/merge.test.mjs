import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SIZE, WIN_VALUE, emptyBoard, cloneBoard, toNumbers, fromNumbers, maxTile,
  canMove, hasWon, move, addRandomTile, newGame,
} from '../js/logic/merge.js';

const nums = (board) => toNumbers(board);

test('board helpers: empty, clone, numbers round-trip', () => {
  assert.equal(SIZE, 4);
  assert.equal(WIN_VALUE, 2048);
  const empty = emptyBoard();
  assert.equal(empty.length, 4);
  assert.ok(empty.every((row) => row.length === 4 && row.every((t) => t === null)));

  const b = fromNumbers([
    [2, 0, 0, 4],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  assert.deepEqual(nums(b), [
    [2, 0, 0, 4],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  const copy = cloneBoard(b);
  assert.deepEqual(nums(copy), nums(b));
  copy[0][0].val = 999;
  assert.equal(b[0][0].val, 2, 'clone must be independent');
  assert.equal(maxTile(b), 4);
});

test('move left merges once per pair and adds the gained score', () => {
  const b = fromNumbers([
    [2, 2, 4, 4],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  const res = move(b, 'left', 100);
  assert.equal(res.moved, true);
  assert.equal(res.gained, 12);
  assert.deepEqual(nums(res.board)[0], [4, 8, 0, 0]);
  assert.equal(res.merges.length, 2);
  assert.deepEqual(res.merges.map((m) => m.val), [4, 8]);
  assert.equal(res.nextId, 102);
});

test('a merged tile cannot merge again in the same move', () => {
  const a = fromNumbers([
    [4, 4, 8, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  const ra = move(a, 'left');
  assert.deepEqual(nums(ra.board)[0], [8, 8, 0, 0], '[4,4,8] → [8,8], not [16]');

  const b = fromNumbers([
    [2, 2, 2, 2],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  const rb = move(b, 'left');
  assert.deepEqual(nums(rb.board)[0], [4, 4, 0, 0]);
  assert.equal(rb.gained, 8);

  const c = fromNumbers([
    [2, 2, 2, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  const rc = move(c, 'left');
  assert.deepEqual(nums(rc.board)[0], [4, 2, 0, 0], 'leftmost pair merges first');
  assert.equal(rc.gained, 4);
});

test('move right, up and down slide toward the correct edge', () => {
  const row = fromNumbers([
    [2, 2, 0, 2],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  const rr = move(row, 'right');
  assert.deepEqual(nums(rr.board)[0], [0, 0, 2, 4], 'right: rightmost pair merges');

  const col = fromNumbers([
    [2, 0, 0, 0],
    [2, 0, 0, 0],
    [4, 0, 0, 0],
    [4, 0, 0, 0],
  ]);
  const ru = move(col, 'up');
  assert.deepEqual(nums(ru.board).map((r) => r[0]), [4, 8, 0, 0]);
  assert.equal(ru.gained, 12);

  const rd = move(col, 'down');
  assert.deepEqual(nums(rd.board).map((r) => r[0]), [0, 0, 4, 8]);
  assert.equal(rd.gained, 12);
});

test('slide records map each source tile to its destination', () => {
  const b = fromNumbers([
    [0, 2, 0, 2],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  const res = move(b, 'left', 50);
  assert.equal(res.slides.length, 2);
  for (const s of res.slides) {
    assert.equal(s.merged, true);
    assert.equal(s.toC, 0);
    assert.equal(s.toR, 0);
    assert.equal(s.mergeId, 50);
  }
  assert.deepEqual(res.slides.map((s) => s.fromC).sort(), [1, 3]);
  assert.equal(res.board[0][0].id, 50);
  assert.deepEqual(res.board[0][0].mergedFrom.sort(), [1, 2]);
});

test('a move that changes nothing reports moved=false', () => {
  const full = fromNumbers([
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 2],
  ]);
  for (const dir of ['left', 'right', 'up', 'down']) {
    const res = move(full, dir, 77);
    assert.equal(res.moved, false, `${dir} should not move`);
    assert.equal(res.gained, 0);
    assert.equal(res.slides.length, 0);
    assert.equal(res.board, full, 'board is returned untouched');
    assert.equal(res.nextId, 77);
  }
  assert.throws(() => move(full, 'sideways'), /Invalid direction/);
});

test('addRandomTile respects rng, only fills empty cells and uses 2 or 4', () => {
  const b = fromNumbers([
    [2, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  // rng() < 0.9 → value 2; 0.95 → value 4. pick index = floor(rng * empty.length)
  const seq = [0.0, 0.95];
  let i = 0;
  const first = addRandomTile(b, 20, () => seq[i++ % seq.length]);
  // first call picks empty[0] = (0,1), then value check uses 0.95 → 4
  assert.deepEqual(first.tile, { id: 20, val: 4, r: 0, c: 1 });
  assert.equal(first.nextId, 21);
  assert.equal(first.board[0][1].val, 4);
  assert.equal(b[0][1], null, 'original board unchanged');

  const full = fromNumbers([
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 2],
  ]);
  const none = addRandomTile(full, 30, () => 0.5);
  assert.equal(none.tile, null);
  assert.equal(none.board, full);
  assert.equal(none.nextId, 30);
});

test('newGame starts with two tiles worth 2 or 4', () => {
  for (const seed of [0, 0.2, 0.5, 0.8]) {
    const game = newGame(() => seed);
    const tiles = [];
    for (const row of game.board) for (const t of row) if (t) tiles.push(t);
    assert.equal(tiles.length, 2);
    assert.ok(tiles.every((t) => t.val === 2 || t.val === 4));
    assert.equal(game.score, 0);
    assert.equal(game.nextId, 3);
    assert.equal(new Set(tiles.map((t) => t.id)).size, 2);
  }
});

test('canMove detects empties and adjacent equal tiles', () => {
  assert.equal(canMove(emptyBoard()), true);
  const stuck = fromNumbers([
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 2],
  ]);
  assert.equal(canMove(stuck), false);

  const horizontal = fromNumbers([
    [2, 4, 2, 4],
    [4, 2, 8, 2],
    [2, 8, 4, 4],
    [4, 2, 8, 2],
  ]);
  // only equal neighbours are the last two cells of row 2
  assert.equal(canMove(horizontal), true, 'horizontal adjacent pair counts');

  const vertical = fromNumbers([
    [4, 2, 8, 16],
    [8, 2, 16, 32],
    [2, 64, 128, 256],
    [4, 8, 512, 1024],
  ]);
  // only equal neighbours are the 2s at column 1, rows 0-1
  assert.equal(canMove(vertical), true, 'vertical adjacent pair counts');
});

test('hasWon triggers at 2048 and not before', () => {
  const b1024 = fromNumbers([[1024, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  assert.equal(hasWon(b1024), false);
  const merged = move(b1024, 'left');
  assert.equal(hasWon(merged.board), false);
  const b2048 = fromNumbers([[2048, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  assert.equal(hasWon(b2048), true);
  const pair = fromNumbers([[1024, 1024, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const win = move(pair, 'left');
  assert.equal(hasWon(win.board), true);
  assert.equal(maxTile(win.board), 2048);
  assert.equal(win.gained, 2048);
});

test('full game simulation never produces invalid tiles', () => {
  // deterministic pseudo-random sequence
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  let { board, nextId, score } = newGame(rng);
  const dirs = ['left', 'up', 'right', 'down'];
  let plays = 0;
  for (let step = 0; step < 400 && canMove(board); step++) {
    const dir = dirs[Math.floor(rng() * 4)];
    const res = move(board, dir, nextId);
    nextId = res.nextId;
    if (!res.moved) continue;
    score += res.gained;
    board = res.board;
    for (const row of board) for (const t of row) {
      if (t) assert.ok(t.val > 0 && (t.val & (t.val - 1)) === 0, 'tile values are powers of two');
    }
    const spawned = addRandomTile(board, nextId, rng);
    board = spawned.board;
    nextId = spawned.nextId;
    plays += 1;
  }
  assert.ok(plays > 5, 'should have made several moves');
  assert.ok(score >= 0);
  assert.equal(board.length, 4);
});
