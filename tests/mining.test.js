import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MINING, TREASURES, miningLevel, createMining, startMining, pauseMining, shootMining, nextMiningLevel, stepMining, validateMining, resumeMiningSnapshot, hookPoint, hookLimit, hookTargetDistance, aimedTreasure } from '../assets/arcade/mining.js';
import { createSave, validateSave, parseBackup, rewardCompletion } from '../assets/arcade/save-data.js';
import { createStore, STORAGE_KEY } from '../assets/arcade/store.js';

function pending(id, level = 1) {
  const s = startMining(createMining()); s.level = level;
  if (level > 1) s.score = Array.from({ length: level - 1 }, (_, i) => miningLevel(i + 1).target).reduce((a, b) => a + b, 0);
  const item = miningLevel(level).items[id];
  s.hook.angle = Math.atan2(item.x - MINING.originX, item.y - MINING.originY);
  s.hook.length = hookTargetDistance(s.hook.angle, item); s.hook.mode = 'retracting'; s.hook.captured = id;
  return s;
}
function runUntil(state, predicate, frames = 2000) {
  for (let i = 0; i < frames && !predicate(state); i++) state = stepMining(state, 1 / 120);
  assert.ok(predicate(state)); return state;
}
function addCollected(state, ids) {
  state.collected = [...ids]; state.stageScore = ids.reduce((sum, id) => sum + miningLevel(state.level).items[id].value, 0); state.score += state.stageScore;
  return state;
}
function win(save, id = 'mining-win', score = 2800) { return rewardCompletion(save, { game: 'mining', roundId: id, puzzleKey: 'mining:cozy', score }); }
function memoryStorage(initial = null) { let text = initial; return { getItem: () => text, setItem(key, value) { assert.equal(key, STORAGE_KEY); text = value; }, get text() { return text; } }; }

test('three original treasure layouts have bounded non-overlapping objects, fixed values and attainable targets', () => {
  for (let level = 1; level <= 3; level++) {
    const layout = miningLevel(level);
    assert.equal(layout.items.length, 12); assert.equal(new Set(layout.items.map(i => i.id)).size, 12);
    assert.ok(layout.items.reduce((sum, i) => sum + i.value, 0) > layout.target * 1.5);
    for (const item of layout.items) {
      assert.ok(item.x - item.radius > 6 && item.x + item.radius < 354 && item.y - item.radius > 108 && item.y + item.radius < 434);
      const angle = Math.atan2(item.x - 180, item.y - 77);
      assert.ok(Math.abs(angle) < MINING.maxAngle);
      assert.ok(hookTargetDistance(angle, item) <= hookLimit(angle));
      for (const other of layout.items) if (other.id !== item.id) assert.ok(Math.hypot(item.x - other.x, item.y - other.y) > item.radius + other.radius);
    }
  }
  const copy = miningLevel(1); copy.items[0].value = 10000;
  assert.equal(miningLevel(1).items[0].value, 100);
  for (const level of [0, 4, null, '1', NaN]) assert.throws(() => miningLevel(level));
  assert.ok(Object.isFrozen(TREASURES.gem));
});

test('new round waits for manual start with a parked hook and untouched sixty-second clock', () => {
  const s = createMining('mining-round');
  assert.equal(s.phase, 'ready'); assert.equal(s.timeLeft, 60); assert.equal(s.score, 0); assert.deepEqual(s.collected, []);
  assert.deepEqual(hookPoint(s.hook), { x: 180, y: 105 });
  assert.deepEqual(stepMining(s, .05), s); assert.deepEqual(validateMining(s), s);
  assert.equal(validateMining(undefined), null); assert.equal(validateMining(null), null);
});

test('start, pause, restore and shoot are immutable and never resume a saved running clock', () => {
  const ready = createMining(), running = startMining(ready), shot = shootMining(running);
  assert.equal(ready.phase, 'ready'); assert.equal(running.hook.mode, 'swing'); assert.equal(shot.hook.mode, 'extending');
  const paused = pauseMining(shot);
  assert.equal(paused.phase, 'paused'); assert.deepEqual(stepMining(paused, .05), paused);
  assert.deepEqual(shootMining(paused), paused); assert.deepEqual(resumeMiningSnapshot(shot), paused);
  assert.deepEqual(resumeMiningSnapshot(paused), paused); assert.equal(startMining(paused).phase, 'running');
  assert.equal(resumeMiningSnapshot(null).phase, 'ready');
});

test('time step is bounded; invalid time cannot mutate state or fast-forward offline gameplay', () => {
  const s = startMining(createMining());
  for (const dt of [-1, .051, Infinity, NaN, '0.01', null]) assert.throws(() => stepMining(s, dt));
  const next = stepMining(s, .05);
  assert.equal(next.timeLeft, 59.95); assert.equal(next.hook.angle, MINING.swingSpeed * .05);
  assert.equal(s.timeLeft, 60); assert.equal(s.hook.angle, 0);
  assert.deepEqual(stepMining(s, 0), s);
});

test('swing reflects at both limits without freezing, drifting out of bounds or changing rope length', () => {
  for (const direction of [-1, 1]) {
    const s = startMining(createMining()); s.hook.angle = direction * (MINING.maxAngle - .005); s.hook.direction = direction;
    const next = stepMining(s, .05);
    assert.ok(Math.abs(next.hook.angle) <= MINING.maxAngle); assert.equal(next.hook.direction, -direction);
    assert.equal(next.hook.length, MINING.restLength); assert.deepEqual(validateMining(next), next);
  }
});

test('hook ray intersection finds a circle face, tangent and miss; limits stop the hook at the board edge', () => {
  const item = { x: 180, y: 177, radius: 16 };
  assert.equal(hookTargetDistance(0, item), 80);
  assert.equal(hookTargetDistance(0, { ...item, x: 200 }), 100);
  assert.equal(hookTargetDistance(0, { ...item, x: 201 }), null);
  assert.equal(hookTargetDistance(0, { ...item, y: 50 }), null);
  for (const angle of [-1.15, -.5, 0, .5, 1.15]) {
    const p = hookPoint({ angle, length: hookLimit(angle) });
    assert.ok(p.x >= 6 - 1e-7 && p.x <= 354 + 1e-7 && p.y <= 434 + 1e-7);
  }
});

test('shot locks the swing direction and extends continuously without repeat taps restarting it', () => {
  const s = startMining(createMining()); s.hook.angle = .8;
  const shot = shootMining(s), moved = stepMining(shot, .05);
  assert.equal(moved.hook.angle, .8); assert.equal(moved.hook.length, 42);
  assert.deepEqual(shootMining(moved), moved); assert.equal(moved.collected.length, 0);
});

test('first object along the ray is caught, rather than a farther object or a collected one', () => {
  const s = startMining(createMining()); const item = miningLevel(1).items[2];
  s.hook.angle = Math.atan2(item.x - 180, item.y - 77);
  assert.equal(aimedTreasure(s).id, 2);
  const caught = runUntil(shootMining(s), state => state.hook.mode === 'retracting');
  assert.equal(caught.hook.captured, 2); assert.equal(caught.score, 0); assert.equal(caught.collected.length, 0);
  const collected = runUntil(caught, state => state.score > 0);
  assert.equal(collected.score, 320); assert.ok(collected.collected.includes(2));
  const aim = aimedTreasure(collected); assert.notEqual(aim?.id, 2);
  assert.deepEqual(validateMining(collected), collected);
});

test('empty shot returns from the boundary, awards nothing and automatically resumes swinging', () => {
  let s = shootMining(startMining(createMining()));
  assert.equal(aimedTreasure(s), null);
  s = runUntil(s, state => state.hook.mode === 'retracting');
  assert.equal(s.hook.captured, null);
  s = runUntil(s, state => state.hook.mode === 'swing');
  assert.equal(s.score, 0); assert.deepEqual(s.collected, []); assert.equal(s.hook.length, 28);
  assert.ok(s.timeLeft < 60); assert.deepEqual(validateMining(s), s);
});

test('heavy stone retracts slower than a gem; nothing is credited before a haul reaches the surface', () => {
  const stone = pending(4), gem = pending(2);
  const stoneNext = stepMining(stone, .05), gemNext = stepMining(gem, .05);
  assert.ok(gem.hook.length - gemNext.hook.length > stone.hook.length - stoneNext.hook.length);
  assert.equal(gemNext.score, 0); assert.equal(stoneNext.score, 0);
  const hauled = runUntil(stoneNext, s => s.score > 0);
  assert.equal(hauled.score, 25); assert.equal(hauled.hook.captured, null); assert.deepEqual(validateMining(hauled), hauled);
});

test('timer expiry with an unfinished haul ends the round and does not grant late points', () => {
  const s = pending(2); s.timeLeft = .01;
  const end = stepMining(s, .05);
  assert.equal(end.phase, 'lost'); assert.equal(end.timeLeft, 0); assert.equal(end.score, 0); assert.deepEqual(end.collected, []);
  assert.deepEqual(stepMining(end, .05), end); assert.deepEqual(startMining(end), end); assert.deepEqual(validateMining(end), end);
});

test('timer expiry while swinging or casting also ends cleanly, including sub-epsilon time', () => {
  for (const mode of ['swing', 'extending']) for (const left of [.01, 1e-9]) {
    const s = startMining(createMining()); s.hook.mode = mode; s.timeLeft = left;
    const end = stepMining(s, .05); assert.equal(end.phase, 'lost'); assert.equal(end.timeLeft, 0); assert.deepEqual(validateMining(end), end);
  }
});

test('last-moment completed haul counts before the deadline, and a reached target clears rather than loses', () => {
  const s = addCollected(pending(3), [0, 1, 2]);
  s.hook.length = MINING.restLength + TREASURES.carrot.speed * .01; s.timeLeft = .01;
  const end = stepMining(s, .05);
  assert.equal(end.stageScore, 620); assert.equal(end.phase, 'cleared'); assert.ok(end.timeLeft < 1e-7);
  assert.deepEqual(validateMining(end), end);
});

test('a level clears immediately at its target and waits for an explicit next level and start', () => {
  const s = addCollected(pending(3), [0, 1, 2]);
  const clear = runUntil(s, state => state.phase === 'cleared');
  assert.equal(clear.level, 1); assert.equal(clear.stageScore, 620); assert.deepEqual(stepMining(clear, .05), clear);
  assert.deepEqual(startMining(clear), clear);
  const next = nextMiningLevel(clear);
  assert.equal(next.level, 2); assert.equal(next.phase, 'ready'); assert.equal(next.timeLeft, 60);
  assert.equal(next.score, 620); assert.equal(next.stageScore, 0); assert.deepEqual(next.collected, []); assert.equal(next.roundId, clear.roundId);
  assert.deepEqual(validateMining(next), next); assert.deepEqual(nextMiningLevel(next), next);
});

test('final level target produces one terminal win while preserving total score and round ID', () => {
  const s = addCollected(pending(0, 3), [2, 3, 4]);
  const won = runUntil(s, state => state.phase === 'won');
  assert.equal(won.level, 3); assert.equal(won.stageScore, 1160); assert.equal(won.score, 2610);
  assert.deepEqual(stepMining(won, .05), won); assert.deepEqual(nextMiningLevel(won), won);
  assert.deepEqual(resumeMiningSnapshot(won), won); assert.deepEqual(validateMining(won), won);
});

test('natural swinging and deterministic shot timing can clear all three layouts within their sixty-second limits', () => {
  let s = startMining(createMining('mining-bot')); let frames = 0; const clearedTimes = [];
  for (; frames < 30000 && s.phase !== 'won'; frames++) {
    if (s.phase === 'cleared') { clearedTimes.push(s.timeLeft); s = startMining(nextMiningLevel(s)); }
    if (s.hook.mode === 'swing') { const aim = aimedTreasure(s); if (aim && aim.kind !== 'stone') s = shootMining(s); }
    s = stepMining(s, 1 / 120);
    assert.notEqual(s.phase, 'lost');
    if (frames % 100 === 0) assert.deepEqual(validateMining(s), s);
  }
  assert.equal(s.phase, 'won'); assert.equal(clearedTimes.length, 2); assert.ok(clearedTimes.every(t => t > 0));
  assert.ok(s.score >= 2550); assert.deepEqual(validateMining(s), s);
});

test('all kinds of saved partial hook motion resume paused with identical cargo, rope, score and time', () => {
  for (const s of [startMining(createMining()), stepMining(shootMining(startMining(createMining())), .05), pending(2)]) {
    const loaded = resumeMiningSnapshot(JSON.parse(JSON.stringify(s)));
    assert.equal(loaded.phase, 'paused'); assert.deepEqual(loaded.hook, s.hook); assert.equal(loaded.timeLeft, s.timeLeft);
    assert.deepEqual(stepMining(loaded, .05), loaded);
  }
});

test('malformed treasure IDs, time, rope, cargo and inconsistent scores or phases are rejected', () => {
  for (const change of [
    s => s.level = 4, s => s.level = '1', s => s.collected = [0, 0], s => s.collected = [12], s => s.collected = ['1'],
    s => s.collected = [0], s => s.score = 1, s => s.stageScore = 1, s => s.score = -1,
    s => s.timeLeft = -1, s => s.timeLeft = 61, s => s.timeLeft = '60', s => s.timeLeft = 0,
    s => s.hook.angle = 2, s => s.hook.angle = Infinity, s => s.hook.direction = 0, s => s.hook.length = 0,
    s => s.hook.length = 1000, s => s.hook.length = 29, s => s.hook.captured = 0, s => s.hook.mode = 'unknown',
    s => s.phase = 'won', s => s.phase = 'cleared', s => s.phase = 'lost', s => s.phase = '<script>', s => s.roundId = '<script>',
  ]) { const invalid = createMining(); change(invalid); assert.throws(() => validateMining(invalid)); }
  assert.throws(() => validateMining({}));
  const cargo = pending(2); cargo.hook.captured = 0; assert.throws(() => validateMining(cargo));
  const extra = pending(2); extra.collected = [2]; extra.score = extra.stageScore = 320; assert.throws(() => validateMining(extra));
});

test('import whitelist strips extra fields and returns isolated arrays and hook objects', () => {
  const raw = createMining(); raw.secret = '<script>'; raw.hook.payload = 'untrusted';
  const clean = validateMining(raw); assert.equal(Object.hasOwn(clean, 'secret'), false); assert.equal(Object.hasOwn(clean.hook, 'payload'), false);
  clean.hook.angle = .1; clean.collected.push(0); assert.equal(raw.hook.angle, 0); assert.deepEqual(raw.collected, []);
});

test('older v1 saves gain a null fourth game and zero records without changing existing games or pet', () => {
  const raw = createSave(0); raw.pet.name = '老朋友'; raw.pet.coins = 8; raw.pet.growth.xp = 36; raw.stats.breakoutBest = 520;
  delete raw.games.mining; delete raw.stats.miningWins; delete raw.stats.miningBest;
  const clean = parseBackup(JSON.stringify(raw));
  assert.equal(clean.games.mining, null); assert.equal(clean.stats.miningBest, 0); assert.equal(clean.stats.miningWins, 0);
  assert.deepEqual(clean.pet, raw.pet); assert.equal(clean.stats.breakoutBest, 520); assert.deepEqual(clean.settings, raw.settings);
});

test('fourth cabinet, cargo and records round trip through the same portable v1 save', () => {
  const raw = createSave(0); raw.settings.activeGame = 'mining'; raw.games.mining = pauseMining(pending(2)); raw.stats.miningBest = 800;
  assert.deepEqual(parseBackup(JSON.stringify(raw)), raw);
  for (const change of [s => s.stats.miningWins = null, s => s.stats.miningBest = -1, s => s.stats.miningBest = '200', s => s.games.mining = {}]) {
    const invalid = structuredClone(raw); change(invalid); assert.throws(() => validateSave(invalid));
  }
});

test('first complete three-level win gives six coins and eight affection once, later rounds update records only', () => {
  const s = createSave(0);
  assert.equal(win(s), true); assert.equal(s.pet.coins, 26); assert.equal(s.pet.growth.xp, 8); assert.equal(s.stats.miningWins, 1);
  assert.equal(win(s), false); assert.equal(s.stats.miningWins, 1);
  win(s, 'mining-win-2', 3000); assert.equal(s.stats.miningWins, 2); assert.equal(s.stats.miningBest, 3000);
  assert.equal(s.pet.coins, 26); assert.equal(s.pet.growth.xp, 8); assert.deepEqual(validateSave(s), s);
  assert.throws(() => win(createSave(0), 'bad', 0));
});

test('export, disk reload, replacement and failed replacement preserve mining and unrelated progress atomically', t => {
  const disk = memoryStorage(), store = createStore(disk, 0); t.after(() => store.dispose());
  store.update(s => { s.games.mining = pauseMining(pending(2)); s.settings.activeGame = 'mining'; s.pet.name = '糯米'; s.stats.breakoutBest = 200; });
  const backup = parseBackup(store.exportText()), reloaded = createStore(disk, 0); t.after(() => reloaded.dispose());
  assert.deepEqual(reloaded.get(), store.get()); reloaded.replace(backup);
  const before = reloaded.get(); disk.setItem = () => { throw new Error('quota'); };
  assert.throws(() => reloaded.replace(createSave(0)), /导入未生效/); assert.deepEqual(reloaded.get(), before);
});

test('new cabinet exposes a labeled keyboard canvas, touch fire action, status and local-only resources', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="choose-mining"[^>]*aria-controls="mining-game"/);
  assert.match(html, /id="mining-board"[^>]*tabindex="0"[^>]*aria-describedby="mining-instructions mining-status"/);
  assert.match(html, /id="mining-status"[^>]*role="status"/); assert.match(html, /id="mining-fire"[^>]*type="button"/);
  assert.match(html, /id="record-mining-best"/); assert.match(html, /href="\/assets\/arcade\/mining.css"/);
});
