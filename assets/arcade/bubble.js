/** Original bubble puzzle: hex cells, swept ray collisions, finite shots, no clocks or lives. */
export const BUBBLE = Object.freeze({ width: 360, height: 500, radius: 15, cols: 11, rows: 12, top: 50, rowHeight: 15 * Math.sqrt(3), left: 15, right: 345, launcherX: 180, launcherY: 450, speed: 540, maxAngle: 72, maxShots: 10000 });
export const BUBBLE_COLORS = Object.freeze({ 1: { name: '薄荷叶', fill: '#b7d5b1', stroke: '#618568', mark: 'leaf' }, 2: { name: '桃子胡萝卜', fill: '#efc0a6', stroke: '#ac755e', mark: 'carrot' }, 3: { name: '奶油星星', fill: '#efdda1', stroke: '#a58a50', mark: 'star' }, 4: { name: '紫色月亮', fill: '#d8c7e8', stroke: '#8e76ab', mark: 'moon' }, 5: { name: '蓝色水滴', fill: '#b7d7e1', stroke: '#6b91a2', mark: 'drop' } });
export const BUBBLE_LEVELS = Object.freeze({
  meadow: Object.freeze({ name: '晨露花园', rows: 4, colors: 3, coins: 3, note: '三种小泡泡，先试试同色消除和悬空掉落。' }),
  cloud: Object.freeze({ name: '薄荷云朵', rows: 5, colors: 4, coins: 4, note: '四种颜色，借一借墙壁，去够侧边的小泡泡。' }),
  stars: Object.freeze({ name: '星星庭院', rows: 6, colors: 5, coins: 5, note: '五种颜色，先拆支点，让整串泡泡轻轻落下。' }),
});
const clone = value => structuredClone(value);
const check = (ok, message) => { if (!ok) throw Error(`泡泡龙${message}。`); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const finite = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
export function bubbleLevel(key) { check(Object.hasOwn(BUBBLE_LEVELS, key), '关卡不正确'); return BUBBLE_LEVELS[key]; }
export function validBubbleCell(index) {
  if (!integer(index, 0, BUBBLE.cols * BUBBLE.rows - 1)) return false;
  const row = Math.floor(index / BUBBLE.cols), col = index % BUBBLE.cols;
  return col < BUBBLE.cols - row % 2;
}
export function bubbleCenter(index) {
  check(validBubbleCell(index), '格子越界');
  const row = Math.floor(index / BUBBLE.cols), col = index % BUBBLE.cols;
  return { x: 30 + col * 30 + row % 2 * 15, y: BUBBLE.top + row * BUBBLE.rowHeight };
}
export function bubbleNeighbors(index) {
  check(validBubbleCell(index), '格子越界');
  const row = Math.floor(index / BUBBLE.cols), col = index % BUBBLE.cols, shift = row % 2 ? 0 : -1;
  return [[row, col - 1], [row, col + 1], [row - 1, col + shift], [row - 1, col + shift + 1], [row + 1, col + shift], [row + 1, col + shift + 1]]
    .filter(([r, c]) => r >= 0 && r < BUBBLE.rows && c >= 0 && c < BUBBLE.cols - r % 2)
    .map(([r, c]) => r * BUBBLE.cols + c);
}
export function initialBubbleCells(level = 'meadow') {
  const config = bubbleLevel(level);
  return Array.from({ length: BUBBLE.cols * BUBBLE.rows }, (_, i) => {
    const row = Math.floor(i / BUBBLE.cols), col = i % BUBBLE.cols;
    return row < config.rows && validBubbleCell(i) ? (Math.floor(col / 3) + Math.floor(row / 2)) % config.colors + 1 : 0;
  });
}
function flood(cells, seeds, allow = () => true) {
  const seen = new Set(), queue = seeds.filter(i => cells[i] && allow(i));
  for (const i of queue) seen.add(i);
  for (let at = 0; at < queue.length; at++) for (const n of bubbleNeighbors(queue[at])) {
    if (cells[n] && !seen.has(n) && allow(n)) { seen.add(n); queue.push(n); }
  }
  return seen;
}
export function bubbleGroup(cells, index) { return cells[index] ? [...flood(cells, [index], i => cells[i] === cells[index])] : []; }
export function floatingBubbles(cells) {
  const anchored = flood(cells, Array.from({ length: BUBBLE.cols }, (_, i) => i));
  return cells.flatMap((color, i) => color && !anchored.has(i) ? [i] : []);
}
function advanceRandom(seed) { let x = seed >>> 0; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return x >>> 0; }
function drawColor(cells, seed) {
  const colors = [...new Set(cells.filter(Boolean))].sort((a, b) => a - b), rng = advanceRandom(seed);
  return { color: colors[rng % colors.length] ?? 1, rng };
}
export function createBubble(level = 'meadow', roundId = 'bubble-round', seed = 123456789) {
  bubbleLevel(level); check(integer(seed, 1, 0xffffffff), '随机种子不正确');
  const cells = initialBubbleCells(level), first = drawColor(cells, seed), next = drawColor(cells, first.rng);
  return { level, cells, current: first.color, next: next.color, rng: next.rng, angle: 0, shot: null, phase: 'ready', score: 0, shots: 0, removed: 0, dropped: 0, undo: null, roundId };
}
export function aimBubble(state, degrees) {
  if (!Number.isFinite(degrees)) return state;
  if (state.shot || ['won', 'stuck'].includes(state.phase)) return state;
  return { ...state, angle: Math.max(-BUBBLE.maxAngle, Math.min(BUBBLE.maxAngle, degrees)) };
}
export function startBubble(state) { return ['ready', 'paused'].includes(state.phase) ? { ...state, phase: 'playing' } : state; }
export function pauseBubble(state) { return state.phase === 'playing' ? { ...state, phase: 'paused' } : state; }
export function swapBubble(state) { return !state.shot && ['ready', 'playing', 'paused'].includes(state.phase) ? { ...state, current: state.next, next: state.current } : state; }
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Earliest ray/circle collision, not endpoint sampling: a fast shot cannot cross a bubble. */
export function traceBubble(cells, degrees) {
  check(finite(degrees, -BUBBLE.maxAngle, BUBBLE.maxAngle), '瞄准角度不正确');
  const angle = degrees * Math.PI / 180;
  let origin = { x: BUBBLE.launcherX, y: BUBBLE.launcherY }, dx = Math.sin(angle), dy = -Math.cos(angle), bounces = 0;
  const path = [{ ...origin }];
  const finish = (end, hit, candidates) => {
    path.push(end);
    const target = candidates.filter(i => !cells[i]).sort((a, b) => distance(bubbleCenter(a), end) - distance(bubbleCenter(b), end) || a - b)[0] ?? null;
    return { path, target, hit, bounces, length: path.slice(1).reduce((sum, p, i) => sum + distance(path[i], p), 0) };
  };
  for (let turns = 0; turns < 8; turns++) {
    const ceiling = (BUBBLE.top - origin.y) / dy;
    const wall = Math.abs(dx) < 1e-10 ? Infinity : ((dx > 0 ? BUBBLE.right : BUBBLE.left) - origin.x) / dx;
    let travel = Math.min(ceiling, wall), hit = null;
    for (let i = 0; i < cells.length; i++) {
      if (!cells[i]) continue;
      const center = bubbleCenter(i), x = origin.x - center.x, y = origin.y - center.y;
      const dot = x * dx + y * dy, discriminant = dot * dot - (x * x + y * y - 4 * BUBBLE.radius ** 2);
      if (discriminant < -1e-8) continue;
      const t = -dot - Math.sqrt(Math.max(0, discriminant));
      if (t >= -1e-7 && t <= travel + 1e-7) { travel = Math.max(0, t); hit = i; }
    }
    const end = { x: origin.x + dx * travel, y: origin.y + dy * travel };
    if (hit !== null) return finish(end, hit, bubbleNeighbors(hit));
    if (ceiling <= wall + 1e-7) return finish(end, null, Array.from({ length: BUBBLE.cols }, (_, i) => i));
    path.push(end); bounces++; origin = end; dx = -dx;
  }
  return { path, target: null, hit: null, bounces, length: 0 }; // Defensive finite limit; angle bounds allow at most four reflections.
}
export function bubbleShotPoint(trace, progress) {
  let remaining = Math.max(0, progress);
  for (let i = 1; i < trace.path.length; i++) {
    const a = trace.path[i - 1], b = trace.path[i], length = distance(a, b);
    if (remaining <= length) { const t = length ? remaining / length : 0; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
    remaining -= length;
  }
  return { ...trace.path.at(-1) };
}
export function settleBubble(cells, target, color) {
  check(validBubbleCell(target) && !cells[target] && integer(color, 1, 5), '落点不正确');
  const next = [...cells]; next[target] = color;
  const group = bubbleGroup(next, target), removed = group.length >= 3 ? group : [];
  for (const i of removed) next[i] = 0;
  const dropped = removed.length ? floatingBubbles(next) : [];
  for (const i of dropped) next[i] = 0;
  return { cells: next, removed, dropped, points: removed.length * 10 + dropped.length * 20 };
}
function nextAmmo(cells, next, rng) {
  const present = [...new Set(cells.filter(Boolean))];
  const first = present.includes(next) ? { color: next, rng } : drawColor(cells, rng);
  const following = drawColor(cells, first.rng);
  return { current: first.color, next: following.color, rng: following.rng };
}
function snapshot(state) {
  return Object.fromEntries(['cells', 'current', 'next', 'rng', 'angle', 'score', 'shots', 'removed', 'dropped'].map(key => [key, clone(state[key])]));
}
export function fireBubble(state) {
  if (state.phase !== 'playing' || state.shot || state.shots >= BUBBLE.maxShots) return state;
  const trace = traceBubble(state.cells, state.angle);
  if (trace.target === null) return state;
  return { ...state, undo: snapshot(state), shots: state.shots + 1, shot: { color: state.current, angle: state.angle, distance: 0 } };
}
export function stepBubble(state, elapsedMs) {
  if (state.phase !== 'playing' || !Number.isFinite(elapsedMs) || elapsedMs <= 0) return state;
  const ms = Math.min(100, elapsedMs), next = { ...state };
  if (!state.shot) return next;
  const trace = traceBubble(state.cells, state.shot.angle), travelled = state.shot.distance + BUBBLE.speed * ms / 1000;
  if (travelled < trace.length) return { ...next, shot: { ...state.shot, distance: travelled } };
  const result = settleBubble(state.cells, trace.target, state.shot.color);
  Object.assign(next, { cells: result.cells, removed: state.removed + result.removed.length, dropped: state.dropped + result.dropped.length, score: state.score + result.points, shot: null });
  if (!next.cells.some(Boolean)) { next.phase = 'won'; next.undo = null; return next; }
  // Preserve a valid preview; never serve a color that vanished from the board.
  Object.assign(next, nextAmmo(next.cells, state.next, state.rng));
  if (next.cells.slice((BUBBLE.rows - 1) * BUBBLE.cols).some(Boolean) || next.shots >= BUBBLE.maxShots) next.phase = 'stuck';
  return next;
}
export function undoBubble(state) {
  if (!state.undo || state.phase === 'won') return state;
  const next = { ...state, ...clone(state.undo), undo: null, shot: null, phase: 'playing' };
  if (state.phase === 'paused') next.phase = 'paused';
  return next; // A free one-shot retry, never a reward loop.
}
function validateCells(cells, level) {
  check(Array.isArray(cells) && cells.length === BUBBLE.cols * BUBBLE.rows && cells.every((v, i) => integer(v, 0, bubbleLevel(level).colors) && (validBubbleCell(i) || v === 0)), '棋盘不正确');
  check(floatingBubbles(cells).length === 0, '棋盘有未落下的悬空泡泡'); return [...cells];
}
function validateFrame(raw, level, flying) {
  check(object(raw), '记录不完整'); const cells = validateCells(raw.cells, level);
  check(integer(raw.current, 1, bubbleLevel(level).colors) && integer(raw.next, 1, bubbleLevel(level).colors), '发射颜色不正确');
  check(!cells.some(Boolean) || cells.includes(raw.current) && cells.includes(raw.next), '发射颜色已不在棋盘上');
  check(integer(raw.rng, 1, 0xffffffff) && finite(raw.angle, -BUBBLE.maxAngle, BUBBLE.maxAngle), '瞄准或随机记录不正确');
  for (const key of ['shots', 'removed', 'dropped']) check(integer(raw[key], 0, BUBBLE.maxShots + 150), '数量记录不正确');
  check(raw.shots <= BUBBLE.maxShots && integer(raw.score, 0, 1000000) && raw.score === raw.removed * 10 + raw.dropped * 20, '得分不正确');
  check(cells.filter(Boolean).length + raw.removed + raw.dropped + Number(flying) === initialBubbleCells(level).filter(Boolean).length + raw.shots, '消除记录与棋盘不一致');
  return { cells, current: raw.current, next: raw.next, rng: raw.rng, angle: raw.angle, score: raw.score, shots: raw.shots, removed: raw.removed, dropped: raw.dropped };
}
export function validateBubble(raw) {
  if (raw === null || raw === undefined) return null;
  check(object(raw), '存档不正确'); bubbleLevel(raw.level);
  check(['ready', 'playing', 'paused', 'won', 'stuck'].includes(raw.phase), '阶段不正确');
  check(typeof raw.roundId === 'string' && /^[a-zA-Z0-9:_-]{1,100}$/.test(raw.roundId), '局编号不正确');
  const frame = validateFrame(raw, raw.level, raw.shot !== null), empty = !frame.cells.some(Boolean);
  check((raw.phase === 'won') === empty, '通关状态不正确');
  const bottom = frame.cells.slice((BUBBLE.rows - 1) * BUBBLE.cols).some(Boolean) || frame.shots >= BUBBLE.maxShots && !raw.shot;
  check(raw.phase === 'stuck' ? bottom : raw.phase === 'won' || !bottom, '底线状态不正确');
  let shot = null, undo = null;
  if (raw.shot !== null) {
    check(object(raw.shot) && ['playing', 'paused'].includes(raw.phase) && raw.shot.color === frame.current && raw.shot.angle === frame.angle && finite(raw.shot.angle, -BUBBLE.maxAngle, BUBBLE.maxAngle), '飞行记录不正确');
    const trace = traceBubble(frame.cells, raw.shot.angle);
    check(trace.target !== null && finite(raw.shot.distance, 0, trace.length) && raw.shot.distance < trace.length, '飞行距离不正确');
    shot = { color: raw.shot.color, angle: raw.shot.angle, distance: raw.shot.distance };
  }
  if (raw.undo !== null) {
    undo = validateFrame(raw.undo, raw.level, false);
    check(undo.shots + 1 === frame.shots && undo.shots < BUBBLE.maxShots && undo.cells.some(Boolean) && !undo.cells.slice((BUBBLE.rows - 1) * BUBBLE.cols).some(Boolean), '悔球历史不连续');
    const trace = traceBubble(undo.cells, undo.angle);
    check(trace.target !== null, '悔球落点不正确');
    if (shot) {
      check(shot.angle === undo.angle && frame.current === undo.current && frame.next === undo.next && frame.rng === undo.rng && frame.score === undo.score && frame.removed === undo.removed && frame.dropped === undo.dropped && frame.cells.every((v, i) => v === undo.cells[i]), '飞行与悔球记录不一致');
    } else {
      const result = settleBubble(undo.cells, trace.target, undo.current);
      const ammo = nextAmmo(result.cells, undo.next, undo.rng);
      check(frame.rng === ammo.rng && (frame.current === ammo.current && frame.next === ammo.next || frame.current === ammo.next && frame.next === ammo.current), '悔球后随机或发射颜色不一致');
      check(frame.cells.every((v, i) => v === result.cells[i]) && frame.score === undo.score + result.points && frame.removed === undo.removed + result.removed.length && frame.dropped === undo.dropped + result.dropped.length, '悔球历史不是合法的一次发射');
    }
  }
  check(!shot || undo !== null, '飞行缺少起点记录');
  check(raw.phase !== 'won' || undo === null, '通关后不能悔球');
  if (raw.phase === 'ready') {
    const initial = initialBubbleCells(raw.level);
    check(frame.shots === 0 && undo === null && frame.cells.every((v, i) => v === initial[i]), '新局记录不正确');
  }
  return { level: raw.level, ...frame, shot, phase: raw.phase, undo, roundId: raw.roundId };
}
export function resumeBubbleSnapshot(raw) {
  const state = validateBubble(raw); return state && state.phase === 'playing' ? { ...state, phase: 'paused' } : state;
}
