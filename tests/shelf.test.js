import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GAME_IDS, GAME_CATALOG } from '../assets/arcade/arcade-catalog.js';
import { createSave } from '../assets/arcade/save-data.js';
import { createBreakout, launchBreakout, pauseBreakout } from '../assets/arcade/breakout.js';
import { SHELF_CATEGORIES, RECENT_GAMES_KEY, RECENT_GAMES_LIMIT, SHELF_QUERY_LIMIT, normalizeShelfQuery, shelfCategory, shelfGames, pickShelfGame, readRecentGames, rememberRecentGame } from '../assets/arcade/shelf.js';
import { mountArcadeShelf } from '../assets/arcade/shelf-ui.js';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
function fixture({ raw = null, unavailable = false, writeError = false, readError = false, removeError = false, missing = null } = {}) {
  class Events {
    listeners = [];
    addEventListener(type, fn) { this.listeners.push({ type, fn }); }
    removeEventListener(type, fn) { this.listeners = this.listeners.filter(item => item.type !== type || item.fn !== fn); }
    dispatchEvent(event) { for (const { fn } of this.listeners.filter(item => item.type === event.type)) fn(event); return !event.defaultPrevented; }
    fire(type, data = {}) { const event = { type, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...data }; this.dispatchEvent(event); return event; }
  }
  const doc = new Events(), nodes = new Map(), storageValues = new Map(raw === null ? [] : [[RECENT_GAMES_KEY, raw]]), writes = [], removed = [], opened = [];
  class Node extends Events {
    constructor(id = '') { super(); this.id = id; this.hidden = false; this.disabled = false; this.value = ''; this.textContent = ''; this.attrs = {}; this.dataset = {}; this.children = []; this.ownerDocument = doc; if (id) nodes.set(id, this); }
    setAttribute(key, value) { this.attrs[key] = String(value); }
    getAttribute(key) { return this.attrs[key] ?? null; }
    removeAttribute(key) { delete this.attrs[key]; }
    querySelector(selector) { return this.children.find(node => node.marker === selector) ?? null; }
    querySelectorAll(selector) { return this.children.filter(node => selector === '[data-shelf-category]' ? !!node.dataset.shelfCategory : selector === '[data-recent-slot]' && Object.hasOwn(node.dataset, 'recentSlot')); }
    focus() { doc.activeElement = this; }
  }
  const root = new Node('lobby-browser'); root.hidden = true;
  for (const id of ['lobby-search', 'lobby-search-form', 'lobby-filter-reset', 'lobby-filter-count', 'lobby-search-empty', 'lobby-random', 'lobby-random-label', 'lobby-recent-list', 'lobby-recent-hint', 'lobby-recent-clear']) new Node(id);
  nodes.get('lobby-random-label').textContent = '帮我随机挑一台';
  const buttons = SHELF_CATEGORIES.map(category => { const node = new Node(); node.dataset.shelfCategory = category.id; root.children.push(node); return node; });
  const recentButtons = Array.from({ length: 3 }, (_, index) => {
    const button = new Node(); button.hidden = true; button.dataset.recentSlot = String(index);
    for (const marker of ['[data-recent-name]', '[data-recent-action]']) { const child = new Node(); child.marker = marker; button.children.push(child); }
    root.children.push(button); return button;
  });
  const cards = GAME_IDS.map(game => { const node = new Node('card-' + game); node.dataset.lobbyGame = game; return node; });
  doc.getElementById = id => id === missing ? null : nodes.get(id) ?? null;
  doc.querySelector = selector => cards.find(card => selector === `[data-lobby-game="${card.dataset.lobbyGame}"]`) ?? null;
  const win = { CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } } };
  const storage = {
    getItem(key) { if (readError) throw Error('read denied'); return storageValues.get(key) ?? null; },
    setItem(key, value) { if (writeError) throw Error('full'); writes.push({ key, value }); storageValues.set(key, value); },
    removeItem(key) { if (removeError) throw Error('remove denied'); removed.push(key); storageValues.delete(key); },
  };
  const save = createSave(0), before = structuredClone(save);
  const ui = mountArcadeShelf(root, { hostWindow: win, getSave: () => structuredClone(save), openGame: game => opened.push(game), getStorage() { if (unavailable) throw Error('storage denied'); return storage; } });
  return { ui, root, doc, win, cards, buttons, recentButtons, nodes, save, before, writes, removed, storageValues, opened,
    category(id) { buttons.find(button => button.dataset.shelfCategory === id).fire('click'); },
    search(query, args = {}) { nodes.get('lobby-search').value = query; nodes.get('lobby-search').fire('input', args); },
    open(game) { doc.fire('arcade:game-open', { detail: { game } }); },
    node: id => nodes.get(id),
  };
}

test('five immutable categories cover ten games and preserve cabinet-number order', () => {
  assert.deepEqual(SHELF_CATEGORIES.map(item => item.id), ['all', 'puzzle', 'action', 'coop', 'rhythm']);
  assert.ok(Object.isFrozen(SHELF_CATEGORIES));
  for (const category of SHELF_CATEGORIES) {
    assert.ok(Object.isFrozen(category)); assert.ok(Object.isFrozen(category.games));
    assert.ok(category.games.every(game => GAME_IDS.includes(game)));
    assert.deepEqual(shelfGames(category.id), GAME_IDS.filter(game => category.games.includes(game)));
  }
  assert.deepEqual(shelfGames(), GAME_IDS); assert.equal(new Set(SHELF_CATEGORIES.slice(1).flatMap(item => item.games)).size, 10);
  assert.equal(shelfCategory('constructor').id, 'all');
});
for (const [query, expected] of [
  ['扫雷', ['minesweeper']], ['连连看', ['linkup']], ['华容道', ['huarong']], ['空格', ['rhythm']],
  ['双人', ['coop']], ['黄金矿工', ['mining']], ['冰火人', ['coop']], ['音游', ['rhythm']],
  ['BREAKOUT', ['breakout']], ['ＢＲＥＡＫＯＵＴ', ['breakout']], [' 胡萝卜   推理 ', ['minesweeper']],
  ['Rabbit', []], ['.*', []], ['<script>alert(1)</script>', []],
]) test(`literal name/alias search ${query} finds only real matching games`, () => assert.deepEqual(shelfGames('all', query), expected));
test('category and search intersect; empty input means all in category, never fuzzy random guesses', () => {
  assert.deepEqual(shelfGames('puzzle', '双人'), []); assert.deepEqual(shelfGames('rhythm', '扫雷'), []);
  assert.deepEqual(shelfGames('action', '泡泡'), ['bubble']); assert.deepEqual(shelfGames('puzzle', '泡泡'), ['bubble']);
  assert.deepEqual(shelfGames('coop', '  '), ['coop']);
});
test('search normalization bounds input, folds fullwidth case and safely handles nonstrings', () => {
  assert.equal(normalizeShelfQuery('  ＲＨＹＴＨＭ\t  心跳  '), 'rhythm 心跳');
  assert.equal(normalizeShelfQuery('x'.repeat(10000)).length, SHELF_QUERY_LIMIT);
  for (const value of [null, undefined, 42, {}, []]) assert.equal(normalizeShelfQuery(value), '');
});
test('filtered random honors both ends, one-game results and empty results without calling RNG', () => {
  const games = shelfGames('action'); assert.equal(pickShelfGame(games, () => 0), games[0]);
  assert.equal(pickShelfGame(games, () => .999999), games.at(-1)); assert.equal(pickShelfGame(['coop'], () => .5), 'coop');
  assert.equal(pickShelfGame([], () => { throw Error('must not call'); }), null);
  for (const value of [-1, 1, NaN, Infinity, '0']) assert.throws(() => pickShelfGame(games, () => value));
  for (const value of [null, ['constructor'], ['maze', 'maze']]) assert.throws(() => pickShelfGame(value));
});
test('recent history is at most three distinct whitelisted IDs, newest explicit entry first', () => {
  let games = []; for (const game of ['maze', 'huarong', 'breakout', 'coop', 'huarong']) games = rememberRecentGame(games, game);
  assert.deepEqual(games, ['huarong', 'coop', 'breakout']); assert.equal(games.length, RECENT_GAMES_LIMIT);
  const before = [...games]; assert.deepEqual(rememberRecentGame(games, '__proto__'), games); assert.deepEqual(games, before);
  assert.deepEqual(rememberRecentGame(['constructor', 'maze', 'maze'], 'coop'), ['coop', 'maze']);
});
test('recent storage rejects corrupt, oversized, unknown, duplicate and wrong-version payloads', () => {
  for (const raw of [null, 'broken', '[]', '{}', 'null', 'x'.repeat(600), ...[
    { version: 2, games: ['maze'] }, { version: 1, games: ['__proto__'] }, { version: 1, games: ['maze', 'maze'] },
    { version: 1, games: ['maze', 'huarong', 'breakout', 'coop'] }, { version: 1, games: {} }, { version: 1, games: [0] },
  ].map(JSON.stringify)]) assert.deepEqual(readRecentGames(raw), []);
  assert.deepEqual(readRecentGames(JSON.stringify({ version: 1, games: ['coop', 'maze'], nickname: 'not retained', date: 123 })), ['coop', 'maze']);
});
test('first mount neither records defaults nor writes a save and keeps original card identities', () => {
  const f = fixture(); assert.equal(f.root.hidden, false); assert.deepEqual(f.ui.games, GAME_IDS); assert.deepEqual(f.ui.recent, []);
  assert.equal(f.writes.length, 0); assert.equal(f.node('lobby-recent-list').hidden, true); assert.deepEqual(f.save, f.before);
  const cards = [...f.cards]; f.search('扫雷'); assert.deepEqual(f.cards, cards); assert.equal(f.cards.filter(card => !card.hidden).length, 1);
  assert.equal(f.opened.length, 0); assert.deepEqual(f.save, f.before); f.ui.dispose();
});
for (const category of SHELF_CATEGORIES) test(`${category.id}: accessible category state and visible count stay synchronized`, () => {
  const f = fixture(); f.category(category.id); assert.deepEqual(f.ui.games, shelfGames(category.id));
  for (const card of f.cards) assert.equal(card.hidden, !f.ui.games.includes(card.dataset.lobbyGame));
  assert.equal(f.buttons.filter(button => button.getAttribute('aria-pressed') === 'true').length, 1);
  assert.equal(f.buttons.find(button => button.dataset.shelfCategory === category.id).getAttribute('aria-pressed'), 'true');
  assert.match(f.node('lobby-filter-count').textContent, new RegExp(`${f.ui.games.length} / 10`));
  assert.equal(f.node('lobby-random').disabled, false); assert.equal(f.opened.length, 0); f.ui.dispose();
});
test('zero matches disable random and show recovery; reset clears both filters without opening anything', () => {
  const f = fixture(); f.category('puzzle'); f.search('双人'); assert.deepEqual(f.ui.games, []);
  assert.equal(f.ui.pick(() => { throw Error('no selection'); }), null); assert.equal(f.node('lobby-random').disabled, true);
  assert.equal(f.node('lobby-search-empty').hidden, false); assert.equal(f.node('lobby-filter-reset').disabled, false);
  f.node('lobby-filter-reset').fire('click'); assert.deepEqual(f.ui.games, GAME_IDS); assert.equal(f.node('lobby-search').value, '');
  assert.equal(f.node('lobby-random').disabled, false); assert.equal(f.node('lobby-search-empty').hidden, true);
  assert.equal(f.doc.activeElement, f.node('lobby-search')); assert.equal(f.opened.length, 0); f.ui.dispose();
});
test('native search clear and Enter do not navigate, play, reset or submit to any backend', () => {
  const f = fixture(); f.search('扫雷'); f.search(''); assert.deepEqual(f.ui.games, GAME_IDS);
  assert.equal(f.node('lobby-search-form').fire('submit').defaultPrevented, true);
  assert.equal(f.node('lobby-filter-reset').disabled, true); assert.deepEqual(f.save, f.before); assert.equal(f.writes.length, 0); f.ui.dispose();
});
test('Chinese composition commits once; filtering keeps focus and never captures global keyboard input', () => {
  const f = fixture(), input = f.node('lobby-search'); input.focus(); input.fire('compositionstart'); f.search('扫', { isComposing: true });
  assert.deepEqual(f.ui.games, GAME_IDS); f.search('扫雷'); assert.deepEqual(f.ui.games, GAME_IDS); input.fire('compositionend');
  assert.deepEqual(f.ui.games, ['minesweeper']); assert.equal(f.doc.activeElement, input); assert.equal(f.doc.listeners.some(item => item.type === 'keydown'), false); f.ui.dispose();
});
test('recent records explicit opens only, remains independent of filters and does not store search text or dates', () => {
  const f = fixture(); f.search('扫雷'); f.doc.fire('arcade:game-change', { detail: { game: 'minesweeper', view: 'game' } });
  assert.deepEqual(f.ui.recent, []); for (const game of ['maze', 'coop', 'rhythm', 'maze']) f.open(game);
  assert.deepEqual(f.ui.recent, ['maze', 'rhythm', 'coop']); assert.deepEqual(f.ui.games, ['minesweeper']);
  for (const { key, value } of f.writes) { assert.equal(key, RECENT_GAMES_KEY); const raw = JSON.parse(value); assert.deepEqual(Object.keys(raw), ['version', 'games']); assert.ok(raw.games.length <= 3); assert.doesNotMatch(value, /扫雷|date|nickname|updatedAt/); }
  assert.deepEqual(f.save, f.before); f.ui.dispose();
});
test('recent shortcut uses existing open action, including games outside current category, never resetting filters', () => {
  const f = fixture(); f.category('puzzle'); f.open('coop'); f.recentButtons[0].fire('click'); assert.deepEqual(f.opened, ['coop']);
  assert.deepEqual(f.ui.games, shelfGames('puzzle')); assert.equal(f.recentButtons[0].querySelector('[data-recent-name]').textContent, GAME_CATALOG.coop.name);
  f.recentButtons[1].fire('click'); f.recentButtons[0].dataset.recentGame = '__proto__'; f.recentButtons[0].fire('click');
  assert.deepEqual(f.opened, ['coop']); f.ui.dispose();
});
test('recent progress action reuses validated game cards and updates without rebuilding its focused button', () => {
  const f = fixture(); f.open('breakout'); const button = f.recentButtons[0]; button.focus();
  assert.equal(button.querySelector('[data-recent-action]').textContent, '进入 ↗');
  f.save.games.breakout = pauseBreakout(launchBreakout(createBreakout())); f.ui.refresh(f.save);
  assert.equal(button.querySelector('[data-recent-action]').textContent, '继续 ↗'); assert.match(button.getAttribute('aria-label'), /接着上次玩/);
  assert.equal(f.doc.activeElement, button); assert.equal(f.recentButtons[0], button); f.ui.dispose();
});
test('refresh restores only same-tab recent IDs; filters and search never persist', () => {
  const raw = JSON.stringify({ version: 1, games: ['rhythm', 'coop'], query: 'private input', category: 'rhythm' });
  const f = fixture({ raw }); assert.deepEqual(f.ui.recent, ['rhythm', 'coop']); assert.deepEqual(f.ui.games, GAME_IDS);
  assert.equal(f.node('lobby-search').value, ''); assert.equal(f.writes.length, 0);
  f.doc.fire('arcade:game-change', { detail: { game: 'maze', view: 'lobby' } }); f.ui.refresh(createSave(10));
  assert.deepEqual(f.ui.recent, ['rhythm', 'coop']); assert.equal(f.writes.length, 0); f.ui.dispose();
});
for (const options of [{ unavailable: true }, { readError: true }, { writeError: true }, { raw: 'broken' }]) test(`storage failure ${JSON.stringify(options)} still allows browsing and in-memory recents`, () => {
  const f = fixture(options); f.search('空格'); assert.deepEqual(f.ui.games, ['rhythm']); f.open('coop');
  assert.deepEqual(f.ui.recent, ['coop']); f.recentButtons[0].fire('click'); assert.deepEqual(f.opened, ['coop']);
  if (!options.raw) assert.match(f.node('lobby-recent-hint').textContent, /可能不保留/); f.ui.dispose();
});
test('clear recent deletes only its isolated key, leaves games/filters untouched and is safe on denied removal', () => {
  for (const removeError of [false, true]) {
    const f = fixture({ raw: JSON.stringify({ version: 1, games: ['maze'] }), removeError }); f.search('扫雷'); f.node('lobby-recent-clear').fire('click');
    assert.deepEqual(f.ui.recent, []); assert.deepEqual(f.ui.games, ['minesweeper']); assert.equal(f.node('lobby-recent-list').hidden, true);
    if (!removeError) assert.deepEqual(f.removed, [RECENT_GAMES_KEY]); assert.deepEqual(f.save, f.before); assert.equal(f.doc.activeElement, f.node('lobby-search')); f.ui.dispose();
  }
});
test('unknown open events or tampered category values are ignored; exported arrays cannot mutate UI state', () => {
  const f = fixture(); for (const game of ['__proto__', null, {}, 0]) f.open(game); assert.deepEqual(f.ui.recent, []);
  f.buttons[0].dataset.shelfCategory = 'invalid'; f.buttons[0].fire('click'); assert.deepEqual(f.ui.games, GAME_IDS);
  f.open('maze'); f.ui.games.splice(0); f.ui.recent.splice(0); assert.deepEqual(f.ui.games, GAME_IDS); assert.deepEqual(f.ui.recent, ['maze']); f.ui.dispose();
});
test('disposal cleans every listener, restores all original cards and random control, and prevents late updates', () => {
  const f = fixture(); f.search('扫雷'); f.open('coop'); f.ui.dispose(); f.ui.dispose();
  assert.ok(f.cards.every(card => !card.hidden)); assert.equal(f.root.hidden, true); assert.equal(f.doc.listeners.length, 0);
  for (const node of [...f.nodes.values(), ...f.buttons, ...f.recentButtons]) assert.equal(node.listeners.length, 0);
  assert.equal(f.node('lobby-random').disabled, false); assert.equal(f.node('lobby-random-label').textContent, '帮我随机挑一台');
  f.open('rhythm'); f.ui.refresh(); assert.deepEqual(f.ui.recent, ['coop']); assert.equal(f.ui.pick(() => 0), null);
});
test('missing markup and nonbrowser mounts fall back to original cards without partial mutation', () => {
  assert.equal(mountArcadeShelf(null), null);
  for (const missing of ['lobby-search', 'lobby-random-label', 'lobby-recent-hint']) { const f = fixture({ missing }); assert.equal(f.ui, null); assert.equal(f.root.hidden, true); assert.ok(f.cards.every(card => !card.hidden)); assert.equal(f.writes.length, 0); }
});
test('integration is progressive, accessible, versioned and keeps save/audio/scene cache identities', () => {
  const html = read('index.html'), ui = read('assets/arcade/shelf-ui.js'), model = read('assets/arcade/shelf.js'), css = read('assets/arcade/shelf.css'), app = read('assets/arcade/app.js'), lobby = read('assets/arcade/lobby-ui.js');
  assert.match(html, /id="lobby-browser"[^>]+hidden/); assert.match(html, /id="lobby-search"[^>]+type="search"[^>]+maxlength="60"/);
  assert.match(html, /role="search" aria-label="搜索街机"/); assert.match(html, /aria-label="街机分类"/);
  assert.match(html, /id="lobby-filter-count"[^>]+aria-live="polite"/); assert.equal((html.match(/data-lobby-game=/g) ?? []).length, 10);
  assert.match(html, /shelf.css\?shelf-v1/); assert.match(html, /app.js\?sharing-community-v1/); assert.match(app, /lobby-ui.js\?shelf-v1/); assert.match(lobby, /shelf-ui.js\?shelf-v1/);
  assert.match(lobby, /shelf \? shelf.pick\(\) : randomGame\(\)/); assert.match(lobby, /if \(!game\)/);
  assert.doesNotMatch(ui + model, /innerHTML|fetch\(|localStorage|setInterval|setTimeout|requestAnimationFrame|\.play\(|\.pause\(|addEventListener\('keydown'/);
  assert.match(css, /min-height:44px/); assert.match(css, /minmax\(0,1fr\)/); assert.match(css, /var\(--pixel\)/); assert.doesNotMatch(css, /animation:|cursor:none|min-width:[3-9]\d\dpx/);
  const imports = JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]).imports;
  for (const name of ['store', 'save-data', 'arcade-catalog', 'journal']) assert.equal(imports[`/assets/arcade/${name}.js`], `/assets/arcade/${name}.js?minesweeper-v1`);
  assert.equal(imports['/assets/arcade/games.js'], '/assets/arcade/games.js?shelf-v1'); assert.equal(imports['/assets/arcade/music.js'], '/assets/arcade/music.js?soundcloud-v1');
  assert.match(html, /town.js\?town-sharing-v1/); assert.match(app, /pet-ui.js\?sharing-community-v1/);
});

/** Exercise the existing controller itself with a minimal DOM, not a replacement controller. */
function gameControllerFixture() {
  const nodes = new Map(), listeners = new Map(), emitted = [];
  const node = (id, text = '') => {
    const handlers = new Map(), classes = new Set();
    const result = { id, textContent: text, hidden: false, visible: true, attrs: {},
      classList: { toggle(name, value) { if (value === undefined ? !classes.has(name) : value) classes.add(name); else classes.delete(name); }, remove: name => classes.delete(name), contains: name => classes.has(name) },
      setAttribute(name, value) { this.attrs[name] = value; },
      addEventListener(type, handler) { handlers.set(type, handler); },
      scrollIntoView() { this.scrolled = true; }, focus() { doc.activeElement = this; },
      getClientRects() { return this.visible ? [{}] : []; },
      querySelector() { return this.heading ?? node(id + '-heading'); },
    };
    nodes.set(id, result); return result;
  };
  const hero = node('hero'), howTo = node('how'), scribble = node('scribble');
  const items = Array.from({ length: 3 }, (_, index) => ({ querySelector: selector => node('help-' + selector + index) }));
  for (const game of GAME_IDS) { node('choose-' + game, GAME_CATALOG[game].name); const panel = node(game + '-game'); panel.heading = node(game + '-title'); node('lobby-open-' + game); }
  for (const id of ['arcade-player', 'arcade-lobby', 'how-title', 'player-title', 'player-focus', 'arcade-back', 'lobby-search', 'lobby-random']) node(id);
  const doc = {
    activeElement: null, getElementById: id => nodes.get(id),
    querySelector: selector => selector === '.hero' ? hero : selector === '.how-to' ? howTo : scribble,
    querySelectorAll: selector => selector === '.how-item' ? items : [],
    addEventListener(type, handler) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(handler); },
    dispatchEvent(event) { emitted.push(event); for (const handler of listeners.get(event.type) ?? []) handler(event); },
  };
  let save = createSave(0), writes = 0, subscriber = null;
  const store = { get: () => structuredClone(save), update(mutator) { writes++; mutator(save); }, flush() {}, subscribe(fn) { subscriber = fn; } };
  const source = read('assets/arcade/games.js').replace("import { store } from './store.js';", '').replaceAll('export function', 'function');
  const CustomEvent = class { constructor(type, options) { this.type = type; this.detail = options?.detail; } };
  const controller = new Function('document', 'store', 'CustomEvent', source + '\nreturn {openGame,showLobby};')(doc, store, CustomEvent);
  return { controller, doc, nodes, emitted, get writes() { return writes; }, get save() { return structuredClone(save); },
    restore(game) { save.settings.activeGame = game; subscriber(structuredClone(save), { reason: 'restore' }); } };
}
test('the real game controller emits one explicit-open event per valid entry, never on default load or restore', () => {
  const f = gameControllerFixture(); assert.equal(f.emitted.length, 0); const before = f.save.games;
  f.controller.openGame('maze', false); assert.equal(f.emitted.filter(event => event.type === 'arcade:game-open').length, 1); assert.equal(f.writes, 0);
  f.controller.openGame('coop', false); assert.equal(f.writes, 1); assert.equal(f.save.settings.activeGame, 'coop');
  assert.deepEqual(f.emitted.filter(event => event.type === 'arcade:game-open').map(event => event.detail.game), ['maze', 'coop']);
  f.controller.openGame('__proto__'); f.controller.showLobby(false); f.restore('rhythm');
  assert.equal(f.emitted.filter(event => event.type === 'arcade:game-open').length, 2); assert.deepEqual(f.save.games, before);
});
test('returning from a filtered-out recent game focuses visible search while retaining its saved round', () => {
  const f = gameControllerFixture(); f.controller.openGame('coop'); const before = f.save.games;
  f.nodes.get('lobby-open-coop').visible = false; f.controller.showLobby();
  assert.equal(f.doc.activeElement, f.nodes.get('lobby-search')); assert.equal(f.nodes.get('arcade-player').hidden, true);
  assert.equal(f.nodes.get('arcade-lobby').hidden, false); assert.deepEqual(f.save.games, before);
  f.nodes.get('lobby-open-coop').visible = true; f.controller.showLobby(); assert.equal(f.doc.activeElement, f.nodes.get('lobby-open-coop'));
});
test('return focus falls back to visible random control and does not focus hidden controls or steal programmatic focus', () => {
  const f = gameControllerFixture(); f.controller.openGame('coop'); f.nodes.get('lobby-open-coop').visible = false; f.nodes.get('lobby-search').visible = false;
  f.controller.showLobby(); assert.equal(f.doc.activeElement, f.nodes.get('lobby-random'));
  f.nodes.get('lobby-random').visible = false; const before = f.doc.activeElement; f.controller.showLobby(); assert.equal(f.doc.activeElement, before);
  f.nodes.get('lobby-open-coop').visible = true; f.controller.showLobby(false); assert.equal(f.doc.activeElement, before);
});
test('empty recovery is directly below the counter before recents; pet avoids shelf inputs and selectors', () => {
  const html = read('index.html'), pet = read('assets/arcade/pet-companion.js');
  assert.ok(html.indexOf('id="lobby-filter-count"') < html.indexOf('id="lobby-search-empty"'));
  assert.ok(html.indexOf('id="lobby-search-empty"') < html.indexOf('class="arcade-recent"'));
  assert.match(pet, /querySelectorAll\('#arcade button, #arcade input, #arcade select,/);
  assert.match(read('assets/arcade/pet-ui.js'), /pet-companion.js\?sharing-community-v1/);
});
