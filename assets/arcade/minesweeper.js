/** Classic rules, original garden theme. Mines are placed only on the first reveal. */
export const MINE_LEVELS = Object.freeze({
  sprout: Object.freeze({ name: '萌芽', cols: 9, rows: 9, mines: 10, coins: 3 }),
  patch: Object.freeze({ name: '菜园', cols: 16, rows: 16, mines: 40, coins: 4 }),
  garden: Object.freeze({ name: '大丰收', cols: 30, rows: 16, mines: 99, coins: 5 }),
});
export const MAX_MINE_TIME = 31536000000;
const check = (ok, message) => { if (!ok) throw Error(message); };
export function mineLevel(level) {
  check(Object.hasOwn(MINE_LEVELS, level), '扫雷难度不正确。');
  return MINE_LEVELS[level];
}
export function createMinesweeper(level = 'sprout', roundId = 'minesweeper') {
  const { cols, rows } = mineLevel(level);
  return { level, roundId, phase: 'ready', mode: 'reveal', mines: [], revealed: Array(cols * rows).fill(false), flags: Array(cols * rows).fill(false), first: null, exploded: null, elapsedMs: 0 };
}
export function mineNeighbors(index, level) {
  const { cols, rows } = mineLevel(level), result = [];
  if (!Number.isInteger(index) || index < 0 || index >= cols * rows) return result;
  const row = Math.floor(index / cols), col = index % cols;
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const r = row + dr, c = col + dc;
    if (r >= 0 && r < rows && c >= 0 && c < cols) result.push(r * cols + c);
  }
  return result;
}
export function mineNumbers(state) {
  const counts = Array(state.revealed.length).fill(0);
  for (const index of state.mines) {
    counts[index] = -1;
    for (const neighbor of mineNeighbors(index, state.level)) if (counts[neighbor] !== -1) counts[neighbor]++;
  }
  return counts;
}
export const mineFlagCount = state => state.flags.filter(Boolean).length;
export const mineSafeCount = state => state.revealed.filter((open, index) => open && !state.mines.includes(index)).length;
function placeMines(state, first, random) {
  const safe = new Set([first, ...mineNeighbors(first, state.level)]);
  const candidates = state.revealed.map((_, index) => index).filter(index => !safe.has(index));
  const amount = mineLevel(state.level).mines;
  // Partial Fisher–Yates: bounded work even with an adversarial RNG returning one value.
  for (let i = 0; i < amount; i++) {
    const value = random();
    check(Number.isFinite(value) && value >= 0 && value < 1, '随机值需要在 0 到 1 之间。');
    const j = i + Math.floor(value * (candidates.length - i));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  state.mines = candidates.slice(0, amount).sort((a, b) => a - b);
  state.first = first;
}
const actionable = (state, index) => ['ready', 'playing'].includes(state.phase) && Number.isInteger(index) && index >= 0 && index < state.revealed.length;
export function flagMinesweeper(state, index) {
  if (!actionable(state, index) || state.revealed[index] || !state.flags[index] && mineFlagCount(state) >= mineLevel(state.level).mines) return state;
  const next = structuredClone(state);
  next.flags[index] = !next.flags[index];
  return next;
}
function openCells(next, indices, numbers) {
  const queue = [...indices], queued = new Set(queue);
  let remaining = next.revealed.length - mineLevel(next.level).mines - mineSafeCount(next);
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const index = queue[cursor];
    if (next.revealed[index] || next.flags[index]) continue;
    next.revealed[index] = true;
    if (numbers[index] === -1) { next.phase = 'lost'; next.exploded = index; return; }
    if (--remaining === 0) {
      next.phase = 'won';
      next.flags = next.flags.map((_, i) => next.mines.includes(i));
      return;
    }
    if (numbers[index] === 0) for (const neighbor of mineNeighbors(index, next.level)) {
      if (!queued.has(neighbor)) { queued.add(neighbor); queue.push(neighbor); }
    }
  }

}
export function revealMinesweeper(state, index, random = Math.random) {
  if (!actionable(state, index) || state.flags[index] || state.revealed[index]) return state;
  const next = structuredClone(state);
  if (next.phase === 'ready') { placeMines(next, index, random); next.phase = 'playing'; }
  openCells(next, [index], mineNumbers(next));
  return next;
}
/** Click an opened number to chord. A wrong flag is not treated as a safe hint. */
export function chordMinesweeper(state, index) {
  if (state.phase !== 'playing' || !actionable(state, index) || !state.revealed[index]) return state;
  const numbers = mineNumbers(state), neighbors = mineNeighbors(index, state.level);
  if (numbers[index] <= 0 || neighbors.filter(i => state.flags[i]).length !== numbers[index]) return state;
  if (!neighbors.some(i => !state.revealed[i] && !state.flags[i])) return state;
  const next = structuredClone(state);
  openCells(next, neighbors, numbers);
  return next;
}
export const pauseMinesweeper = state => state.phase === 'playing' ? { ...state, phase: 'paused' } : state;
export const resumeMinesweeper = state => state.phase === 'paused' ? { ...state, phase: 'playing' } : state;
export function stepMinesweeper(state, deltaMs) {
  if (state.phase !== 'playing' || !Number.isFinite(deltaMs) || deltaMs <= 0) return state;
  return { ...state, elapsedMs: Math.min(MAX_MINE_TIME, state.elapsedMs + deltaMs) };
}
export function mineSnapshot(state) {
  return { ...structuredClone(pauseMinesweeper(state)), elapsedMs: Math.floor(state.elapsedMs) };
}
export function formatMineTime(ms) {
  if (ms === null || ms === undefined) return '—';
  const seconds = Math.floor(ms / 1000), minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
/** Whitelist and cross-check the layout, first click, terminal phase and flags. */
export function validateMinesweeper(raw) {
  if (raw === null || raw === undefined) return null;
  check(raw && typeof raw === 'object' && !Array.isArray(raw), '扫雷存档不正确。');
  const { cols, rows, mines } = mineLevel(raw.level), length = cols * rows;
  check(['ready', 'playing', 'paused', 'won', 'lost'].includes(raw.phase) && ['reveal', 'flag'].includes(raw.mode), '扫雷状态或操作模式不正确。');
  check(typeof raw.roundId === 'string' && /^[a-zA-Z0-9:_-]{1,100}$/.test(raw.roundId), '扫雷局编号不正确。');
  check(Number.isSafeInteger(raw.elapsedMs) && raw.elapsedMs >= 0 && raw.elapsedMs <= MAX_MINE_TIME, '扫雷用时不正确。');
  const position = index => Number.isInteger(index) && index >= 0 && index < length;
  for (const key of ['revealed', 'flags']) check(Array.isArray(raw[key]) && raw[key].length === length && Array.from(raw[key]).every(value => typeof value === 'boolean'), '扫雷格子不正确。');
  check(Array.isArray(raw.mines) && new Set(raw.mines).size === raw.mines.length && Array.from(raw.mines).every(position), '地洞布局不正确。');
  check(raw.flags.filter(Boolean).length <= mines && raw.flags.every((flag, index) => !flag || !raw.revealed[index]), '胡萝卜旗的位置不正确。');
  const clean = { level: raw.level, roundId: raw.roundId, phase: raw.phase, mode: raw.mode, mines: [...raw.mines].sort((a, b) => a - b), revealed: [...raw.revealed], flags: [...raw.flags], first: raw.first, exploded: raw.exploded, elapsedMs: raw.elapsedMs };
  if (raw.phase === 'ready') {
    check(raw.mines.length === 0 && raw.first === null && raw.exploded === null && !raw.revealed.some(Boolean) && raw.elapsedMs === 0, '尚未开始的扫雷存档不正确。');
  } else {
    check(raw.mines.length === mines && position(raw.first) && raw.revealed[raw.first], '扫雷首点或地洞数量不正确。');
    const safe = [raw.first, ...mineNeighbors(raw.first, raw.level)];
    check(safe.every(index => !raw.mines.includes(index)), '扫雷首点周围必须安全。');
    const openMines = raw.mines.filter(index => raw.revealed[index]), cleared = mineSafeCount(clean) === length - mines;
    if (raw.phase === 'lost') check(!cleared && position(raw.exploded) && openMines.length === 1 && openMines[0] === raw.exploded, '扫雷失败状态不正确。');
    else check(raw.exploded === null && openMines.length === 0 && cleared === (raw.phase === 'won'), '扫雷完成状态不正确。');
    if (raw.phase === 'won') check(raw.mines.every(index => raw.flags[index]), '已完成的扫雷标记不正确。');

  }
  return clean;
}
