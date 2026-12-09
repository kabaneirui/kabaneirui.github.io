import test from 'node:test';
import assert from 'node:assert/strict';
import { createHuarong, isValidBoard, canMove, movePiece, hasEscaped, solveHuarong } from '../assets/arcade/huarong.js';

function replay(board, path) {
  for (const move of path) {
    const next = movePiece(board, move.id, move.direction);
    assert.ok(next, `Illegal move: ${move.id} ${move.direction}`);
    assert.ok(isValidBoard(next));
    board = next;
  }
  return board;
}

test('classic layout has ten non-overlapping blocks and two empty squares', () => {
  const pieces = createHuarong();
  assert.ok(isValidBoard(pieces));
  assert.equal(pieces.length, 10);
  assert.equal(pieces.reduce((sum, p) => sum + p.w * p.h, 0), 18);
  assert.deepEqual(pieces[0], { id: 'cao', name: '曹操', x: 1, y: 0, w: 2, h: 2 });
  assert.equal(hasEscaped(pieces), false);
});

test('moves cannot rotate, overlap pieces, or cross tray boundaries', () => {
  const pieces = createHuarong();
  for (const direction of ['up', 'down', 'left', 'right']) assert.equal(canMove(pieces, 'cao', direction), false);
  assert.equal(canMove(pieces, 'soldier-3', 'right'), true);
  assert.equal(canMove(pieces, 'soldier-3', 'down'), false);
  assert.equal(canMove(pieces, 'soldier-3', 'left'), false);
  assert.equal(movePiece(pieces, 'cao', 'rotate'), null);
  assert.equal(movePiece(pieces, 'missing', 'down'), null);
});

test('a legal move returns a new board without changing the previous board', () => {
  const original = createHuarong();
  const copy = structuredClone(original);
  const moved = movePiece(original, 'soldier-3', 'right');
  assert.ok(isValidBoard(moved));
  assert.deepEqual(original, copy);
  assert.equal(moved.find((p) => p.id === 'soldier-3').x, 1);
  assert.deepEqual(movePiece(moved, 'soldier-3', 'left'), original);
});

test('BFS solves the classic layout and every returned move is legal', () => {
  const pieces = createHuarong();
  const copy = structuredClone(pieces);
  const result = solveHuarong(pieces);
  assert.equal(result.reason, 'solved');
  // Counts orthogonal one-cell moves, not multi-cell sliding gestures.
  assert.equal(result.path.length, 116);
  assert.ok(hasEscaped(replay(pieces, result.path)));
  assert.deepEqual(pieces, copy);
});

test('entry and intermediate layouts are valid and have short solutions', () => {
  for (const [level, expectedMoves] of [['practice', 6], ['winding', 18]]) {
    const pieces = createHuarong(level);
    assert.ok(isValidBoard(pieces));
    const result = solveHuarong(pieces);
    assert.equal(result.path.length, expectedMoves);
    assert.ok(hasEscaped(replay(pieces, result.path)));
  }
});

test('solved boards return zero moves and only the lower middle is an exit', () => {
  const pieces = replay(createHuarong('practice'), solveHuarong(createHuarong('practice')).path);
  assert.deepEqual(solveHuarong(pieces).path, []);
  assert.equal(hasEscaped(pieces.map((p) => p.id === 'cao' ? { ...p, x: 0 } : p)), false);
  assert.equal(hasEscaped(pieces.map((p) => p.id === 'cao' ? { ...p, y: 2 } : p)), false);
});

test('search limits, invalid positions, duplicate IDs, and unknown layouts are handled', () => {
  assert.equal(solveHuarong(createHuarong(), { limit: 1 }).reason, 'limit');
  assert.equal(solveHuarong([]).reason, 'invalid');
  const pieces = createHuarong();
  pieces[1].x = 1;
  assert.equal(isValidBoard(pieces), false);
  const duplicates = createHuarong();
  duplicates[1].id = 'cao';
  assert.equal(isValidBoard(duplicates), false);
  const outOfBounds = createHuarong();
  outOfBounds[0].x = 3;
  assert.equal(isValidBoard(outOfBounds), false);
  assert.throws(() => createHuarong('unknown'), RangeError);
  const fresh = createHuarong();
  fresh[0].x = 0;
  assert.equal(createHuarong()[0].x, 1);
});
