import test from 'node:test';
import assert from 'node:assert/strict';
import { MINE_LEVELS, MAX_MINE_TIME, createMinesweeper, mineLevel, mineNeighbors, mineNumbers, mineFlagCount, mineSafeCount, revealMinesweeper, flagMinesweeper, chordMinesweeper, pauseMinesweeper, resumeMinesweeper, stepMinesweeper, mineSnapshot, formatMineTime, validateMinesweeper } from '../assets/arcade/minesweeper.js';
import { seededRandom } from '../assets/arcade/maze.js';
import { createSave, validateSave, parseBackup, rewardCompletion } from '../assets/arcade/save-data.js';
import { createStore } from '../assets/arcade/store.js';
import { gameCard, continueGame } from '../assets/arcade/arcade-catalog.js';
import { JOURNAL_DEFINITIONS, captureJournal } from '../assets/arcade/journal.js';
const start = (level = 'sprout', seed = 1, first = 0) => revealMinesweeper(createMinesweeper(level, `mine:${level}:${seed}`), first, seededRandom(seed));
function win(level = 'sprout', seed = 1) {
  let state = start(level, seed);
  for (let i = 0; i < state.revealed.length; i++) if (!state.mines.includes(i)) state = revealMinesweeper(state, i);
  return state;
}
function neighbors(index, level) {
  const { cols, rows } = MINE_LEVELS[level];
  return Array.from({ length: cols * rows }, (_, i) => i).filter(i => i !== index && Math.abs(Math.floor(i / cols) - Math.floor(index / cols)) <= 1 && Math.abs(i % cols - index % cols) <= 1);
}
function independentFlood(state, first) {
  const queue = [first], result = new Set(), mines = new Set(state.mines);
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const i = queue[cursor];
    if (result.has(i) || state.flags[i]) continue;
    result.add(i);
    const adjacent = neighbors(i, state.level);
    if (!adjacent.some(j => mines.has(j))) queue.push(...adjacent.filter(j => !result.has(j)));
  }
  return [...result].sort((a, b) => a - b);
}
test('three classic difficulty sizes, empty ready board and strict level lookup', () => {
  assert.deepEqual(Object.values(MINE_LEVELS).map(({ cols, rows, mines }) => [cols, rows, mines]), [[9,9,10], [16,16,40], [30,16,99]]);
  for (const level of Object.keys(MINE_LEVELS)) { const s = createMinesweeper(level); assert.equal(s.mines.length, 0); assert.equal(s.elapsedMs, 0); assert.deepEqual(validateMinesweeper(s), s); }
  for (const level of ['constructor', '__proto__', '', null]) assert.throws(() => mineLevel(level));
});
for (const level of Object.keys(MINE_LEVELS)) test(`${level}: first clicks at corners, edges and center always exclude the full neighboring area`, () => {
  const { cols, rows, mines } = MINE_LEVELS[level];
  for (const first of [0, cols - 1, cols * (rows - 1), cols * rows - 1, cols * Math.floor(rows / 2) + Math.floor(cols / 2)]) for (let seed = 1; seed <= 12; seed++) {
    const s = start(level, seed, first), safe = [first, ...neighbors(first, level)];
    assert.equal(s.mines.length, mines); assert.equal(new Set(s.mines).size, mines);
    assert.ok(safe.every(i => !s.mines.includes(i))); assert.equal(s.revealed[first], true); assert.equal(mineNumbers(s)[first], 0);
    assert.deepEqual(validateMinesweeper(s), s);
    assert.deepEqual(s.revealed.map((v, i) => v ? i : -1).filter(i => i >= 0), independentFlood(s, first));
  }
});
test('neighbors and all eight-way counts match an independent full-grid oracle without row wrapping', () => {
  for (const level of Object.keys(MINE_LEVELS)) {
    const s = start(level, 20), counts = mineNumbers(s);
    for (let i = 0; i < s.revealed.length; i++) { assert.deepEqual(mineNeighbors(i, level), neighbors(i, level)); assert.equal(counts[i], s.mines.includes(i) ? -1 : neighbors(i, level).filter(j => s.mines.includes(j)).length); }
  }
  assert.deepEqual(mineNeighbors(-1, 'sprout'), []); assert.deepEqual(mineNeighbors(81, 'sprout'), []);
});
test('mine placement is deterministic, bounded for constant RNG, and invalid RNG fails without mutation', () => {
  assert.deepEqual(start('garden', 123), start('garden', 123));
  const s = createMinesweeper(), before = structuredClone(s);
  let calls = 0; revealMinesweeper(s, 0, () => { calls++; return 0; }); assert.equal(calls, 10); assert.deepEqual(s, before);
  for (const value of [-1, 1, NaN, Infinity, '0']) assert.throws(() => revealMinesweeper(s, 0, () => value));
  assert.deepEqual(s, before);
});
test('flags before first click do not place mines, start the clock or reveal; the first unflagged reveal remains safe', () => {
  let s = flagMinesweeper(createMinesweeper(), 0); const before = structuredClone(s);
  assert.equal(s.phase, 'ready'); assert.equal(s.first, null); assert.equal(s.mines.length, 0); assert.equal(revealMinesweeper(s, 0), s);
  assert.equal(stepMinesweeper(s, 5000), s); assert.deepEqual(validateMinesweeper(s), s);
  s = revealMinesweeper(s, 1, () => 0); assert.equal(s.first, 1); assert.equal(s.flags[0], true); assert.equal(s.revealed[0], false); assert.deepEqual(before.mines, []);
  s = flagMinesweeper(s, 0); assert.equal(s.revealed[0], false); assert.deepEqual(validateMinesweeper(s), s);
  s = revealMinesweeper(s, 0); assert.equal(s.revealed[0], true);
});
test('flag budget is bounded, removing a flag is always allowed, and invalid / opened indices are no-ops', () => {
  let s = createMinesweeper(); for (let i = 0; i < 10; i++) s = flagMinesweeper(s, i);
  assert.equal(mineFlagCount(s), 10); assert.equal(flagMinesweeper(s, 10), s); s = flagMinesweeper(s, 0); assert.equal(mineFlagCount(s), 9);
  for (const index of [-1, 81, 0.1, null, NaN, '0']) { assert.equal(revealMinesweeper(s, index), s); assert.equal(flagMinesweeper(s, index), s); }
  s = start(); const index = s.revealed.findIndex(Boolean); assert.equal(flagMinesweeper(s, index), s); assert.equal(revealMinesweeper(s, index), s);
});
test('direct mine hit loses, remembers one exploded cell, leaves input immutable and locks further actions', () => {
  const s = start(), before = structuredClone(s), mine = s.mines[0], lost = revealMinesweeper(s, mine);
  assert.equal(lost.phase, 'lost'); assert.equal(lost.exploded, mine); assert.deepEqual(s, before); assert.deepEqual(validateMinesweeper(lost), lost);
  assert.equal(revealMinesweeper(lost, 80), lost); assert.equal(flagMinesweeper(lost, 80), lost); assert.equal(chordMinesweeper(lost, 0), lost); assert.equal(stepMinesweeper(lost, 5000), lost);
});
test('correct flag chording opens safe neighbors, while mismatched count is a no-op', () => {
  let s = start(), numbers = mineNumbers(s);
  const index = s.revealed.findIndex((v, i) => v && numbers[i] > 0 && neighbors(i, s.level).some(j => !s.revealed[j] && !s.mines.includes(j)));
  assert.ok(index >= 0); assert.equal(chordMinesweeper(s, index), s);
  for (const j of neighbors(index, s.level).filter(j => s.mines.includes(j))) s = flagMinesweeper(s, j);
  const before = structuredClone(s), next = chordMinesweeper(s, index);
  assert.notEqual(next, s); assert.notEqual(next.phase, 'lost'); assert.ok(neighbors(index, s.level).every(j => next.revealed[j] || next.flags[j])); assert.deepEqual(s, before); validateMinesweeper(next);
});
test('a wrong flag with the matching count can hit a real mine; chording is not an automatic safe hint', () => {
  let s = start(), numbers = mineNumbers(s);
  const index = s.revealed.findIndex((v, i) => v && numbers[i] === 1 && neighbors(i, s.level).some(j => !s.revealed[j] && !s.mines.includes(j)));
  assert.ok(index >= 0);
  const wrong = neighbors(index, s.level).find(j => !s.revealed[j] && !s.mines.includes(j)); s = flagMinesweeper(s, wrong);
  const lost = chordMinesweeper(s, index); assert.equal(lost.phase, 'lost'); assert.ok(lost.mines.includes(lost.exploded)); validateMinesweeper(lost);
});
for (const level of Object.keys(MINE_LEVELS)) test(`${level}: revealing only safe cells wins without mandatory flags and auto-marks all mines`, () => {
  const s = win(level); assert.equal(s.phase, 'won'); assert.equal(mineSafeCount(s), s.revealed.length - MINE_LEVELS[level].mines); assert.equal(mineFlagCount(s), MINE_LEVELS[level].mines); assert.equal(s.exploded, null);
  assert.deepEqual(validateMinesweeper(s), s); assert.equal(revealMinesweeper(s, s.mines[0]), s); assert.equal(flagMinesweeper(s, s.mines[0]), s);
});
test('elapsed time advances only while playing; snapshots park the exact board without counting offline time', () => {
  let s = stepMinesweeper(start(), 1234.75), before = structuredClone(s), snapshot = mineSnapshot(s);
  assert.equal(snapshot.phase, 'paused'); assert.equal(snapshot.elapsedMs, 1234); assert.deepEqual(s, before);
  assert.equal(stepMinesweeper(snapshot, 90000000), snapshot); assert.deepEqual(resumeMinesweeper(snapshot).mines, s.mines);
  assert.equal(stepMinesweeper(s, -1), s); assert.equal(stepMinesweeper(s, Infinity), s); assert.equal(stepMinesweeper(s, MAX_MINE_TIME * 2).elapsedMs, MAX_MINE_TIME);
  assert.equal(pauseMinesweeper(createMinesweeper()).phase, 'ready'); assert.equal(resumeMinesweeper(win()).phase, 'won');
  assert.equal(formatMineTime(null), '—'); assert.equal(formatMineTime(0), '00:00'); assert.equal(formatMineTime(61234), '01:01'); assert.equal(formatMineTime(3600000), '60:00');
});
const invalid = {
  'unknown level': s => s.level = 'constructor', 'unknown phase': s => s.phase = 'running', 'unknown mode': s => s.mode = 'cheat', 'unsafe id': s => s.roundId = '<img>',
  'negative time': s => s.elapsedMs = -1, 'fractional time': s => s.elapsedMs = 1.1, 'oversize time': s => s.elapsedMs = MAX_MINE_TIME + 1,
  'wrong length': s => s.revealed.pop(), 'wrong boolean': s => s.flags[0] = 1, 'sparse flags': s => delete s.flags[0], 'sparse reveal': s => delete s.revealed[1], 'sparse mines': s => delete s.mines[0], 'duplicate mine': s => s.mines[1] = s.mines[0], 'out of range': s => s.mines[0] = 81,
  'missing mine': s => s.mines.pop(), 'unsafe first': s => s.first = s.mines[0], 'fake won': s => s.phase = 'won', 'fake lost': s => s.phase = 'lost',
  'fake explosion': s => s.exploded = 0, 'opened and flagged': s => s.flags[0] = true, 'opened mine': s => s.revealed[s.mines[0]] = true,
};
for (const [name, mutate] of Object.entries(invalid)) test(`strict snapshot rejects ${name} atomically`, () => { const s = start(); mutate(s); assert.throws(() => validateMinesweeper(s)); });
test('ready and won phases cannot import forged layouts, timers or completion flags; unknown fields are discarded', () => {
  for (const mutate of [s => s.elapsedMs = 1, s => s.first = 0, s => s.exploded = 0, s => s.revealed[0] = true, s => s.mines = [0]]) { const s = createMinesweeper(); mutate(s); assert.throws(() => validateMinesweeper(s)); }
  const s = win(); s.flags[s.mines[0]] = false; assert.throws(() => validateMinesweeper(s));
  const clean = validateMinesweeper({ ...start(), score: 99999, extra: { html: '<script>' } }); assert.ok(!Object.hasOwn(clean, 'score')); assert.ok(!Object.hasOwn(clean, 'extra'));
  assert.equal(validateMinesweeper(undefined), null); assert.equal(validateMinesweeper(null), null); assert.throws(() => validateMinesweeper([]));
});
test('3000 deterministic actions across all levels always produce valid, bounded and immutable snapshots', () => {
  for (const level of Object.keys(MINE_LEVELS)) {
    const random = seededRandom(124); let s = createMinesweeper(level);
    for (let i = 0; i < 1000; i++) {
      if (['won', 'lost'].includes(s.phase)) s = createMinesweeper(level, `random:${i}`);
      const before = structuredClone(s), index = Math.floor(random() * s.revealed.length), action = Math.floor(random() * 5);
      const next = action === 0 ? revealMinesweeper(s, index, random) : action === 1 ? flagMinesweeper(s, index) : action === 2 ? chordMinesweeper(s, index) : action === 3 ? resumeMinesweeper(pauseMinesweeper(s)) : stepMinesweeper(s, 200);
      assert.deepEqual(s, before); validateMinesweeper(mineSnapshot(next)); s = next;
    }
  }
});
test('old nine-game backups migrate only additive fields, retaining pets, dates, settings and journal', () => {
  const s = createSave(1000); s.pet.name = '糯米'; s.pet.coins = 53; s.settings.theme = 'night'; const before = structuredClone(s);
  delete s.games.minesweeper; delete s.stats.minesweeperBest; delete s.stats.minesweeperWins;
  assert.deepEqual(parseBackup(JSON.stringify(s)), before); assert.equal(before.version, 1);
});
test('real progress, flags, mode and per-difficulty record survive backup roundtrip and storage restore', () => {
  const s = createSave(1000); s.games.minesweeper = mineSnapshot(flagMinesweeper(start('patch'), 255)); s.games.minesweeper.mode = 'flag'; s.settings.activeGame = 'minesweeper'; s.stats.minesweeperBest.patch = 7000;
  assert.deepEqual(parseBackup(JSON.stringify(s)), s);
  const storage = { value: JSON.stringify(s), getItem() { return this.value; }, setItem(k, v) { this.value = v; } }, store = createStore(storage, 1000);
  assert.deepEqual(store.get(), s); store.dispose();
  assert.equal(gameCard(s, 'minesweeper').continuing, true); assert.equal(continueGame(s).game, 'minesweeper'); assert.match(gameCard(s, 'minesweeper').record, /00:07/);
  s.games.minesweeper = win(); assert.equal(gameCard(s, 'minesweeper').continuing, false);
});
test('first clear rewards each difficulty once; same round is idempotent and replay improves only best time', () => {
  let save = createSave(1000);
  for (const level of Object.keys(MINE_LEVELS)) {
    const s = win(level), before = structuredClone(save);
    assert.equal(rewardCompletion(save, { game: 'minesweeper', roundId: s.roundId, puzzleKey: `minesweeper:${level}`, steps: mineSafeCount(s), level, elapsedMs: 5000 }), true);
    assert.equal(save.pet.coins - before.pet.coins, MINE_LEVELS[level].coins); assert.equal(save.pet.growth.xp - before.pet.growth.xp, 8);
    save.journal = captureJournal(before, save, 1000); assert.ok(save.journal.entries.some(e => e.id === `win:minesweeper:${level}`)); assert.ok(JOURNAL_DEFINITIONS[`win:minesweeper:${level}`]);
    const once = structuredClone(save); assert.equal(rewardCompletion(save, { game: 'minesweeper', roundId: s.roundId }), false); assert.deepEqual(save, once);
    rewardCompletion(save, { game: 'minesweeper', roundId: `${s.roundId}:again`, puzzleKey: `minesweeper:${level}`, steps: mineSafeCount(s), level, elapsedMs: 3000 });
    assert.equal(save.pet.coins, once.pet.coins); assert.equal(save.pet.growth.xp, once.pet.growth.xp); assert.equal(save.stats.minesweeperBest[level], 3000);
  }
  assert.equal(save.stats.minesweeperWins, 6); validateSave(save);
});
test('invalid reward metadata and corrupt backup fail without replacing a valid store', () => {
  for (const patch of [{level:'unknown'}, {puzzleKey:'minesweeper:other'}, {elapsedMs:-1}, {steps:0}]) {
    const s = createSave(1000), before = structuredClone(s);
    assert.throws(() => rewardCompletion(s, { game:'minesweeper',roundId:'mine:test',puzzleKey:'minesweeper:sprout',steps:71,level:'sprout',elapsedMs:2000,...patch })); assert.deepEqual(s, before);
  }
  const store = createStore({getItem:()=>null,setItem(){}},1000), before = store.get(); const bad = structuredClone(before); bad.games.minesweeper = start(); bad.games.minesweeper.mines[0] = 0;
  assert.throws(() => store.replace(bad)); assert.deepEqual(store.get(), before); store.dispose();
});
