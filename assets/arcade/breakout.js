/** Fixed logical board and swept collisions, independent of canvas / browser clocks. */
export const BREAKOUT = Object.freeze({ width: 360, height: 420, radius: 6, paddleWidth: 78, paddleHeight: 11, paddleY: 385, paddleSpeed: 330, columns: 8, rows: 4, maxSpeed: 430, maxLives: 3, levels: 3 });
const EPSILON = 1e-7;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const check = (condition, message) => { if (!condition) throw new Error(message); };
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const counter = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
const point = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const addScore = (state, amount) => { state.score = Math.min(1000000, state.score + amount); };

export function breakoutBricks(level) {
  check([1, 2, 3].includes(level), '打砖块关卡不正确。');
  return Array.from({ length: 32 }, (_, id) => {
    const row = Math.floor(id / 8), column = id % 8;
    const missing = level === 2 && row === 0 && [0, 7].includes(column);
    const hp = missing ? 0 : level >= 2 && row < level - 1 ? 2 : 1;
    return { id, row, x: 15 + column * 42, y: 56 + row * 22, width: 36, height: 15, hp };
  });
}
function parkBall(state) {
  state.ball = { x: state.paddleX, y: BREAKOUT.paddleY - BREAKOUT.radius - 2, vx: 0, vy: 0 };
}
export function createBreakout(roundId = 'breakout-new') {
  const state = { level: 1, bricks: breakoutBricks(1).map((brick) => brick.hp), paddleX: 180, ball: null, score: 0, lives: 3, phase: 'ready', roundId };
  parkBall(state);
  return state;
}
export function setBreakoutPaddle(state, x) {
  check(Number.isFinite(x), '挡板位置不正确。');
  const next = structuredClone(state);
  next.paddleX = clamp(x, BREAKOUT.paddleWidth / 2, BREAKOUT.width - BREAKOUT.paddleWidth / 2);
  if (next.phase === 'ready') parkBall(next);
  return next;
}
export function launchBreakout(state) {
  const next = structuredClone(state);
  if (next.phase === 'paused') { next.phase = 'running'; return next; }
  if (next.phase !== 'ready') return next;
  const speed = 240 + (next.level - 1) * 35;
  next.ball.vx = speed * .36;
  next.ball.vy = -Math.sqrt(speed ** 2 - next.ball.vx ** 2);
  next.phase = 'running';
  return next;
}
export function pauseBreakout(state) {
  const next = structuredClone(state);
  if (next.phase === 'running') next.phase = 'paused';
  return next;
}
export function resumeBreakoutSnapshot(raw) {
  return raw ? pauseBreakout(validateBreakout(raw)) : createBreakout();
}
export function validateBreakout(raw) {
  if (raw === null || raw === undefined) return null;
  check(object(raw) && [1, 2, 3].includes(raw.level) && ['ready', 'running', 'paused', 'won', 'lost'].includes(raw.phase), '打砖块关卡或状态不正确。');
  const layout = breakoutBricks(raw.level);
  check(Array.isArray(raw.bricks) && raw.bricks.length === 32 && raw.bricks.every((hp, i) => counter(hp, layout[i].hp)), '打砖块砖块记录不正确。');
  check(counter(raw.score, 1000000) && counter(raw.lives, 3), '打砖块得分或机会次数不正确。');
  check(point(raw.paddleX, 39, 321), '打砖块挡板位置不正确。');
  const ball = raw.ball;
  check(object(ball) && point(ball.x, 6 - EPSILON, 354 + EPSILON) && point(ball.y, 6 - EPSILON, 426 + EPSILON) && point(ball.vx, -430, 430) && point(ball.vy, -430, 430), '打砖块小球数据不正确。');
  const moving = ['running', 'paused'].includes(raw.phase);
  const speed = Math.hypot(ball.vx, ball.vy);
  check(moving ? speed >= 120 && speed <= BREAKOUT.maxSpeed + EPSILON : speed === 0, '打砖块小球速度不正确。');
  const cleared = raw.bricks.every((hp) => hp === 0);
  check(raw.phase === 'won' ? raw.level === 3 && cleared && raw.lives > 0 : !cleared, '打砖块通关状态不正确。');
  check(raw.phase === 'lost' ? raw.lives === 0 : raw.lives > 0, '打砖块剩余机会不正确。');
  if (raw.phase === 'ready') check(ball.x === raw.paddleX && ball.y === BREAKOUT.paddleY - BREAKOUT.radius - 2, '打砖块发球位置不正确。');
  check(typeof raw.roundId === 'string' && /^[a-zA-Z0-9:_-]{1,100}$/.test(raw.roundId), '打砖块本局编号不正确。');
  return { level: raw.level, bricks: [...raw.bricks], paddleX: raw.paddleX, ball: { x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy }, score: raw.score, lives: raw.lives, phase: raw.phase, roundId: raw.roundId };
}

/** Ray vs radius-expanded rectangle. Earliest entry avoids tunneling at any allowed speed. */
export function sweepBreakoutBall(ball, rect, seconds) {
  let entry = -Infinity, exit = Infinity, nx = 0, ny = 0;
  for (const [axis, velocity, low, high] of [
    ['x', ball.vx, rect.x - 6, rect.x + rect.width + 6],
    ['y', ball.vy, rect.y - 6, rect.y + rect.height + 6],
  ]) {
    if (Math.abs(velocity) < EPSILON) { if (ball[axis] < low || ball[axis] > high) return null; continue; }
    const a = (low - ball[axis]) / velocity, b = (high - ball[axis]) / velocity;
    const enter = Math.min(a, b), leave = Math.max(a, b);
    if (enter > entry + EPSILON) { entry = enter; nx = axis === 'x' ? -Math.sign(velocity) : 0; ny = axis === 'y' ? -Math.sign(velocity) : 0; }
    else if (Math.abs(enter - entry) < EPSILON) { if (axis === 'x') nx = -Math.sign(velocity); else ny = -Math.sign(velocity); }
    exit = Math.min(exit, leave);
  }
  if (entry < -EPSILON || entry > seconds + EPSILON || exit < Math.max(0, entry)) return null;
  return { time: Math.max(0, entry), nx, ny };
}
function paddleBounce(state) {
  const speed = Math.min(BREAKOUT.maxSpeed, Math.hypot(state.ball.vx, state.ball.vy) + 3);
  const offset = clamp((state.ball.x - state.paddleX) / (BREAKOUT.paddleWidth / 2), -1, 1);
  let vx = Math.sin(offset * Math.PI / 3) * speed;
  if (Math.abs(vx) < speed * .16) vx = Math.sign(vx || state.ball.vx || 1) * speed * .16;
  state.ball.vx = vx;
  state.ball.vy = -Math.sqrt(speed ** 2 - vx ** 2);
}
export function stepBreakout(state, seconds, direction = 0) {
  check(Number.isFinite(seconds) && seconds >= 0 && seconds <= .05 && [-1, 0, 1].includes(direction), '打砖块时间步或方向不正确。');
  const next = setBreakoutPaddle(state, state.paddleX + direction * BREAKOUT.paddleSpeed * seconds);
  if (next.phase !== 'running' || seconds === 0) return next;
  let remaining = seconds;
  for (let contact = 0; contact < 8 && remaining > EPSILON; contact++) {
    const ball = next.ball;
    let nearest = null;
    const offer = (hit, type, id = null) => {
      if (hit && hit.time >= -EPSILON && hit.time <= remaining + EPSILON && (!nearest || hit.time < nearest.time - EPSILON)) nearest = { ...hit, type, id };
    };
    if (ball.vx < 0) offer({ time: (6 - ball.x) / ball.vx, nx: 1, ny: 0 }, 'wall');
    if (ball.vx > 0) offer({ time: (354 - ball.x) / ball.vx, nx: -1, ny: 0 }, 'wall');
    if (ball.vy < 0) offer({ time: (6 - ball.y) / ball.vy, nx: 0, ny: 1 }, 'wall');
    if (ball.vy > 0) {
      offer({ time: (426 - ball.y) / ball.vy, nx: 0, ny: -1 }, 'miss');
      const hit = sweepBreakoutBall(ball, { x: next.paddleX - 39, y: BREAKOUT.paddleY, width: 78, height: 11 }, remaining);
      if (hit?.ny === -1 && ball.y <= BREAKOUT.paddleY - 6 + EPSILON) offer(hit, 'paddle');
    }
    for (const brick of breakoutBricks(next.level)) if (next.bricks[brick.id] > 0) offer(sweepBreakoutBall(ball, brick, remaining), 'brick', brick.id);
    const travel = nearest ? Math.max(0, nearest.time) : remaining;
    ball.x += ball.vx * travel; ball.y += ball.vy * travel;
    remaining -= travel;
    if (!nearest) break;
    if (nearest.type === 'miss') {
      next.lives--;
      next.phase = next.lives > 0 ? 'ready' : 'lost';
      parkBall(next);
      break;
    }
    if (nearest.type === 'paddle') paddleBounce(next);
    else {
      if (nearest.nx) ball.vx *= -1;
      if (nearest.ny) ball.vy *= -1;
      if (nearest.type === 'brick') {
        next.bricks[nearest.id]--;
        addScore(next, 10);
        if (next.bricks.every((hp) => hp === 0)) {
          addScore(next, 100);
          if (next.level === 3) { next.phase = 'won'; addScore(next, next.lives * 30); parkBall(next); }
          else { next.level++; next.bricks = breakoutBricks(next.level).map((brick) => brick.hp); next.phase = 'ready'; parkBall(next); }
          break;
        }
      }
    }
    // Separate from the contact along the new velocity, without adding game time.
    ball.x += Math.sign(ball.vx) * EPSILON;
    ball.y += Math.sign(ball.vy) * EPSILON;
    remaining = Math.max(0, remaining - EPSILON);
    ball.x = clamp(ball.x, 6, 354); ball.y = Math.max(6, ball.y);
  }
  return next;
}
