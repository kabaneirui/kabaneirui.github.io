import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGrowth, validateGrowth, rewardCare, rewardPuzzle, equipGift, growthProgress, growthFeedback, unlockedGifts, GIFTS, MAX_AFFECTION } from '../assets/arcade/pet-growth.js';
import { createSave, validateSave, parseBackup, careForPet, rewardCompletion } from '../assets/arcade/save-data.js';
import { createStore, STORAGE_KEY } from '../assets/arcade/store.js';

function freshXp(xp) { return { ...createGrowth(), xp }; }
function win(save, roundId = 'round-1', puzzleKey = 'huarong:practice', steps = 8) {
  return rewardCompletion(save, { game: 'huarong', roundId, puzzleKey, steps, level: 'practice' });
}
function storageFor(initial = null) {
  let text = initial;
  return { getItem: () => text, setItem(key, value) { assert.equal(key, STORAGE_KEY); text = value; }, get text() { return text; } };
}

test('new affection starts at zero with no equipped gifts and exact v1 round trip', () => {
  assert.deepEqual(validateGrowth(createGrowth()), createGrowth());
  assert.deepEqual(validateSave(createSave(0)), createSave(0));
  assert.deepEqual(unlockedGifts(createGrowth()), []);
  assert.equal(growthProgress(createGrowth()).nextGift.remaining, 2);
  assert.equal(growthProgress(createGrowth()).stage, '初次见面');
});

test('first care at timestamp zero earns affection, immutable cooldown includes exact boundary', () => {
  const original = createGrowth();
  const first = rewardCare(original, 'pat', 0);
  assert.equal(first.xp, 2);
  assert.deepEqual(original, createGrowth());
  assert.deepEqual(rewardCare(first, 'pat', 59999), first);
  const next = rewardCare(first, 'pat', 60000);
  assert.equal(next.xp, 4);
  assert.deepEqual(next.recentCare, [60000]);
  assert.deepEqual(validateGrowth(next), next);
});

test('switching care types cannot bypass shared spacing or three rewards per rolling minute', () => {
  let growth = rewardCare(createGrowth(), 'pat', 1000);
  assert.deepEqual(rewardCare(growth, 'feed', 10999), growth);
  growth = rewardCare(growth, 'feed', 11000);
  growth = rewardCare(growth, 'wash', 21000);
  assert.equal(growth.xp, 6);
  assert.deepEqual(rewardCare(growth, 'rest', 31000), growth);
  assert.deepEqual(rewardCare(growth, 'rest', 60999), growth);
  growth = rewardCare(growth, 'rest', 61000);
  assert.equal(growth.xp, 8);
  assert.deepEqual(growth.recentCare, [11000, 21000, 61000]);
  assert.deepEqual(validateGrowth(growth), growth);
});

test('clock rollback and restoring cooldown cannot create extra care rewards', () => {
  const growth = rewardCare(createGrowth(), 'pat', 100000);
  const saved = validateGrowth(JSON.parse(JSON.stringify(growth)));
  for (const action of ['pat', 'feed', 'wash', 'rest']) assert.deepEqual(rewardCare(saved, action, 1), saved);
  assert.equal(rewardCare(saved, 'feed', 110000).xp, 4);
  assert.equal(rewardCare(saved, 'pat', 160000).xp, 4);
});

test('repeated care stays free and effective during reward cooldown; waking earns nothing', () => {
  let pet = careForPet(createSave(0).pet, 'feed', 0);
  assert.equal(pet.growth.xp, 2);
  pet.fullness = 30;
  pet = careForPet(pet, 'feed', 1);
  assert.equal(pet.fullness, 55);
  assert.equal(pet.care.feed, 2);
  assert.equal(pet.growth.xp, 2);
  assert.equal(pet.coins, 20);
  pet = careForPet(pet, 'rest', 10000);
  assert.equal(pet.growth.xp, 4);
  assert.equal(pet.sleeping, true);
  pet = careForPet(pet, 'rest', 90000);
  assert.equal(pet.sleeping, false);
  assert.equal(pet.growth.xp, 4);
  assert.equal(pet.care.rest, 1);
});

test('only the first puzzle reward earns growth, repeated rounds still improve records', () => {
  const save = createSave(0);
  assert.equal(win(save), true);
  assert.equal(save.pet.growth.xp, 8);
  assert.equal(win(save), false);
  win(save, 'round-2', 'huarong:practice', 6);
  assert.equal(save.pet.growth.xp, 8);
  assert.equal(save.stats.huarongWins, 2);
  assert.equal(save.stats.huarongBest.practice, 6);
  rewardCompletion(save, { game: 'maze', roundId: 'maze-1', puzzleKey: 'maze:11:a:walk', steps: 20 });
  rewardCompletion(save, { game: 'maze', roundId: 'maze-2', puzzleKey: 'maze:11:a:draw', steps: 20 });
  assert.equal(save.pet.growth.xp, 24);
  assert.deepEqual(validateSave(save), save);
});

test('permanent growth puzzle ledger prevents another reward after coin ledger eviction', () => {
  const save = createSave(0);
  win(save);
  save.stats.rewardedPuzzles = [];
  win(save, 'round-2');
  assert.equal(save.pet.growth.xp, 8);
  assert.deepEqual(save.pet.growth.rewardedPuzzles, ['huarong:practice']);
});

test('affection clamps at 100 without unbounded ledgers, care or idle reward writes', () => {
  const original = freshXp(99);
  assert.equal(rewardCare(original, 'pat', 0).xp, MAX_AFFECTION);
  let growth = rewardPuzzle(original, 'maze:0');
  assert.equal(growth.xp, MAX_AFFECTION);
  const full = structuredClone(growth);
  for (let i = 0; i < 1000; i++) {
    growth = rewardCare(growth, 'pat', i * 60000);
    growth = rewardPuzzle(growth, `maze:${i + 1}`);
  }
  assert.deepEqual(growth, full);
  // Even a manually edited, valid backup at the ledger bound remains updateable.
  const bounded = freshXp(0); bounded.rewardedPuzzles = Array.from({ length: 50 }, (_, i) => `maze:${i}`);
  assert.deepEqual(validateGrowth(rewardPuzzle(bounded, 'maze:new')), bounded);
});

test('collectibles unlock at exact thresholds and next gift updates deterministically', () => {
  for (const [key, gift] of Object.entries(GIFTS)) {
    assert.equal(unlockedGifts(freshXp(gift.at - 1)).includes(key), false);
    assert.equal(unlockedGifts(freshXp(gift.at)).includes(key), true);
    assert.equal(growthProgress(freshXp(gift.at - 1)).nextGift.key, key);
    assert.equal(growthProgress(freshXp(gift.at - 1)).nextGift.remaining, 1);
  }
  assert.equal(growthProgress(freshXp(100)).nextGift, null);
  assert.equal(growthProgress(freshXp(100)).stage, '心有默契');
  assert.equal(growthProgress(freshXp(100)).unlocked, 5);
});

test('gift equipment is free, immutable and mutually exclusive per slot', () => {
  const original = freshXp(60);
  let growth = equipGift(original, 'star-pin');
  growth = equipGift(growth, 'yarn');
  growth = equipGift(growth, 'hearts');
  assert.deepEqual(growth.equipped, { accessory: 'star-pin', toy: 'yarn', reaction: 'hearts' });
  growth = equipGift(growth, 'moon-pin');
  growth = equipGift(growth, 'carrot');
  assert.deepEqual(growth.equipped, { accessory: 'moon-pin', toy: 'carrot', reaction: 'hearts' });
  assert.equal(equipGift(growth, 'moon-pin').equipped.accessory, null);
  assert.deepEqual(original, freshXp(60));
  assert.equal(growth.xp, 60);
  assert.deepEqual(validateGrowth(growth), growth);
  assert.throws(() => equipGift(createGrowth(), 'star-pin'), /没有解锁/);
  for (const key of ['__proto__', 'constructor', 'wrong']) assert.throws(() => equipGift(growth, key), /没有/);
});

test('reward feedback reports new gifts only once and never announces cooldown or restore decreases', () => {
  assert.match(growthFeedback(createGrowth(), freshXp(2)), /亲密度 \+2.*星星发夹/);
  assert.match(growthFeedback(freshXp(10), freshXp(12)), /薄荷毛线球/);
  assert.doesNotMatch(growthFeedback(freshXp(2), freshXp(4)), /星星发夹/);
  assert.equal(growthFeedback(freshXp(60), freshXp(60)), '');
  assert.equal(growthFeedback(freshXp(60), freshXp(0)), '');
});

test('old v1 saves get zero growth while preserving nickname, coins, decorations and old puzzle rewards', () => {
  const save = createSave(0);
  delete save.pet.growth;
  save.pet.name = '旧小兔'; save.pet.coins = 37;
  save.pet.owned = ['scarf']; save.pet.equipped = ['scarf'];
  save.pet.care.pat = 9999;
  save.stats.huarongWins = 7; save.stats.rewardedPuzzles = ['huarong:practice'];
  save.settings.companion = { x: .2, y: .4, size: 'small', minimized: true, activity: 'stay', chatter: false };
  const upgraded = parseBackup(JSON.stringify(save));
  assert.deepEqual(upgraded.pet.growth, createGrowth());
  const oldPet = structuredClone(upgraded.pet); delete oldPet.growth;
  assert.deepEqual(oldPet, save.pet);
  assert.deepEqual(upgraded.stats, save.stats);
  assert.deepEqual(upgraded.settings, save.settings);
  win(upgraded);
  assert.equal(upgraded.pet.growth.xp, 0);
  assert.equal(upgraded.pet.coins, 37);
});

test('offline time and validated backups never decay or automatically increase affection', () => {
  const save = createSave(0);
  save.pet.growth = equipGift(freshXp(60), 'carrot');
  save.updatedAt += 10 * 365 * 86400000;
  assert.deepEqual(parseBackup(JSON.stringify(save)).pet.growth, save.pet.growth);
});

test('malformed growth, overflows, illegal timestamps, ledgers and locked equipment reject safely', () => {
  const changes = [
    (g) => g.xp = -1, (g) => g.xp = 101, (g) => g.xp = 1.5,
    (g) => g.careAt = null, (g) => g.careAt.pat = -1,
    (g) => g.careAt.feed = 'today', (g) => delete g.careAt.rest,
    (g) => g.recentCare = [10000, 10001], (g) => g.recentCare = [20000, 0],
    (g) => g.recentCare = [0, 10000, 20000, 30000], (g) => g.recentCare = [Infinity],
    (g) => g.rewardedPuzzles = ['a', 'a'], (g) => g.rewardedPuzzles = ['<script>'],
    (g) => g.rewardedPuzzles = Array.from({ length: 51 }, (_, i) => `m:${i}`),
    (g) => g.equipped.accessory = 'star-pin', (g) => g.equipped.toy = 'star-pin',
    (g) => g.equipped.reaction = '__proto__', (g) => g.equipped = {},
  ];
  for (const change of changes) { const g = createGrowth(); change(g); assert.throws(() => validateGrowth(g)); }
  assert.throws(() => validateGrowth(null));
  for (const time of [-1, NaN, Infinity, 0.5, '1']) assert.throws(() => rewardCare(createGrowth(), 'pat', time));
  assert.throws(() => rewardCare(createGrowth(), 'idle', 0));
  assert.throws(() => rewardPuzzle(createGrowth(), '<script>'));
});

test('growth import uses a deep whitelist and never applies extra prototype or markup fields', () => {
  const save = createSave(0);
  save.pet.growth = equipGift(freshXp(60), 'carrot');
  const growth = save.pet.growth;
  growth.html = '<script>'; growth.careAt.timer = 100; growth.equipped.payload = '<img>';
  Object.defineProperty(growth, '__proto__', { value: { polluted: true }, enumerable: true });
  const cleaned = parseBackup(JSON.stringify(save)).pet.growth;
  assert.deepEqual(cleaned, equipGift(freshXp(60), 'carrot'));
  cleaned.careAt.pat = 5;
  assert.equal(growth.careAt.pat, null);
  assert.equal({}.polluted, undefined);
});

test('local reload and JSON restore preserve growth, cooldown and active toy without spending coins', (t) => {
  const disk = storageFor();
  const store = createStore(disk, 0); t.after(() => store.dispose());
  store.update((save) => {
    save.pet = careForPet(save.pet, 'pat', 1000);
    win(save);
    rewardCompletion(save, { game: 'maze', roundId: 'maze-1', puzzleKey: 'maze:a', steps: 12 });
    save.pet.growth = equipGift(save.pet.growth, 'yarn');
  });
  store.flush();
  const backup = store.exportText();
  const reloaded = createStore(disk, 5000); t.after(() => reloaded.dispose());
  assert.deepEqual(reloaded.get(), store.get());
  reloaded.update((save) => { save.pet = careForPet(save.pet, 'pat', 1001); });
  assert.equal(reloaded.get().pet.growth.xp, 18);
  reloaded.replace(parseBackup(backup));
  const expected = parseBackup(backup);
  assert.ok(reloaded.get().updatedAt >= expected.updatedAt);
  expected.updatedAt = reloaded.get().updatedAt;
  assert.deepEqual(reloaded.get(), expected);
  assert.equal(reloaded.get().pet.growth.equipped.toy, 'yarn');
  assert.equal(reloaded.get().pet.coins, 26);
});

test('invalid or failed growth restore preserves current affection and equipped gifts atomically', (t) => {
  const disk = storageFor(); const store = createStore(disk, 0); t.after(() => store.dispose());
  store.update((save) => { save.pet.growth = equipGift(freshXp(60), 'carrot'); });
  const current = store.get();
  const backup = createSave(0); backup.pet.growth.equipped.toy = 'carrot';
  assert.throws(() => store.replace(backup));
  disk.setItem = () => { throw new Error('quota'); };
  assert.throws(() => store.replace(createSave(0)), /导入未生效/);
  assert.deepEqual(store.get(), current);
  assert.equal(store.status().dirty, true);
});

test('all gifts use local self-contained vector assets and the collection tab has complete ARIA wiring', () => {
  for (const key of Object.keys(GIFTS)) {
    const svg = readFileSync(new URL(`../assets/arcade/pet-gifts/${key}.svg`, import.meta.url), 'utf8');
    assert.match(svg, /viewBox="0 0 64 64"/);
    assert.doesNotMatch(svg, /<script|<foreignObject|(?:href|src)=/);
  }
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="pet-tab-collection"[^>]*role="tab"[^>]*aria-controls="pet-collection-panel"/);
  assert.match(html, /id="pet-collection-panel"[^>]*role="tabpanel"[^>]*aria-labelledby="pet-tab-collection"/);
});
