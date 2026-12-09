/** Original rabbit treasure game. Pure rules: no canvas, clock, random loot or storage. */
export const MINING = Object.freeze({ width: 360, height: 440, originX: 180, originY: 77, restLength: 28, hookRadius: 4, maxAngle: 1.15, swingSpeed: .85, castSpeed: 280, emptySpeed: 320, seconds: 60, levels: 3 });
export const TREASURES = Object.freeze({
  carrot: Object.freeze({ name: '胡萝卜', radius: 16, value: 100, speed: 180 }),
  giant: Object.freeze({ name: '大胡萝卜', radius: 25, value: 240, speed: 90 }),
  gem: Object.freeze({ name: '薄荷宝石', radius: 12, value: 320, speed: 210 }),
  chest: Object.freeze({ name: '星星宝箱', radius: 21, value: 420, speed: 105 }),
  stone: Object.freeze({ name: '小石头', radius: 22, value: 25, speed: 65 }),
  pouch: Object.freeze({ name: '幸运福袋', radius: 16, value: 180, speed: 130 }),
});
const LAYOUTS = [
  { name: '胡萝卜浅滩', target: 600, items: [['carrot', 57, 155], ['carrot', 144, 152], ['gem', 262, 157], ['carrot', 310, 205], ['stone', 109, 226], ['giant', 210, 246], ['pouch', 47, 280], ['gem', 299, 298], ['carrot', 159, 320], ['chest', 237, 379], ['giant', 76, 373], ['stone', 319, 386]] },
  { name: '薄荷水晶洞', target: 850, items: [['stone', 58, 161], ['gem', 132, 153], ['carrot', 252, 157], ['pouch', 308, 215], ['giant', 111, 241], ['stone', 205, 216], ['gem', 43, 291], ['chest', 278, 298], ['carrot', 170, 330], ['gem', 227, 386], ['chest', 76, 377], ['stone', 323, 387]] },
  { name: '星星藏宝地', target: 1100, items: [['carrot', 53, 157], ['stone', 141, 158], ['gem', 254, 151], ['gem', 315, 215], ['chest', 96, 240], ['giant', 211, 248], ['pouch', 45, 300], ['stone', 283, 291], ['gem', 158, 331], ['chest', 232, 386], ['giant', 79, 376], ['pouch', 321, 391]] },
];
const EPS = 1e-7;
const check = (condition, message) => { if (!condition) throw new Error(message); };
const number = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const integer = (value, min, max) => Number.isSafeInteger(value) && number(value, min, max);
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const totalValue = (level) => miningLevel(level).items.reduce((sum, item) => sum + item.value, 0);
export function miningLevel(level) {
  check(integer(level, 1, 3), '挖宝关卡不正确。');
  const layout = LAYOUTS[level - 1];
  return { name: layout.name, target: layout.target, items: layout.items.map(([kind, x, y], id) => ({ id, kind, x, y, ...TREASURES[kind] })) };
}
function restHook(state) { state.hook = { angle: 0, direction: 1, length: MINING.restLength, mode: 'swing', captured: null }; }
export function createMining(roundId = 'mining-new') {
  const state = { level: 1, score: 0, stageScore: 0, timeLeft: MINING.seconds, collected: [], hook: null, phase: 'ready', roundId };
  restHook(state); return state;
}
export function hookPoint(hook) { return { x: MINING.originX + Math.sin(hook.angle) * hook.length, y: MINING.originY + Math.cos(hook.angle) * hook.length }; }
export function hookLimit(angle) {
  const dx = Math.sin(angle), dy = Math.cos(angle);
  return Math.min((MINING.height - 6 - MINING.originY) / dy, Math.abs(dx) < EPS ? Infinity : (MINING.width / 2 - 6) / Math.abs(dx));
}
/** First intersection along the ray, expanded by the hook radius. */
export function hookTargetDistance(angle, item) {
  const dx = Math.sin(angle), dy = Math.cos(angle), x = item.x - MINING.originX, y = item.y - MINING.originY;
  const projection = x * dx + y * dy, perpendicular = x * dy - y * dx;
  const radius = item.radius + MINING.hookRadius;
  if (projection < 0 || Math.abs(perpendicular) > radius) return null;
  return Math.max(MINING.restLength, projection - Math.sqrt(Math.max(0, radius ** 2 - perpendicular ** 2)));
}
export function aimedTreasure(state) {
  let best = null;
  for (const item of miningLevel(state.level).items) {
    if (state.collected.includes(item.id)) continue;
    const distance = hookTargetDistance(state.hook.angle, item);
    if (distance !== null && distance <= hookLimit(state.hook.angle) && (!best || distance < best.distance)) best = { ...item, distance };
  }
  return best;
}
export function startMining(state) {
  const next = structuredClone(state);
  if (['ready', 'paused'].includes(next.phase)) next.phase = 'running';
  return next;
}
export function pauseMining(state) {
  const next = structuredClone(state);
  if (next.phase === 'running') next.phase = 'paused';
  return next;
}
export function shootMining(state) {
  const next = structuredClone(state);
  if (next.phase === 'running' && next.hook.mode === 'swing') next.hook.mode = 'extending';
  return next;
}
export function nextMiningLevel(state) {
  if (state.phase !== 'cleared') return structuredClone(state);
  const next = { ...structuredClone(state), level: state.level + 1, stageScore: 0, timeLeft: MINING.seconds, collected: [], phase: 'ready' };
  restHook(next); return next;
}
function swing(hook, seconds) {
  hook.angle += hook.direction * MINING.swingSpeed * seconds;
  if (hook.angle > MINING.maxAngle) { hook.angle = 2 * MINING.maxAngle - hook.angle; hook.direction = -1; }
  if (hook.angle < -MINING.maxAngle) { hook.angle = -2 * MINING.maxAngle - hook.angle; hook.direction = 1; }
}
export function stepMining(state, seconds) {
  check(number(seconds, 0, .05), '挖宝时间步不正确。');
  const next = structuredClone(state);
  if (next.phase !== 'running' || seconds === 0) return next;
  const items = miningLevel(next.level).items;
  let remaining = Math.min(seconds, next.timeLeft);
  for (let event = 0; event < 4 && remaining > EPS && next.phase === 'running'; event++) {
    const hook = next.hook;
    let elapsed = remaining;
    if (hook.mode === 'swing') swing(hook, elapsed);
    else if (hook.mode === 'extending') {
      const limit = hookLimit(hook.angle);
      let arrival = limit, captured = null;
      for (const item of items) {
        if (next.collected.includes(item.id)) continue;
        const distance = hookTargetDistance(hook.angle, item);
        if (distance !== null && distance >= hook.length - EPS && distance <= arrival + EPS) { arrival = distance; captured = item.id; }
      }
      const duration = Math.max(0, (arrival - hook.length) / MINING.castSpeed);
      elapsed = Math.min(remaining, duration);
      hook.length = Math.min(arrival, hook.length + MINING.castSpeed * elapsed);
      if (duration <= remaining + EPS) { hook.mode = 'retracting'; hook.captured = captured; }
    } else {
      const item = hook.captured === null ? null : items[hook.captured];
      const speed = item?.speed ?? MINING.emptySpeed;
      const duration = Math.max(0, (hook.length - MINING.restLength) / speed);
      elapsed = Math.min(remaining, duration);
      hook.length = Math.max(MINING.restLength, hook.length - speed * elapsed);
      if (duration <= remaining + EPS) {
        if (item) { next.collected.push(item.id); next.stageScore += item.value; next.score += item.value; }
        hook.mode = 'swing'; hook.captured = null;
        if (next.stageScore >= miningLevel(next.level).target) { next.phase = next.level === 3 ? 'won' : 'cleared'; restHook(next); }
      }
    }
    remaining = Math.max(0, remaining - elapsed);
    next.timeLeft = Math.max(0, next.timeLeft - elapsed);
  }
  // An unfinished haul is not credited after the clock stops. Offline time is never supplied here.
  if (next.phase === 'running' && next.timeLeft <= EPS) { next.timeLeft = 0; next.phase = 'lost'; restHook(next); }
  return next;
}
export function validateMining(raw) {
  if (raw === null || raw === undefined) return null;
  check(object(raw) && integer(raw.level, 1, 3) && ['ready', 'running', 'paused', 'cleared', 'won', 'lost'].includes(raw.phase), '挖宝关卡或状态不正确。');
  const layout = miningLevel(raw.level);
  check(Array.isArray(raw.collected) && raw.collected.length <= layout.items.length && raw.collected.every(id => integer(id, 0, layout.items.length - 1)) && new Set(raw.collected).size === raw.collected.length, '挖宝收藏记录不正确。');
  const stageScore = raw.collected.reduce((sum, id) => sum + layout.items[id].value, 0);
  check(raw.stageScore === stageScore && number(raw.timeLeft, 0, MINING.seconds), '挖宝关卡得分或剩余时间不正确。');
  let previousMin = 0, previousMax = 0;
  for (let level = 1; level < raw.level; level++) { previousMin += miningLevel(level).target; previousMax += totalValue(level); }
  check(integer(raw.score, stageScore + previousMin, stageScore + previousMax), '挖宝总分不正确。');
  const h = raw.hook;
  check(object(h) && number(h.angle, -MINING.maxAngle - EPS, MINING.maxAngle + EPS) && [-1, 1].includes(h.direction) && ['swing', 'extending', 'retracting'].includes(h.mode), '挖宝钩爪方向或状态不正确。');
  check(number(h.length, MINING.restLength - EPS, hookLimit(h.angle) + EPS), '挖宝绳长不正确。');
  check(h.captured === null || (h.mode === 'retracting' && integer(h.captured, 0, layout.items.length - 1) && !raw.collected.includes(h.captured)), '挖宝钩爪抓取记录不正确。');
  if (h.captured !== null) {
    const distance = hookTargetDistance(h.angle, layout.items[h.captured]);
    check(distance !== null && h.length <= distance + EPS, '抓取物品不在钩爪路线上。');
  }
  if (h.mode === 'swing') check(Math.abs(h.length - MINING.restLength) <= EPS && h.captured === null, '摆动钩爪未归位。');
  const cleared = stageScore >= layout.target;
  if (raw.phase === 'won') check(raw.level === 3 && cleared, '挖宝通关状态不正确。');
  else if (raw.phase === 'cleared') check(raw.level < 3 && cleared, '挖宝过关状态不正确。');
  else check(!cleared, '挖宝尚未结算过关。');
  if (raw.phase === 'lost') check(raw.timeLeft === 0, '挖宝结束时间不正确。');
  else if (!['cleared', 'won'].includes(raw.phase)) check(raw.timeLeft > 0, '挖宝剩余时间不正确。');
  if (['ready', 'cleared', 'won', 'lost'].includes(raw.phase)) check(h.mode === 'swing', '挖宝等待状态不正确。');
  if (raw.phase === 'ready') check(stageScore === 0 && raw.timeLeft === MINING.seconds, '挖宝新关卡状态不正确。');
  check(typeof raw.roundId === 'string' && /^[a-zA-Z0-9:_-]{1,100}$/.test(raw.roundId), '挖宝本局编号不正确。');
  return { level: raw.level, score: raw.score, stageScore, timeLeft: raw.timeLeft, collected: [...raw.collected], hook: { angle: h.angle, direction: h.direction, length: h.length, mode: h.mode, captured: h.captured }, phase: raw.phase, roundId: raw.roundId };
}
export function resumeMiningSnapshot(raw) { return raw ? pauseMining(validateMining(raw)) : createMining(); }
