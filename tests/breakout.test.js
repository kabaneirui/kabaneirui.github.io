import test from 'node:test';
import assert from 'node:assert/strict';
import { BREAKOUT, breakoutBricks, createBreakout, validateBreakout, setBreakoutPaddle, launchBreakout, pauseBreakout, resumeBreakoutSnapshot, sweepBreakoutBall, stepBreakout } from '../assets/arcade/breakout.js';
import { createSave, validateSave, parseBackup, rewardCompletion } from '../assets/arcade/save-data.js';
import { createStore, STORAGE_KEY } from '../assets/arcade/store.js';

function moving(ball, level = 1) {
  const state = launchBreakout(createBreakout());
  state.level = level; state.bricks = breakoutBricks(level).map((b) => b.hp);
  state.ball = ball; return state;
}
function lastBrick(level = 1) {
  const state = moving({ x: 33, y: 144, vx: 0, vy: -240 }, level);
  state.bricks = Array(32).fill(0); state.bricks[24] = 1;
  return state;
}
function win(save, id = 'break-win', score = 1550) { return rewardCompletion(save, { game: 'breakout', roundId: id, puzzleKey: 'breakout:cozy', score }); }
function memoryStorage(initial = null) { let text = initial; return { getItem: () => text, setItem(key, value) { assert.equal(key, STORAGE_KEY); text = value; }, get text() { return text; } }; }

test('three original layouts have bounded geometry, known health and independent arrays', () => {
  for (const level of [1, 2, 3]) {
    const bricks = breakoutBricks(level);
    assert.equal(bricks.length, 32);
    assert.equal(new Set(bricks.map((b) => b.id)).size, 32);
    assert.ok(bricks.every((b) => b.x >= 0 && b.x + b.width <= 360 && b.y >= 0 && b.y + b.height < BREAKOUT.paddleY && b.hp <= 2));
  }
  assert.equal(breakoutBricks(2)[0].hp, 0);
  assert.equal(breakoutBricks(3)[0].hp, 2);
  const first = breakoutBricks(1); first[0].hp = 0;
  assert.equal(breakoutBricks(1)[0].hp, 1);
  for (const level of [0, 4, '1', null]) assert.throws(() => breakoutBricks(level));
});

test('new round is ready, three lives, centered ball, zero score and exact validation round trip', () => {
  const state = createBreakout('break-round');
  assert.equal(state.phase, 'ready'); assert.equal(state.score, 0); assert.equal(state.lives, 3);
  assert.equal(state.ball.x, state.paddleX); assert.equal(state.ball.vx, 0);
  assert.deepEqual(validateBreakout(state), state);
  assert.equal(validateBreakout(null), null);
  assert.equal(validateBreakout(undefined), null);
});

test('paddle clamps to either edge, ready ball follows it and old state is not mutated', () => {
  const original = createBreakout();
  const left = setBreakoutPaddle(original, -1000), right = setBreakoutPaddle(original, 1000);
  assert.equal(left.paddleX, 39); assert.equal(left.ball.x, 39);
  assert.equal(right.paddleX, 321); assert.equal(right.ball.x, 321);
  assert.equal(original.paddleX, 180);
  for (const x of [NaN, Infinity, '20']) assert.throws(() => setBreakoutPaddle(original, x));
});

test('launch and pause are immutable, paused / restored ball never moves without resume', () => {
  const ready = createBreakout();
  const running = launchBreakout(ready);
  assert.equal(running.phase, 'running'); assert.ok(running.ball.vy < 0);
  const paused = pauseBreakout(running);
  assert.equal(paused.phase, 'paused'); assert.equal(running.phase, 'running');
  assert.deepEqual(stepBreakout(paused, .05).ball, paused.ball);
  assert.deepEqual(resumeBreakoutSnapshot(running), paused);
  assert.deepEqual(resumeBreakoutSnapshot(paused), paused);
  assert.equal(launchBreakout(paused).phase, 'running');
  assert.equal(ready.phase, 'ready');
});

test('ordinary movement uses supplied elapsed time only and never offline wall-clock time', () => {
  const state = moving({ x: 180, y: 240, vx: 120, vy: -200 });
  const next = stepBreakout(state, .01);
  assert.equal(next.ball.x, 181.2); assert.equal(next.ball.y, 238);
  assert.deepEqual(stepBreakout(state, 0), state);
  assert.deepEqual(stepBreakout(pauseBreakout(state), .05).ball, state.ball);
  assert.deepEqual(state.ball, { x: 180, y: 240, vx: 120, vy: -200 });
});

test('time steps are bounded and input direction is validated before any state change', () => {
  for (const time of [-1, .051, Infinity, NaN, '0.02']) assert.throws(() => stepBreakout(createBreakout(), time));
  for (const direction of [2, null, 'left']) assert.throws(() => stepBreakout(createBreakout(), .01, direction));
  const next = stepBreakout(createBreakout(), .05, -1);
  assert.equal(next.paddleX, 163.5);
  assert.equal(next.ball.x, next.paddleX);
});

test('side and top wall reflections stay inside the board without freezing on a contact', () => {
  for (const ball of [
    { x: 7, y: 220, vx: -240, vy: -40 },
    { x: 353, y: 220, vx: 240, vy: -40 },
    { x: 180, y: 7, vx: 40, vy: -240 },
  ]) {
    const next = stepBreakout(moving(ball), .02);
    assert.ok(next.ball.x >= 6 && next.ball.x <= 354 && next.ball.y >= 6);
    if (ball.x === 7) assert.ok(next.ball.vx > 0);
    if (ball.x === 353) assert.ok(next.ball.vx < 0);
    if (ball.y === 7) assert.ok(next.ball.vy > 0);
    assert.deepEqual(validateBreakout(next), next);
  }
  const corner = stepBreakout(moving({ x: 7, y: 7, vx: -170, vy: -170 }), .02);
  assert.ok(corner.ball.vx > 0 && corner.ball.vy > 0);
});

test('swept collision finds earliest face, diagonal corner and ignores a receding ball', () => {
  const rect = { x: 40, y: 40, width: 20, height: 20 };
  assert.deepEqual(sweepBreakoutBall({ x: 50, y: 80, vx: 0, vy: -400 }, rect, .05), { time: .035, nx: 0, ny: 1 });
  assert.deepEqual(sweepBreakoutBall({ x: 24, y: 24, vx: 200, vy: 200 }, rect, .05), { time: .05, nx: -1, ny: -1 });
  assert.equal(sweepBreakoutBall({ x: 50, y: 80, vx: 0, vy: 400 }, rect, .05), null);
  assert.equal(sweepBreakoutBall({ x: 10, y: 80, vx: 0, vy: -400 }, rect, .05), null);
});

test('fast ball hits the lowest brick instead of tunneling through or hitting a farther row', () => {
  const state = moving({ x: 33, y: 144, vx: 0, vy: -430 });
  const next = stepBreakout(state, .05);
  assert.equal(next.bricks[24], 0); assert.equal(next.bricks[16], 1);
  assert.equal(next.score, 10); assert.ok(next.ball.vy > 0);
  assert.equal(state.bricks[24], 1); assert.equal(state.score, 0);
});

test('reinforced brick takes two distinct hits, awards points per hit, and cannot be hit again after removal', () => {
  let state = moving({ x: 75, y: 78, vx: 0, vy: -240 }, 2);
  state = stepBreakout(state, .01);
  assert.equal(state.bricks[1], 1); assert.equal(state.score, 10);
  state.ball = { x: 75, y: 78, vx: 0, vy: -240 };
  state = stepBreakout(state, .01);
  assert.equal(state.bricks[1], 0); assert.equal(state.score, 20);
  state.ball = { x: 75, y: 78, vx: 0, vy: -240 };
  state = stepBreakout(state, .01);
  assert.equal(state.score, 20);
});

test('paddle top reflects upward with controllable angle and a minimum horizontal component', () => {
  const center = stepBreakout(moving({ x: 180, y: 370, vx: 0, vy: 240 }), .05);
  const left = stepBreakout(moving({ x: 147, y: 370, vx: 0, vy: 240 }), .05);
  const right = stepBreakout(moving({ x: 213, y: 370, vx: 0, vy: 240 }), .05);
  assert.ok(center.ball.vy < 0 && center.ball.vx !== 0);
  assert.ok(left.ball.vx < 0 && right.ball.vx > 0);
  assert.ok([center, left, right].every((s) => Math.hypot(s.ball.vx, s.ball.vy) <= BREAKOUT.maxSpeed));
  const below = stepBreakout(moving({ x: 180, y: 399, vx: 0, vy: -240 }), .02);
  assert.ok(below.ball.vy < 0); assert.equal(below.ball.y, 394.2);
});

test('miss consumes only one life, parks the ball and waits for another explicit serve', () => {
  const state = moving({ x: 10, y: 425, vx: 0, vy: 240 });
  const next = stepBreakout(state, .05);
  assert.equal(next.lives, 2); assert.equal(next.phase, 'ready');
  assert.equal(next.ball.vx, 0); assert.equal(next.ball.x, next.paddleX);
  assert.equal(stepBreakout(next, .05).lives, 2);
  assert.deepEqual(validateBreakout(next), next);
});

test('last miss ends the round without silently starting again or removing score', () => {
  const state = moving({ x: 10, y: 425, vx: 0, vy: 240 });
  state.lives = 1; state.score = 50;
  const lost = stepBreakout(state, .05);
  assert.equal(lost.phase, 'lost'); assert.equal(lost.lives, 0); assert.equal(lost.score, 50);
  assert.deepEqual(launchBreakout(lost), lost);
  assert.deepEqual(validateBreakout(lost), lost);
});

test('last brick advances a level with bonus, preserves lives and round ID, and waits for serve', () => {
  const state = lastBrick(1);
  const next = stepBreakout(state, .01);
  assert.equal(next.level, 2); assert.equal(next.score, 110); assert.equal(next.lives, 3);
  assert.equal(next.phase, 'ready'); assert.equal(next.roundId, state.roundId);
  assert.deepEqual(next.bricks, breakoutBricks(2).map((b) => b.hp));
  assert.deepEqual(validateBreakout(next), next);
});

test('third level final brick wins with remaining-life bonus and no automatic movement afterwards', () => {
  const won = stepBreakout(lastBrick(3), .01);
  assert.equal(won.phase, 'won'); assert.equal(won.level, 3); assert.equal(won.score, 200);
  assert.ok(won.bricks.every((hp) => hp === 0));
  assert.deepEqual(stepBreakout(won, .05), won);
  assert.deepEqual(resumeBreakoutSnapshot(won), won);
});

test('deterministic paddle-following simulation clears all three layouts without invalid intermediate saves', () => {
  let state = createBreakout(); let frame = 0;
  for (; frame < 40000 && state.phase !== 'won'; frame++) {
    if (state.phase === 'ready') state = launchBreakout(state);
    state = stepBreakout(setBreakoutPaddle(state, state.ball.x), 1 / 120);
    if (frame % 200 === 0) assert.deepEqual(validateBreakout(state), state);
    assert.notEqual(state.phase, 'lost');
  }
  assert.equal(state.phase, 'won'); assert.equal(state.score, 1550); assert.equal(state.lives, 3);
});

test('maximum imported score remains bounded after hits and level / life bonuses', () => {
  const state = lastBrick(3); state.score = 1000000;
  const won = stepBreakout(state, .01);
  assert.equal(won.score, 1000000); assert.deepEqual(validateBreakout(won), won);
});

test('malformed boards, velocities, phases, positions and exhausted lives are rejected safely', () => {
  for (const change of [
    s => s.level = 4, s => s.bricks.pop(), s => s.bricks[0] = -1, s => s.bricks[0] = 2,
    s => s.bricks[0] = '1', s => s.paddleX = 0, s => s.paddleX = NaN,
    s => s.ball.x = Infinity, s => s.ball.y = -10, s => s.ball.vx = 431,
    s => s.ball.vx = 1, s => s.ball.x++, s => s.phase = 'running',
    s => s.phase = 'won', s => s.phase = 'lost', s => s.lives = 0,
    s => s.lives = 4, s => s.score = -1, s => s.score = 1000001,
    s => s.bricks.fill(0), s => s.roundId = '<script>', s => s.ball = null,
  ]) { const state = createBreakout(); change(state); assert.throws(() => validateBreakout(state)); }
  assert.throws(() => validateBreakout({}));
  const fast = moving({ x: 180, y: 200, vx: 430, vy: 430 });
  assert.throws(() => validateBreakout(fast), /速度/);
});

test('import whitelist strips arbitrary fields from game and ball and returns an isolated board', () => {
  const state = createBreakout(); state.payload = '<script>'; state.ball.secret = 'unexpected';
  const clean = validateBreakout(state);
  assert.equal(Object.hasOwn(clean, 'payload'), false); assert.equal(Object.hasOwn(clean.ball, 'secret'), false);
  clean.bricks[0] = 0; assert.equal(state.bricks[0], 1);
});

test('older v1 backups gain a null third game and zero records while keeping the entire pet and old progress', () => {
  const save = createSave(0); save.pet.name = '旧小兔'; save.pet.growth.xp = 12;
  save.stats.huarongWins = 7; save.stats.huarongBest.practice = 6;
  delete save.games.breakout; delete save.stats.breakoutWins; delete save.stats.breakoutBest;
  const restored = parseBackup(JSON.stringify(save));
  assert.equal(restored.games.breakout, null); assert.equal(restored.stats.breakoutWins, 0); assert.equal(restored.stats.breakoutBest, 0);
  assert.deepEqual(restored.pet, save.pet); assert.deepEqual(restored.settings, save.settings);
  assert.equal(restored.stats.huarongWins, 7); assert.equal(restored.stats.huarongBest.practice, 6);
});

test('new game snapshot, selected cabinet and records all round trip through the same v1 backup', () => {
  const save = createSave(0); save.settings.activeGame = 'breakout';
  save.games.breakout = pauseBreakout(stepBreakout(launchBreakout(createBreakout()), .05));
  save.stats.breakoutBest = 100;
  assert.deepEqual(parseBackup(JSON.stringify(save)), save);
  for (const change of [s => s.stats.breakoutWins = null, s => s.stats.breakoutBest = -1, s => s.stats.breakoutBest = '100']) {
    const invalid = structuredClone(save); change(invalid); assert.throws(() => validateSave(invalid));
  }
});

test('first full clear rewards coins and affection once, repeated rounds still count wins and best score', () => {
  const save = createSave(0);
  assert.equal(win(save), true); assert.equal(save.pet.coins, 25); assert.equal(save.pet.growth.xp, 8);
  assert.equal(save.stats.breakoutWins, 1); assert.equal(save.stats.breakoutBest, 1550);
  assert.equal(win(save), false); assert.equal(save.stats.breakoutWins, 1);
  assert.equal(win(save, 'break-win-2', 1700), true);
  assert.equal(save.stats.breakoutWins, 2); assert.equal(save.stats.breakoutBest, 1700);
  assert.equal(save.pet.coins, 25); assert.equal(save.pet.growth.xp, 8);
  assert.deepEqual(validateSave(save), save);
  assert.throws(() => win(createSave(0), 'invalid', 0));
});

test('local reload, backup restore and atomic failed restore preserve third-game progress', (t) => {
  const disk = memoryStorage(); const store = createStore(disk, 0); t.after(() => store.dispose());
  store.update(save => { save.games.breakout = pauseBreakout(stepBreakout(launchBreakout(createBreakout()), .05)); save.stats.breakoutBest = 200; save.settings.activeGame = 'breakout'; });
  const backup = parseBackup(store.exportText());
  const reloaded = createStore(disk, 0); t.after(() => reloaded.dispose());
  assert.deepEqual(reloaded.get(), store.get());
  reloaded.replace(backup);
  assert.deepEqual(reloaded.get().games, backup.games);
  const before = reloaded.get(); disk.setItem = () => { throw new Error('quota'); };
  assert.throws(() => reloaded.replace(createSave(0)), /导入未生效/);
  assert.deepEqual(reloaded.get(), before);
});
