import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { validateTheme, resolveTheme, createThemeController, THEME_COLORS, THEME_LABELS } from '../assets/arcade/theme.js';
import { createSave, validateSave, parseBackup } from '../assets/arcade/save-data.js';
import { createStore, STORAGE_KEY } from '../assets/arcade/store.js';
import { createMaze, seededRandom } from '../assets/arcade/maze.js';
import { createBreakout } from '../assets/arcade/breakout.js';
import { createMining } from '../assets/arcade/mining.js';
import { createLinkup } from '../assets/arcade/linkup.js';
import { createCoop } from '../assets/arcade/coop.js';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
function memoryStorage(value = null) {
  let writes = 0;
  return { getItem: () => value, setItem(key, text) { assert.equal(key, STORAGE_KEY); value = text; writes++; }, get value() { return value; }, get writes() { return writes; } };
}
function fakeMedia(dark = false, legacy = false) {
  const listeners = new Set();
  const media = { matches: dark, change(value) { media.matches = value; for (const fn of listeners) fn({ matches: value }); }, get listeners() { return listeners.size; } };
  const add = (_, fn) => listeners.add(fn), remove = (_, fn) => listeners.delete(fn);
  if (legacy) { media.addListener = (fn) => add('change', fn); media.removeListener = (fn) => remove('change', fn); }
  else { media.addEventListener = add; media.removeEventListener = remove; }
  return media;
}
function setup(t, { storage = memoryStorage(), media = fakeMedia() } = {}) {
  const store = createStore(storage, 1000), renders = [];
  const controller = createThemeController(store, media, (value) => renders.push(value));
  t.after(() => { controller.dispose(); store.dispose(); });
  return { store, storage, media, controller, renders };
}
function withoutTheme(save) {
  const copy = structuredClone(save); delete copy.settings.theme; delete copy.updatedAt; return copy;
}
function withProgress() {
  const save = createSave(1000), maze = createMaze(11, seededRandom(7));
  save.pet.name = '糯米'; save.pet.coins = 15; save.pet.growth.xp = 40;
  save.settings.activeGame = 'coop';
  save.games.maze = { size: 11, cells: maze.cells, player: 12, mode: 'walk', phase: 'ready', steps: 0, elapsedMs: 15000, trail: [], visited: [], roundId: 'maze-theme' };
  save.games.breakout = createBreakout('breakout-theme'); save.games.mining = createMining('mining-theme');
  save.games.linkup = createLinkup('sprout', 'linkup-theme', seededRandom(42)); save.games.coop = createCoop('workshop', 'coop-theme');
  return validateSave(save);
}

test('new saves and omitted legacy preferences default to day, keeping schema/key', () => {
  const save = createSave(1000); assert.equal(save.settings.theme, 'day'); assert.equal(save.version, 1);
  delete save.settings.theme;
  assert.equal(validateSave(save).settings.theme, 'day');
  assert.equal(STORAGE_KEY, 'march-rabbit:save:v1'); assert.equal(validateTheme(undefined), 'day');
});
for (const preference of ['day', 'night', 'system']) {
  test(`${preference} preference round-trips through backup with all other progress unchanged`, () => {
    const save = withProgress(); save.settings.theme = preference;
    assert.deepEqual(parseBackup(JSON.stringify(save)), save);
    assert.ok(THEME_LABELS[preference]);
  });
}
for (const invalid of [null, true, 0, '', 'dark', 'auto', '__proto__', 'constructor', {}, ['night']]) {
  test(`rejects invalid theme preference ${JSON.stringify(invalid)} instead of merging it`, () => {
    const save = createSave(1000); save.settings.theme = invalid;
    assert.throws(() => validateSave(save), /显示主题/); assert.throws(() => resolveTheme(invalid), /显示主题/);
  });
}
test('resolving day/night ignores system; system follows dark or safe day fallback', () => {
  for (const dark of [false, true]) { assert.equal(resolveTheme('day', dark), 'day'); assert.equal(resolveTheme('night', dark), 'night'); }
  assert.equal(resolveTheme('system', true), 'night'); assert.equal(resolveTheme('system', false), 'day');
  assert.equal(resolveTheme('system'), 'day'); assert.equal(resolveTheme(undefined, true), 'day');
});
test('legacy migration adds only the day field without rewriting gameplay, dates, pet or journal', () => {
  const legacy = withProgress(); delete legacy.settings.theme;
  const migrated = validateSave(legacy);
  assert.deepEqual(withoutTheme(migrated), withoutTheme(legacy));
});
test('initial theme render and unrelated store updates are read-only and deduplicated', (t) => {
  const { store, storage, renders } = setup(t); const initial = store.get();
  assert.deepEqual(renders, [{ preference: 'day', theme: 'day', colorScheme: 'light', color: THEME_COLORS.day }]);
  assert.equal(storage.writes, 1); assert.deepEqual(store.get(), initial);
  store.update((s) => { s.settings.companion.chatter = false; }); store.flush(); assert.equal(renders.length, 1);
});
test('selecting a theme saves once and does not award coins/xp, append journal entries or change gameplay', (t) => {
  const progress = withProgress();
  const { store, storage, controller, renders } = setup(t, { storage: memoryStorage(JSON.stringify(progress)) });
  const before = store.get(); controller.setPreference('night'); store.flush();
  assert.deepEqual(withoutTheme(store.get()), withoutTheme(before));
  assert.equal(renders.at(-1).colorScheme, 'dark'); assert.equal(JSON.parse(storage.value).settings.theme, 'night');
  assert.equal(storage.writes, 1); controller.setPreference('night'); assert.equal(store.status().dirty, false); assert.equal(storage.writes, 1);
});
test('automatic system changes update screen but never write preference, timestamps or progress', (t) => {
  const { store, storage, media, controller, renders } = setup(t);
  controller.setPreference('system'); store.flush(); const before = store.get(), writes = storage.writes;
  media.change(true); assert.equal(renders.at(-1).theme, 'night'); assert.equal(renders.at(-1).preference, 'system');
  media.change(false); assert.equal(renders.at(-1).theme, 'day');
  assert.deepEqual(store.get(), before); assert.equal(storage.writes, writes); assert.equal(store.status().dirty, false);
});
test('manual preference stays pinned across media changes without duplicate render or disk writes', (t) => {
  const { media, controller, renders, store, storage } = setup(t);
  controller.setPreference('night'); store.flush(); const count = renders.length, writes = storage.writes;
  media.change(true); media.change(false); assert.equal(renders.length, count); assert.equal(storage.writes, writes);
});
test('backup restore and external tab snapshots immediately synchronize the selected mode and resolved palette', (t) => {
  const { store, media, renders } = setup(t); const backup = createSave(2000); backup.settings.theme = 'night';
  store.replace(backup); assert.equal(renders.at(-1).theme, 'night');
  const external = store.get(); external.updatedAt++; external.settings.theme = 'system'; media.change(true);
  store.receiveExternal(JSON.stringify(external)); assert.equal(renders.at(-1).preference, 'system'); assert.equal(renders.at(-1).theme, 'night');
  const legacy = store.get(); delete legacy.settings.theme; store.replace(legacy); assert.equal(renders.at(-1).theme, 'day');
});
test('invalid theme or failed import preserves the current preference and rendered palette atomically', (t) => {
  const { store, controller, renders, storage } = setup(t); controller.setPreference('night'); store.flush();
  const before = store.get(), count = renders.length;
  const bad = createSave(2000); bad.settings.theme = 'arbitrary'; assert.throws(() => store.replace(bad));
  storage.setItem = () => { throw new Error('quota'); }; assert.throws(() => store.replace(createSave(2000)), /导入未生效/);
  assert.throws(() => controller.setPreference('__proto__'), /显示主题/);
  assert.deepEqual(store.get(), before); assert.equal(renders.length, count);
});
test('private storage keeps theme usable in memory and exportable, without hiding failure state', (t) => {
  const { controller, renders, store } = setup(t, { storage: null }); controller.setPreference('night');
  assert.equal(renders.at(-1).theme, 'night'); assert.equal(JSON.parse(store.exportText()).settings.theme, 'night');
  assert.equal(store.status().storageState, 'unavailable');
});
test('damaged original storage is not overwritten when choosing a theme', (t) => {
  const storage = memoryStorage('{broken'); const { controller, store } = setup(t, { storage });
  controller.setPreference('night'); store.flush(); assert.equal(storage.value, '{broken'); assert.equal(storage.writes, 0);
  assert.equal(store.status().storageState, 'corrupt');
});
test('legacy MediaQueryList listener works and controller cleanup detaches all observers', (t) => {
  const media = fakeMedia(false, true); const { controller, renders, store } = setup(t, { media });
  controller.setPreference('system'); media.change(true); assert.equal(renders.at(-1).theme, 'night');
  assert.equal(media.listeners, 1); controller.dispose(); controller.dispose(); assert.equal(media.listeners, 0);
  const count = renders.length; media.change(false); store.update((s) => { s.settings.theme = 'day'; });
  controller.setPreference('night'); assert.equal(renders.length, count); assert.equal(store.get().settings.theme, 'day');
});
test('missing system API safely resolves system as day and explicit night remains available', (t) => {
  const { controller, renders } = setup(t, { media: null }); controller.setPreference('system'); assert.equal(renders.at(-1).theme, 'day');
  controller.setPreference('night'); assert.equal(renders.at(-1).theme, 'night');
});

function boot(text, dark = false, blocked = false, missingMedia = false) {
  const root = { dataset: {}, style: {} }, meta = {}; let writes = 0;
  const window = { localStorage: { getItem() { if (blocked) throw new Error('private'); return text; }, setItem() { writes++; } } };
  if (!missingMedia) window.matchMedia = () => ({ matches: dark });
  runInNewContext(read('assets/arcade/theme-boot.js'), { window, document: { documentElement: root, querySelector: () => ({ setAttribute: (key, value) => { meta[key] = value; } }) } });
  return { root, meta, writes };
}
test('pre-paint hint matches canonical theme resolution and browser chrome without writing a save', () => {
  for (const preference of ['day', 'night', 'system']) for (const dark of [false, true]) {
    const save = createSave(1000); save.settings.theme = preference; const result = boot(JSON.stringify(save), dark);
    const theme = resolveTheme(preference, dark); assert.equal(result.root.dataset.theme, theme);
    assert.equal(result.root.style.colorScheme, theme === 'night' ? 'dark' : 'light');
    assert.equal(result.meta.content, THEME_COLORS[theme]); assert.equal(result.writes, 0);
  }
});
test('pre-paint falls back safely for damaged, oversized, invalid, missing and private storage', () => {
  const save = createSave(1000); delete save.settings.theme;
  for (const text of [null, '{broken', JSON.stringify(save), ' '.repeat(2 * 1024 * 1024 + 1), JSON.stringify({ schema: 'another', version: 1, settings: { theme: 'night' } }), JSON.stringify({ schema: 'march-rabbit-save', version: 2, settings: { theme: 'night' } }), JSON.stringify({ schema: 'march-rabbit-save', version: 1, settings: { theme: '__proto__' } })]) {
    const result = boot(text, true); assert.equal(result.root.dataset.theme, 'day'); assert.equal(result.writes, 0);
  }
  assert.equal(boot('valid', true, true).root.dataset.theme, 'day');
  save.settings.theme = 'system'; assert.equal(boot(JSON.stringify(save), true, false, true).root.dataset.theme, 'day');
});
test('header offers labeled keyboard-native three-way selection, live status, local boot and last-loaded stylesheet', () => {
  const html = read('index.html'); assert.match(html, /<label[^>]*for="theme-preference"/); assert.match(html, /显示主题<\/span>/);
  for (const value of ['day', 'night', 'system']) assert.match(html, new RegExp(`<option value="${value}">`));
  assert.match(html, /id="theme-status"[^>]*role="status"/);
  assert.ok(html.lastIndexOf('rel="stylesheet"') < html.indexOf('theme-boot.js'));
  assert.ok(html.indexOf('journal.css') < html.indexOf('theme.css')); assert.ok(html.indexOf('theme-boot.js') < html.indexOf('app.js'));
  const css = read('assets/arcade/theme.css'); assert.match(css, /#theme-preference[^}]*min-height:44px/); assert.match(css, /color-scheme:dark/);
  assert.doesNotMatch(css, /invert\(/);
  assert.doesNotMatch(css, /\.site-header nav a\s*\{[^}]*display:/, 'Responsive theme layout must not override hidden mobile navigation links'); assert.doesNotMatch(read('assets/arcade/theme-ui.js'), /localStorage|setInterval/);
  assert.match(read('assets/arcade/pet-ui.js'), /显示主题：.*THEME_LABELS/);
  const map = JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]);
  for (const file of ['store', 'save-data']) assert.equal(map.imports[`/assets/arcade/${file}.js`], `/assets/arcade/${file}.js?brawl-v1`);
});

function contrast(a, b) {
  const luminance = (hex) => [...hex.slice(1).matchAll(/../g)].map(([v]) => parseInt(v, 16) / 255).map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
  const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}
test('night text, muted explanations, colored tags, primary actions and focus meet contrast targets', () => {
  const css = read('assets/arcade/theme.css'), vars = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[\da-f]{6})\b/g)].map((m) => [m[1], m[2]]));
  for (const bg of ['paper', 'white', 'night-raised', 'night-lilac', 'night-sand', 'green', 'lavender']) {
    for (const fg of ['ink', 'muted']) assert.ok(contrast(vars[fg], vars[bg]) >= 4.5, `${fg}/${bg}`);
  }
  for (const [fg, bg] of [['night-accent', 'green'], ['night-plum', 'night-lilac'], ['night-warm', 'night-sand'], ['night-action-ink', 'night-action']]) assert.ok(contrast(vars[fg], vars[bg]) >= 4.5, `${fg}/${bg}`);
  assert.ok(contrast('#ffd699', vars['night-raised']) >= 3);
});
