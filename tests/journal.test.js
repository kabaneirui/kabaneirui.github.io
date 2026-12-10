import test from 'node:test';
import assert from 'node:assert/strict';
import { createSave, validateSave, parseBackup, careForPet, arrangePet, rewardCompletion } from '../assets/arcade/save-data.js';
import { createStore, STORAGE_KEY } from '../assets/arcade/store.js';
import { createJournal, migrateJournal, captureJournal, journalCards, journalDate, JOURNAL_LIMIT, JOURNAL_DEFINITIONS } from '../assets/arcade/journal.js';
import { createMining, miningLevel } from '../assets/arcade/mining.js';
const fresh = () => createSave(1000);
const ids = s => s.journal.entries.map(e => e.id);
function record(before, mutator, now = 5000) { const next = structuredClone(before); mutator(next); next.updatedAt = Math.max(now, next.createdAt); next.journal = captureJournal(before, validateSave(next), now); return validateSave(next); }
function memoryStorage() { let text = null; return { getItem: () => text, setItem: (_key, value) => { text = value; } }; }
const win = (s, game, level) => rewardCompletion(s, { game, level, roundId: `test-${game}-${level ?? 'base'}`, puzzleKey: `${game}:${level ?? 'cozy'}`, steps: 4, score: 2000, elapsedMs: 2000 });
test('a new journal contains only the known creation date and earns no coins or affection', () => {
  const s = fresh(); assert.deepEqual(s.journal, createJournal(1000)); assert.deepEqual(ids(s), ['arrival']); assert.equal(s.pet.coins, 20); assert.equal(s.pet.growth.xp, 0);
});
test('missing journals migrate historical records and gifts without inventing dates or retroactive rewards', () => {
  const s = fresh(); s.pet.care.feed = 5; s.pet.owned = ['plant']; s.pet.growth.xp = 38; s.stats.mazeWins = 2; s.stats.linkupWins = 1; s.stats.linkupBest.sprout = 0; s.stats.coopWins = 1; s.stats.coopBest.brook = 10000;
  const original = structuredClone(s); delete s.journal; const clean = parseBackup(JSON.stringify(s));
  assert.ok(ids(clean).includes('gift:moon-pin')); assert.ok(ids(clean).includes('win:coop:brook')); assert.ok(ids(clean).includes('win:linkup:sprout'));
  assert.ok(clean.journal.entries.filter(e => e.id !== 'arrival').every(e => e.at === null)); assert.equal(clean.journal.entries.find(e => e.id === 'arrival').at, 1000);
  assert.deepEqual(clean.pet, original.pet); assert.deepEqual(clean.stats, original.stats); assert.deepEqual(migrateJournal(clean), clean.journal);
});
test('first intentional care records one memory and newly unlocked gifts; repeated care is not a click log', () => {
  let s = record(fresh(), next => next.pet = careForPet(next.pet, 'pat', 5000));
  assert.ok(ids(s).includes('care:pat')); assert.ok(ids(s).includes('gift:star-pin')); assert.equal(s.journal.entries.find(e => e.id === 'care:pat').at, 5000);
  const first = structuredClone(s.journal); s = record(s, next => next.pet = careForPet(next.pet, 'pat', 5001)); assert.deepEqual(s.journal, first);
  s = record(s, next => next.pet = careForPet(next.pet, 'rest', 6000), 6000); const sleeping = structuredClone(s.journal);
  s = record(s, next => next.pet = careForPet(next.pet, 'rest', 7000), 7000); assert.deepEqual(s.journal, sleeping);
});
test('first furnishing is recorded once; equipping and putting it away never adds events or rewards', () => {
  let s = record(fresh(), next => next.pet = arrangePet(next.pet, 'plant')); assert.ok(ids(s).includes('decor:plant')); const first = structuredClone(s.journal);
  s = record(s, next => next.pet = arrangePet(next.pet, 'plant')); s = record(s, next => next.pet = arrangePet(next.pet, 'plant')); assert.deepEqual(s.journal, first); assert.equal(s.pet.coins, 14);
});
test('all stage wins have separate first memories; replaying only changes existing game records', () => {
  let s = fresh();
  for (const [game, levels] of Object.entries({ maze: [undefined], breakout: [undefined], mining: [undefined], huarong: ['practice','winding','classic'], linkup: ['sprout','patch','garden'], coop: ['brook','workshop','canopy'] })) {
    for (const level of levels) s = record(s, next => win(next, game, level));
  }
  assert.equal(ids(s).filter(id => id.startsWith('win:')).length, 12);
  const before = structuredClone(s.journal); s = record(s, next => { win(next, 'coop', 'brook'); rewardCompletion(next, { game: 'coop', level: 'brook', roundId: 'replay-round', puzzleKey: 'coop:brook', steps: 4, elapsedMs: 1000 }); }); assert.deepEqual(s.journal, before);
});
test('a completed mining gem or chest is remembered but a carried treasure is not', () => {
  let s = record(fresh(), next => { next.games.mining = createMining(); });
  const gem = miningLevel(1).items.find(item => item.kind === 'gem');
  s = record(s, next => { next.games.mining.phase = 'paused'; next.games.mining.hook.captured = gem.id; next.games.mining.hook.mode = 'retracting'; next.games.mining.hook.angle = Math.atan2(gem.x - 180, gem.y - 77); next.games.mining.hook.length = 90; });
  assert.equal(ids(s).includes('treasure:gem'), false);
  // A real caught-and-returned state (validation checks the score against collected items).
  s = fresh(); s.games.mining = createMining();
  const next = structuredClone(s); next.games.mining.collected = [gem.id]; next.games.mining.score = next.games.mining.stageScore = gem.value; next.games.mining.phase = 'paused'; next.updatedAt = 5000;
  next.journal = captureJournal(s, validateSave(next), 5000); s = validateSave(next); assert.ok(ids(s).includes('treasure:gem'));
  const original = structuredClone(s.journal); s.games.mining = createMining(); assert.deepEqual(validateSave(s).journal, original);
});
test('new local events never backfill partial imported memories with a current date', () => {
  let s = fresh(); s.pet.care.feed = 2; s.stats.mazeWins = 1; s.journal = { entries: [] };
  s = record(s, next => next.pet.name = '糯米'); assert.deepEqual(s.journal.entries, []);
  s = record(s, next => next.pet = careForPet(next.pet, 'wash', 5000)); assert.ok(ids(s).includes('care:wash')); assert.equal(ids(s).includes('care:feed'), false); assert.equal(ids(s).includes('win:maze'), false);
});
test('journal is finite, strips unknown fields and rejects duplicates, bad dates or forged milestones', () => {
  assert.equal(JOURNAL_LIMIT, Object.keys(JOURNAL_DEFINITIONS).length); assert.ok(JOURNAL_LIMIT < 40);
  for (const entry of [null, [], {id:'constructor',at:1000}, {id:'<script>',at:1000}, {id:'arrival',at:-1}, {id:'arrival',at:0}, {id:'arrival',at:'1000'}, {id:'arrival',at:Infinity}, {id:'arrival',at:1000.5}, {id:'gift:carrot',at:1000}, {id:'win:coop:brook',at:1000}]) { const s = fresh(); s.journal.entries = [entry]; assert.throws(() => validateSave(s)); }
  for (const raw of [null, [], {}, {entries:Array(JOURNAL_LIMIT + 1).fill({id:'arrival',at:1000})}, {entries:[{id:'arrival',at:1000},{id:'arrival',at:1000}]}]) { const s=fresh(); s.journal=raw; assert.throws(()=>validateSave(s)); }
  const s=fresh(); s.journal.extra='bad'; s.journal.entries[0].html='<script>'; const clean=validateSave(s); assert.deepEqual(clean.journal, createJournal(1000));
});
test('journal sorting puts known dates first, keeps legacy dates unknown and supports all four filters immutably', () => {
  const s = fresh(); s.pet.care.pat=1; s.stats.mazeWins=1; s.pet.owned=['plant']; s.journal={entries:[{id:'arrival',at:1000},{id:'care:pat',at:2000},{id:'win:maze',at:null},{id:'decor:plant',at:null}]};
  const before=structuredClone(s.journal); assert.equal(journalCards(s.journal)[0].id,'care:pat'); assert.equal(journalCards(s.journal,'game').length,1); assert.equal(journalCards(s.journal,'company').length,2); assert.equal(journalCards(s.journal,'collection').length,1);
  assert.deepEqual(s.journal,before); assert.equal(journalDate(null),'早些时候 · 日期未记录'); assert.doesNotMatch(journalDate(0),/未记录/); assert.throws(()=>journalCards(s.journal,'unknown'));
});
test('store captures first local milestones atomically, persists them and preserves other games and names', t => {
  const disk=memoryStorage(), store=createStore(disk,1000); t.after(()=>store.dispose());
  store.update(s=>{s.pet=careForPet(s.pet,'feed',5000);s.pet.name='糯米';s.stats.miningBest=3220;}); store.flush();
  const clean=parseBackup(disk.getItem(STORAGE_KEY)); assert.ok(ids(clean).includes('care:feed')); assert.equal(clean.pet.name,'糯米'); assert.equal(clean.stats.miningBest,3220);
  const reload=createStore(disk,1000);t.after(()=>reload.dispose()); assert.deepEqual(reload.get(),store.get());
  const before=store.get(); assert.throws(()=>store.update(s=>{s.pet=careForPet(s.pet,'wash',5000);s.stats.mazeWins=-1;}));assert.deepEqual(store.get(),before);
});
test('import and external restore keep original journal dates and never append imported progress as new events', t => {
  const disk=memoryStorage(), store=createStore(disk,1000);t.after(()=>store.dispose());
  const old=fresh();old.stats.coopWins=1;old.stats.coopBest.brook=5000;delete old.journal;
  store.replace(old); assert.equal(store.get().journal.entries.find(e=>e.id==='win:coop:brook').at,null);
  const restored=store.get(); restored.updatedAt+=10000; store.receiveExternal(JSON.stringify(restored)); assert.deepEqual(store.get().journal,restored.journal);
  store.update(s=>s.pet.name='糯米');assert.deepEqual(store.get().journal,restored.journal);
});
test('failed backup replacement leaves the current hand-written timeline and pending progress intact', t => {
  const disk=memoryStorage(), store=createStore(disk,1000);t.after(()=>store.dispose()); store.update(s=>s.pet=careForPet(s.pet,'pat',5000)); const before=store.get();
  disk.setItem=()=>{throw Error('quota');}; assert.throws(()=>store.replace(fresh()),/导入未生效/);assert.deepEqual(store.get(),before);assert.deepEqual(parseBackup(store.exportText()).journal,before.journal);
});

test('restoring a newer-dated journal never rewinds its save timestamp or creates an invalid backup', t => {
  const disk = memoryStorage(), store = createStore(disk, 1000); t.after(() => store.dispose());
  const later = Date.now() + 60000, saved = fresh();
  saved.updatedAt = later; saved.pet.care.feed = 1;
  saved.journal.entries.push({ id: 'care:feed', at: later });
  store.replace(saved);
  assert.equal(store.get().updatedAt, later);
  assert.deepEqual(parseBackup(disk.getItem(STORAGE_KEY)).journal, saved.journal);
});
test('local edits remain valid after the system clock moves behind existing journal dates', t => {
  const disk = memoryStorage(), later = Date.now() + 60000, saved = fresh();
  saved.updatedAt = later; saved.pet.care.feed = 1;
  saved.journal.entries.push({ id: 'care:feed', at: later });
  disk.setItem(STORAGE_KEY, JSON.stringify(saved));
  const store = createStore(disk, 1000); t.after(() => store.dispose());
  const editedAt = Date.now();
  store.update(s => { s.pet.name = '糯米'; s.pet.care.wash = 1; }); store.flush();
  const restored = parseBackup(disk.getItem(STORAGE_KEY));
  assert.equal(restored.updatedAt, later);
  assert.equal(restored.journal.entries.find(e => e.id === 'care:feed').at, later);
  const washAt = restored.journal.entries.find(e => e.id === 'care:wash').at;
  assert.ok(washAt >= editedAt && washAt <= Date.now() && washAt < later);
  assert.equal(restored.pet.name, '糯米');
});
