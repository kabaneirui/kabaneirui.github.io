/** Huarong Dao: a 4 × 5 tray, orthogonal one-cell moves, no rotation. */
export const WIDTH = 4;
export const HEIGHT = 5;
export const DIRECTIONS = Object.freeze({ up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] });

const CLASSIC = [
  { id: 'cao', name: '曹操', x: 1, y: 0, w: 2, h: 2 },
  { id: 'zhang', name: '张飞', x: 0, y: 0, w: 1, h: 2 },
  { id: 'zhao', name: '赵云', x: 3, y: 0, w: 1, h: 2 },
  { id: 'ma', name: '马超', x: 0, y: 2, w: 1, h: 2 },
  { id: 'huang', name: '黄忠', x: 3, y: 2, w: 1, h: 2 },
  { id: 'guan', name: '关羽', x: 1, y: 2, w: 2, h: 1 },
  { id: 'soldier-1', name: '兵一', x: 1, y: 3, w: 1, h: 1 },
  { id: 'soldier-2', name: '兵二', x: 2, y: 3, w: 1, h: 1 },
  { id: 'soldier-3', name: '兵三', x: 0, y: 4, w: 1, h: 1 },
  { id: 'soldier-4', name: '兵四', x: 3, y: 4, w: 1, h: 1 },
];

const PRESETS = {
  practice: [[0, 3], [3, 0], [2, 0], [1, 0], [0, 0], [2, 3], [0, 2], [2, 4], [3, 4], [3, 2]],
  winding: [[1, 2], [3, 0], [2, 0], [1, 0], [0, 1], [2, 4], [3, 3], [0, 4], [1, 4], [3, 2]],
};

export function createHuarong(level = 'classic') {
  if (level !== 'classic' && !Object.hasOwn(PRESETS, level)) throw new RangeError('Unknown Huarong Dao layout.');
  return CLASSIC.map((piece, i) => ({ ...piece, ...(PRESETS[level] ? { x: PRESETS[level][i][0], y: PRESETS[level][i][1] } : {}) }));
}

export function isValidBoard(pieces) {
  if (!Array.isArray(pieces) || pieces.length !== 10 || new Set(pieces.map((p) => p.id)).size !== 10) return false;
  const cells = new Set();
  for (const piece of pieces) {
    if (![piece.x, piece.y, piece.w, piece.h].every(Number.isInteger)) return false;
    if (piece.w < 1 || piece.h < 1 || piece.x < 0 || piece.y < 0 || piece.x + piece.w > WIDTH || piece.y + piece.h > HEIGHT) return false;
    for (let y = piece.y; y < piece.y + piece.h; y++) {
      for (let x = piece.x; x < piece.x + piece.w; x++) {
        const cell = y * WIDTH + x;
        if (cells.has(cell)) return false;
        cells.add(cell);
      }
    }
  }
  return cells.size === 18 && pieces.some((p) => p.id === 'cao' && p.w === 2 && p.h === 2);
}

export function canMove(pieces, id, direction) {
  const piece = pieces.find((p) => p.id === id);
  const offset = DIRECTIONS[direction];
  if (!piece || !offset) return false;
  const x = piece.x + offset[0];
  const y = piece.y + offset[1];
  if (x < 0 || y < 0 || x + piece.w > WIDTH || y + piece.h > HEIGHT) return false;
  return !pieces.some((other) => other.id !== id && x < other.x + other.w && x + piece.w > other.x && y < other.y + other.h && y + piece.h > other.y);
}

/** Returns a fresh board on success, or null for an illegal move. */
export function movePiece(pieces, id, direction) {
  if (!canMove(pieces, id, direction)) return null;
  const [dx, dy] = DIRECTIONS[direction];
  return pieces.map((p) => p.id === id ? { ...p, x: p.x + dx, y: p.y + dy } : { ...p });
}

export function hasEscaped(pieces) {
  return pieces.some((p) => p.id === 'cao' && p.w === 2 && p.h === 2 && p.x === 1 && p.y === 3);
}

/** Ignore labels of equal-sized blocks when pruning symmetric search states. */
function stateKey(positions, groups) {
  return groups.map((indices) => indices.map((i) => positions[i]).sort((a, b) => a - b).map((p) => String.fromCharCode(65 + p)).join('')).join('|');
}

/** BFS is bounded and intended to run in a Worker, never in the UI thread. */
export function solveHuarong(pieces, { limit = 200000 } = {}) {
  if (!isValidBoard(pieces)) return { path: null, reason: 'invalid', explored: 0 };
  const groups = new Map();
  pieces.forEach((p, i) => {
    const shape = p.id === 'cao' ? 'cao' : `${p.w}x${p.h}`;
    if (!groups.has(shape)) groups.set(shape, []);
    groups.get(shape).push(i);
  });
  const shapeGroups = [...groups.values()];
  const caoIndex = pieces.findIndex((p) => p.id === 'cao');
  const states = [Uint8Array.from(pieces.map((p) => p.y * WIDTH + p.x))];
  const parents = [-1];
  const moves = [null];
  const seen = new Set([stateKey(states[0], shapeGroups)]);
  const directions = Object.entries(DIRECTIONS);
  for (let head = 0; head < states.length; head++) {
    const positions = states[head];
    if (positions[caoIndex] === 13) {
      const path = [];
      for (let i = head; parents[i] !== -1; i = parents[i]) path.push(moves[i]);
      return { path: path.reverse(), reason: 'solved', explored: head + 1 };
    }
    const occupied = new Int8Array(WIDTH * HEIGHT).fill(-1);
    pieces.forEach((piece, i) => {
      const x = positions[i] % WIDTH;
      const y = Math.floor(positions[i] / WIDTH);
      for (let dy = 0; dy < piece.h; dy++) for (let dx = 0; dx < piece.w; dx++) occupied[(y + dy) * WIDTH + x + dx] = i;
    });
    for (let i = 0; i < pieces.length; i++) {
      const piece = pieces[i];
      const x = positions[i] % WIDTH;
      const y = Math.floor(positions[i] / WIDTH);
      for (const [direction, [dx, dy]] of directions) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx + piece.w > WIDTH || ny + piece.h > HEIGHT) continue;
        let free = true;
        for (let oy = 0; oy < piece.h && free; oy++) for (let ox = 0; ox < piece.w; ox++) {
          const occupant = occupied[(ny + oy) * WIDTH + nx + ox];
          if (occupant !== -1 && occupant !== i) { free = false; break; }
        }
        if (!free) continue;
        const next = positions.slice();
        next[i] = ny * WIDTH + nx;
        const key = stateKey(next, shapeGroups);
        if (seen.has(key)) continue;
        if (states.length >= limit) return { path: null, reason: 'limit', explored: head + 1 };
        seen.add(key);
        states.push(next);
        parents.push(head);
        moves.push({ id: piece.id, direction });
      }
    }
  }
  return { path: null, reason: 'unreachable', explored: states.length };
}
