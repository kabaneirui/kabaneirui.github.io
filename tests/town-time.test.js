import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolveTownTime, createTownLighting, TOWN_LIGHTING_MODES, TOWN_PERIOD_LABELS } from '../assets/town/town-time.js';
import { mountTown } from '../assets/town/town.js';
import { store } from '../assets/arcade/store.js';
import { domFixture } from './helpers/mailbox-dom.js';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const instant = time => Date.parse(`2026-12-11T${time}+08:00`);

function fixture({ time = '16:59:30', map = false, reduced = false, scheduler = true } = {}) {
  const f = domFixture(), pending = new Map(), scheduled = [];
  let wall = instant(time), next = 0, rect = { width: 900, height: 430, top: 20, bottom: 450 };
  const now = () => wall;
  if (scheduler) {
    f.win.setTimeout = (callback, delay) => {
      const job = { callback, delay, due: wall + delay };
      scheduled.push(job); pending.set(next, job); return next++;
    };
    f.win.clearTimeout = id => pending.delete(id);
  }
  const select = f.node('town-lighting'), label = f.node('town-time');
  let ui, observers = [];
  if (map) {
    f.node('town-scene').getBoundingClientRect = () => rect;
    f.document.getElementById = id => id === 'arcade-player' ? f.node(id) : null;
    f.node('arcade-player').hidden = true;
    f.document.hasFocus = () => true;
    f.win.innerHeight = 800;
    const media = f.node('media'); media.matches = reduced;
    f.win.matchMedia = () => media;
    f.win.IntersectionObserver = class {
      constructor(callback) { this.callback = callback; observers.push(this); }
      observe(target) { this.target = target; }
      disconnect() { this.disconnected = true; }
    };
    ui = mountTown(f.root, { hostWindow: f.win, now });
  } else ui = createTownLighting(f.root, { hostWindow: f.win, now });
  return {
    ...f, select, label, ui, pending, scheduled,
    jump(time) { wall = instant(time); },
    advance(ms) {
      const end = wall + ms;
      let count = 0;
      while (true) {
        const first = [...pending].filter(([, job]) => job.due <= end).sort((a, b) => a[1].due - b[1].due)[0];
        if (!first) break;
        assert.ok(count++ < 1000, 'bounded minute scheduler');
        const [id, job] = first; pending.delete(id); wall = job.due; job.callback();
      }
      wall = end;
    },
    choose(mode) { select.value = mode; select.fire('change'); },
    offscreen(value) { rect = value ? { width: 900, height: 430, top: -500, bottom: -70 } : { width: 900, height: 430, top: 20, bottom: 450 }; observers[0].callback([{ target: f.node('town-scene'), isIntersecting: !value }]); },
  };
}

test('Beijing artistic periods switch at exact 05:00, 08:00, 17:00 and 19:00 boundaries', () => {
  for (const [time, period] of [['00:00:00','night'],['04:59:59','night'],['05:00:00','dawn'],['07:59:59','dawn'],['08:00:00','day'],['16:59:59','day'],['17:00:00','dusk'],['18:59:59','dusk'],['19:00:00','night'],['23:59:59','night']]) {
    const result = resolveTownTime(instant(time));
    assert.equal(result.period, period, time); assert.equal(result.clock, time.slice(0, 5));
  }
});
test('clock uses Beijing across UTC midnight, year changes and leap days', () => {
  for (const [utc, clock] of [['2026-12-31T16:00:00Z','00:00'],['2026-12-10T21:00:00Z','05:00'],['2028-02-28T23:59:59Z','07:59'],['2028-02-29T00:00:00Z','08:00']]) assert.equal(resolveTownTime(Date.parse(utc)).clock, clock);
});
test('Beijing time does not depend on the visitor or process time zone', () => {
  const module = new URL('../assets/town/town-time.js', import.meta.url).href;
  const code = `import {resolveTownTime} from ${JSON.stringify(module)}; console.log(JSON.stringify(resolveTownTime(Date.parse('2026-12-11T11:00:00Z'))))`;
  for (const TZ of ['UTC','America/Los_Angeles','Asia/Shanghai','Pacific/Auckland']) {
    const result = spawnSync(process.execPath, ['--input-type=module','-e',code], { encoding: 'utf8', env: { ...process.env, TZ } });
    assert.equal(result.status, 0, result.stderr); assert.deepEqual(JSON.parse(result.stdout), { period: 'night', clock: '19:00', delay: 60_000 });
  }
});
test('minute delay is aligned and strictly within one minute, including epoch zero and negative epochs', () => {
  for (const value of [0,1,59_999,60_000,-1,-60_000,instant('16:59:59.999')]) {
    const result = resolveTownTime(value); assert.ok(result.delay > 0 && result.delay <= 60_000); assert.equal((value + result.delay) % 60_000, 0);
  }
});
test('invalid clocks reject rather than silently invent a wall time', () => {
  for (const value of [NaN,Infinity,-Infinity,null,'0',{},8.64e15,-8.65e15]) assert.throws(() => resolveTownTime(value), RangeError);
});
test('lighting mode and period labels are immutable finite enums', () => {
  assert.deepEqual(TOWN_LIGHTING_MODES, ['auto','day','night']); assert.ok(Object.isFrozen(TOWN_LIGHTING_MODES));
  assert.deepEqual(TOWN_PERIOD_LABELS, { dawn: '清晨', day: '白天', dusk: '傍晚', night: '夜晚' }); assert.ok(Object.isFrozen(TOWN_PERIOD_LABELS));
});
test('initial lighting resolves immediately with no hidden or background timer', () => {
  const f = fixture(); assert.equal(f.root.dataset.period, 'day'); assert.equal(f.select.value, 'auto'); assert.equal(f.select.disabled, false);
  assert.equal(f.label.textContent, '北京 16:59 · 白天'); assert.equal(f.pending.size, 0); f.ui.dispose();
});
test('a visible map has exactly one timeout and crosses the dusk boundary at the next minute', () => {
  const f = fixture(); f.ui.setActive(true); assert.equal(f.pending.size, 1); assert.equal(f.scheduled.at(-1).delay, 30_000);
  f.advance(30_000); assert.equal(f.root.dataset.period, 'dusk'); assert.equal(f.label.textContent, '北京 17:00 · 傍晚'); assert.equal(f.pending.size, 1); assert.equal(f.scheduled.at(-1).delay, 60_000); f.ui.dispose(); assert.equal(f.pending.size, 0);
});
test('manual day/night overrides remain fixed while the Beijing clock advances', () => {
  const f = fixture(); f.ui.setActive(true); f.choose('night'); assert.equal(f.root.dataset.period, 'night'); assert.equal(f.label.textContent, '北京 16:59 · 固定夜晚');
  f.advance(90_000); assert.equal(f.root.dataset.period, 'night'); assert.equal(f.label.textContent, '北京 17:01 · 固定夜晚');
  f.choose('day'); assert.equal(f.root.dataset.period, 'day'); assert.equal(f.label.textContent, '北京 17:01 · 固定白天'); f.choose('auto'); assert.equal(f.root.dataset.period, 'dusk'); assert.equal(f.ui.mode, 'auto'); f.ui.dispose();
});
test('only enum choices are accepted and tampered values cannot inject CSS state or text', () => {
  const f = fixture(); f.choose('night');
  for (const mode of ['dusk','system','__proto__','constructor','<script>','',null]) { f.choose(mode); assert.equal(f.ui.mode, 'night'); assert.equal(f.select.value, 'night'); assert.equal(f.root.dataset.period, 'night'); }
  f.ui.dispose();
});
test('mode is page-local, fresh maps always follow time and no stores are read or written', () => {
  const before = store.exportText(), f = fixture(); f.choose('night'); f.ui.setActive(true); f.advance(120_000); f.ui.dispose();
  const next = fixture(); assert.equal(next.ui.mode, 'auto'); assert.equal(next.root.dataset.period, 'day'); next.ui.dispose(); assert.equal(store.exportText(), before);
  const source = read('assets/town/town-time.js'); assert.doesNotMatch(source, /localStorage|sessionStorage|fetch\(|store\.|requestAnimationFrame|setInterval|Audio\(|innerHTML/);
});
test('stopping visibility cancels even timeout id zero and rejects a late callback', () => {
  const f = fixture(); f.ui.setActive(true); assert.ok(f.pending.has(0)); const late = f.scheduled.at(-1).callback;
  f.ui.setActive(false); assert.equal(f.pending.size, 0); f.jump('20:00:00'); const text = f.label.textContent; late(); assert.equal(f.label.textContent, text); assert.equal(f.pending.size, 0);
  f.ui.setActive(true); assert.equal(f.root.dataset.period, 'night'); assert.equal(f.label.textContent, '北京 20:00 · 夜晚'); assert.equal(f.pending.size, 1); f.ui.dispose();
});
test('repeated lifecycle refreshes replace rather than multiply minute timers', () => {
  const f = fixture(); for (let n = 0; n < 100; n++) { f.ui.setActive(true); assert.equal(f.pending.size, 1); }
  f.ui.dispose(); assert.equal(f.pending.size, 0);
});
test('a canceled timer cannot alter mode or replace a newer timer', () => {
  const f = fixture(); f.ui.setActive(true); const late = f.scheduled.at(-1).callback; f.choose('night'); f.jump('19:00:00'); const signature = [f.label.textContent, f.pending.size, f.scheduled.length];
  late(); assert.deepEqual([f.label.textContent, f.pending.size, f.scheduled.length], signature); assert.equal(f.root.dataset.period, 'night'); f.ui.dispose();
});
test('disposal disables only the selector, detaches its listener and prevents all later edits or work', () => {
  const f = fixture(); f.ui.setActive(true); const late = f.scheduled.at(-1).callback; const text = f.label.textContent;
  f.ui.dispose(); f.ui.dispose(); f.choose('night'); f.ui.setActive(true); f.jump('20:00:00'); late();
  assert.equal(f.label.textContent, text); assert.equal(f.select.disabled, true); assert.equal(f.pending.size, 0); assert.equal(f.select.listeners.get('change').size, 0);
});
test('missing roots, host or controls leave static markup untouched', () => {
  assert.equal(createTownLighting(null), null); const f = domFixture(); assert.equal(createTownLighting(f.root), null); f.root.querySelector = () => null; assert.equal(createTownLighting(f.root, { hostWindow: f.win }), null);
});
test('unavailable clock has an honest static fallback and recovers on the next lifecycle event', () => {
  const f = domFixture(); let value = NaN; const ui = createTownLighting(f.root, { hostWindow: f.win, now: () => value });
  assert.equal(f.root.dataset.period, 'day'); assert.equal(f.node('town-time').textContent, '北京时间暂不可用 · 静态白天');
  f.node('town-lighting').value = 'night'; f.node('town-lighting').fire('change'); assert.equal(f.root.dataset.period, 'night'); assert.match(f.node('town-time').textContent, /固定夜晚/);
  value = instant('07:00:00'); f.node('town-lighting').value = 'auto'; f.node('town-lighting').fire('change'); ui.setActive(true); assert.equal(f.root.dataset.period, 'dawn'); assert.equal(f.node('town-time').textContent, '北京 07:00 · 清晨'); ui.dispose();
});
test('missing scheduler leaves time and manual control usable without creating another timing mechanism', () => {
  const f = fixture({ scheduler: false }); f.ui.setActive(true); f.choose('night'); assert.equal(f.root.dataset.period, 'night'); f.jump('20:00:00'); f.ui.setActive(true); assert.match(f.label.textContent, /20:00/); assert.equal(f.pending.size, 0); f.ui.dispose();
});
test('real town lifecycle pauses the clock offscreen, in background, on blur, pagehide and during games', () => {
  const f = fixture({ map: true }); assert.equal(f.pending.size, 1);
  for (const [pause, resume] of [
    [() => f.offscreen(true), () => f.offscreen(false)],
    [() => { f.document.hidden = true; f.document.fire('visibilitychange'); }, () => { f.document.hidden = false; f.document.fire('visibilitychange'); }],
    [() => f.win.fire('blur'), () => f.win.fire('focus')],
    [() => f.win.fire('pagehide'), () => f.win.fire('pageshow')],
    [() => { f.node('arcade-player').hidden = false; f.document.fire('arcade:game-change'); }, () => { f.node('arcade-player').hidden = true; f.document.fire('arcade:game-change'); }],
  ]) { pause(); assert.equal(f.pending.size, 0); assert.equal(f.ui.running, false); resume(); assert.equal(f.pending.size, 1); assert.equal(f.ui.running, true); }
  f.ui.dispose(); assert.equal(f.pending.size, 0); assert.equal(f.select.disabled, true);
});
test('background resume jumps to real time without replaying missed ticks or resetting manual mode', () => {
  const f = fixture({ map: true }); f.choose('night'); f.win.fire('pagehide'); const ticks = f.scheduled.length; f.jump('06:00:00'); f.win.fire('pageshow');
  assert.equal(f.scheduled.length, ticks + 1); assert.equal(f.root.dataset.period, 'night'); assert.equal(f.label.textContent, '北京 06:00 · 固定夜晚'); f.choose('auto'); assert.equal(f.root.dataset.period, 'dawn'); f.ui.dispose();
});
test('animation OFF and reduced motion do not freeze the independent clock or day/night choice', () => {
  for (const reduced of [false,true]) {
    const f = fixture({ map: true, reduced }); if (!reduced) f.node('town-motion').fire('click'); assert.equal(f.ui.running, false); assert.equal(f.pending.size, 1);
    f.advance(30_000); assert.equal(f.root.dataset.period, 'dusk'); f.choose('night'); assert.equal(f.root.dataset.period, 'night'); assert.equal(f.ui.running, false); assert.equal(f.pending.size, 1); f.ui.dispose();
  }
});
test('native selector is labeled, minute text is not live-announced, and no-JS markup stays navigable', () => {
  const html = read('index.html'), map = html.split('<section id="site-map"')[1].split('</section>')[0].split('<section id="town-noticeboard"')[0];
  assert.match(map, /data-period="day"/); assert.match(map, /<label for="town-lighting">小镇昼夜<\/label>/); assert.match(map, /<select id="town-lighting" aria-describedby="town-time" disabled>/);
  for (const mode of TOWN_LIGHTING_MODES) assert.match(map, new RegExp(`option value="${mode}"`));
  assert.match(map, /id="town-time" class="town-time"/); assert.doesNotMatch(map, /aria-live|role="status"|role="alert"/); assert.match(map, /静态白天/); assert.match(map, /不代表实时天气或日出日落/);
  assert.equal((map.match(/data-town-route=/g)||[]).length,7); assert.equal((map.match(/class="town-window-light/g)||[]).length,7); assert.equal((map.match(/class="town-fireflies"/g)||[]).length,1);
});
test('palettes and lights are scoped, pointer-transparent, motion-safe and keep labels readable', () => {
  const css = read('assets/town/town.css'); for (const period of ['dawn','dusk','night']) assert.match(css, new RegExp(`\\.pixel-town\\[data-period="${period}"\\]`));
  assert.doesNotMatch(css, /html\[data-theme|body\s*\{|cursor:none|animation:.*(?:flash|blink)|https?:\/\//);
  assert.match(css, /\.town-window-light\{[^}]*pointer-events:none/); assert.match(css, /\.town-fireflies\{[^}]*pointer-events:none/); assert.match(css, /\.town-lamps\{[^}]*pointer-events:none/);
  assert.match(css, /data-motion="on"[^}]*town-fireflies/); assert.match(css, /prefers-reduced-motion:reduce/); assert.match(css, /town-fireflies i\)\{animation:none!important/); assert.match(css, /transition:none/);
  assert.match(css, /\.town-sign\{[^}]*background:#142335f2[^}]*color:#e9e1f8/); assert.match(css, /min-height:44px/); assert.match(css, /repeat\(2,minmax\(0,1fr\)\)/);
});
test('fresh scene resources and time helper are cache-versioned without touching shared save pins or companion modules', () => {
  const html = read('index.html'), js = read('assets/town/town.js'), css = read('assets/town/town.css');
  assert.match(html, /town\/town.css\?town-sharing-v1/); assert.match(html, /town\/town.js\?town-sharing-v1/); assert.match(js, /town-time.js\?town-season-v1/); assert.match(css, /village.svg\?town-daylight-v1/);
  assert.match(html, /app.js\?pet-state-v1/); const imports = JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]).imports;
  assert.equal(imports['/assets/arcade/store.js'], '/assets/arcade/store.js?minesweeper-v1'); assert.equal(imports['/assets/arcade/music.js'], '/assets/arcade/music.js?soundcloud-v1');
});

test('lamp glow geometry matches all six original terrain lamps without changing their locations', () => {
  const html = read('index.html'), svg = read('assets/town/art/village.svg');
  const lamps = [...svg.matchAll(/<use href="#lamp" x="(\d+)" y="(\d+)"\/>/g)];
  assert.equal(lamps.length, 6);
  for (const [, x, y] of lamps) assert.ok(html.includes(`M${Number(x) + 4} ${Number(y) + 6}h10v7h-10z`));
});
