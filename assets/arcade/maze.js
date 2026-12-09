/** Pure maze logic. 0 is a walkable tile; 1 is a wall. */
export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createMaze(size = 11, random = Math.random) {
  if (!Number.isInteger(size) || size < 5 || size > 31 || size % 2 === 0) {
    throw new RangeError('Maze size must be an odd integer between 5 and 31.');
  }
  const cells = Array(size * size).fill(1);
  const start = size + 1;
  const goal = size * (size - 2) + size - 2;
  cells[start] = 0;
  const stack = [start];
  while (stack.length) {
    const current = stack[stack.length - 1];
    const row = Math.floor(current / size);
    const col = current % size;
    const candidates = [[-2, 0], [2, 0], [0, -2], [0, 2]]
      .map(([dr, dc]) => [row + dr, col + dc])
      .filter(([r, c]) => r > 0 && c > 0 && r < size - 1 && c < size - 1 && cells[r * size + c] === 1);
    if (!candidates.length) {
      stack.pop();
      continue;
    }
    const [r, c] = candidates[Math.floor(random() * candidates.length)];
    const next = r * size + c;
    cells[next] = 0;
    cells[(current + next) / 2] = 0;
    stack.push(next);
  }
  return { size, cells, start, goal };
}

export function neighbors(index, size) {
  const row = Math.floor(index / size);
  const col = index % size;
  return [[row - 1, col], [row, col + 1], [row + 1, col], [row, col - 1]]
    .filter(([r, c]) => r >= 0 && c >= 0 && r < size && c < size)
    .map(([r, c]) => r * size + c);
}

/** Breadth-first search returns a shortest route and exploration order. */
export function solveMaze({ size, cells, start, goal }) {
  if (cells[start] !== 0 || cells[goal] !== 0) return { path: [], visited: [] };
  const parent = new Map([[start, null]]);
  const queue = [start];
  const visited = [];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    visited.push(current);
    if (current === goal) {
      const path = [];
      for (let node = goal; node !== null; node = parent.get(node)) path.push(node);
      return { path: path.reverse(), visited };
    }
    for (const next of neighbors(current, size)) {
      if (cells[next] === 0 && !parent.has(next)) {
        parent.set(next, current);
        queue.push(next);
      }
    }
  }
  return { path: [], visited };
}

export function movePlayer(maze, position, direction) {
  const offsets = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] };
  if (!offsets[direction]) return position;
  const [dr, dc] = offsets[direction];
  const row = Math.floor(position / maze.size) + dr;
  const col = position % maze.size + dc;
  if (row < 0 || col < 0 || row >= maze.size || col >= maze.size) return position;
  const next = row * maze.size + col;
  return maze.cells[next] === 0 ? next : position;
}
