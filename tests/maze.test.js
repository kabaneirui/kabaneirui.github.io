import test from 'node:test';
import assert from 'node:assert/strict';
import { createMaze, solveMaze, movePlayer, neighbors, seededRandom } from '../assets/arcade/maze.js';

test('generated maps are connected and solvable across sizes and seeds', () => {
  for (const size of [5, 11, 15, 31]) {
    for (let seed = 0; seed < 100; seed++) {
      const maze = createMaze(size, seededRandom(seed));
      const { path } = solveMaze(maze);
      assert.equal(path[0], maze.start);
      assert.equal(path.at(-1), maze.goal);
      assert.equal(new Set(path).size, path.length);
      for (let i = 1; i < path.length; i++) {
        assert.ok(neighbors(path[i - 1], size).includes(path[i]));
        assert.equal(maze.cells[path[i]], 0);
      }
      const probeCells = [...maze.cells];
      probeCells[0] = 0; // Isolated corner forces traversal of the full reachable component.
      const explored = solveMaze({ ...maze, cells: probeCells, goal: 0 }).visited;
      assert.equal(explored.length, maze.cells.filter((cell) => cell === 0).length);
    }
  }
});
test('seeded generation is repeatable without changing input', () => {
  const maze = createMaze(11, seededRandom(42));
  assert.deepEqual(maze, createMaze(11, seededRandom(42)));
  const cells = [...maze.cells];
  solveMaze(maze);
  assert.deepEqual(maze.cells, cells);
});
test('BFS finds shortest route in an open board', () => {
  const maze = { size: 5, cells: Array(25).fill(0), start: 0, goal: 24 };
  assert.equal(solveMaze(maze).path.length - 1, 8);
});
test('blocked goals, walls, disconnected maps, and same-cell goals', () => {
  const maze = { size: 5, cells: Array(25).fill(1), start: 6, goal: 18 };
  maze.cells[6] = maze.cells[18] = 0;
  assert.deepEqual(solveMaze(maze), { path: [], visited: [6] });
  assert.deepEqual(solveMaze({ ...maze, goal: 7 }), { path: [], visited: [] });
  assert.deepEqual(solveMaze({ ...maze, goal: 6 }), { path: [6], visited: [6] });
});
test('movement cannot wrap rows, cross boundaries, or pass walls', () => {
  const maze = { size: 5, cells: Array(25).fill(0), start: 0, goal: 24 };
  assert.equal(movePlayer(maze, 4, 'right'), 4);
  assert.equal(movePlayer(maze, 5, 'left'), 5);
  assert.equal(movePlayer(maze, 0, 'up'), 0);
  assert.equal(movePlayer(maze, 24, 'down'), 24);
  assert.equal(movePlayer(maze, 0, 'right'), 1);
  maze.cells[1] = 1;
  assert.equal(movePlayer(maze, 0, 'right'), 0);
  assert.equal(movePlayer(maze, 0, 'invalid'), 0);
});
test('a manual player can finish every generated route', () => {
  for (let seed = 0; seed < 25; seed++) {
    const maze = createMaze(11, seededRandom(seed));
    const { path } = solveMaze(maze);
    let player = maze.start;
    for (const next of path.slice(1)) {
      const delta = next - player;
      player = movePlayer(maze, player, { '-11': 'up', '11': 'down', '-1': 'left', '1': 'right' }[delta]);
      assert.equal(player, next);
    }
    assert.equal(player, maze.goal);
  }
});
test('invalid dimensions are rejected', () => {
  for (const size of [0, 4, 6, 32, 33, 7.5, NaN]) assert.throws(() => createMaze(size), RangeError);
});
