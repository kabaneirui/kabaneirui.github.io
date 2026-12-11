import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SHARING_CATALOG } from '../assets/sharing/catalog.js';
import { SHARING_TYPES, SHARING_REVIEW_PENDING, SHARING_PAGE_SIZE, SHARING_QUERY_LIMIT, sharingLink, normalizeSharingQuery, validateSharingCatalog, sharingResults } from '../assets/sharing/sharing.js';
import { mountSharingCorner } from '../assets/sharing/ui.js';
import { readNavigation } from '../assets/navigation/site-navigation.js';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const item = (overrides = {}) => ({ id: 'test-novel', type: 'novel', title: '测试小说', creator: '测试作者', tags: ['奇幻'], summary: '很远的森林', review: '喜欢兔子的冒险', ...overrides });
const catalog = overrides => validateSharingCatalog([item(overrides)]);
const DEMO_CATALOG = [
  item({ id: 'novel-example', title: '小说分享示例', example: true, tags: ['书架模板'], spoiler: '剧透模板' }),
  item({ id: 'anime-example', title: '动画分享示例', type: 'anime', example: true, tags: ['放映室模板'] }),
];
function fixture({ entries = DEMO_CATALOG, modal = true, missing = null, throwsModal = false } = {}) {
  class Events {
    listeners = [];
    addEventListener(type, fn) { this.listeners.push({ type, fn }); }
    removeEventListener(type, fn) { this.listeners = this.listeners.filter(l => l.type !== type || l.fn !== fn); }
    dispatchEvent(event) { for (const { fn } of [...this.listeners].filter(l => l.type === event.type)) fn(event); return !event.defaultPrevented; }
    fire(type, args = {}) { const event = { type, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...args }; this.dispatchEvent(event); return event; }
  }
  const doc = new Events(), win = new Events(), nodes = new Map();
  class Node extends Events {
    constructor(id = '', tag = 'div') { super(); this.id = id; this.tag = tag; this.children = []; this.attrs = {}; this.dataset = {}; this.hidden = false; this.disabled = false; this.open = false; this.isConnected = true; this.value = ''; this.textContent = ''; this.ownerDocument = doc; if (id) nodes.set(id, this); }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { const disconnect = n => { n.isConnected = false; n.children.forEach(disconnect); }; this.children.forEach(disconnect); this.children = children; }
    contains(node) { return this === node || this.children.some(child => child.contains(node)); }
    closest(selector) { return selector === '[data-sharing-id]' && this.dataset.sharingId ? this : null; }
    querySelectorAll(selector) { return selector === '[data-sharing-type]' ? this.children.filter(n => n.dataset.sharingType) : []; }
    setAttribute(key, value) { this.attrs[key] = String(value); }
    getAttribute(key) { return this.attrs[key] ?? null; }
    removeAttribute(key) { delete this.attrs[key]; }
    focus() { doc.activeElement = this; }
    close() { this.open = false; this.fire('close'); }
  }
  const root = new Node('sharing-corner');
  const ids = ['sharing-search', 'sharing-search-form', 'sharing-reset', 'sharing-controls', 'sharing-list', 'sharing-empty', 'sharing-count', 'sharing-note', 'sharing-fallback', 'sharing-prev', 'sharing-next', 'sharing-page', 'sharing-pagination', 'sharing-dialog', 'sharing-close', 'sharing-detail-title', 'sharing-detail-meta', 'sharing-detail-summary', 'sharing-detail-review', 'sharing-spoiler', 'sharing-spoiler-text', 'sharing-source', 'arcade-player'];
  for (const id of ids) new Node(id);
  nodes.get('arcade-player').hidden = true;
  const dialog = nodes.get('sharing-dialog');
  if (modal) dialog.showModal = () => { if (throwsModal) throw Error('not supported'); dialog.open = true; };
  for (const type of ['all', ...Object.keys(SHARING_TYPES)]) { const button = new Node('', 'button'); button.dataset.sharingType = type; root.append(button); }
  nodes.get('sharing-controls').hidden = true;
  doc.getElementById = id => id === missing ? null : nodes.get(id) ?? null;
  doc.createElement = tag => new Node('', tag);
  win.CustomEvent = class { constructor(type, opts) { this.type = type; this.detail = opts?.detail; } };
  const ui = mountSharingCorner(root, { hostWindow: win, catalog: entries });
  const findButton = node => node.tag === 'button' ? node : node.children.map(findButton).find(Boolean);
  return { ui, root, doc, win, dialog, nodes, node: id => nodes.get(id),
    category(type) { root.children.find(n => n.dataset.sharingType === type).fire('click'); },
    search(value, args = {}) { nodes.get('sharing-search').value = value; nodes.get('sharing-search').fire('input', args); },
    open(index = 0) { const button = findButton(nodes.get('sharing-list').children[index]); nodes.get('sharing-list').fire('click', { target: button }); return button; },
  };
}
test('fourteen user-selected works replace templates, validate and stay immutable without invented reviews', () => {
  const data = validateSharingCatalog(SHARING_CATALOG);
  assert.equal(data.length, 14); assert.ok(data.every(entry => !entry.example && entry.link && entry.review === '' && entry.spoiler === ''));
  assert.deepEqual(data.map(entry => entry.type), [...Array(7).fill('novel'), ...Array(3).fill('anime'), ...Array(4).fill('game')]);
  assert.ok(Object.isFrozen(data)); assert.ok(data.every(e => Object.isFrozen(e) && Object.isFrozen(e.tags)));
  assert.ok(Object.isFrozen(SHARING_TYPES));
});
for (const [field, value] of [
  ['id', '__proto__'], ['id', 'UPPER'], ['id', 'a'.repeat(65)], ['id', { toString: () => 'okay' }],
  ['type', 'constructor'], ['type', 'video'], ['example', 'true'], ['title', ''], ['title', 'x'.repeat(101)],
  ['summary', 5], ['review', 5], ['tags', 'fantasy'], ['tags', Array(7).fill('a')], ['tags', ['']], ['tags', Array(1)],
  ['creator', 'x'.repeat(121)], ['spoiler', 'x'.repeat(3001)], ['link', 'javascript:alert(1)'], ['linkLabel', 'x'.repeat(61)],
]) test(`invalid editorial field ${field} is rejected (${String(value).slice(0, 24)})`, () => assert.throws(() => catalog({ [field]: value }), /分享配置/));
test('catalog rejects malformed or oversized lists and duplicate IDs; empty shelves are valid', () => {
  for (const value of [null, {}, '[]', Array(201).fill(item()), [item(), item()], [null], [[]], Array(1)]) assert.throws(() => validateSharingCatalog(value));
  assert.deepEqual(validateSharingCatalog([]), []);
  assert.equal(catalog({ creator: undefined, tags: undefined })[0].creator, '');
});
test('HTTPS sources accept platform links but never credentials, scripts, control characters or remote covers', () => {
  assert.equal(sharingLink('https://example.com/books/1?q=test#intro'), 'https://example.com/books/1?q=test#intro');
  for (const value of ['http://example.com', 'javascript:alert(1)', 'data:text/html,test', '//example.com', 'https://user:pass@example.com', 'https://a\\b', 'https://example.com/\nfoo', 'https://example.com/ foo', {}, 'x'.repeat(2001)]) assert.equal(sharingLink(value), null);
  const data = catalog({ link: 'https://example.com/book', cover: 'https://example.com/cover.jpg', unknown: 'discard' });
  assert.equal(data[0].linkLabel, '前往作品来源'); assert.equal(data[0].cover, undefined); assert.equal(data[0].unknown, undefined);
});
test('bounded search folds fullwidth text and matches literal words, never regular expressions', () => {
  assert.equal(normalizeSharingQuery('  ＡＢＣ\t  兔子 '), 'abc 兔子');
  assert.equal(normalizeSharingQuery('x'.repeat(10000)).length, SHARING_QUERY_LIMIT);
  for (const value of [undefined, null, 42, [], {}]) assert.equal(normalizeSharingQuery(value), '');
  const data = validateSharingCatalog([item({ title: 'ABC 小说' }), item({ id: 'other', type: 'anime', title: '其他动画' })]);
  for (const query of ['ＡＢＣ', '作者', '奇幻', '森林', '兔子 冒险']) assert.ok(sharingResults(data, { query }).total > 0);
  for (const query of ['.*', '[a-z]', '<script>', '不存在']) assert.equal(sharingResults(data, { query }).total, 0);
  assert.equal(sharingResults(data, { type: 'anime', query: 'ABC' }).total, 0);
});
test('hidden spoilers and external URLs never become searchable or accidental visible excerpts', () => {
  const data = catalog({ spoiler: '凶手是幽灵', link: 'https://example.com/spoiler-link' });
  assert.equal(sharingResults(data, { query: '幽灵' }).total, 0); assert.equal(sharingResults(data, { query: 'spoiler-link' }).total, 0);
  assert.equal(sharingResults(catalog({ review: 'x'.repeat(500) + '末尾关键字' }), { query: '末尾关键字' }).total, 1);
});
test('pagination is six entries, stable order, bounded on all invalid and oversize pages', () => {
  const data = validateSharingCatalog(Array.from({ length: 15 }, (_, i) => item({ id: `item-${i}` })));
  assert.equal(SHARING_PAGE_SIZE, 6); assert.equal(sharingResults(data).pages, 3);
  assert.deepEqual(sharingResults(data, { page: 2 }).entries.map(e => e.id), ['item-6', 'item-7', 'item-8', 'item-9', 'item-10', 'item-11']);
  assert.equal(sharingResults(data, { page: 99 }).entries.length, 3);
  for (const page of [NaN, Infinity, undefined, -5, '2', {}, 1.9]) assert.equal(sharingResults(data, { page }).page, 1);
  assert.equal(sharingResults(data, { type: '__proto__' }).type, 'all');
  assert.deepEqual(sharingResults([], { page: 8 }), { entries: [], total: 0, pages: 1, page: 1, type: 'all' });
});
test('mount renders local covers, accessible templates and usable counts without storage or requests', () => {
  const f = fixture(); assert.equal(f.ui.results.total, 2); assert.equal(f.node('sharing-controls').hidden, false); assert.equal(f.node('sharing-fallback').hidden, true);
  assert.equal(f.node('sharing-list').children.length, 2); assert.match(f.node('sharing-note').textContent, /展示模板.*不是/);
  assert.equal(f.node('sharing-pagination').hidden, true);
  const cover = f.node('sharing-list').children[0].children[0].children[0]; assert.equal(cover.src, '/assets/sharing/art/novel.svg?sharing-v1'); assert.equal(cover.alt, '');
  assert.equal(f.node('sharing-reset').disabled, true); f.ui.dispose();
});
test('category and search intersect; reset recovers a zero-result shelf and focus', () => {
  const f = fixture(); f.category('anime'); f.search('小说'); assert.equal(f.ui.results.total, 0); assert.equal(f.node('sharing-empty').hidden, false);
  assert.equal(f.root.children.filter(n => n.getAttribute('aria-pressed') === 'true').length, 1);
  f.node('sharing-reset').fire('click'); assert.equal(f.ui.results.total, 2); assert.equal(f.node('sharing-empty').hidden, true); assert.equal(f.doc.activeElement, f.node('sharing-search')); f.ui.dispose();
});
test('IME composition defers filtering until commit and Enter never submits', () => {
  const f = fixture(), input = f.node('sharing-search'); input.fire('compositionstart'); f.search('小说'); assert.equal(f.ui.results.total, 2);
  input.fire('compositionend'); assert.equal(f.ui.results.total, 1);
  f.search('不存在', { isComposing: true }); assert.equal(f.ui.results.total, 1);
  f.search(''); assert.equal(f.ui.results.total, 2); assert.equal(f.node('sharing-search-form').fire('submit').defaultPrevented, true); f.ui.dispose();
});
test('pagination resets when filters change and keeps focus on an announced page summary', () => {
  const f = fixture({ entries: Array.from({ length: 14 }, (_, i) => item({ id: `item-${i}`, type: i < 4 ? 'anime' : 'novel' })) });
  f.node('sharing-next').fire('click'); assert.equal(f.ui.results.page, 2); assert.equal(f.doc.activeElement, f.node('sharing-count'));
  f.category('anime'); assert.equal(f.ui.results.page, 1); assert.equal(f.node('sharing-pagination').hidden, true);
  f.category('all'); f.node('sharing-next').fire('click'); f.node('sharing-next').fire('click'); assert.equal(f.ui.results.page, 3); assert.equal(f.node('sharing-next').disabled, true);
  f.node('sharing-prev').fire('click'); assert.equal(f.ui.results.page, 2); f.search('不存在'); assert.equal(f.ui.results.page, 1); f.ui.dispose();
});
test('details are text-only; spoilers start collapsed and normal close restores the card button', () => {
  const f = fixture({ entries: [item({ title: '<img src=x onerror=alert(1)>', summary: '<b>简介</b>', spoiler: '<script>剧透</script>', link: 'https://example.com/book' })] });
  const button = f.open(); assert.equal(f.dialog.open, true); assert.equal(f.node('sharing-detail-title').textContent, '<img src=x onerror=alert(1)>'); assert.equal(f.node('sharing-detail-summary').textContent, '<b>简介</b>');
  assert.equal(f.node('sharing-spoiler').open, false); assert.equal(f.node('sharing-spoiler').hidden, false); assert.equal(f.node('sharing-source').href, 'https://example.com/book');
  f.node('sharing-spoiler').open = true; f.node('sharing-close').fire('click'); assert.equal(f.dialog.open, false); assert.equal(f.doc.activeElement, button); assert.equal(f.node('sharing-spoiler').open, false);
  f.open(); assert.equal(f.node('sharing-spoiler').open, false); f.ui.dispose();
});
test('Escape closes normally; a delayed old close event cannot clear a newly opened detail', () => {
  const f = fixture(); const button = f.open(); assert.equal(f.dialog.fire('cancel').defaultPrevented, true); assert.equal(f.doc.activeElement, button);
  f.open(1); f.dialog.fire('close'); assert.equal(f.dialog.open, true); assert.equal(f.node('sharing-spoiler').hidden, true); assert.equal(f.node('sharing-source').getAttribute('href'), null); f.ui.dispose();
});
for (const exit of ['navigation', 'game', 'pagehide', 'dispose']) test(`${exit} closes details without restoring focus to the old card`, () => {
  const f = fixture(); f.open(); const destination = {}; f.doc.activeElement = destination;
  if (exit === 'navigation') { f.root.hidden = true; f.doc.fire('site:section-change', { detail: { view: 'home' } }); }
  if (exit === 'game') f.doc.fire('arcade:game-change', { detail: { view: 'game' } });
  if (exit === 'pagehide') f.win.fire('pagehide');
  if (exit === 'dispose') f.ui.dispose();
  assert.equal(f.dialog.open, false); assert.equal(f.doc.activeElement, destination); f.ui.dispose();
});
test('returning to the share section preserves filters and does not reopen the modal', () => {
  const f = fixture(); f.category('novel'); f.search('模板'); f.open(); f.root.hidden = true; f.doc.fire('site:section-change', { detail: { view: 'home' } });
  f.root.hidden = false; f.doc.fire('site:section-change', { detail: { view: 'sharing' } }); assert.equal(f.ui.results.total, 1); assert.equal(f.node('sharing-search').value, '模板'); assert.equal(f.dialog.open, false); f.ui.dispose();
});
test('hidden section and active game refuse opening, invalid delegated buttons are ignored', () => {
  const f = fixture(); f.root.hidden = true; f.open(); assert.equal(f.dialog.open, false); f.root.hidden = false;
  f.node('arcade-player').hidden = false; f.open(); assert.equal(f.dialog.open, false);
  f.node('sharing-list').fire('click', { target: { closest: () => ({ dataset: { sharingId: 'novel-example' } }) } }); assert.equal(f.dialog.open, false); f.ui.dispose();
});
test('invalid config and missing controls retain fallback instead of partial success', () => {
  const bad = fixture({ entries: [item({ title: '' })] }); assert.equal(bad.ui, null); assert.equal(bad.node('sharing-fallback').hidden, false); assert.match(bad.node('sharing-note').textContent, /分享配置/);
  const missing = fixture({ missing: 'sharing-list' }); assert.equal(missing.ui, null); assert.equal(missing.node('sharing-controls').hidden, true);
  assert.equal(mountSharingCorner(null), null);
});
test('unsupported modal displays the review and source inline; failed modal reports failure', () => {
  const f = fixture({ modal: false, entries: [item({ link: 'https://example.com' })] }); assert.match(f.node('sharing-note').textContent, /不支持详情/);
  const body = f.node('sharing-list').children[0].children[1]; assert.ok(body.children.some(n => n.textContent === '喜欢兔子的冒险')); assert.ok(body.children.some(n => n.tag === 'a')); f.ui.dispose();
  const fail = fixture({ throwsModal: true }); fail.open(); assert.equal(fail.dialog.open, false); assert.match(fail.node('sharing-note').textContent, /无法打开/); fail.ui.dispose();
});
test('dispose is idempotent, removes every listener and restores progressive fallback', () => {
  const f = fixture(); f.ui.dispose(); f.ui.dispose();
  assert.equal(f.doc.listeners.length, 0); assert.equal(f.win.listeners.length, 0); for (const node of [...f.nodes.values(), ...f.root.children]) assert.equal(node.listeners.length, 0);
  assert.equal(f.node('sharing-controls').hidden, true); assert.equal(f.node('sharing-fallback').hidden, false); assert.equal(f.node('sharing-list').children.length, 0);
});
test('old seven-section session remains compatible and adds only a sharing coordinate', () => {
  const old = readNavigation(JSON.stringify({ version: 1, view: 'profile', positions: { profile: 123, arcade: 50 } }));
  assert.equal(old.view, 'profile'); assert.equal(old.positions.profile, 123); assert.equal(old.positions.sharing, 0);
  const fresh = readNavigation(JSON.stringify({ version: 1, view: 'sharing', positions: { sharing: 456 } })); assert.equal(fresh.positions.sharing, 456);
});
test('markup, responsive styles, desktop pet avoidance and isolated cache chain are integrated', () => {
  const html = read('index.html'), ui = read('assets/sharing/ui.js'), css = read('assets/sharing/sharing.css');
  assert.match(html, /id="sharing-corner"[^>]*data-site-surface="sharing"/); assert.match(html, /data-site-link="sharing"/); assert.match(html, /option value="sharing"/);
  assert.match(read('assets/arcade/app.js'), /sharing\/ui.js\?sharing-community-v1/); assert.match(html, /sharing\/sharing.css\?sharing-v2/); assert.match(html, /app.js\?runtime-v1/);
  assert.match(html, /site-navigation-ui.js\?noticeboard-v1/); assert.match(read('assets/navigation/site-navigation-ui.js'), /site-navigation.js\?noticeboard-v1/);
  assert.match(read('assets/navigation/site-navigation.css'), /repeat\(8,/); assert.match(css, /max-width:540px/); assert.match(css, /min-height:44px/); assert.match(css, /\[hidden\]/);
  assert.match(read('assets/arcade/pet-companion.js'), /#sharing-corner button, #sharing-corner input/); assert.match(read('assets/arcade/pet-ui.js'), /pet-companion.js\?runtime-v1/);
  assert.doesNotMatch(ui, /innerHTML|fetch\(|localStorage|sessionStorage|setInterval|requestAnimationFrame|setTimeout|addEventListener\('keydown'/);
  assert.ok(html.indexOf('id="sharing-corner"') < html.indexOf('id="music-corner"'));
  const imports = JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]).imports;
  assert.equal(imports['/assets/arcade/store.js'], '/assets/arcade/store.js?minesweeper-v1'); assert.equal(imports['/assets/arcade/games.js'], '/assets/arcade/games.js?shelf-v1'); assert.equal(imports['/assets/arcade/music.js'], '/assets/arcade/music.js?soundcloud-v1');
});
for (const name of ['novel', 'anime', 'game']) test(`${name} cover is a small, local original pixel SVG, without external assets or executable markup`, () => {
  const svg = read(`assets/sharing/art/${name}.svg`); assert.match(svg, /shape-rendering="crispEdges"/); assert.ok(svg.length < 5000); assert.doesNotMatch(svg, /<script|<image|<foreignObject|<text|onload=|https?:\/\/(?!www.w3.org\/2000\/svg)/);
});

test('published list preserves the user order and all fourteen names without sample leftovers', () => {
  assert.deepEqual(SHARING_CATALOG.map(e => e.title), ['诡秘之主', '高智商犯罪', '游戏入侵', '我的治愈系游戏', '诡舍', '十日终焉', '我不是戏神', 'CLANNAD', '四月一日君寻', '翼 年代记', '黑暗之魂', '只狼', '传说之下', '蔚蓝']);
  const data = validateSharingCatalog(SHARING_CATALOG);
  assert.equal(new Set(data.map(e => e.id)).size, 14); assert.ok(data.every(e => !e.id.endsWith('-example')));
  assert.ok(data.every(e => e.creator && e.summary && e.tags.length)); assert.ok(data.every(e => sharingLink(e.link)));
});
test('review is genuinely optional and remains separate from supplied factual summaries', () => {
  const data = catalog({ review: undefined }); assert.equal(data[0].review, '');
  assert.equal(catalog({ review: '' })[0].review, ''); assert.equal(catalog({ review: ' 我的感想 ' })[0].review, '我的感想');
  const f = fixture({ entries: SHARING_CATALOG }); f.open();
  assert.equal(f.node('sharing-detail-review').textContent, SHARING_REVIEW_PENDING);
  assert.equal(f.node('sharing-detail-summary').textContent, SHARING_CATALOG[0].summary);
  assert.match(f.node('sharing-note').textContent, /简介为无剧透资料整理，不代写个人感想/); f.ui.dispose();
});
test('the new game category is finite and does not admit arbitrary cover paths or prototypes', () => {
  assert.deepEqual(Object.keys(SHARING_TYPES), ['novel', 'anime', 'game']);
  const data = catalog({ type: 'game', tags: ['Celeste'] }); assert.equal(sharingResults(data, { type: 'game' }).total, 1);
  for (const type of ['games', '../game', '__proto__', 'constructor']) assert.throws(() => catalog({ type }));
  const f = fixture({ entries: SHARING_CATALOG }); f.category('game'); assert.equal(f.ui.results.total, 4);
  assert.equal(f.root.children.filter(n => n.getAttribute('aria-pressed') === 'true').length, 1);
  const image = f.node('sharing-list').children[0].children[0].children[0]; assert.equal(image.src, '/assets/sharing/art/game.svg?sharing-v2'); f.ui.dispose();
});
test('real catalog pagination reaches 6 / 6 / 2 entries, then novel 6 / 1 and small anime/game shelves', () => {
  const f = fixture({ entries: SHARING_CATALOG });
  assert.equal(f.ui.results.total, 14); assert.equal(f.ui.results.pages, 3); assert.equal(f.ui.results.entries.length, 6);
  assert.equal(f.node('sharing-pagination').hidden, false);
  f.node('sharing-next').fire('click'); assert.equal(f.ui.results.entries.length, 6);
  f.node('sharing-next').fire('click'); assert.deepEqual(f.ui.results.entries.map(e => e.title), ['传说之下', '蔚蓝']);
  assert.equal(f.node('sharing-next').disabled, true);
  f.category('novel'); assert.equal(f.ui.results.total, 7); assert.equal(f.ui.results.page, 1);
  f.node('sharing-next').fire('click'); assert.deepEqual(f.ui.results.entries.map(e => e.title), ['我不是戏神']);
  f.category('anime'); assert.equal(f.ui.results.total, 3); assert.equal(f.node('sharing-pagination').hidden, true);
  f.category('game'); assert.equal(f.ui.results.total, 4); assert.equal(f.node('sharing-pagination').hidden, true); f.ui.dispose();
});
for (const [query, expected] of [['乌贼', '诡秘之主'], ['紫金陈', '高智商犯罪'], ['猫不秃', '游戏入侵'], ['CLANNAD', 'CLANNAD'], ['ｃｌａｎｎａｄ', 'CLANNAD'], ['xxxholic', '四月一日君寻'], ['Tsubasa', '翼 年代记'], ['Dark Souls', '黑暗之魂'], ['sekiro', '只狼'], ['UNDERTALE', '传说之下'], ['Celeste', '蔚蓝']])
  test(`real catalog title/creator/English search ${query}`, () => {
    const results = sharingResults(validateSharingCatalog(SHARING_CATALOG), { query }); assert.deepEqual(results.entries.map(e => e.title), [expected]);
  });
test('game filters, no-review fallback and cross-section state use the same safe detail lifecycle', () => {
  const f = fixture({ entries: SHARING_CATALOG }); f.category('game'); f.search('Celeste'); const button = f.open();
  assert.equal(f.node('sharing-detail-title').textContent, '蔚蓝'); assert.equal(f.node('sharing-detail-review').textContent, SHARING_REVIEW_PENDING);
  assert.equal(f.node('sharing-spoiler').hidden, true); assert.equal(f.node('sharing-source').href, 'https://store.steampowered.com/app/504230/');
  f.node('sharing-close').fire('click'); assert.equal(f.doc.activeElement, button);
  f.root.hidden = true; f.doc.fire('site:section-change', { detail: { view: 'home' } });
  f.root.hidden = false; f.doc.fire('site:section-change', { detail: { view: 'sharing' } }); assert.equal(f.ui.results.total, 1); assert.equal(f.node('sharing-search').value, 'Celeste'); f.ui.dispose();
  const fallback = fixture({ entries: [SHARING_CATALOG.at(-1)], modal: false });
  assert.ok(fallback.node('sharing-list').children[0].children[1].children.some(n => n.textContent === SHARING_REVIEW_PENDING)); fallback.ui.dispose();
});
test('new markup explicitly labels summaries and preserves old cache/module identities', () => {
  const html = read('index.html'), ui = read('assets/sharing/ui.js'), css = read('assets/sharing/sharing.css');
  assert.match(html, /data-sharing-type="game"/); assert.match(html, /小说 \/ 动画 \/ 游戏/); assert.match(html, /作品简介 · 资料整理/); assert.match(html, /站长的分享理由/);
  assert.doesNotMatch(html.slice(html.indexOf('id="sharing-fallback"'), html.indexOf('id="sharing-list"')), /展示模板|等待第一份/);
  assert.match(ui, /catalog.js\?sharing-v2/); assert.match(ui, /sharing.js\?sharing-v2/); assert.match(css, /repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(html, /site-navigation-ui.js\?noticeboard-v1/); assert.match(html, /app.js\?runtime-v1/); assert.match(html, /town.js\?town-sharing-v1/);
});
