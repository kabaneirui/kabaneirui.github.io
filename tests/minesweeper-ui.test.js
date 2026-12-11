import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as engine from '../assets/arcade/minesweeper.js';
import { createStore } from '../assets/arcade/store.js';
import { createSave, newRoundId, rewardCompletion } from '../assets/arcade/save-data.js';
import { seededRandom } from '../assets/arcade/maze.js';
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
function fixture(t, initial = null) {
  let time = 0, timerId = 0, doc, dialog = false, focusedWindow = true;
  const timers = new Map(), nodes = new Map();
  class Events {
    listeners = new Map();
    addEventListener(name, fn) { if (!this.listeners.has(name)) this.listeners.set(name, []); this.listeners.get(name).push(fn); }
    fire(type, detail = {}) { const event = { type, target: this, preventDefault() { this.prevented = true; }, ...detail }; for (const fn of this.listeners.get(type) ?? []) fn(event); return event; }
  }
  class Element extends Events {
    constructor(tag = 'div') { super(); this.tag = tag; this.children = []; this.attributes = {}; this.dataset = {}; this.hidden = false; this.disabled = false; this.value = ''; this.textContent = ''; this.scrollLeft = 0; this.scrollTop = 0; this.style = { setProperty() {} }; const classes = new Set(); this.classList = { toggle: (key, yes) => yes ? classes.add(key) : classes.delete(key), contains: key => classes.has(key) }; }
    setAttribute(key, value) { this.attributes[key] = String(value); if (key === 'tabindex') this.tabIndex = Number(value); }
    getAttribute(key) { return this.attributes[key] ?? null; }
    replaceChildren(...items) { this.children = items; for (const item of items) item.parent = this; }
    appendChild(child) { child.parent = this; this.children.push(child); return child; }
    get lastElementChild() { return this.children.at(-1); }
    contains(other) { return this === other || this.children.some(child => child.contains(other)); }
    matches(selector) { return selector.split(',').some(tag => tag.trim() === this.tag); }
    closest() { if (this.dataset.mineIndex !== undefined) return this; return this.parent?.closest() ?? null; }
    focus() { doc.activeElement = this; doc.fire('focusin', { target: this }); if (node('minesweeper-board').contains(this)) node('minesweeper-board').fire('focusin', {target:this}); }
    scrollIntoView() { this.scrolled = true; }
  }
  const node = id => { if (!nodes.has(id)) nodes.set(id, new Element(id.endsWith('-level') ? 'select' : 'div')); return nodes.get(id); };
  doc = new Events(); doc.getElementById = node; doc.createElement = tag => new Element(tag); doc.hasFocus = () => focusedWindow; doc.querySelector = () => dialog ? {} : null; doc.hidden = false; doc.activeElement = new Element('body');
  const win = new Events(), panel = node('minesweeper-game'), board = node('minesweeper-board'); panel.appendChild(board); node('minesweeper-level').value = 'sprout';
  const storage = { value: initial ? JSON.stringify(initial) : null, getItem() { return this.value; }, setItem(_, value) { this.value = value; } };
  const store = createStore(storage, 1000); t.after(() => store.dispose());
  const context = { ...engine, document: doc, window: win, store, structuredClone, newRoundId, rewardCompletion, performance: { now: () => time }, setTimeout(fn, delay) { const id = ++timerId; timers.set(id, { fn, at: time + delay }); return id; }, clearTimeout(id) { timers.delete(id); } };
  runInNewContext(read('assets/arcade/minesweeper-ui.js').replace(/^import .*;\n/gm, '') + '\nthis.ui = { get: () => structuredClone(state), act, setMode, pause, reset };', context);
  function advance(ms) { const end = time + ms; while (true) { const next = [...timers].filter(([, entry]) => entry.at <= end).sort((a,b) => a[1].at - b[1].at)[0]; if (!next) break; const [id, entry] = next; timers.delete(id); time = entry.at; entry.fn(); } time = end; }
  const tile = index => board.children.flatMap(row => row.children)[index];
  return { ui: context.ui, node, tile, doc, win, board, panel, store, storage, timers, advance, dialog: value => dialog = value, focusedWindow: value => focusedWindow = value };
}
function savedPlaying(level = 'sprout') { const save = createSave(1000); save.games.minesweeper = engine.revealMinesweeper(engine.createMinesweeper(level, 'ui:mine'), 0, seededRandom(1)); return save; }
test('real UI initializes a ready board without touching the save, and a first click starts a real round', t => {
  const f = fixture(t), before = f.store.get(); assert.equal(f.board.children.length, 9); assert.equal(f.tile(80).getAttribute('aria-colindex'), '9'); assert.deepEqual(f.store.get(), before);
  f.board.fire('click', { target: f.tile(0) }); assert.equal(f.ui.get().first, 0); assert.equal(f.ui.get().phase, 'playing'); assert.match(f.tile(0).getAttribute('aria-label'), /空白/);
  assert.equal(f.node('minesweeper-play').textContent, '暂停一下'); assert.equal(f.timers.size, 1); assert.equal(f.store.get().games.minesweeper.phase, 'paused');
  f.advance(1250); assert.equal(f.node('minesweeper-time').textContent, '00:01');
});
test('touch flag mode and right-click never accidentally reveal; F toggles without system repeats', t => {
  const f = fixture(t); f.node('minesweeper-flag-mode').fire('click'); f.board.fire('click', {target:f.tile(0)});
  assert.equal(f.ui.get().phase, 'ready'); assert.equal(f.ui.get().first, null); assert.equal(f.ui.get().flags[0], true); assert.equal(f.node('minesweeper-flags').textContent, '009');
  f.node('minesweeper-reveal-mode').fire('click'); f.board.fire('click', {target:f.tile(0)}); assert.equal(f.ui.get().first, null);
  f.board.fire('contextmenu', {target:f.tile(0)}); assert.equal(f.ui.get().flags[0], false); assert.equal(f.ui.get().first, null);
  f.tile(0).focus(); f.board.fire('keydown', {target:f.tile(0),key:'f'}); assert.equal(f.ui.get().flags[0], true);
  f.board.fire('keydown', {target:f.tile(0),key:'f',repeat:true}); assert.equal(f.ui.get().flags[0], true);
  f.board.fire('keydown', {target:f.tile(0),key:'F'}); assert.equal(f.ui.get().flags[0], false);
  f.board.fire('click', {target:f.tile(0)}); assert.equal(f.ui.get().phase, 'playing');
});
test('pause cancels its single timer, makes the grid inert, and resume never catches up hidden time', t => {
  const f = fixture(t); f.ui.act(0); f.advance(1500); f.node('minesweeper-play').fire('click');
  const parked = f.ui.get(); assert.equal(parked.phase, 'paused'); assert.equal(f.board.inert, true); assert.equal(f.timers.size, 0); assert.equal(f.node('minesweeper-overlay').hidden, false);
  f.advance(900000); assert.deepEqual(f.ui.get(), parked); f.ui.act(80); assert.deepEqual(f.ui.get(), parked);
  f.node('minesweeper-resume').fire('click'); assert.equal(f.ui.get().phase, 'playing'); assert.equal(f.board.inert, false); assert.equal(f.timers.size, 1); f.advance(1000); assert.equal(f.ui.get().elapsedMs, parked.elapsedMs + 1000);
});
test('leaving a game, hidden tab, focus loss, dialog or export parks the same layout and never auto-resumes', t => {
  const f = fixture(t); f.ui.act(0); const layout = f.ui.get().mines;
  const resume = () => { f.panel.hidden=false; f.doc.hidden=false; f.focusedWindow(true); f.dialog(false); f.node('minesweeper-resume').fire('click'); assert.equal(f.ui.get().phase,'playing'); };
  f.panel.hidden = true; f.doc.fire('arcade:game-change'); assert.equal(f.ui.get().phase,'paused'); resume();
  f.doc.hidden = true; f.doc.fire('visibilitychange'); assert.equal(f.ui.get().phase,'paused'); f.doc.hidden=false; f.doc.fire('visibilitychange'); assert.equal(f.ui.get().phase,'paused'); resume();
  f.win.fire('blur'); assert.equal(f.ui.get().phase,'paused'); resume();
  f.dialog(true); f.doc.fire('focusin'); assert.equal(f.ui.get().phase,'paused'); resume();
  f.doc.fire('arcade:before-export'); assert.equal(f.ui.get().phase,'paused'); assert.equal(f.store.get().games.minesweeper.phase,'paused'); assert.deepEqual(f.ui.get().mines,layout); assert.equal(f.timers.size,0);
});
test('restored playing saves are parked, retain flags and mode, and restore callbacks never reset other games', t => {
  const initial=savedPlaying('patch'); initial.games.minesweeper.flags[255]=true; initial.games.minesweeper.mode='flag'; initial.games.minesweeper.elapsedMs=4321;
  const f=fixture(t,initial); assert.equal(f.ui.get().phase,'paused'); assert.equal(f.ui.get().mode,'flag'); assert.equal(f.ui.get().flags[255],true); assert.equal(f.node('minesweeper-time').textContent,'00:04'); assert.equal(f.timers.size,0);
  const other=f.store.get(); other.games.minesweeper=null; other.pet.name='糯米'; f.store.replace(other); assert.equal(f.ui.get().phase,'ready'); assert.equal(f.store.get().pet.name,'糯米'); assert.equal(f.store.get().games.minesweeper,null);
  f.store.replace(initial); assert.equal(f.ui.get().phase,'paused'); assert.equal(f.ui.get().flags[255],true);
});
test('winning UI displays actual capped receipt, fastest record and one milestone; restored result issues no reward', t => {
  const initial=savedPlaying(); initial.pet.coins=999999; initial.pet.growth.xp=97;
  const f=fixture(t,initial); f.node('minesweeper-resume').fire('click'); f.advance(2500);
  const mines=f.ui.get().mines;
  for(let i=0;i<81;i++)if(!mines.includes(i))f.ui.act(i,false);
  assert.equal(f.ui.get().phase,'won'); assert.equal(f.node('minesweeper-result').hidden,false); assert.equal(f.timers.size,0); assert.match(f.node('minesweeper-result-reward').textContent,/胡萝卜币 \+1 · 亲密度 \+3/);
  assert.equal(f.store.get().stats.minesweeperBest.sprout,2500); assert.equal(f.store.get().stats.minesweeperWins,1); assert.equal(f.store.get().journal.entries.filter(e=>e.id==='win:minesweeper:sprout').length,1);
  const once=f.store.get(); f.doc.fire('arcade:before-export'); assert.equal(f.store.get().stats.minesweeperWins,1); assert.equal(f.store.get().pet.coins,once.pet.coins);
  f.store.replace(once); assert.match(f.node('minesweeper-result-reward').textContent,/不会重复发放/); assert.equal(f.store.get().stats.minesweeperWins,1);
});
test('loss shows real holes and wrong flags without penalties, resetting only current difficulty progress', t => {
  const f=fixture(t,savedPlaying()); f.node('minesweeper-resume').fire('click'); const before=f.store.get(), state=f.ui.get();
  const wrong=state.revealed.findIndex((v,i)=>!v&&!state.mines.includes(i)); f.ui.act(wrong,true); f.ui.act(state.mines[0],false);
  assert.equal(f.ui.get().phase,'lost'); assert.match(f.tile(state.mines[0]).getAttribute('aria-label'),/踩到的地洞/); assert.match(f.tile(wrong).getAttribute('aria-label'),/插错/); assert.equal(f.store.get().pet.coins,before.pet.coins); assert.equal(f.store.get().stats.minesweeperWins,0); assert.equal(f.timers.size,0);
  f.node('minesweeper-level').value='garden'; f.node('minesweeper-level').fire('change'); assert.equal(f.ui.get().level,'garden'); assert.equal(f.ui.get().mines.length,0); assert.equal(f.board.children.length,16); assert.equal(f.tile(479).getAttribute('aria-colindex'),'30');
});
test('roving grid focus respects row bounds, End scrolls a large board and modified shortcuts stay untouched', t => {
  const f=fixture(t); f.ui.reset('garden'); f.tile(0).focus();
  f.board.fire('keydown',{target:f.tile(0),key:'ArrowLeft'}); assert.equal(f.doc.activeElement,f.tile(0));
  f.board.fire('keydown',{target:f.tile(0),key:'End'}); assert.equal(f.doc.activeElement,f.tile(29)); assert.equal(f.tile(29).scrolled,true);
  f.board.fire('keydown',{target:f.tile(29),key:'ArrowDown'}); assert.equal(f.doc.activeElement,f.tile(59));
  assert.equal(f.tile(29).tabIndex,-1); assert.equal(f.tile(59).tabIndex,0);
  const before=f.ui.get(); f.board.fire('keydown',{target:f.tile(59),key:'f',ctrlKey:true}); assert.deepEqual(f.ui.get(),before);
});
test('new cartridge art, responsive layout, help, records and cache pins match the surrounding pixel style', () => {
  const html=read('index.html'),css=read('assets/arcade/minesweeper.css'),app=read('assets/arcade/app.js');
  for(const id of ['minesweeper-game','lobby-open-minesweeper','choose-minesweeper','minesweeper-board','minesweeper-flag-mode','minesweeper-reveal-mode','record-minesweeper','minesweeper-best-sprout','minesweeper-best-patch','minesweeper-best-garden'])assert.ok(html.includes(`id="${id}"`));
  assert.match(html,/10 GAMES/); assert.match(html,/首点和周围八格保证安全，不保证每局都无需猜测/); assert.match(html,/id="minesweeper-status"[^>]*aria-live="polite"/); assert.match(app,/minesweeper-ui.js\?minesweeper-v1/);
  assert.match(css,/\.mine-scroll\{[^}]*overflow:auto/); assert.match(css,/\.mine-board.is-small\{[^}]*width:min\(100%/); assert.match(css,/var\(--retro-cyan\)/); assert.match(css,/var\(--pixel\)/); assert.match(css,/\.mine-heading-icon\{width:36px;height:36px/); assert.doesNotMatch(css,/mine-heading-icon[^}]*width:100%/); assert.match(css,/focus-visible/); assert.doesNotMatch(css,/animation:|https?:/);
  for(const name of ['carrot','hole','rabbit','rabbit-win','rabbit-lost','reveal']) { const path=`assets/arcade/retro-art/minesweeper/${name}.svg`, svg=read(path); assert.match(svg,/shape-rendering="crispEdges"/); assert.doesNotMatch(svg,/<script|https:|foreignObject/); assert.ok(statSync(new URL(`../${path}`,import.meta.url)).size<8000); }
  const map=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]); for(const name of ['store','save-data','arcade-catalog','journal'])assert.equal(map.imports[`/assets/arcade/${name}.js`],`/assets/arcade/${name}.js?minesweeper-v1`);assert.equal(map.imports['/assets/arcade/games.js'],'/assets/arcade/games.js?shelf-v1');
});
