import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, STORAGE_KEY } from '../assets/arcade/store.js';
import { createSave, careForPet, arrangePet } from '../assets/arcade/save-data.js';
import { createMaze, solveMaze, seededRandom } from '../assets/arcade/maze.js';
import { createHuarong, movePiece } from '../assets/arcade/huarong.js';

function withGameProgress(save) {
  const maze = createMaze(11, seededRandom(7));
  const { path } = solveMaze(maze);
  const pieces = createHuarong();
  save.games.maze = { size: 11, cells: maze.cells, player: path[2], mode: 'walk', phase: 'running', steps: 2, elapsedMs: 15000, trail: path.slice(0, 2), visited: [], roundId: 'round-maze' };
  save.games.huarong = { level: 'classic', pieces: movePiece(pieces, 'soldier-3', 'right'), selected: 'soldier-3', history: [pieces], steps: 1, elapsedMs: 11000, roundId: 'round-huarong' };
  return save;
}

function memoryStorage(initial = null) {
  let value = initial;
  let writes = 0;
  return { getItem: () => value, setItem(key, text) { assert.equal(key, STORAGE_KEY); value = text; writes++; }, get value() { return value; }, get writes() { return writes; } };
}
function using(t, storage, now = 1000) { const store = createStore(storage, now); t.after(() => store.dispose()); return store; }

test('local storage round trip persists pet, choices and immutable snapshots', (t) => {
  const storage = memoryStorage();
  const store = using(t, storage);
  assert.equal(storage.writes, 1);
  store.update((s) => { s.pet = arrangePet(careForPet(s.pet, 'feed'), 'plant'); s.pet.name = '糯米'; s.settings.activeGame = 'huarong'; withGameProgress(s); });
  assert.equal(store.status().dirty, true);
  store.flush();
  assert.deepEqual(store.status(), { storageState: 'saved', dirty: false });
  const restored = using(t, storage, 2000);
  assert.deepEqual(restored.get(), store.get());
  const snapshot = restored.get(); snapshot.pet.coins = 999;
  assert.equal(restored.get().pet.coins, 14);
});

test('debounced updates coalesce into one disk write and report flushed state', async (t) => {
  const storage = memoryStorage();
  const store = using(t, storage);
  const events = [];
  store.subscribe((s, e) => events.push(e));
  for (let i = 0; i < 3; i++) store.update((s) => { s.pet = careForPet(s.pet, 'pat'); });
  assert.equal(storage.writes, 1);
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(storage.writes, 2);
  assert.equal(store.status().dirty, false);
  assert.equal(events.at(-1).reason, 'flush');
});

test('export flushes pending changes and returns a versioned complete backup', (t) => {
  const storage = memoryStorage();
  const store = using(t, storage);
  store.update((s) => { s.pet.name = '备份小兔'; });
  const exported = JSON.parse(store.exportText());
  assert.deepEqual(exported, store.get());
  assert.deepEqual(JSON.parse(storage.value), exported);
  assert.equal(store.status().dirty, false);
});

test('blocked storage leaves gameplay usable in memory and export available', (t) => {
  for (const storage of [null, { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } }, { getItem: () => null, setItem() { throw new Error('quota'); } }]) {
    const store = using(t, storage);
    store.update((s) => { s.pet = careForPet(s.pet, 'wash'); });
    store.flush();
    assert.equal(store.status().storageState, 'unavailable');
    assert.equal(store.get().pet.cleanliness, 100);
    assert.equal(JSON.parse(store.exportText()).pet.cleanliness, 100);
  }
});

test('corrupt local saves are never overwritten by ordinary updates or exports', (t) => {
  const storage = memoryStorage('{damaged');
  const store = using(t, storage);
  assert.equal(store.status().storageState, 'corrupt');
  store.update((s) => { s.pet.name = '临时兔'; });
  store.flush(); store.exportText();
  assert.equal(storage.value, '{damaged');
  assert.equal(storage.writes, 0);
  assert.equal(store.get().pet.name, '临时兔');
  store.replace(createSave(2000));
  assert.equal(store.status().storageState, 'saved');
  assert.equal(storage.writes, 1);
});

test('failed restore is atomic and does not lose pending current progress', (t) => {
  const storage = memoryStorage();
  const store = using(t, storage);
  store.update((s) => { s.pet.name = '原来的兔子'; });
  const current = store.get();
  const disk = storage.value;
  const backup = createSave(2000); backup.pet.name = '新兔子';
  const write = storage.setItem;
  storage.setItem = () => { throw new Error('quota'); };
  assert.throws(() => store.replace(backup), /导入未生效/);
  assert.deepEqual(store.get(), current);
  assert.equal(storage.value, disk);
  assert.equal(store.status().dirty, true);
  storage.setItem = write;
  store.flush();
  assert.equal(JSON.parse(storage.value).pet.name, '原来的兔子');
});

test('invalid updates and restores leave both live and disk data unchanged', (t) => {
  const storage = memoryStorage();
  const store = using(t, storage);
  const before = store.get();
  const disk = storage.value;
  assert.throws(() => store.update((s) => { s.pet.coins = -1; }));
  const invalid = createSave(2000); invalid.version = 99;
  assert.throws(() => store.replace(invalid));
  assert.deepEqual(store.get(), before);
  assert.equal(storage.value, disk);
  assert.equal(store.status().dirty, false);
});

test('restore publishes stable isolated snapshots and suppresses stale game callbacks', (t) => {
  const storage = memoryStorage();
  const store = using(t, storage);
  store.update((s) => { s.pet.name = 'old'; });
  const seen = [];
  store.subscribe((save, event) => {
    if (event.reason !== 'restore') return;
    seen.push(save.pet.name);
    save.pet.name = 'listener mutation';
    // Game switching pauses the OLD board before the next listener restores it.
    store.update((s) => { s.pet.name = 'stale callback'; s.games.maze = null; s.games.huarong = null; });
  });
  store.subscribe((save, event) => { if (event.reason === 'restore') seen.push(save.pet.name); });
  const backup = withGameProgress(createSave(2000)); backup.pet.name = 'restored';
  store.replace(backup);
  assert.deepEqual(seen, ['restored', 'restored']);
  assert.equal(store.get().pet.name, 'restored');
  assert.equal(JSON.parse(storage.value).pet.name, 'restored');
  assert.equal(store.status().dirty, false);
  assert.deepEqual(store.get().games, backup.games);
  assert.deepEqual(JSON.parse(storage.value).games, backup.games);
  backup.pet.name = 'mutated caller';
  assert.equal(store.get().pet.name, 'restored');
  store.update((s) => { s.pet.name = 'normal edit'; });
  assert.equal(store.get().pet.name, 'normal edit');
});

test('external saves respect pending local edits and reject old or invalid data', (t) => {
  const store = using(t, memoryStorage());
  const events = [];
  store.subscribe((s, e) => events.push(e.reason));
  const backup = createSave(2000); backup.pet.name = 'external';
  store.receiveExternal(JSON.stringify(backup));
  assert.equal(store.get().pet.name, 'external');
  assert.deepEqual(events, ['restore']);
  store.receiveExternal(JSON.stringify(createSave(500)));
  store.receiveExternal('{bad'); store.receiveExternal(null);
  assert.equal(store.get().pet.name, 'external');
  store.update((s) => { s.pet.name = 'local edit'; });
  backup.updatedAt = store.get().updatedAt + 1000;
  store.receiveExternal(JSON.stringify(backup));
  assert.equal(store.get().pet.name, 'local edit');
  store.flush();
  store.receiveExternal(JSON.stringify(backup));
  assert.equal(store.get().pet.name, 'external');
});

test('unsubscribe and dispose stop notifications and scheduled writes', async (t) => {
  const storage = memoryStorage();
  const store = using(t, storage);
  let calls = 0;
  const unsubscribe = store.subscribe(() => calls++);
  store.update((s) => { s.pet.name = 'first'; });
  unsubscribe();
  store.update((s) => { s.pet.name = 'second'; });
  store.dispose();
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(calls, 1);
  assert.equal(storage.writes, 1);
});
