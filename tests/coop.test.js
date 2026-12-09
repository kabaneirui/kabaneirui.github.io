import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COOP, COOP_LEVELS, coopLevel, playerBox, crateBox, overlaps, createCoop, startCoop, pauseCoop, retryCoop, stepCoop, coopGates, platePressed, atCoopDoor, coopComplete, harmfulPool, validateCoop, resumeCoopSnapshot, formatCoopTime } from '../assets/arcade/coop.js';
import { createSave, validateSave, parseBackup, rewardCompletion } from '../assets/arcade/save-data.js';
import { createStore, STORAGE_KEY } from '../assets/arcade/store.js';
const run = (state, inputs, frames = 120) => { let s = state; for (let i = 0; i < frames; i++) s = stepCoop(s, inputs); return s; };
const playing = level => startCoop(createCoop(level));
function pose(s, kind, x, feet = COOP.floor) { s.players[kind] = { x, y: feet - COOP.playerHeight, vx: 0, vy: 0, grounded: true }; return s; }
function winSnapshot(level = 'brook') {
  const s = playing(level), layout = coopLevel(level); s.latched = layout.levers.map(l => l.id); s.collected = layout.gems.map(g => g.id);
  for (const kind of ['moon', 'star']) pose(s, kind, layout.doors[kind].x + 3);
  return stepCoop(s);
}
function solveNaturally(level) {
  let state = startCoop(createCoop(level, `coop-natural-${level}`)), frames = 0;
  function move(kind, target, { jump = false, down = false } = {}) {
    let pulse = jump;
    for (let i = 0; i < 800; i++) {
      const p = state.players[kind], delta = target - p.x;
      if (i > 0 && Math.abs(delta) < 1.3 && p.grounded) break;
      state = stepCoop(state, { [kind]: { left: delta < -1.2, right: delta > 1.2, jump: pulse, down } }); pulse = false; frames++;
      assert.deepEqual(validateCoop(state), state); assert.notEqual(state.phase, 'paused', `${level} ${kind} ${target} touched a wrong pool`);
      if (state.phase === 'won') break;
      assert.ok(i < 799, `${level} ${kind} ${target} stuck`);
    }
  }
  if (level === 'brook') {
    move('moon', 82, { jump: true }); move('moon', 140, { down: true }); move('star', 280); move('moon', 151); move('moon', 270, { jump: true }); move('moon', 301, { jump: true }); move('star', 302); move('star', 438, { jump: true }); move('moon', 394, { down: true });
  } else if (level === 'workshop') {
    move('star', 88, { jump: true }); move('moon', 158); move('star', 145, { down: true }); move('star', 289, { jump: true }); move('star', 324); move('moon', 207); move('moon', 289, { jump: true }); move('moon', 326); move('moon', 425, { jump: true }); move('moon', 420, { down: true }); move('star', 449);
  } else {
    move('star', 85, { jump: true }); move('moon', 140); move('moon', 176, { jump: true }); move('moon', 140, { down: true }); move('star', 267, { down: true }); move('moon', 245, { jump: true }); move('star', 270); move('star', 368, { jump: true }); move('star', 345, { down: true }); move('moon', 350); move('moon', 430, { jump: true }); move('moon', 430, { down: true }); move('star', 449);
  }
  assert.equal(state.phase, 'won'); assert.equal(state.retries, 0); assert.equal(state.collected.length, 4); assert.ok(frames < 1200); return state;
}
const win = (save, level = 'brook', roundId = `coop-win-${level}`, time = 24000) => rewardCompletion(save, { game: 'coop', level, roundId, puzzleKey: `coop:${level}`, steps: 4, elapsedMs: time });
function memoryStorage() { const values = new Map(); return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }; }

test('three original co-op layouts have two independent actors, four color gems and paired exits', () => {
  assert.deepEqual(Object.keys(COOP_LEVELS), ['brook', 'workshop', 'canopy']);
  for (const level of Object.keys(COOP_LEVELS)) {
    const layout = coopLevel(level), s = createCoop(level); assert.equal(layout.gems.length, 4); assert.equal(layout.gems.filter(g => g.kind === 'moon').length, 2);
    assert.ok(layout.plates.length && layout.gates.length && layout.levers.length); assert.deepEqual(validateCoop(s), s); assert.ok(!coopComplete(s));
  }
  assert.throws(() => coopLevel('constructor')); assert.throws(() => coopLevel('unknown'));
});
test('layout copies isolate platforms, pools, gems and the optional crate', () => {
  const a = coopLevel('workshop'); a.crate.x = 99; a.platforms[0].x = 999; a.gems.length = 0;
  const b = coopLevel('workshop'); assert.equal(b.crate.x, 120); assert.notEqual(b.platforms[0].x, 999); assert.equal(b.gems.length, 4);
});
test('new round starts motionless with no keys, no stars and closed gates', () => {
  const s = createCoop(); assert.equal(s.phase, 'ready'); assert.equal(s.elapsedMs, 0); assert.equal(s.retries, 0); assert.equal(s.crate, null);
  assert.ok(Object.values(s.players).every(p => p.grounded && p.vx === 0 && p.vy === 0)); assert.ok(coopGates(s).every(g => !g.open));
  assert.deepEqual(stepCoop(s, { moon: { right: true, jump: true } }), s);
});
test('both players move in the same fixed step and opposing inputs cancel independently', () => {
  const s = playing(), before = structuredClone(s);
  const moved = stepCoop(s, { moon: { right: true }, star: { left: true } });
  assert.ok(moved.players.moon.x > s.players.moon.x); assert.ok(moved.players.star.x < s.players.star.x); assert.deepEqual(s, before);
  const still = stepCoop(s, { moon: { left: true, right: true }, star: { right: true } }); assert.equal(still.players.moon.x, s.players.moon.x); assert.equal(still.players.moon.vx, 0);
});
test('world edges stop movement and gravity preserves ground support', () => {
  const s = playing(); pose(s, 'moon', 0); pose(s, 'star', 460); s.latched = ['brook-lever'];
  const end = run(s, { moon: { left: true }, star: { right: true } }); assert.equal(end.players.moon.x, 0); assert.equal(end.players.star.x, 460);
  assert.ok(Object.values(end.players).every(p => p.y === 302 && p.grounded && p.vy === 0)); assert.deepEqual(validateCoop(end), end);
});
test('jump is an edge pulse, has no mid-air double jump, and lands on a reachable one-way platform', () => {
  let s = playing(); const jump = stepCoop(s, { moon: { jump: true } }); assert.equal(jump.players.moon.grounded, false); assert.ok(jump.players.moon.vy < 0);
  const normal = stepCoop(jump), double = stepCoop(jump, { moon: { jump: true } }); assert.deepEqual(double, normal);
  s = run(jump, { moon: { right: true } }, 44); s = run(s, {}, 70); assert.equal(s.players.moon.y + 28, 268); assert.ok(s.players.moon.grounded); assert.ok(s.collected.includes('m1'));
});
test('down action drops through a wooden platform, never through the ground or the crate', () => {
  let s = playing(); pose(s, 'moon', 82, 268);
  s = run(s, { moon: { down: true } }, 70); assert.equal(s.players.moon.y, 302); assert.ok(s.players.moon.grounded); assert.deepEqual(validateCoop(s), s);
  s = playing('workshop'); pose(s, 'moon', 125, 300); s = run(s, { moon: { down: true } }, 20); assert.equal(s.players.moon.y + 28, 300);
});
test('walking off a platform removes support and falling lands on the floor', () => {
  let s = playing(); pose(s, 'moon', 111, 268); s = run(s, { moon: { right: true } }, 24); assert.equal(s.players.moon.grounded, false);
  s = run(s, {}, 60); assert.equal(s.players.moon.y, 302); assert.ok(s.players.moon.grounded);
});
test('a closed gate is solid in both directions and cannot be jumped over from the floor', () => {
  const s = playing(); pose(s, 'star', 208); let blocked = run(s, { star: { right: true } }, 60); assert.equal(blocked.players.star.x, 210);
  blocked = run(stepCoop(blocked, { star: { jump: true } }), { star: { right: true } }, 100); assert.equal(blocked.players.star.x, 210);
  pose(s, 'moon', 250); blocked = run(s, { moon: { left: true } }, 30); assert.equal(blocked.players.moon.x, 244);
});
test('only the matching grounded rabbit presses a colored plate; a jumping rabbit does not hold it', () => {
  const s = playing(), plate = coopLevel('brook').plates[0]; pose(s, 'star', 144); assert.equal(platePressed(s, plate), false);
  pose(s, 'moon', 144); assert.equal(platePressed(s, plate), true); assert.equal(coopGates(s)[0].open, true);
  const jumped = stepCoop(s, { moon: { jump: true } }); assert.equal(platePressed(jumped, plate), false); assert.equal(coopGates(jumped)[0].open, false);
});
test('holding a plate lets the other rabbit pass; leaving it closes an unlatch gate', () => {
  const s = playing(); pose(s, 'moon', 144); pose(s, 'star', 208);
  const passed = run(s, { star: { right: true } }, 30); assert.ok(passed.players.star.x > 244); assert.equal(passed.latched.length, 0);
  pose(passed, 'moon', 120); assert.equal(coopGates(passed)[0].open, false);
});
test('a released gate gently moves an overlapping rabbit aside instead of crushing or corrupting it', () => {
  const s = playing(); pose(s, 'moon', 144); pose(s, 'star', 232);
  const closed = stepCoop(s, { moon: { jump: true } }); assert.equal(closed.phase, 'playing'); assert.equal(closed.players.star.x, 244); assert.deepEqual(validateCoop(closed), closed);
});
test('the correct rabbit activates a lever once and the corresponding gate remains open forever this attempt', () => {
  const s = playing(); pose(s, 'moon', 280); let next = stepCoop(s); assert.equal(next.latched.length, 0);
  pose(s, 'star', 280); next = stepCoop(s); assert.deepEqual(next.latched, ['brook-lever']); assert.equal(coopGates(next)[0].open, true);
  pose(next, 'star', 310); next = run(next, {}, 5); assert.deepEqual(next.latched, ['brook-lever']); assert.equal(coopGates(next)[0].open, true);
});
test('both characters can push a ground crate onto its exclusive plate without penetrating it', () => {
  for (const kind of ['moon', 'star']) {
    const s = playing('workshop'), other = kind === 'moon' ? 'star' : 'moon'; pose(s, kind, 98); pose(s, other, 28);
    const next = run(s, { [kind]: { right: true } }, 53); assert.ok(next.crate.x >= 174); assert.equal(platePressed(next, coopLevel('workshop').plates[0]), true);
    assert.equal(coopGates(next)[0].open, true); assert.equal(overlaps(playerBox(next.players[kind]), crateBox(next)), false); assert.deepEqual(validateCoop(next), next);
  }
});
test('a rabbit alone cannot substitute for a crate plate', () => {
  const s = playing('workshop'); pose(s, 'moon', 179); pose(s, 'star', 30); assert.equal(platePressed(s, coopLevel(s.level).plates[0]), false); assert.equal(coopGates(s)[0].open, false);
});
test('crate pushing respects a blocking rabbit and closed gate, and a rabbit can stand on the crate', () => {
  let s = playing('workshop'); pose(s, 'moon', 100); pose(s, 'star', 150); const blocked = run(s, { moon: { right: true } }, 50); assert.equal(blocked.crate.x, 120);
  s = playing('workshop'); s.crate.x = 215; pose(s, 'moon', 195); pose(s, 'star', 28); const gate = run(s, { moon: { right: true } }, 100); assert.equal(gate.crate.x, 218); assert.equal(gate.players.moon.x, 198);
  pose(s, 'moon', 220, 300); assert.deepEqual(validateCoop(s), s); const grounded = run(s, {}, 10); assert.equal(grounded.players.moon.y + 28, 300);
});
test('a gate occupied by a crate stays safely open until the crate clears the corridor', () => {
  const s = playing('workshop'); s.crate.x = 375; pose(s, 'moon', 340); pose(s, 'star', 28); assert.equal(coopGates(s)[1].open, true); assert.deepEqual(validateCoop(stepCoop(s)), stepCoop(s));
  s.crate.x = 414; assert.equal(coopGates(s)[1].open, false);
});
test('matching color pools are safe; either wrong color resets both players and waits for explicit resume', () => {
  const layout = coopLevel('brook');
  for (const kind of ['moon', 'star']) {
    const safe = playing(); safe.latched = ['brook-lever']; const own = layout.pools.find(p => p.kind === kind); pose(safe, kind, own.x + 3);
    const next = stepCoop(safe); assert.equal(next.phase, 'playing'); assert.equal(next.retries, 0);
    const wrong = playing(); wrong.collected = ['m1']; wrong.latched = ['brook-lever']; const pool = layout.pools.find(p => p.kind !== kind); pose(wrong, kind, pool.x + 3);
    const reset = stepCoop(wrong); assert.equal(reset.phase, 'paused'); assert.equal(reset.retries, 1); assert.deepEqual(reset.players, createCoop().players); assert.deepEqual(reset.collected, []); assert.deepEqual(reset.latched, []); assert.ok(reset.elapsedMs > 0); assert.deepEqual(validateCoop(reset), reset); assert.deepEqual(stepCoop(reset, { moon: { right: true } }), reset);
  }
  assert.equal(harmfulPool('moon', 'thorn'), true); assert.equal(harmfulPool('star', 'thorn'), true);
});
test('each rabbit only collects its own color, and a collected gem cannot count twice', () => {
  let s = playing(); pose(s, 'star', 82, 268); s = stepCoop(s); assert.deepEqual(s.collected, []);
  pose(s, 'moon', 82, 268); s = run(s, {}, 20); assert.deepEqual(s.collected, ['m1']);
});
test('neither a single arrival nor both arrivals with missing gems count as a win', () => {
  const s = playing(); s.latched = ['brook-lever']; s.collected = ['m1', 'm2', 's1', 's2']; pose(s, 'moon', 395); assert.equal(atCoopDoor(s, 'moon'), true); assert.equal(coopComplete(s), false); assert.equal(stepCoop(s).phase, 'playing');
  pose(s, 'star', 445); s.collected.shift(); assert.equal(atCoopDoor(s, 'star'), true); assert.equal(stepCoop(s).phase, 'playing');
  s.collected.push('m1'); const won = stepCoop(s); assert.equal(won.phase, 'won'); assert.deepEqual(validateCoop(won), won);
});
test('exits are color-specific and require standing at ground level, not flying above a door', () => {
  const s = playing(); pose(s, 'moon', 444); assert.equal(atCoopDoor(s, 'moon'), false);
  s.players.moon = { x: 395, y: 250, vx: 0, vy: 5, grounded: false }; assert.equal(atCoopDoor(s, 'moon'), false);
});
test('all three handcrafted stages can actually be solved through physics, cooperation and jumps without teleporting', () => {
  for (const level of Object.keys(COOP_LEVELS)) { const won = solveNaturally(level); assert.equal(won.latched.length, coopLevel(level).levers.length); assert.ok(won.elapsedMs > 0); assert.deepEqual(validateCoop(won), won); }
});
test('a won stage is terminal: inputs, clocks, pause and resume cannot award another win', () => {
  const won = winSnapshot(); assert.equal(won.phase, 'won'); assert.deepEqual(stepCoop(won, { moon: { right: true } }), won); assert.deepEqual(startCoop(won), won); assert.deepEqual(pauseCoop(won), won); assert.deepEqual(resumeCoopSnapshot(won), won);
});
test('pause and reload preserve both mid-jump actors, crate, stars and latches without saving held inputs', () => {
  let s = playing('workshop'); s = stepCoop(s, { moon: { jump: true, right: true }, star: { jump: true, left: true } }); s.collected = ['s1']; s.latched = ['crate-lever'];
  const paused = pauseCoop(s); assert.deepEqual({ ...paused, phase: s.phase }, s); assert.deepEqual(stepCoop(paused, { moon: { right: true } }), paused);
  const restored = resumeCoopSnapshot(JSON.parse(JSON.stringify(s))); assert.deepEqual(restored, paused); assert.equal(Object.hasOwn(restored, 'keys'), false); assert.equal(Object.hasOwn(restored.players.moon, 'jumpHeld'), false);
});
test('manual retry resets the current attempt but keeps time, round ID and retry count; new level gets a fresh round', () => {
  const s = playing('workshop'); s.collected = ['s1']; s.latched = ['crate-lever']; s.elapsedMs = 9999; s.crate.x = 190;
  const reset = retryCoop(s); assert.equal(reset.phase, 'ready'); assert.equal(reset.elapsedMs, 9999); assert.equal(reset.roundId, s.roundId); assert.equal(reset.retries, 1); assert.equal(reset.crate.x, 120); assert.deepEqual(reset.collected, []); assert.deepEqual(validateCoop(reset), reset);
  assert.equal(createCoop('canopy', 'fresh').retries, 0);
});
test('fixed steps and total time are bounded, fractional steps work, and offline time never advances', () => {
  const s = playing(); const next = stepCoop(s, {}, .005); assert.equal(next.elapsedMs, 5); assert.deepEqual(stepCoop(pauseCoop(s), {}, .005), pauseCoop(s));
  s.elapsedMs = COOP.maxTime - 1; assert.equal(stepCoop(s).elapsedMs, COOP.maxTime);
  for (const dt of [-1, .1, Infinity, NaN, '1']) assert.throws(() => stepCoop(s, {}, dt));
});
test('random input sweeps across all stages retain valid positions, support and bounded state', () => {
  let seed = 45; const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  for (const level of Object.keys(COOP_LEVELS)) {
    let s = playing(level);
    for (let i = 0; i < 2400; i++) { const controls = () => ({ left: random() < .25, right: random() < .6, jump: random() < .025, down: random() < .04 }); s = stepCoop(s, { moon: controls(), star: controls() }); assert.deepEqual(validateCoop(s), s); if (s.phase === 'paused') s = startCoop(s); }
  }
});
test('bad actor positions, unsupported feet, velocity, crate, records, time and phase are rejected', () => {
  for (const change of [s => s.level = 'constructor', s => s.phase = 'lost', s => s.phase = 'won', s => s.players.moon.x = -1, s => s.players.star.x = 461,
    s => s.players.moon.y = 303, s => s.players.star.y = 0, s => s.players.moon.vx = 146, s => s.players.moon.vy = -371, s => s.players.star.vy = 701,
    s => s.players.star.grounded = 'true', s => s.players.star.vy = 1, s => s.players.moon.x = 230, s => s.crate = {}, s => s.collected = ['unknown'], s => s.collected = ['m1', 'm1'],
    s => s.latched = ['other-lever'], s => s.retries = -1, s => s.retries = '0', s => s.elapsedMs = -1, s => s.elapsedMs = Infinity, s => s.elapsedMs = COOP.maxTime + 1,
    s => s.roundId = '<script>', s => s.players = null, s => s.elapsedMs = 1,
  ]) { const s = createCoop(); change(s); assert.throws(() => validateCoop(s)); }
  const bad = playing('workshop'); bad.crate.x = 470; assert.throws(() => validateCoop(bad));
  assert.equal(validateCoop(null), null); assert.equal(validateCoop(undefined), null); assert.throws(() => validateCoop({}));
});
test('whitelisted imported co-op fields and all nested actor objects are isolated and unknown keys stripped', () => {
  const raw = createCoop('workshop'); raw.keys = ['KeyD']; raw.players.moon.payload = '<script>'; raw.crate.html = 'bad'; raw.extra = true;
  const clean = validateCoop(raw); assert.equal(Object.hasOwn(clean, 'keys'), false); assert.equal(Object.hasOwn(clean.players.moon, 'payload'), false); assert.equal(Object.hasOwn(clean.crate, 'html'), false);
  clean.players.moon.x = 100; clean.crate.x = 200; clean.collected.push('m1'); assert.equal(raw.players.moon.x, 28); assert.equal(raw.crate.x, 120); assert.deepEqual(raw.collected, []);
});
test('old v1 saves gain a null sixth game and zero co-op records while leaving pet and all previous games intact', () => {
  const raw = createSave(0); raw.pet.name = '糯米'; raw.pet.coins = 11; raw.stats.linkupBest.sprout = 28011; raw.stats.miningBest = 3220;
  delete raw.games.coop; delete raw.stats.coopWins; delete raw.stats.coopBest;
  const clean = parseBackup(JSON.stringify(raw)); assert.equal(clean.games.coop, null); assert.equal(clean.stats.coopWins, 0); assert.deepEqual(clean.stats.coopBest, { brook: null, workshop: null, canopy: null });
  assert.deepEqual(clean.pet, raw.pet); assert.deepEqual(clean.stats.linkupBest, raw.stats.linkupBest); assert.equal(clean.stats.miningBest, 3220); assert.deepEqual(clean.settings, raw.settings);
});
test('co-op game choice, both actors and all three records round-trip through the same v1 backup', () => {
  const raw = createSave(0); raw.settings.activeGame = 'coop'; raw.games.coop = pauseCoop(stepCoop(playing('workshop'), { star: { jump: true } })); raw.stats.coopBest.canopy = 0;
  assert.deepEqual(parseBackup(JSON.stringify(raw)), raw);
  for (const change of [s => s.stats.coopWins = null, s => s.stats.coopBest = null, s => s.stats.coopBest = {}, s => s.stats.coopBest.brook = -1, s => s.stats.coopBest.workshop = '3', s => s.games.coop = {}]) { const bad = structuredClone(raw); change(bad); assert.throws(() => validateSave(bad)); }
});
test('first completion of each stage grants 4/5/6 coins and eight affection; replays only improve personal best', () => {
  const s = createSave(0); win(s); assert.equal(s.pet.coins, 24); assert.equal(s.pet.growth.xp, 8); assert.equal(s.stats.coopWins, 1); assert.equal(win(s), false);
  win(s, 'brook', 'replay', 18000); win(s, 'brook', 'slower', 30000); assert.equal(s.pet.coins, 24); assert.equal(s.stats.coopBest.brook, 18000); assert.equal(s.stats.coopWins, 3);
  win(s, 'workshop'); win(s, 'canopy'); assert.equal(s.pet.coins, 35); assert.equal(s.pet.growth.xp, 24); assert.deepEqual(validateSave(s), s);
});
test('completion validation is atomic and saturated imported counters stay valid', () => {
  for (const change of [s => s.level = 'constructor', s => s.elapsedMs = -1, s => s.elapsedMs = 1.5, s => s.elapsedMs = undefined, s => s.steps = 0]) {
    const save = createSave(0), original = structuredClone(save), result = { game: 'coop', roundId: 'test', puzzleKey: 'coop:brook', level: 'brook', steps: 4, elapsedMs: 0 }; change(result); assert.throws(() => rewardCompletion(save, result)); assert.deepEqual(save, original);
  }
  const s = createSave(0); s.stats.coopWins = s.pet.coins = 1000000; win(s, 'brook', 'saturated', 0); assert.equal(s.stats.coopBest.brook, 0); assert.deepEqual(validateSave(s), s);
});
test('disk reload and failed replacement preserve co-op together with earlier pet progress atomically', t => {
  const disk = memoryStorage(), store = createStore(disk, 0); t.after(() => store.dispose());
  store.update(s => { s.games.coop = pauseCoop(stepCoop(playing('workshop'), { moon: { jump: true } })); s.pet.name = '糯米'; s.stats.miningBest = 3220; s.settings.activeGame = 'coop'; });
  const backup = parseBackup(store.exportText()), reloaded = createStore(disk, 0); t.after(() => reloaded.dispose()); assert.deepEqual(reloaded.get(), store.get()); reloaded.replace(backup);
  assert.equal(JSON.parse(disk.getItem(STORAGE_KEY)).games.coop.phase, 'paused'); const before = reloaded.get(); disk.setItem = () => { throw Error('quota'); }; assert.throws(() => reloaded.replace(createSave(0)), /导入未生效/); assert.deepEqual(reloaded.get(), before);
});
test('restoring and re-saving the same won round never repeats its coins, wins or affection', t => {
  const store = createStore(memoryStorage(), 0); t.after(() => store.dispose()); const won = winSnapshot(); store.update(s => { s.games.coop = won; win(s, won.level, won.roundId); });
  store.replace(parseBackup(store.exportText())); store.update(s => win(s, won.level, won.roundId)); assert.equal(store.get().stats.coopWins, 1); assert.equal(store.get().pet.coins, 24); assert.equal(store.get().pet.growth.xp, 8);
});
test('co-op cabinet has labeled keyboard canvas, two full touch pads, help, pause and local-only assets', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'); assert.match(html, /id="choose-coop"[^>]*aria-controls="coop-game"/); assert.match(html, /id="coop-board"[^>]*tabindex="0"[^>]*aria-describedby="coop-instructions coop-status"/); assert.match(html, /id="coop-status"[^>]*role="status"/); assert.match(html, /id="record-coop"/); assert.match(html, /href="\/assets\/arcade\/coop.css"/);
  for (const kind of ['moon', 'star']) for (const action of ['left', 'right', 'jump', 'down']) assert.ok(html.includes(`data-coop-player="${kind}" data-coop-action="${action}"`));
  const ui = readFileSync(new URL('../assets/arcade/coop-ui.js', import.meta.url), 'utf8'); assert.match(ui, /pointercancel/); assert.match(ui, /lostpointercapture/); assert.match(ui, /keyup/); assert.match(ui, /releaseInputs/); assert.match(ui, /visibilitychange/); assert.doesNotMatch(ui, /https?:\/\//);
});
test('time formatting includes zero-time records and elapsed minutes without a countdown', () => {
  assert.equal(formatCoopTime(null), '—'); assert.equal(formatCoopTime(0), '00:00'); assert.equal(formatCoopTime(61599), '01:01'); assert.equal(formatCoopTime(3600000), '60:00');
});
