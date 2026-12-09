/** Original local co-op platformer. Pure physics and rules; no DOM, clock or storage. */
export const COOP = Object.freeze({ width: 480, height: 360, floor: 330, playerWidth: 20, playerHeight: 28, speed: 145, gravity: 960, jumpSpeed: 370, crateSize: 30, maxTime: 31536000000 });
export const COOP_LEVELS = Object.freeze({
  brook: Object.freeze({ name: '月光溪谷', coins: 4 }),
  workshop: Object.freeze({ name: '蘑菇工坊', coins: 5 }),
  canopy: Object.freeze({ name: '星月树屋', coins: 6 }),
});
const LAYOUTS = {
  brook: {
    note: '月兔踩住蓝色踏板，星兔穿门去拉金色拉杆。门会永久打开，再一起收齐星星。',
    platforms: [{ x: 42, y: 268, w: 85, h: 9 }, { x: 280, y: 268, w: 64, h: 9 }],
    pools: [{ x: 181, y: 322, w: 39, h: 8, kind: 'star' }, { x: 331, y: 322, w: 47, h: 8, kind: 'moon' }],
    plates: [{ id: 'moon-plate', x: 140, y: 330, w: 32, kind: 'moon' }],
    gates: [{ id: 'brook-gate', x: 230, y: 136, w: 14, h: 194, plate: 'moon-plate', latch: 'brook-lever' }],
    levers: [{ id: 'brook-lever', x: 277, y: 330, w: 24, kind: 'star', gate: 'brook-gate' }],
    gems: [{ id: 'm1', x: 92, y: 249, kind: 'moon' }, { id: 's1', x: 201, y: 309, kind: 'star' }, { id: 'm2', x: 311, y: 249, kind: 'moon' }, { id: 's2', x: 444, y: 309, kind: 'star' }],
    doors: { moon: { x: 389, y: 290, w: 30, h: 40 }, star: { x: 438, y: 290, w: 30, h: 40 } }, crate: null,
  },
  workshop: {
    note: '把木箱推到浅绿踏板上，再穿门拉杆。接着星兔守住橙色踏板，让月兔打开第二道门。',
    platforms: [{ x: 59, y: 264, w: 79, h: 9 }, { x: 396, y: 264, w: 72, h: 9 }],
    pools: [{ x: 210, y: 322, w: 29, h: 8, kind: 'moon' }, { x: 350, y: 322, w: 27, h: 8, kind: 'star' }],
    plates: [{ id: 'crate-plate', x: 174, y: 330, w: 32, kind: 'crate' }, { id: 'star-plate', x: 319, y: 330, w: 28, kind: 'star' }],
    gates: [{ id: 'crate-gate', x: 248, y: 136, w: 14, h: 194, plate: 'crate-plate', latch: 'crate-lever' }, { id: 'star-gate', x: 384, y: 136, w: 14, h: 194, plate: 'star-plate', latch: 'star-lever' }],
    levers: [{ id: 'crate-lever', x: 288, y: 330, w: 24, kind: 'any', gate: 'crate-gate' }, { id: 'star-lever', x: 420, y: 330, w: 24, kind: 'moon', gate: 'star-gate' }],
    gems: [{ id: 's1', x: 98, y: 245, kind: 'star' }, { id: 'm1', x: 224, y: 309, kind: 'moon' }, { id: 's2', x: 361, y: 309, kind: 'star' }, { id: 'm2', x: 434, y: 245, kind: 'moon' }],
    doors: { moon: { x: 406, y: 290, w: 30, h: 40 }, star: { x: 444, y: 290, w: 30, h: 40 } }, crate: { x: 120 },
  },
  canopy: {
    note: '先由月兔守蓝色踏板，星兔开第一道门；再换星兔守橙色踏板，月兔开第二道门。别忘了平台上的星星。',
    platforms: [{ x: 58, y: 268, w: 80, h: 9 }, { x: 156, y: 268, w: 60, h: 9 }, { x: 350, y: 268, w: 48, h: 9 }, { x: 420, y: 264, w: 48, h: 9 }],
    pools: [{ x: 172, y: 322, w: 32, h: 8, kind: 'star' }, { x: 296, y: 322, w: 40, h: 8, kind: 'moon' }, { x: 373, y: 322, w: 22, h: 8, kind: 'star' }],
    plates: [{ id: 'moon-plate', x: 140, y: 330, w: 30, kind: 'moon' }, { id: 'star-plate', x: 341, y: 330, w: 29, kind: 'star' }],
    gates: [{ id: 'moon-gate', x: 220, y: 136, w: 14, h: 194, plate: 'moon-plate', latch: 'moon-lever' }, { id: 'star-gate', x: 400, y: 136, w: 14, h: 194, plate: 'star-plate', latch: 'star-lever' }],
    levers: [{ id: 'moon-lever', x: 267, y: 330, w: 24, kind: 'star', gate: 'moon-gate' }, { id: 'star-lever', x: 421, y: 330, w: 25, kind: 'moon', gate: 'star-gate' }],
    gems: [{ id: 's1', x: 95, y: 249, kind: 'star' }, { id: 'm1', x: 186, y: 249, kind: 'moon' }, { id: 's2', x: 377, y: 249, kind: 'star' }, { id: 'm2', x: 440, y: 245, kind: 'moon' }],
    doors: { moon: { x: 415, y: 290, w: 30, h: 40 }, star: { x: 449, y: 290, w: 30, h: 40 } }, crate: null,
  },
};
const EPS = 1e-6;
const check = (condition, message) => { if (!condition) throw new Error(message); };
const object = n => n !== null && typeof n === 'object' && !Array.isArray(n);
const number = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
const integer = (n, min, max) => Number.isSafeInteger(n) && number(n, min, max);
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
export function coopLevel(level) { check(Object.hasOwn(COOP_LEVELS, level), '森林同行关卡不正确。'); return { ...COOP_LEVELS[level], ...structuredClone(LAYOUTS[level]) }; }
export function playerBox(player) { return { x: player.x, y: player.y, w: COOP.playerWidth, h: COOP.playerHeight }; }
export function crateBox(state) { return state.crate ? { x: state.crate.x, y: COOP.floor - COOP.crateSize, w: COOP.crateSize, h: COOP.crateSize } : null; }
export function overlaps(a, b) { return a.x < b.x + b.w - EPS && a.x + a.w > b.x + EPS && a.y < b.y + b.h - EPS && a.y + a.h > b.y + EPS; }
const feetOn = (box, surface) => Math.abs(box.y + box.h - surface.y) <= EPS && box.x + box.w > surface.x + EPS && box.x < surface.x + surface.w - EPS;
const spawns = () => ({ moon: { x: 28, y: COOP.floor - COOP.playerHeight, vx: 0, vy: 0, grounded: true }, star: { x: 64, y: COOP.floor - COOP.playerHeight, vx: 0, vy: 0, grounded: true } });
export function createCoop(level = 'brook', roundId = 'coop-new') { const layout = coopLevel(level); return { level, players: spawns(), crate: layout.crate, collected: [], latched: [], elapsedMs: 0, retries: 0, phase: 'ready', roundId }; }
export function startCoop(state) { const next = structuredClone(state); if (['ready', 'paused'].includes(next.phase)) next.phase = 'playing'; return next; }
export function pauseCoop(state) { const next = structuredClone(state); if (next.phase === 'playing') next.phase = 'paused'; return next; }
export function retryCoop(state) { return { ...createCoop(state.level, state.roundId), elapsedMs: state.elapsedMs, retries: Math.min(1000000, state.retries + 1) }; }
export function platePressed(state, plate) {
  if (plate.kind === 'crate') { const crate = crateBox(state); return Boolean(crate && feetOn(crate, plate)); }
  return Object.entries(state.players).some(([kind, player]) => (plate.kind === 'any' || plate.kind === kind) && player.grounded && feetOn(playerBox(player), plate));
}
export function coopGates(state) {
  const layout = coopLevel(state.level);
  const crate = crateBox(state);
  return layout.gates.map(gate => ({ ...gate, open: state.latched.includes(gate.latch) || platePressed(state, layout.plates.find(plate => plate.id === gate.plate)) || Boolean(crate && overlaps(crate, gate)) }));
}
export function atCoopDoor(state, kind) {
  const player = state.players[kind], door = coopLevel(state.level).doors[kind];
  return player.grounded && player.x + COOP.playerWidth / 2 >= door.x && player.x + COOP.playerWidth / 2 <= door.x + door.w && Math.abs(player.y + COOP.playerHeight - COOP.floor) <= EPS;
}
export function coopComplete(state) { return state.collected.length === coopLevel(state.level).gems.length && atCoopDoor(state, 'moon') && atCoopDoor(state, 'star'); }
export function harmfulPool(kind, poolKind) { return poolKind === 'thorn' || kind !== poolKind; }
function horizontalLimit(box, dx, obstacles) {
  let x = clamp(box.x + dx, 0, COOP.width - box.w);
  for (const obstacle of obstacles) {
    if (box.y + box.h <= obstacle.y + EPS || box.y >= obstacle.y + obstacle.h - EPS) continue;
    if (dx > 0 && box.x + box.w <= obstacle.x + EPS && x + box.w > obstacle.x) x = Math.min(x, obstacle.x - box.w);
    if (dx < 0 && box.x >= obstacle.x + obstacle.w - EPS && x < obstacle.x + obstacle.w) x = Math.max(x, obstacle.x + obstacle.w);
  }
  return x;
}
function movePlayer(state, kind, input, dt, gates) {
  const player = state.players[kind], layout = coopLevel(state.level);
  const direction = Number(input.right === true) - Number(input.left === true);
  const box = playerBox(player), solids = gates.filter(gate => !gate.open);
  const crate = crateBox(state);
  player.vx = direction * COOP.speed;
  if (crate && direction && overlaps({ ...box, x: box.x + player.vx * dt }, crate)) {
    const target = horizontalLimit(crate, player.vx * dt, solids);
    // A crate cannot be pushed into the other rabbit, but rabbits can pass each other.
    const other = playerBox(state.players[kind === 'moon' ? 'star' : 'moon']);
    if (!overlaps({ ...crate, x: target }, other)) { state.crate.x = target; crate.x = target; }
  }
  player.x = horizontalLimit(box, player.vx * dt, crate ? [...solids, crate] : solids);
  const onPlatform = layout.platforms.some(platform => feetOn(playerBox(player), platform));
  if (input.down && onPlatform && player.grounded) { player.y += 1; player.vy = 60; player.grounded = false; }
  else if (input.jump && player.grounded) { player.vy = -COOP.jumpSpeed; player.grounded = false; }
  const oldFeet = player.y + COOP.playerHeight, oldHead = player.y;
  player.vy = Math.min(700, player.vy + COOP.gravity * dt);
  let y = player.y + player.vy * dt;
  player.grounded = false;
  if (player.vy >= 0) {
    const surfaces = [...(input.down ? [] : layout.platforms), ...solids, ...(crate ? [crate] : []), { x: 0, y: COOP.floor, w: COOP.width, h: 30 }];
    for (const surface of surfaces) {
      if (player.x + COOP.playerWidth > surface.x + EPS && player.x < surface.x + surface.w - EPS && oldFeet <= surface.y + EPS && y + COOP.playerHeight >= surface.y) { y = Math.min(y, surface.y - COOP.playerHeight); player.vy = 0; player.grounded = true; }
    }
  } else {
    for (const solid of [...solids, ...(crate ? [crate] : [])]) {
      if (player.x + COOP.playerWidth > solid.x + EPS && player.x < solid.x + solid.w - EPS && oldHead >= solid.y + solid.h - EPS && y < solid.y + solid.h) { y = Math.max(y, solid.y + solid.h); player.vy = 0; }
    }
  }
  if (y < 0) { y = 0; player.vy = Math.max(0, player.vy); }
  player.y = clamp(y, 0, COOP.floor - COOP.playerHeight);
}
/** Bounded fixed substep. jump is an edge pulse, not a held input; keys are never saved. */
export function stepCoop(state, inputs = {}, seconds = 1 / 120) {
  check(number(seconds, 0, 1 / 60), '森林同行时间步不正确。');
  const next = structuredClone(state);
  if (next.phase !== 'playing' || seconds === 0) return next;
  next.elapsedMs = Math.min(COOP.maxTime, next.elapsedMs + seconds * 1000);
  const gates = coopGates(next);
  for (const kind of ['moon', 'star']) movePlayer(next, kind, inputs[kind] ?? {}, seconds, gates);
  const layout = coopLevel(next.level);
  for (const lever of layout.levers) {
    if (!next.latched.includes(lever.id) && Object.entries(next.players).some(([kind, p]) => (lever.kind === 'any' || kind === lever.kind) && p.grounded && feetOn(playerBox(p), lever))) next.latched.push(lever.id);
  }
  // A released plate never crushes a rabbit. Closing gates gently place it on
  // the nearer side. They remain solid and cannot be jumped over from the platforms.
  for (const gate of coopGates(next).filter(gate => !gate.open)) for (const player of Object.values(next.players)) {
    if (overlaps(playerBox(player), gate)) { player.x = player.x + COOP.playerWidth / 2 < gate.x + gate.w / 2 ? gate.x - COOP.playerWidth : gate.x + gate.w; player.vx = 0;
      if (player.grounded && !feetOn(playerBox(player), { x: 0, y: COOP.floor, w: COOP.width }) && ![...layout.platforms, ...(crateBox(next) ? [crateBox(next)] : [])].some(surface => feetOn(playerBox(player), surface))) player.grounded = false;
    }
  }
  for (const [kind, player] of Object.entries(next.players)) {
    if (layout.pools.some(pool => harmfulPool(kind, pool.kind) && overlaps(playerBox(player), pool))) { const reset = retryCoop(next); reset.phase = 'paused'; return reset; }
    for (const gem of layout.gems) if (gem.kind === kind && !next.collected.includes(gem.id) && overlaps(playerBox(player), { x: gem.x - 8, y: gem.y - 8, w: 16, h: 16 })) next.collected.push(gem.id);
  }
  if (coopComplete(next)) { next.phase = 'won'; for (const p of Object.values(next.players)) p.vx = p.vy = 0; }
  return next;
}
export function validateCoop(raw) {
  if (raw === null || raw === undefined) return null;
  check(object(raw) && Object.hasOwn(COOP_LEVELS, raw.level) && ['ready', 'playing', 'paused', 'won'].includes(raw.phase), '森林同行关卡或状态不正确。');
  const layout = coopLevel(raw.level);
  check(object(raw.players), '森林同行角色不正确。');
  const players = {};
  for (const kind of ['moon', 'star']) {
    const p = raw.players[kind];
    check(object(p) && number(p.x, 0, COOP.width - COOP.playerWidth) && number(p.y, 0, COOP.floor - COOP.playerHeight) && number(p.vx, -COOP.speed, COOP.speed) && number(p.vy, -COOP.jumpSpeed, 700) && typeof p.grounded === 'boolean', '森林同行角色位置或速度不正确。');
    check(!p.grounded || p.vy === 0, '森林同行落地状态不正确。');
    players[kind] = { x: p.x, y: p.y, vx: p.vx, vy: p.vy, grounded: p.grounded };
  }
  const crate = layout.crate ? (check(object(raw.crate) && number(raw.crate.x, 0, COOP.width - COOP.crateSize), '森林同行木箱位置不正确。'), { x: raw.crate.x }) : (check(raw.crate === null, '本关没有木箱。'), null);
  const records = (values, allowed) => { check(Array.isArray(values) && values.length <= allowed.length && [...values].every(id => allowed.includes(id)) && new Set(values).size === values.length, '森林同行星星或机关记录不正确。'); return [...values]; };
  const collected = records(raw.collected, layout.gems.map(g => g.id)), latched = records(raw.latched, layout.levers.map(l => l.id));
  check(number(raw.elapsedMs, 0, COOP.maxTime) && integer(raw.retries, 0, 1000000), '森林同行用时或重试次数不正确。');
  check(typeof raw.roundId === 'string' && /^[a-zA-Z0-9:_-]{1,100}$/.test(raw.roundId), '森林同行本局编号不正确。');
  const clean = { level: raw.level, players, crate, collected, latched, elapsedMs: raw.elapsedMs, retries: raw.retries, phase: raw.phase, roundId: raw.roundId };
  const closed = coopGates(clean).filter(g => !g.open), crateRect = crateBox(clean);
  for (const [kind, player] of Object.entries(players)) {
    const box = playerBox(player);
    check(!closed.some(gate => overlaps(box, gate)) && (!crateRect || !overlaps(box, crateRect)), '森林同行角色与机关重叠。');
    check(!layout.pools.some(pool => harmfulPool(kind, pool.kind) && overlaps(box, pool)), '森林同行角色站在不安全的池子里。');
    if (player.grounded) check(Math.abs(player.y + COOP.playerHeight - COOP.floor) <= EPS || [...layout.platforms, ...closed, ...(crateRect ? [crateRect] : [])].some(surface => feetOn(box, surface)), '森林同行角色没有落脚平台。');
  }
  if (crateRect) check(!closed.some(gate => overlaps(crateRect, gate)), '森林同行木箱与机关重叠。');
  check((raw.phase === 'won') === coopComplete(clean), '森林同行出口或通关状态不正确。');
  if (raw.phase === 'ready') { const fresh = createCoop(raw.level, raw.roundId); check(JSON.stringify(players) === JSON.stringify(fresh.players) && JSON.stringify(crate) === JSON.stringify(fresh.crate) && !collected.length && !latched.length && (raw.retries > 0 || raw.elapsedMs === 0), '森林同行准备状态不正确。'); }
  return clean;
}
export function resumeCoopSnapshot(raw) { return raw ? pauseCoop(validateCoop(raw)) : createCoop(); }
export function formatCoopTime(ms) { if (ms === null || ms === undefined) return '—'; const seconds = Math.floor(ms / 1000); return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; }
