import { COOP, coopLevel, createCoop, startCoop, pauseCoop, retryCoop, stepCoop, coopGates, platePressed, atCoopDoor, crateBox, resumeCoopSnapshot, formatCoopTime } from './coop.js';
import { store } from './store.js';
import { newRoundId, rewardCompletion } from './save-data.js';
const $ = id => document.getElementById(id);
const panel = $('coop-game'), canvas = $('coop-board'), context = canvas.getContext('2d');
const playButton = $('coop-play'), levelSelect = $('coop-level');
const touchButtons = [...panel.querySelectorAll('[data-coop-player]')];
const keyMap = { KeyA: ['moon', 'left'], KeyD: ['moon', 'right'], KeyW: ['moon', 'jump'], KeyS: ['moon', 'down'], ArrowLeft: ['star', 'left'], ArrowRight: ['star', 'right'], ArrowUp: ['star', 'jump'], ArrowDown: ['star', 'down'] };
const fallbackCodes = { a: 'KeyA', d: 'KeyD', w: 'KeyW', s: 'KeyS' };
let state = store.get().games.coop ? resumeCoopSnapshot(store.get().games.coop) : createCoop('brook', newRoundId());
let best = store.get().stats.coopBest;
let keys = new Set(), pointers = new Map(), jumps = { moon: false, star: false };
let frameId = null, lastTime = null, snapshotAt = 0, signature = '', spokenPositionsAt = 0;
const playable = () => !panel.hidden && !document.hidden && document.hasFocus() && !document.querySelector('dialog[open]');
const say = text => { $('coop-status').textContent = text; };
function persist(reason = 'game-save') {
  store.update(save => {
    save.games.coop = { ...structuredClone(state), elapsedMs: Math.floor(state.elapsedMs) };
    if (state.phase === 'won') rewardCompletion(save, { game: 'coop', roundId: state.roundId, puzzleKey: `coop:${state.level}`, level: state.level, steps: coopLevel(state.level).gems.length, elapsedMs: Math.floor(state.elapsedMs) });
  }, reason);
}
function stop() { if (frameId !== null) cancelAnimationFrame(frameId); frameId = null; lastTime = null; }
function input() {
  const inputs = { moon: { jump: jumps.moon }, star: { jump: jumps.star } };
  for (const code of keys) { const [kind, action] = keyMap[code]; if (action !== 'jump') inputs[kind][action] = true; }
  for (const { kind, action } of pointers.values()) if (action !== 'jump') inputs[kind][action] = true;
  return inputs;
}
function renderControls() {
  const inputs = input();
  for (const button of touchButtons) { const held = Boolean(inputs[button.dataset.coopPlayer][button.dataset.coopAction]); button.classList.toggle('is-held', held); button.setAttribute('aria-pressed', String(held)); button.disabled = !context || state.phase !== 'playing'; }
}
function releaseInputs() { keys.clear(); pointers.clear(); jumps = { moon: false, star: false }; renderControls(); }
function schedule() { if (context && playable() && state.phase === 'playing' && frameId === null) frameId = requestAnimationFrame(frame); }
function pause(message = '已暂停。两只小兔和机关都在原位，准备好再一起继续。') {
  if (state.phase === 'playing') { state = pauseCoop(state); say(message); persist(); }
  stop(); releaseInputs(); render();
}
function togglePlay() {
  if (!context) return;
  if (state.phase === 'playing') { pause(); return; }
  if (state.phase === 'won') state = createCoop(state.level, newRoundId());
  state = startCoop(state); releaseInputs(); lastTime = null;
  canvas.focus({ preventScroll: true }); canvas.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  say(coopLevel(state.level).note); persist(); render(); schedule();
}
function newLevel() { stop(); releaseInputs(); state = createCoop(levelSelect.value, newRoundId()); signature = ''; say(coopLevel(state.level).note); persist(); render(); }
function retry() { if (state.phase === 'won') { newLevel(); return; } stop(); releaseInputs(); state = retryCoop(state); say('两只小兔一起回到起点。星星、木箱和拉杆重置，用时保留；不扣币，点出发再试。'); persist(); render(); }
function accept(next) {
  const previous = state; state = next;
  if (state.retries !== previous.retries) { stop(); releaseInputs(); say('碰到不适合自己的池子啦，两只小兔一起回起点。星星和机关重置，用时保留，准备好点继续。'); }
  else if (state.phase === 'won') { stop(); releaseInputs(); say(`「${coopLevel(state.level).name}」一起走出来啦！四颗星收齐，用时 ${formatCoopTime(state.elapsedMs)}。过关纪录已保存。`); }
  else if (state.latched.length > previous.latched.length) say('拉杆打开了这道门，不用再守着它。再一起找齐星星，去对应颜色的出口。');
  else if (state.collected.length > previous.collected.length) say(`收到一颗属于自己的星星！已经收齐 ${state.collected.length} / 4 颗。`);
  if (state.phase !== previous.phase || state.collected.length !== previous.collected.length || state.latched.length !== previous.latched.length || state.retries !== previous.retries) persist(state.phase === 'won' ? 'complete' : 'game-save');
}
function frame(now) {
  frameId = null;
  if (!playable()) { pause('离开游戏时已暂停，两只小兔会等你。回来后手动继续，不补算离线时间。'); return; }
  let remaining = lastTime === null ? 0 : Math.min(.05, Math.max(0, (now - lastTime) / 1000)); lastTime = now;
  let first = true, next = state; const inputs = input();
  while (remaining > 0 && next.phase === 'playing') {
    const dt = Math.min(1 / 120, remaining);
    next = stepCoop(next, first ? inputs : { moon: { ...inputs.moon, jump: false }, star: { ...inputs.star, jump: false } }, dt);
    first = false; remaining = Math.max(0, remaining - dt);
  }
  if (!first) jumps = { moon: false, star: false };
  accept(next); render();
  if (now - spokenPositionsAt > 250) { spokenPositionsAt = now; describeCanvas(); }
  if (state.phase === 'playing' && now - snapshotAt > 5000) { snapshotAt = now; persist(); }
  schedule();
}
function rounded(x, y, w, h, radius, fill, stroke = null) {
  context.beginPath(); context.roundRect(x, y, w, h, radius); context.fillStyle = fill; context.fill();
  if (stroke) { context.strokeStyle = stroke; context.lineWidth = 1.2; context.stroke(); }
}
function ellipse(x, y, rx, ry, fill, stroke = null, rotate = 0) {
  context.beginPath(); context.ellipse(x, y, rx, ry, rotate, 0, Math.PI * 2); context.fillStyle = fill; context.fill();
  if (stroke) { context.strokeStyle = stroke; context.lineWidth = 1.1; context.stroke(); }
}
function line(points, stroke, width = 1.2) {
  context.beginPath(); points.forEach(([x, y], i) => i ? context.lineTo(x, y) : context.moveTo(x, y)); context.strokeStyle = stroke; context.lineWidth = width; context.stroke();
}
function star(x, y, radius, fill, stroke) {
  context.beginPath(); for (let i = 0; i < 10; i++) { const angle = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? radius * .48 : radius; const px = x + Math.cos(angle) * r, py = y + Math.sin(angle) * r; if (i) context.lineTo(px, py); else context.moveTo(px, py); } context.closePath(); context.fillStyle = fill; context.fill(); context.strokeStyle = stroke; context.lineWidth = 1.1; context.stroke();
}
function rabbit(kind) {
  const p = state.players[kind], moon = kind === 'moon', color = moon ? '#a4c4cf' : '#e8be83', edge = moon ? '#779da9' : '#b8925e';
  context.save(); context.translate(p.x, p.y);
  ellipse(6, 6, 3, 7, '#fff9ef', '#b0a98d', -.18); ellipse(14, 6, 3, 7, '#fff9ef', '#b0a98d', .18);
  line([[6, 2], [7, 8]], '#e1bcc5', 1.6); line([[14, 2], [13, 8]], '#e1bcc5', 1.6);
  rounded(3, 16, 14, 10, 5, color, edge); ellipse(10, 13, 9, 7, '#fffbf2', '#b0a98d');
  ellipse(6.5, 12.5, 1.1, 1.7, '#7b7588'); ellipse(13.5, 12.5, 1.1, 1.7, '#7b7588');
  ellipse(3.5, 16, 1.9, 1, '#e5bdc5'); ellipse(16.5, 16, 1.9, 1, '#e5bdc5');
  line([[9, 16], [10, 17], [11, 16]], '#a38a84', .9);
  rounded(4, 24, 5, 4, 2, '#fbf4df', '#a6a384'); rounded(11, 24, 5, 4, 2, '#fbf4df', '#a6a384');
  ellipse(p.vx < 0 ? 18 : 2, 22, 3, 3, '#fffbf2', '#b0a98d');
  if (moon) { context.fillStyle = '#eff7f7'; context.font = '7px sans-serif'; context.textAlign = 'center'; context.fillText('☾', 10, 24); }
  else star(10, 22, 3, '#fff3ce', edge);
  context.restore();
}
function drawForest(layout) {
  const sky = context.createLinearGradient(0, 0, 0, 330); sky.addColorStop(0, '#e8eedc'); sky.addColorStop(1, '#f8f4df'); context.fillStyle = sky; context.fillRect(0, 0, 480, 360);
  ellipse(371, 58, 25, 25, '#fff9de'); ellipse(381, 51, 21, 23, '#e8eedc');
  for (const [x, y, r] of [[25, 67, 49], [95, 42, 51], [182, 35, 54], [289, 33, 60], [425, 47, 72], [474, 90, 51]]) {
    rounded(x - 7, y + 29, 14, 273 - y, 5, '#dbdbc2'); ellipse(x, y + 5, r, r * .62, '#d6e0c4'); ellipse(x - r * .4, y - 7, r * .68, r * .54, '#c9d7b5');
    line([[x - 3, y + 88], [x + 2, y + 104], [x + 2, y + 145]], '#c9ccb0');
  }
  ellipse(131, 322, 175, 42, '#e3e8cb'); ellipse(400, 324, 145, 43, '#e7e9cf');
  context.fillStyle = '#89947b'; context.font = '8px monospace'; context.textAlign = 'left'; context.fillText(`FOREST POSTCARD / 0${['brook', 'workshop', 'canopy'].indexOf(state.level) + 1}`, 15, 22);
  context.textAlign = 'right'; context.fillText('TWO LITTLE FRIENDS, ONE WAY HOME', 465, 22);
  if (state.level === 'workshop') { rounded(183, 80, 51, 33, 8, '#eddfc4', '#c7b99a'); ellipse(208, 78, 39, 14, '#d5b7b5', '#b59d96'); ellipse(194, 77, 5, 3, '#f9efd7'); ellipse(219, 72, 4, 3, '#f9efd7'); rounded(202, 90, 11, 16, 5, '#b9caaa', '#98ac8e'); }
  if (state.level === 'canopy') { rounded(348, 79, 76, 38, 4, '#d1b995', '#b5a27f'); line([[343, 78], [385, 52], [429, 78]], '#b5a27f', 3); rounded(371, 91, 18, 20, 5, '#a2bba4'); line([[357, 117], [357, 156], [365, 156], [365, 117]], '#b3b69a'); }
  rounded(0, 330, 480, 30, 0, '#d6c9ab'); context.fillStyle = '#aabb8e'; context.fillRect(0, 328, 480, 5);
  for (let x = 10; x < 480; x += 26) { ellipse(x, 346, 1, 1, '#b9ae92'); line([[x, 328], [x - 2, 324], [x, 326], [x + 2, 323]], '#98ad7f', 1); }
  // Small meadow flowers are decorative, never collision objects.
  for (const x of [14, 253, 459]) { line([[x, 325], [x, 317]], '#99b187'); ellipse(x, 316, 2.5, 2, '#edc1bd'); }
  for (const platform of layout.platforms) { rounded(platform.x, platform.y, platform.w, platform.h, 3, '#c2ad87', '#ab9977'); rounded(platform.x, platform.y - 2, platform.w, 4, 2, '#a8bc8d'); line([[platform.x + 9, platform.y + 6], [platform.x + platform.w - 9, platform.y + 6]], '#ddcdaa', 1); }
}
function paint() {
  if (!context) return;
  const layout = coopLevel(state.level); drawForest(layout);
  for (const pool of layout.pools) {
    const moon = pool.kind === 'moon'; rounded(pool.x, pool.y, pool.w, pool.h + 3, 3, moon ? '#a8c9d2' : '#e9bc7d', moon ? '#86a9b5' : '#bb995d');
    line([[pool.x + 4, pool.y + 3], [pool.x + pool.w - 4, pool.y + 3]], moon ? '#d3e7e8' : '#fbe6b9');
    context.fillStyle = moon ? '#7c9caa' : '#b7945c'; context.font = '9px sans-serif'; context.textAlign = 'center'; context.fillText(moon ? '☾' : '✧', pool.x + pool.w / 2, pool.y + 20);
  }
  for (const [kind, door] of Object.entries(layout.doors)) {
    const moon = kind === 'moon', arrived = atCoopDoor(state, kind);
    rounded(door.x, door.y, door.w, door.h, [14, 14, 2, 2], arrived ? '#d5e0bb' : moon ? '#dce9e8' : '#f0e3c8', moon ? '#93b1b9' : '#c1a375');
    rounded(door.x + 4, door.y + 6, door.w - 8, door.h - 6, [10, 10, 0, 0], arrived ? '#c3d5aa' : '#f7f5e7');
    context.fillStyle = moon ? '#82a3ad' : '#b69360'; context.font = '10px sans-serif'; context.textAlign = 'center'; context.fillText(moon ? '☾' : '✧', door.x + door.w / 2, door.y + 17);
  }
  for (const plate of layout.plates) {
    const pressed = platePressed(state, plate), color = plate.kind === 'moon' ? '#9bbdc9' : plate.kind === 'star' ? '#dcba83' : '#afc294';
    rounded(plate.x, plate.y - (pressed ? 2 : 4), plate.w, pressed ? 2 : 4, 2, color, '#91a180');
    context.fillStyle = '#93a083'; context.font = '7px sans-serif'; context.textAlign = 'center'; context.fillText(plate.kind === 'crate' ? '木箱' : plate.kind === 'moon' ? '☾ 踏板' : '✧ 踏板', plate.x + plate.w / 2, 352);
  }
  for (const gate of coopGates(state)) {
    const plate = layout.plates.find(p => p.id === gate.plate), color = plate.kind === 'moon' ? '#a3bec4' : plate.kind === 'star' ? '#d7b783' : '#b8c69c';
    rounded(gate.x - 3, gate.y - 8, gate.w + 6, 8, 3, '#c3b598', '#a89e83');
    if (gate.open) { context.setLineDash([3, 5]); line([[gate.x + gate.w / 2, gate.y + 3], [gate.x + gate.w / 2, gate.y + gate.h]], '#b9c7a2', 1); context.setLineDash([]); }
    else { rounded(gate.x, gate.y, gate.w, gate.h, 3, color, '#98a588'); for (let y = gate.y + 10; y < 326; y += 21) line([[gate.x + 3, y], [gate.x + gate.w - 3, y]], '#f1edda'); }
  }
  for (const lever of layout.levers) {
    const latched = state.latched.includes(lever.id); rounded(lever.x + 3, lever.y - 8, lever.w - 6, 8, 2, '#bbad8d', '#9c9376');
    line([[lever.x + lever.w / 2, lever.y - 7], [lever.x + lever.w / 2 + (latched ? 5 : -5), lever.y - 20]], '#a19374', 2);
    ellipse(lever.x + lever.w / 2 + (latched ? 5 : -5), lever.y - 20, 3, 3, latched ? '#9bb785' : '#e9c489', '#a39370');
  }
  const crate = crateBox(state);
  if (crate) { rounded(crate.x, crate.y, crate.w, crate.h, 3, '#d4b58d', '#ae946f'); rounded(crate.x + 4, crate.y + 4, crate.w - 8, crate.h - 8, 2, '#e2c6a0', '#bba079'); line([[crate.x + 6, crate.y + 6], [crate.x + 24, crate.y + 24]], '#b99b75'); line([[crate.x + 24, crate.y + 6], [crate.x + 6, crate.y + 24]], '#b99b75'); }
  for (const gem of layout.gems) if (!state.collected.includes(gem.id)) star(gem.x, gem.y, 8, gem.kind === 'moon' ? '#c2dfe6' : '#f1d095', gem.kind === 'moon' ? '#83a9b5' : '#bd9d65');
  rabbit('moon'); rabbit('star');
}
function describeCanvas() { const describe = kind => { const p = state.players[kind]; return `${kind === 'moon' ? '月兔' : '星兔'}横坐标 ${Math.round(p.x)}，高度 ${Math.round(COOP.floor - p.y - COOP.playerHeight)}，${p.grounded ? '已落地' : '空中'}`; }; canvas.setAttribute('aria-label', `森林同行，${coopLevel(state.level).name}，${describe('moon')}；${describe('star')}；星星 ${state.collected.length} / 4`); }
function render() {
  paint(); renderControls();
  const gates = coopGates(state), layout = coopLevel(state.level), doors = { moon: atCoopDoor(state, 'moon'), star: atCoopDoor(state, 'star') };
  const nextSignature = `${state.level}:${state.phase}:${state.collected.length}:${state.retries}:${Math.floor(state.elapsedMs / 1000)}:${best[state.level]}:${gates.map(g => g.open).join()}:${doors.moon}:${doors.star}`;
  if (signature === nextSignature) return; signature = nextSignature;
  $('coop-gems').textContent = `${state.collected.length} / ${layout.gems.length}`; $('coop-time').textContent = formatCoopTime(state.elapsedMs); $('coop-best').textContent = formatCoopTime(best[state.level]); $('coop-retries').textContent = state.retries;
  $('coop-gates').textContent = `机关门 ${gates.filter(g => g.open).length} / ${gates.length}`; $('coop-doors').textContent = `出口：☾ ${doors.moon ? '到达' : '等待'} · ✧ ${doors.star ? '到达' : '等待'}`;
  $('coop-help-text').textContent = layout.note; levelSelect.value = state.level;
  playButton.textContent = { ready: '一起出发', playing: '暂停一下', paused: '一起继续', won: '再走一次' }[state.phase];
  $('coop-overlay').hidden = state.phase === 'playing';
  $('coop-overlay-title').textContent = { ready: '你守机关，我去开门。', paused: '等你，两只小兔都在。', won: '这一程，一起走出来啦！' }[state.phase] ?? '';
  $('coop-overlay-note').textContent = { ready: '月兔 WASD · 星兔方向键\n蓝池属于月兔，橙池属于星兔\n收齐四颗星，一起到各自出口', paused: `已收 ${state.collected.length} / 4 星 · 用时 ${formatCoopTime(state.elapsedMs)}\n小兔和机关保持原位，离线不计时`, won: `${layout.name} · 用时 ${formatCoopTime(state.elapsedMs)}\n四颗星收齐 · 两个出口都到达\n过关与最佳用时已保存` }[state.phase] ?? '';
  $('coop-overlay-play').textContent = { ready: '一起出发', paused: '一起继续', won: '再走一次' }[state.phase] ?? '一起出发';
  describeCanvas();
  // Keep the next action reachable after a keyboard jump, retry or pause.
  // Do not steal focus when the player leaves the cabinet or the window.
  if (state.phase !== 'playing' && !panel.hidden && document.hasFocus() &&
      (document.activeElement === canvas || touchButtons.includes(document.activeElement))) {
    $('coop-overlay-play').focus({ preventScroll: true });
  }
}
function resize() { if (!context) return; const ratio = Math.min(2, window.devicePixelRatio || 1); canvas.width = Math.round(COOP.width * ratio); canvas.height = Math.round(COOP.height * ratio); context.setTransform(ratio, 0, 0, ratio, 0, 0); render(); }
function setWide(wide) { panel.closest('.hero').classList.toggle('coop-wide', wide); $('coop-expand').setAttribute('aria-pressed', String(wide)); $('coop-expand').textContent = wide ? '↙ 收回棋盘' : '↗ 放大棋盘'; }
$('coop-expand').addEventListener('click', () => setWide($('coop-expand').getAttribute('aria-pressed') !== 'true'));
playButton.addEventListener('click', togglePlay); $('coop-overlay-play').addEventListener('click', togglePlay); $('coop-retry').addEventListener('click', retry); levelSelect.addEventListener('change', newLevel);
panel.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.target.matches('select, option, input, textarea')) return;
  if (['p', 'escape'].includes(event.key.toLowerCase())) { event.preventDefault(); if (!event.repeat) event.key === 'Escape' ? pause() : togglePlay(); return; }
  const code = keyMap[event.code] ? event.code : fallbackCodes[event.key.toLowerCase()] ?? event.key;
  if (!keyMap[code]) return; event.preventDefault();
  if (state.phase === 'ready') togglePlay();
  if (state.phase !== 'playing') return;
  const [kind, action] = keyMap[code];
  if (action === 'jump' && !event.repeat && !keys.has(code)) jumps[kind] = true;
  keys.add(code); renderControls(); schedule();
});
document.addEventListener('keyup', event => { const code = keyMap[event.code] ? event.code : fallbackCodes[event.key.toLowerCase()] ?? event.key; if (keyMap[code]) { keys.delete(code); renderControls(); } });
for (const button of touchButtons) {
  button.addEventListener('pointerdown', event => {
    if (!context || state.phase !== 'playing' || event.button !== 0) return;
    event.preventDefault(); const kind = button.dataset.coopPlayer, action = button.dataset.coopAction;
    pointers.set(event.pointerId, { kind, action }); if (action === 'jump') jumps[kind] = true;
    button.setPointerCapture(event.pointerId); canvas.focus({ preventScroll: true }); renderControls(); schedule();
  });
  const release = event => { pointers.delete(event.pointerId); renderControls(); };
  button.addEventListener('pointerup', release); button.addEventListener('pointercancel', release); button.addEventListener('lostpointercapture', release);
  // Native keyboard / assistive-technology activation has no pointerdown.
  button.addEventListener('click', event => {
    if (event.detail !== 0 || state.phase !== 'playing') return;
    const kind = button.dataset.coopPlayer, action = button.dataset.coopAction;
    if (action === 'jump') jumps[kind] = true;
    else {
      const inputs = { [kind]: { [action]: true } };
      for (let i = 0; i < 8 && state.phase === 'playing'; i++) accept(stepCoop(state, inputs, 1 / 120));
    }
    render(); persist(); schedule();
  });
}
function updateActivity() { if (panel.hidden) setWide(false); if (!playable()) pause('离开游戏时已暂停，两只小兔会等你。回来后手动继续就好。'); }
document.addEventListener('arcade:game-change', updateActivity); document.addEventListener('visibilitychange', updateActivity);
document.addEventListener('focusin', event => { if (!panel.contains(event.target)) pause('离开游戏时已暂停，按键和触摸已松开。回来后点继续。'); });
document.addEventListener('scroll', () => { if (state.phase !== 'playing') return; const rect = canvas.getBoundingClientRect(); if (rect.bottom <= 0 || rect.top >= innerHeight) pause('森林已经滚出视野，回来后再一起继续。'); }, { passive: true });
window.addEventListener('blur', () => pause('窗口失去焦点时已暂停，按键已松开。回来后点继续。'));
window.addEventListener('resize', resize); document.addEventListener('arcade:before-export', () => persist());
window.addEventListener('pagehide', () => { pause(); store.flush(); }); window.addEventListener('pageshow', () => pause());
store.subscribe((save, event) => {
  best = save.stats.coopBest;
  if (event.reason === 'restore') { stop(); releaseInputs(); state = save.games.coop ? resumeCoopSnapshot(save.games.coop) : createCoop('brook', newRoundId()); signature = ''; say(save.games.coop ? '两只小兔、星星、木箱和机关都接上了。准备好后手动继续，离线不计时。' : coopLevel(state.level).note); }
  if (['restore', 'complete'].includes(event.reason)) render();
});
if (!context) { playButton.disabled = $('coop-overlay-play').disabled = true; $('coop-retry').disabled = true; say('这个浏览器不支持画布，兔子迷宫、华容道和连连看仍然可以玩。'); }
else say(store.get().games.coop ? state.phase === 'won' ? '上次这一关已经走出来啦，纪录还在。可以选下一关，或再走一次。' : '已接上两只小兔的位置和机关。准备好后点继续，不会自动开始。' : coopLevel(state.level).note);
resize(); if (!store.get().games.coop) persist();
