import { MINING, miningLevel, createMining, startMining, pauseMining, shootMining, nextMiningLevel, resumeMiningSnapshot, stepMining, hookPoint, hookLimit, aimedTreasure } from './mining.js';
import { store } from './store.js';
import { newRoundId, rewardCompletion } from './save-data.js';

const $ = (id) => document.getElementById(id);
const panel = $('mining-game'), canvas = $('mining-board'), context = canvas.getContext('2d');
const playButton = $('mining-play'), fireButton = $('mining-fire');
let state = store.get().games.mining ? resumeMiningSnapshot(store.get().games.mining) : createMining(newRoundId());
let best = store.get().stats.miningBest;
let frameId = null, lastTime = null, snapshotAt = 0, rendered = '';
const playable = () => !panel.hidden && !document.hidden && document.hasFocus() && !document.querySelector('dialog[open]');
const say = (text) => { $('mining-status').textContent = text; };
function persist(reason = 'game-save') {
  store.update((save) => {
    save.games.mining = structuredClone(state);
    save.stats.miningBest = Math.max(save.stats.miningBest, state.score);
    if (state.phase === 'won') rewardCompletion(save, { game: 'mining', roundId: state.roundId, puzzleKey: 'mining:cozy', score: state.score });
  }, reason);
}
function stop() { if (frameId !== null) cancelAnimationFrame(frameId); frameId = null; lastTime = null; }
function schedule() { if (context && playable() && state.phase === 'running' && frameId === null) frameId = requestAnimationFrame(frame); }
function pause(message = '已暂停。钩爪和倒计时都会等你，点继续再出发。') {
  if (state.phase === 'running') { state = pauseMining(state); say(message); persist(); }
  stop(); render();
}
function togglePlay() {
  if (!context) return;
  if (state.phase === 'running') { pause(); return; }
  if (state.phase === 'cleared') state = nextMiningLevel(state);
  if (['won', 'lost'].includes(state.phase)) state = createMining(newRoundId());
  state = startMining(state);
  canvas.focus({ preventScroll: true }); canvas.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  lastTime = null;
  say('看准方向，点画布、按空格或 ↓ 放钩。收回宝物才计分；P 或 Escape 暂停。');
  persist(); render(); schedule();
}
function fire() {
  if (!context || state.phase !== 'running' || state.hook.mode !== 'swing') return;
  state = shootMining(state);
  canvas.focus({ preventScroll: true }); canvas.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  say('钩爪出发啦。抓到的东西会自动收回，不用一直按住。');
  persist(); render(); schedule();
}
function reset() { stop(); state = createMining(newRoundId()); say('新的藏宝地准备好了，最高分仍然保留。点开始，再挖一局吧。'); persist(); render(); }
function accept(next) {
  const previous = state; state = next;
  if (state.phase === 'cleared') say(`「${miningLevel(state.level).name}」过关啦！本关 ${state.stageScore} 分。点下一关再出发，不会自动开始。`);
  else if (state.phase === 'won') say(`三个藏宝地都找到了！本局 ${state.score} 分，通关和最高分已保存。`);
  else if (state.phase === 'lost') say(`时间到啦，本局 ${state.score} 分。最高分已保留，没收回的宝物不计分。`);
  else if (state.score !== previous.score) say(`收到了${miningLevel(state.level).items[previous.hook.captured]?.name ?? '宝物'}！本关 ${state.stageScore} / ${miningLevel(state.level).target} 分。`);
  else if (state.hook.captured !== null && previous.hook.captured === null) {
    const item = miningLevel(state.level).items[state.hook.captured];
    say(`抓到了${item.name}，值 ${item.value} 分。${item.speed < 110 ? '有点重，慢慢拉回来。' : '正在收回啦！'}`);
  } else if (state.hook.mode === 'retracting' && previous.hook.mode === 'extending') say('这次没抓到，钩爪正在回来。看准方向再试试。');
  if (state.phase !== previous.phase || state.hook.mode !== previous.hook.mode || state.score !== previous.score) persist(state.phase === 'won' ? 'complete' : 'game-save');
}
function frame(time) {
  frameId = null;
  if (!playable()) { pause('离开游戏时已暂停，回来后手动继续就好。'); return; }
  let remaining = lastTime === null ? 0 : Math.min(.05, Math.max(0, (time - lastTime) / 1000)); lastTime = time;
  let next = state;
  while (remaining > 0) { const dt = Math.min(remaining, 1 / 120); next = stepMining(next, dt); remaining = Math.max(0, remaining - dt); }
  accept(next); render();
  if (state.phase === 'running' && time - snapshotAt > 5000) { snapshotAt = time; persist(); }
  schedule();
}
function shape(points, fill, stroke = '#8e8060') {
  context.beginPath(); points.forEach(([x, y], i) => { if (i) context.lineTo(x, y); else context.moveTo(x, y); }); context.closePath(); context.fillStyle = fill; context.fill(); context.strokeStyle = stroke; context.lineWidth = 1.3; context.stroke();
}
function rounded(x, y, w, h, r, fill, stroke = null) {
  context.beginPath(); context.roundRect(x, y, w, h, r); context.fillStyle = fill; context.fill();
  if (stroke) { context.strokeStyle = stroke; context.lineWidth = 1.3; context.stroke(); }
}
function ellipse(x, y, rx, ry, fill, stroke = null, rotation = 0) {
  context.beginPath(); context.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2); context.fillStyle = fill; context.fill();
  if (stroke) { context.strokeStyle = stroke; context.lineWidth = 1.2; context.stroke(); }
}
function treasure(item, x = item.x, y = item.y, label = true) {
  const r = item.radius;
  context.save(); context.translate(x, y);
  if (['carrot', 'giant'].includes(item.kind)) {
    context.rotate(-.3);
    ellipse(-r * .22, -r * .66, r * .19, r * .52, '#9ab277', '#789160', -.5);
    ellipse(r * .17, -r * .65, r * .17, r * .48, '#b5c492', '#789160', .4);
    context.beginPath(); context.moveTo(-r * .48, -r * .24); context.quadraticCurveTo(0, -r * .55, r * .48, -r * .24); context.quadraticCurveTo(r * .52, r * .2, 0, r * .85); context.quadraticCurveTo(-r * .56, r * .24, -r * .48, -r * .24); context.fillStyle = '#e9a071'; context.fill(); context.strokeStyle = '#af7d55'; context.lineWidth = 1.4; context.stroke();
    context.beginPath(); context.moveTo(-r * .33, r * .06); context.lineTo(r * .03, r * .19); context.moveTo(r * .32, r * .33); context.lineTo(r * .02, r * .42); context.strokeStyle = '#c68458'; context.stroke();
  } else if (item.kind === 'gem') {
    shape([[-r, -r * .15], [-r * .55, -r * .8], [r * .5, -r * .8], [r, -r * .15], [0, r]], '#b2d1be', '#769d85');
    shape([[-r, -r * .15], [0, -r * .15], [0, r]], '#8fbea6', '#769d85');
    shape([[0, -r * .15], [r * .5, -r * .8], [r, -r * .15], [0, r]], '#cae1d2', '#769d85');
    context.strokeStyle = '#fffdf1'; context.beginPath(); context.moveTo(-3, -8); context.lineTo(-3, -2); context.moveTo(-6, -5); context.lineTo(0, -5); context.stroke();
  } else if (item.kind === 'chest') {
    rounded(-r, -r * .65, r * 2, r * 1.4, 4, '#be9870', '#8f7755');
    rounded(-r, -r * .65, r * 2, r * .57, 4, '#d7b18a', '#8f7755');
    context.fillStyle = '#ead399'; context.fillRect(-r * .64, -r * .6, 4, r * 1.3); context.fillRect(r * .48, -r * .6, 4, r * 1.3);
    rounded(-5, -3, 10, 12, 2, '#f1dca7', '#9d855a'); context.fillStyle = '#a68b5c'; context.font = '9px sans-serif'; context.textAlign = 'center'; context.fillText('✦', 0, 6);
  } else if (item.kind === 'stone') {
    shape([[-r, r * .2], [-r * .66, -r * .63], [r * .2, -r * .85], [r * .87, -r * .25], [r, r * .48], [r * .05, r * .7]], '#bab8a7', '#979783');
    shape([[-r * .66, -r * .63], [r * .2, -r * .85], [r * .15, -r * .12], [-r * .51, r * .25]], '#ccc9b7', '#b0af9a');
    ellipse(r * .34, r * .38, r * .34, r * .14, '#adb58f');
  } else {
    ellipse(0, 3, r * .82, r * .83, '#e1bcc7', '#b38d9b');
    shape([[-r * .55, -r * .7], [-r * .3, -r], [0, -r * .8], [r * .33, -r], [r * .55, -r * .7], [r * .3, -r * .35], [-r * .3, -r * .35]], '#f0d9dc', '#b38d9b');
    rounded(-r * .38, -r * .48, r * .76, 4, 2, '#adbb8b');
    context.fillStyle = '#fff5d9'; context.font = '15px sans-serif'; context.textAlign = 'center'; context.fillText('✦', 0, 8);
  }
  context.restore();
  if (label) { rounded(x - 15, y + r + 2, 30, 12, 4, '#fffaf0cc'); context.fillStyle = '#89775d'; context.textAlign = 'center'; context.font = '8px monospace'; context.fillText(item.value, x, y + r + 11); }
}
function rabbit() {
  // Helmet, overalls and hand-cranked reel: repo-native original vector art.
  ellipse(146, 70, 19, 14, '#fff9ef', '#a49b80');
  rounded(136, 62, 22, 15, 5, '#b1c597', '#84986d');
  ellipse(138, 21, 5, 15, '#fff9ef', '#a49b80', -.25); ellipse(153, 20, 5, 15, '#fff9ef', '#a49b80', .2);
  ellipse(138, 21, 2, 10, '#e6c2c7', null, -.25); ellipse(153, 20, 2, 10, '#e6c2c7', null, .2);
  ellipse(146, 45, 18, 15, '#fffaf1', '#a49b80');
  ellipse(140, 45, 1.8, 2.8, '#7f6c8e'); ellipse(152, 45, 1.8, 2.8, '#7f6c8e');
  ellipse(134, 51, 4, 2, '#ecc7cd'); ellipse(158, 51, 4, 2, '#ecc7cd');
  shape([[143, 51], [149, 51], [146, 54]], '#a98a81', '#a98a81');
  rounded(127, 32, 39, 7, 4, '#dfc887', '#a69563');
  ellipse(146, 31, 16, 8, '#ecd89d', '#a69563'); rounded(141, 27, 10, 8, 3, '#fff1bd', '#b5a478');
  rounded(119, 82, 87, 7, 3, '#c1b18d');
  ellipse(180, 73, 12, 12, '#d8cba5', '#9b8a61'); ellipse(180, 73, 5, 5, '#b5aa89', '#9b8a61');
  context.strokeStyle = '#927f5d'; context.lineWidth = 2; context.beginPath(); context.moveTo(189, 64); context.lineTo(197, 58); context.lineTo(200, 63); context.stroke();
  ellipse(164, 64, 7, 4, '#fffaf1', '#a49b80', -.5);
}
function paint() {
  if (!context) return;
  const level = miningLevel(state.level);
  context.clearRect(0, 0, 360, 440);
  context.fillStyle = '#f9f6e9'; context.fillRect(0, 0, 360, 440);
  context.fillStyle = '#f0e4cc'; context.fillRect(0, 108, 360, 332);
  context.fillStyle = '#e9dcc1'; context.fillRect(0, 220, 360, 220);
  context.fillStyle = '#e3d5b8'; context.fillRect(0, 345, 360, 95);
  context.fillStyle = '#cbbfa4';
  for (let y = 122; y < 440; y += 23) for (let x = 11 + (y % 5) * 3; x < 350; x += 29) { context.beginPath(); context.arc(x, y, .8, 0, Math.PI * 2); context.fill(); }
  context.fillStyle = '#c0cfa5'; context.fillRect(0, 98, 360, 10); context.fillStyle = '#9fb180'; context.fillRect(0, 98, 360, 3);
  context.font = '8px monospace'; context.textAlign = 'left'; context.fillStyle = '#a59b7d'; context.fillText('LITTLE RABBIT / BIG DISCOVERIES', 13, 17);
  context.textAlign = 'right'; context.fillText(`MINE 0${state.level}`, 345, 92);
  rabbit();
  const hook = state.hook;
  for (const item of level.items) if (!state.collected.includes(item.id) && item.id !== hook.captured) treasure(item);
  const point = hookPoint(hook);
  if (hook.mode === 'swing' && !['cleared', 'won', 'lost'].includes(state.phase)) {
    const end = hookPoint({ ...hook, length: hookLimit(hook.angle) });
    context.setLineDash([3, 7]); context.strokeStyle = '#aa9c7b'; context.lineWidth = 1; context.beginPath(); context.moveTo(point.x, point.y); context.lineTo(end.x, end.y); context.stroke(); context.setLineDash([]);
    const aim = aimedTreasure(state);
    if (aim) { context.strokeStyle = '#fcf8e7'; context.lineWidth = 2; context.beginPath(); context.arc(aim.x, aim.y, aim.radius + 5, 0, Math.PI * 2); context.stroke(); }
  }
  context.strokeStyle = '#9c875d'; context.lineWidth = 2; context.beginPath(); context.moveTo(MINING.originX, MINING.originY); context.lineTo(point.x, point.y); context.stroke();
  context.save(); context.translate(point.x, point.y); context.rotate(-hook.angle); context.strokeStyle = '#8a9278'; context.lineWidth = 2.5; context.lineCap = 'round';
  context.beginPath(); context.moveTo(0, -3); context.lineTo(-7, 3); context.lineTo(-5, 9); context.moveTo(0, -3); context.lineTo(7, 3); context.lineTo(5, 9); context.stroke(); context.restore();
  if (hook.captured !== null) treasure(level.items[hook.captured], point.x, point.y + level.items[hook.captured].radius * .6, false);
}
function render() {
  paint();
  const level = miningLevel(state.level), aim = state.hook.mode === 'swing' ? aimedTreasure(state) : null;
  const signature = `${state.phase}:${state.level}:${state.score}:${state.stageScore}:${Math.ceil(state.timeLeft)}:${best}:${state.hook.mode}:${state.hook.captured}:${aim?.id ?? ''}`;
  if (signature === rendered) return; rendered = signature;
  $('mining-score').textContent = state.score; $('mining-best').textContent = Math.max(best, state.score);
  $('mining-stage-score').textContent = `${state.stageScore} / ${level.target}`; $('mining-time').textContent = Math.ceil(state.timeLeft);
  $('mining-level').textContent = `${state.level} / 3`; $('mining-mine-name').textContent = level.name;
  $('mining-timer-fill').style.transform = `scaleX(${state.timeLeft / MINING.seconds})`;
  $('mining-timer').classList.toggle('is-low', state.timeLeft <= 10);
  $('mining-aim').textContent = state.hook.captured !== null ? `收回：${level.items[state.hook.captured].name}` : state.hook.mode === 'extending' ? '钩爪出发中…' : state.hook.mode === 'retracting' ? '空钩正在回来…' : aim ? `瞄准：${aim.name} · ${aim.value} 分` : '看准虚线，点一下放钩';
  playButton.textContent = { ready: '开始挖宝', running: '暂停一下', paused: '继续挖宝', cleared: '去下一关', won: '再挖一局', lost: '再试一次' }[state.phase];
  fireButton.disabled = state.phase !== 'running' || state.hook.mode !== 'swing';
  fireButton.textContent = state.phase !== 'running' ? '↓ 放下钩爪（先开始／继续）' : state.hook.mode === 'swing' ? '↓ 放下钩爪 · 空格 / 点击画布' : state.hook.mode === 'extending' ? '钩爪出发中…' : '正在收回，稍等一下…';
  $('mining-overlay').hidden = state.phase === 'running';
  $('mining-overlay-title').textContent = { ready: '地下藏着一点惊喜。', paused: '暂停一下，宝物会等你。', cleared: '这一片，挖到啦！', won: '满载而归的小兔。', lost: '再挖一次，也可以。' }[state.phase] ?? '';
  $('mining-overlay-note').textContent = { ready: `本关目标 ${level.target} 分 · 60 秒\n点开始，看准方向再放钩`, paused: `还剩 ${Math.ceil(state.timeLeft)} 秒 · 钩爪保持原位`, cleared: `本关 ${state.stageScore} 分 · 点「去下一关」`, won: `三关完成 · 本局 ${state.score} 分`, lost: `本局 ${state.score} 分 · 最高分已经保留` }[state.phase] ?? '';
  canvas.setAttribute('aria-label', `兔子挖宝，第 ${state.level} 关，目标 ${level.target} 分，已得 ${state.stageScore} 分，剩余 ${Math.ceil(state.timeLeft)} 秒`);
}
function resize() {
  if (!context) return;
  const ratio = Math.min(2, window.devicePixelRatio || 1); canvas.width = Math.round(360 * ratio); canvas.height = Math.round(440 * ratio); context.setTransform(ratio, 0, 0, ratio, 0, 0); render();
}
playButton.addEventListener('click', togglePlay); fireButton.addEventListener('click', fire); $('mining-reset').addEventListener('click', reset);
canvas.addEventListener('pointerdown', (event) => { if (event.isPrimary && event.button === 0) { event.preventDefault(); canvas.focus({ preventScroll: true }); if (['ready', 'paused'].includes(state.phase)) togglePlay(); else fire(); } });
canvas.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || ![' ', 'ArrowDown', 'p', 'P', 'Escape'].includes(event.key)) return;
  event.preventDefault(); if (event.repeat) return;
  if (event.key === 'Escape') pause();
  else if (event.key.toLowerCase() === 'p') togglePlay();
  else if (['ready', 'paused'].includes(state.phase)) togglePlay();
  else fire();
});
function updateActivity() { if (!playable()) pause('离开游戏时已暂停，回来后手动继续就好。'); }
document.addEventListener('arcade:game-change', updateActivity); document.addEventListener('visibilitychange', updateActivity);
document.addEventListener('focusin', event => { if (!panel.contains(event.target)) pause('离开游戏时已暂停，回来后手动继续就好。'); });
document.addEventListener('scroll', () => { if (state.phase !== 'running') return; const rect = canvas.getBoundingClientRect(); if (rect.bottom <= 0 || rect.top >= innerHeight) pause('藏宝地已经滚出视野，回来后再继续就好。'); }, { passive: true });
window.addEventListener('blur', () => pause('窗口失去焦点时已暂停，回来后手动继续。'));
document.addEventListener('arcade:before-export', () => persist());
window.addEventListener('pagehide', () => { pause('本局已经暂停，下次接着挖。'); store.flush(); });
window.addEventListener('pageshow', () => pause('已接上这片藏宝地，准备好再手动继续。')); window.addEventListener('resize', resize);
store.subscribe((save, event) => {
  best = save.stats.miningBest;
  if (event.reason === 'restore') { stop(); state = save.games.mining ? resumeMiningSnapshot(save.games.mining) : createMining(newRoundId()); rendered = ''; say(save.games.mining ? '宝物、钩爪和剩余时间都在。不会自动继续，准备好再出发。' : '每关 60 秒，看准方向抓宝物，达到目标就过关。'); }
  if (event.reason === 'restore' || event.reason === 'complete') render();
});
if (!context) { playButton.disabled = fireButton.disabled = true; say('这个浏览器暂不支持画布游戏，兔子迷宫和华容道仍可以玩。'); }
else { canvas.textContent = '空格或向下键放钩，P 暂停或继续，Escape 暂停。'; say(store.get().games.mining ? '已接上上次的藏宝地。不会自动继续，准备好再出发。' : '每关 60 秒，看准方向抓宝物，达到目标就过关。石头很重，优先找宝石吧。'); }
resize(); if (!store.get().games.mining) persist();
