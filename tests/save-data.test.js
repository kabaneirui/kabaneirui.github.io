import test from 'node:test';
import assert from 'node:assert/strict';
import { createSave, validateSave, parseBackup, careForPet, arrangePet, rewardCompletion, petAchievements, validName, puzzleHash, newRoundId, MAX_BACKUP_BYTES, MAX_UNDO } from '../assets/arcade/save-data.js';
import { createMaze, solveMaze, seededRandom } from '../assets/arcade/maze.js';
import { createHuarong, movePiece, solveHuarong, hasEscaped } from '../assets/arcade/huarong.js';

const fresh = () => createSave(1000);
function mazeSnapshot(won = false) {
  const maze = createMaze(11, seededRandom(42));
  const { path } = solveMaze(maze);
  return { size: maze.size, cells: maze.cells, player: won ? maze.goal : path[2], mode: 'walk', phase: won ? 'won' : 'running', steps: won ? path.length - 1 : 2, elapsedMs: 12000, trail: won ? path.slice(0, -1) : path.slice(0, 2), visited: [], roundId: 'round-maze-test' };
}
function huarongSnapshot(count = 2) {
  let pieces = createHuarong('practice');
  const path = solveHuarong(pieces).path;
  const history = [];
  for (const move of path.slice(0, count)) { history.push(pieces); pieces = movePiece(pieces, move.id, move.direction); }
  return { level: 'practice', pieces, selected: 'cao', history, steps: count, elapsedMs: 22000, roundId: 'round-huarong-test' };
}
function rejected(change, pattern) {
  const save = fresh();
  change(save);
  assert.throws(() => validateSave(save), pattern);
}

test('default pet and save remain unchanged by an offline interval', () => {
  const save = fresh();
  const pet = structuredClone(save.pet);
  save.updatedAt += 365 * 86400000;
  assert.deepEqual(parseBackup(JSON.stringify(save)).pet, pet);
  assert.equal(save.pet.coins, 20);
  assert.ok(petAchievements(save).every((badge) => !badge.unlocked));
  assert.deepEqual(validateSave(fresh()), fresh());
});

test('free care is immutable, clamps meters, wakes pet, and sleep toggles safely', () => {
  const original = fresh().pet;
  const copy = structuredClone(original);
  let pet = original;
  for (const action of ['pat', 'feed', 'wash']) {
    for (let i = 0; i < 10; i++) pet = careForPet(pet, action);
  }
  assert.deepEqual(original, copy);
  assert.equal(pet.mood, 100);
  assert.equal(pet.fullness, 100);
  assert.equal(pet.cleanliness, 100);
  assert.equal(pet.coins, 20);
  pet = careForPet(pet, 'rest');
  assert.equal(pet.sleeping, true);
  assert.equal(pet.energy, 90);
  assert.equal(pet.care.rest, 1);
  pet = careForPet(pet, 'rest');
  assert.equal(pet.sleeping, false);
  assert.equal(pet.care.rest, 1);
  pet = careForPet(careForPet(pet, 'rest'), 'pat');
  assert.equal(pet.sleeping, false);
  assert.equal(pet.energy, 100);
  assert.throws(() => careForPet(pet, 'unknown'), /未知/);
});

test('names support Unicode with length and control character restrictions', () => {
  for (const name of ['团团', '小🐰', '兔'.repeat(12), '<script>']) assert.equal(validName(name), true);
  for (const name of ['', ' ', ' 团团', '团团 ', '兔'.repeat(13), '兔\n兔', '兔\u0000', null, 123]) assert.equal(validName(name), false);
  // Markup is data; all rendering uses textContent, not HTML.
  const save = fresh(); save.pet.name = '<script>';
  assert.equal(validateSave(save).pet.name, '<script>');
});

test('decor is charged only once and can be toggled without paying again', () => {
  const original = fresh().pet;
  let pet = arrangePet(original, 'plant');
  assert.equal(pet.coins, 14);
  assert.deepEqual(pet.owned, ['plant']);
  assert.deepEqual(pet.equipped, ['plant']);
  pet = arrangePet(pet, 'plant');
  assert.equal(pet.coins, 14);
  assert.deepEqual(pet.equipped, []);
  pet = arrangePet(pet, 'plant');
  assert.equal(pet.coins, 14);
  pet = arrangePet(pet, 'scarf');
  assert.equal(pet.coins, 6);
  assert.throws(() => arrangePet(pet, 'lamp'), /还不够/);
  assert.throws(() => arrangePet(pet, '__proto__'), /不存在/);
  assert.deepEqual(original, fresh().pet);
  const save = fresh(); save.pet = pet;
  assert.ok(petAchievements(save).find((a) => a.id === 'decor').unlocked);
});

test('completion counts once per round, coins once per puzzle, and keeps personal best', () => {
  const save = fresh();
  const win = { game: 'huarong', roundId: 'round-1', puzzleKey: 'huarong:practice', steps: 8, level: 'practice' };
  assert.equal(rewardCompletion(save, win), true);
  assert.equal(save.pet.coins, 23);
  assert.equal(save.stats.huarongWins, 1);
  assert.equal(save.stats.huarongBest.practice, 8);
  assert.equal(rewardCompletion(save, win), false);
  assert.equal(save.stats.huarongWins, 1);
  rewardCompletion(save, { ...win, roundId: 'round-2', steps: 6 });
  assert.equal(save.pet.coins, 23);
  assert.equal(save.stats.huarongWins, 2);
  assert.equal(save.stats.huarongBest.practice, 6);
  rewardCompletion(save, { ...win, roundId: 'round-3', steps: 12 });
  assert.equal(save.stats.huarongBest.practice, 6);
  rewardCompletion(save, { game: 'maze', roundId: 'round-4', puzzleKey: 'maze:11:abc:walk', steps: 20 });
  rewardCompletion(save, { ...win, roundId: 'round-5', puzzleKey: 'huarong:winding', level: 'winding', steps: 18 });
  rewardCompletion(save, { ...win, roundId: 'round-6', puzzleKey: 'huarong:classic', level: 'classic', steps: 116 });
  assert.equal(save.pet.coins, 35);
  assert.equal(save.stats.mazeWins, 1);
  assert.ok(petAchievements(save).filter((a) => ['maze', 'huarong'].includes(a.id)).every((a) => a.unlocked));
  assert.deepEqual(validateSave(save), save);
});

test('maximum imported counters stay valid after care and rewards', () => {
  const save = fresh();
  save.pet.coins = save.stats.mazeWins = save.stats.huarongWins = 1000000;
  for (const action of ['pat', 'feed', 'wash', 'rest']) {
    save.pet.care[action] = 1000000;
    save.pet = careForPet(save.pet, action);
  }
  rewardCompletion(save, { game: 'maze', roundId: 'round-max', puzzleKey: 'maze:max', steps: 16 });
  assert.equal(save.pet.coins, 1000000);
  assert.deepEqual(validateSave(save), save);
});

test('reward ledgers are bounded while IDs and completion input are validated', () => {
  const save = fresh();
  for (let i = 0; i < 510; i++) rewardCompletion(save, { game: 'maze', roundId: `round-${i}`, puzzleKey: `maze:${i}`, steps: 16 });
  assert.equal(save.stats.completedRounds.length, 250);
  assert.equal(save.stats.rewardedPuzzles.length, 500);
  assert.equal(save.stats.completedRounds[0], 'round-260');
  assert.deepEqual(validateSave(save), save);
  for (const win of [
    { game: 'unknown', roundId: 'r1', puzzleKey: 'p1', steps: 1 },
    { game: 'maze', roundId: '<script>', puzzleKey: 'p1', steps: 1 },
    { game: 'maze', roundId: 'r1', puzzleKey: 'p1', steps: 0 },
    { game: 'huarong', roundId: 'r1', puzzleKey: 'p1', steps: 1, level: 'unknown' },
  ]) assert.throws(() => rewardCompletion(fresh(), win));
});

test('schema round trip includes both partially played games and legal undo history', () => {
  const save = fresh();
  save.pet = arrangePet(careForPet(save.pet, 'feed'), 'plant');
  save.games.maze = mazeSnapshot();
  save.games.huarong = huarongSnapshot();
  save.settings.activeGame = 'huarong';
  assert.deepEqual(parseBackup(JSON.stringify(save)), save);
  const restored = validateSave(save);
  restored.games.maze.cells[0] = 0;
  restored.games.huarong.history[0][0].x = 9;
  assert.equal(save.games.maze.cells[0], 1);
  assert.notEqual(save.games.huarong.history[0][0].x, 9);
});

test('won game snapshots and bounded undo history retain total move count', () => {
  const save = fresh();
  save.games.maze = mazeSnapshot(true);
  save.games.huarong = huarongSnapshot(6);
  assert.ok(hasEscaped(save.games.huarong.pieces));
  assert.deepEqual(validateSave(save), save);
  // Alternate a legal soldier move more than 200 times, retaining the last 200.
  let pieces = createHuarong();
  const history = [];
  for (let i = 0; i < 230; i++) {
    history.push(pieces);
    pieces = movePiece(pieces, 'soldier-3', i % 2 ? 'left' : 'right');
  }
  save.games.huarong = { level: 'classic', pieces, selected: 'soldier-3', history: history.slice(-MAX_UNDO), steps: 230, elapsedMs: 50000, roundId: 'long-round' };
  const restored = validateSave(save).games.huarong;
  assert.equal(restored.steps, 230);
  assert.equal(restored.history.length, 200);
  restored.pieces = restored.history.pop(); restored.steps--;
  save.games.huarong = restored;
  assert.equal(validateSave(save).games.huarong.steps, 229);
});

test('invalid schema, future versions, missing fields and bad pet stats are rejected', () => {
  for (const input of [null, [], {}, { schema: 'wrong' }]) assert.throws(() => validateSave(input));
  rejected((s) => s.version++, /版本/);
  rejected((s) => delete s.pet.care, /必要/);
  rejected((s) => s.updatedAt = s.createdAt - 1, /保存日期/);
  rejected((s) => s.pet.coins = -1, /胡萝卜币/);
  rejected((s) => s.pet.mood = NaN, /心情/);
  rejected((s) => s.pet.energy = 100.5, /精力/);
  rejected((s) => s.pet.sleeping = 'false', /休息/);
  rejected((s) => s.pet.equipped = ['plant'], /装饰/);
  rejected((s) => s.pet.owned = ['constructor'], /装饰/);
  rejected((s) => s.stats.completedRounds = ['r1', 'r1'], /记录/);
  rejected((s) => s.stats.huarongBest.practice = 0, /最佳/);
  rejected((s) => s.settings.activeGame = 'other', /游戏/);
});

test('malformed maze maps, positions and trails are safely rejected', () => {
  for (const change of [
    (m) => m.size = 12, (m) => m.cells.pop(), (m) => m.cells[1] = '1',
    (m) => m.cells[12] = 1, (m) => m.player = 0, (m) => m.phase = 'won',
    (m) => m.trail = [12, 12], (m) => m.visited = [0], (m) => m.elapsedMs = -1,
    (m) => m.roundId = '', (m) => m.mode = 'other',
  ]) rejected((s) => { s.games.maze = mazeSnapshot(); change(s.games.maze); });
});

test('malformed Huarong pieces and discontinuous undo histories are rejected', () => {
  for (const change of [
    (h) => h.pieces[0] = null, (h) => h.pieces[1].id = 'cao',
    (h) => h.pieces[0].w = 1, (h) => h.pieces[0].x = 0.5,
    (h) => h.pieces[0].x = 4, (h) => h.selected = 'missing',
    (h) => h.history.reverse(), (h) => h.history = [h.pieces],
    (h) => h.steps = 1, (h) => h.history = Array(201).fill(h.pieces),
  ]) rejected((s) => { s.games.huarong = huarongSnapshot(); change(s.games.huarong); });
});

test('import whitelisting strips extra fields and prototype keys at every level', () => {
  const save = fresh();
  save.games.huarong = huarongSnapshot();
  save.extra = { payload: '<script>' };
  save.pet.html = '<img onerror=alert(1)>';
  save.games.huarong.pieces[0].name = '<script>foreign</script>';
  Object.defineProperty(save, '__proto__', { value: { polluted: true }, enumerable: true });
  const result = parseBackup(JSON.stringify(save));
  assert.equal(Object.hasOwn(result, '__proto__'), false);
  assert.equal(Object.hasOwn(result, 'extra'), false);
  assert.equal(Object.hasOwn(result.pet, 'html'), false);
  assert.equal(result.games.huarong.pieces[0].name, '曹操');
  assert.equal({}.polluted, undefined);
});

test('backup parser rejects invalid JSON, non-text and oversized UTF8 backups', () => {
  assert.throws(() => parseBackup('{broken'), /JSON/);
  assert.throws(() => parseBackup(null));
  assert.throws(() => parseBackup(' '.repeat(MAX_BACKUP_BYTES + 1)), /2 MB/);
  assert.throws(() => parseBackup('兔'.repeat(Math.ceil(MAX_BACKUP_BYTES / 3))), /2 MB/);
});

test('map hash is repeatable and round IDs fit the portable save format', () => {
  const a = createMaze(11, seededRandom(9));
  assert.equal(puzzleHash(a), puzzleHash(createMaze(11, seededRandom(9))));
  assert.notEqual(puzzleHash(a), puzzleHash(createMaze(15, seededRandom(9))));
  const ids = Array.from({ length: 100 }, newRoundId);
  assert.equal(new Set(ids).size, 100);
  assert.ok(ids.every((id) => /^[a-zA-Z0-9:_-]{1,100}$/.test(id)));
});
