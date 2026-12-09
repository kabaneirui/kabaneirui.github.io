/** Original, relaxed tile-linking game. Pure rules; no DOM, clock or storage. */
export const LINK_LEVELS = Object.freeze({
  sprout: Object.freeze({ name: '萌芽', cols: 4, rows: 4, kinds: 4, coins: 3 }),
  patch: Object.freeze({ name: '小菜园', cols: 6, rows: 6, kinds: 6, coins: 4 }),
  garden: Object.freeze({ name: '大丰收', cols: 6, rows: 8, kinds: 8, coins: 5 }),
});
export const LINK_TILES = Object.freeze(['', '胡萝卜', '小兔', '草莓', '嫩叶', '蘑菇', '星星', '月亮', '毛线球']);
export const MAX_LINK_TIME = 31536000000;
const check = (condition, message) => { if (!condition) throw new Error(message); };
const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export function linkLevel(level) { check(Object.hasOwn(LINK_LEVELS, level), '连连看布局不正确。'); return LINK_LEVELS[level]; }
export function linkPoint(index, level) { const { cols } = linkLevel(level); return { row: Math.floor(index / cols) + 1, col: index % cols + 1 }; }
const same = (a, b) => a.row === b.row && a.col === b.col;
function compactPath(points) {
  const path = [];
  for (const point of points) {
    if (path.length && same(path.at(-1), point)) continue;
    path.push(point);
    while (path.length >= 3) {
      const [a, b, c] = path.slice(-3);
      const straight = a.row === b.row && b.row === c.row && (b.col - a.col) * (c.col - b.col) > 0 || a.col === b.col && b.col === c.col && (b.row - a.row) * (c.row - b.row) > 0;
      if (!straight) break;
      path.splice(-2, 1);
    }
  }
  return path;
}
/** Up to two bends; the one-cell border is empty and may carry the line. */
export function findLinkPath(cells, level, first, second) {
  const { rows, cols } = linkLevel(level);
  if (!integer(first, 0, cells.length - 1) || !integer(second, 0, cells.length - 1) || first === second || !cells[first] || cells[first] !== cells[second]) return null;
  const a = linkPoint(first, level), b = linkPoint(second, level);
  const candidates = [[a, b], [a, { row: a.row, col: b.col }, b], [a, { row: b.row, col: a.col }, b]];
  for (let row = 0; row <= rows + 1; row++) candidates.push([a, { row, col: a.col }, { row, col: b.col }, b]);
  for (let col = 0; col <= cols + 1; col++) candidates.push([a, { row: a.row, col }, { row: b.row, col }, b]);
  let best = null, bestLength = Infinity;
  for (const candidate of candidates) {
    const path = compactPath(candidate);
    if (path.length > 4) continue;
    let valid = true, length = 0;
    const visited = new Set([`${a.row}:${a.col}`]);
    for (let i = 1; i < path.length && valid; i++) {
      const from = path[i - 1], to = path[i];
      if (from.row !== to.row && from.col !== to.col) { valid = false; break; }
      const dr = Math.sign(to.row - from.row), dc = Math.sign(to.col - from.col);
      for (let row = from.row + dr, col = from.col + dc; ; row += dr, col += dc) {
        const key = `${row}:${col}`;
        const inside = row >= 1 && row <= rows && col >= 1 && col <= cols;
        const index = (row - 1) * cols + col - 1;
        if (visited.has(key) || inside && cells[index] && index !== second) { valid = false; break; }
        visited.add(key); length++;
        if (row === to.row && col === to.col) break;
      }
    }
    if (valid && (!best || path.length < best.length || path.length === best.length && length < bestLength)) { best = path; bestLength = length; }
  }
  return best;
}
export function findLinkPair(cells, level) {
  for (let first = 0; first < cells.length; first++) {
    if (!cells[first]) continue;
    for (let second = first + 1; second < cells.length; second++) {
      if (cells[first] !== cells[second]) continue;
      const path = findLinkPath(cells, level, first, second);
      if (path) return { first, second, path };
    }
  }
  return null;
}
/** A complete greedy-clear certificate, not just a check for one available move. */
export function linkSolution(cells, level) {
  const remaining = [...cells], solution = [];
  while (remaining.some(Boolean)) {
    const pair = findLinkPair(remaining, level);
    if (!pair) return null;
    remaining[pair.first] = remaining[pair.second] = 0;
    solution.push(pair);
  }
  return solution;
}
function shuffle(values, random) {
  const next = [...values];
  for (let i = next.length - 1; i > 0; i--) {
    const value = random(); check(Number.isFinite(value) && value >= 0 && value < 1, '随机数不正确。');
    const j = Math.floor(value * (i + 1)); [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}
function solvableArrangement(cells, level, random) {
  const positions = cells.map((value, index) => value ? index : -1).filter(index => index >= 0);
  const values = cells.filter(Boolean);
  for (let attempt = 0; attempt < 12; attempt++) {
    const mixed = shuffle(values, random), next = Array(cells.length).fill(0);
    positions.forEach((index, i) => { next[index] = mixed[i]; });
    if (linkSolution(next, level)) return next;
  }
  // All layouts have even column counts. Compacting pairs into adjacent cells
  // gives a bounded, guaranteed-solvable fallback, preserving the multiset.
  const pairs = [];
  for (let kind = 1; kind <= linkLevel(level).kinds; kind++) for (let count = values.filter(value => value === kind).length; count > 0; count -= 2) pairs.push(kind);
  const next = shuffle(pairs, random).flatMap(kind => [kind, kind]);
  return next.concat(Array(cells.length - next.length).fill(0));
}
export function createLinkup(level = 'sprout', roundId = 'linkup-new', random = Math.random) {
  const { cols, rows, kinds } = linkLevel(level);
  const cells = Array.from({ length: cols * rows / 2 }, (_, i) => [i % kinds + 1, i % kinds + 1]).flat();
  return { level, cells: solvableArrangement(cells, level, random), selected: null, pairs: 0, mistakes: 0, hints: 0, shuffles: 0, elapsedMs: 0, phase: 'ready', roundId };
}
export function startLinkup(state) { const next = structuredClone(state); if (['ready', 'paused'].includes(next.phase)) next.phase = 'playing'; return next; }
export function pauseLinkup(state) { const next = structuredClone(state); if (next.phase === 'playing') next.phase = 'paused'; return next; }
export function stepLinkup(state, ms) {
  check(Number.isFinite(ms) && ms >= 0 && ms <= 100, '连连看时间步不正确。');
  const next = structuredClone(state);
  if (next.phase === 'playing') next.elapsedMs = Math.min(MAX_LINK_TIME, next.elapsedMs + ms);
  return next;
}
export function selectLinkTile(state, index) {
  const next = structuredClone(state);
  if (!['ready', 'playing'].includes(next.phase) || !integer(index, 0, next.cells.length - 1) || !next.cells[index]) return { state: next, kind: 'ignored', path: null };
  next.phase = 'playing';
  if (next.selected === index) { next.selected = null; return { state: next, kind: 'deselected', path: null }; }
  if (next.selected === null) { next.selected = index; return { state: next, kind: 'selected', path: null }; }
  const path = findLinkPath(next.cells, next.level, next.selected, index);
  if (!path) { next.selected = index; next.mistakes = Math.min(1000000, next.mistakes + 1); return { state: next, kind: 'blocked', path: null }; }
  next.cells[next.selected] = next.cells[index] = 0; next.selected = null; next.pairs++;
  if (!next.cells.some(Boolean)) next.phase = 'won';
  return { state: next, kind: 'matched', path };
}
export function hintLinkup(state) {
  const next = structuredClone(state);
  if (!['ready', 'playing'].includes(next.phase)) return { state: next, pair: null };
  const pair = findLinkPair(next.cells, next.level);
  if (pair) { next.phase = 'playing'; next.selected = null; next.hints = Math.min(1000000, next.hints + 1); }
  return { state: next, pair };
}
export function shuffleLinkup(state, random = Math.random) {
  const next = structuredClone(state);
  if (!['ready', 'playing'].includes(next.phase)) return next;
  next.cells = solvableArrangement(next.cells, next.level, random); next.selected = null; next.phase = 'playing'; next.shuffles = Math.min(1000000, next.shuffles + 1);
  return next;
}
export function validateLinkup(raw) {
  if (raw === undefined || raw === null) return null;
  check(object(raw) && Object.hasOwn(LINK_LEVELS, raw.level), '连连看布局不正确。');
  const { cols, rows, kinds } = linkLevel(raw.level);
  check(Array.isArray(raw.cells) && raw.cells.length === cols * rows && [...raw.cells].every(value => integer(value, 0, kinds)), '连连看图案不正确。');
  for (let kind = 1; kind <= kinds; kind++) check(raw.cells.filter(value => value === kind).length % 2 === 0, '连连看图案必须成对。');
  const pairs = raw.cells.filter(value => value === 0).length / 2;
  check(raw.pairs === pairs && integer(raw.pairs, 0, cols * rows / 2), '连连看消除进度不正确。');
  check(raw.selected === null || integer(raw.selected, 0, raw.cells.length - 1) && raw.cells[raw.selected] > 0, '连连看选中的图案不正确。');
  check(['ready', 'playing', 'paused', 'won'].includes(raw.phase) && (raw.phase === 'won') === !raw.cells.some(Boolean), '连连看状态不正确。');
  check(Number.isFinite(raw.elapsedMs) && raw.elapsedMs >= 0 && raw.elapsedMs <= MAX_LINK_TIME, '连连看用时不正确。');
  for (const key of ['mistakes', 'hints', 'shuffles']) check(integer(raw[key], 0, 1000000), '连连看操作次数不正确。');
  if (raw.phase === 'ready') check(pairs === 0 && raw.selected === null && raw.elapsedMs === 0 && raw.mistakes === 0 && raw.hints === 0 && raw.shuffles === 0, '连连看新棋盘状态不正确。');
  if (raw.phase === 'won') check(raw.selected === null, '连连看通关选择不正确。');
  check(typeof raw.roundId === 'string' && /^[a-zA-Z0-9:_-]{1,100}$/.test(raw.roundId), '连连看本局编号不正确。');
  return { level: raw.level, cells: [...raw.cells], selected: raw.selected, pairs, mistakes: raw.mistakes, hints: raw.hints, shuffles: raw.shuffles, elapsedMs: raw.elapsedMs, phase: raw.phase, roundId: raw.roundId };
}
export function resumeLinkupSnapshot(raw) { return raw ? pauseLinkup(validateLinkup(raw)) : createLinkup(); }
export function formatLinkTime(ms) { if (ms === null || ms === undefined) return '—'; const seconds = Math.floor(ms / 1000); return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; }
