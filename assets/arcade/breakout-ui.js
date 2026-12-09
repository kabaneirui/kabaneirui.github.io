import { BREAKOUT, breakoutBricks, createBreakout, setBreakoutPaddle, launchBreakout, pauseBreakout, resumeBreakoutSnapshot, stepBreakout } from './breakout.js';
import { store } from './store.js';
import { newRoundId, rewardCompletion } from './save-data.js';

const $ = (id) => document.getElementById(id);
const panel = $('breakout-game');
const canvas = $('breakout-board');
const context = canvas.getContext('2d');
const playButton = $('breakout-play');
const paddleInput = $('breakout-paddle');
let state = store.get().games.breakout ? resumeBreakoutSnapshot(store.get().games.breakout) : createBreakout(newRoundId());
let bestScore = store.get().stats.breakoutBest;
let frameId = null;
let lastTime = null;
let leftHeld = false, rightHeld = false, buttonDirection = 0;
let canvasPointer = null;
let buttonPointer = null;
let lastSnapshotAt = 0;
let lastRendered = '';
const playable = () => !panel.hidden && !document.hidden && document.hasFocus() && !document.querySelector('dialog[open]');
const direction = () => buttonDirection || Number(rightHeld) - Number(leftHeld);

function say(text) { $('breakout-status').textContent = text; }
function clearInput() { leftHeld = rightHeld = false; buttonDirection = 0; canvasPointer = buttonPointer = null; }
function stopFrame() { if (frameId !== null) cancelAnimationFrame(frameId); frameId = null; lastTime = null; }
function schedule() { if (context && playable() && (state.phase === 'running' || direction()) && frameId === null) frameId = requestAnimationFrame(frame); }
function persist(reason = 'game-save') {
  store.update((save) => {
    save.games.breakout = structuredClone(state);
    save.stats.breakoutBest = Math.max(save.stats.breakoutBest, state.score);
    if (state.phase === 'won') rewardCompletion(save, { game: 'breakout', roundId: state.roundId, puzzleKey: 'breakout:cozy', score: state.score });
  }, reason);
}
function pause(message = '已暂停。点继续或按空格，球才会接着动。') {
  if (state.phase === 'running') { state = pauseBreakout(state); say(message); persist(); }
  clearInput(); stopFrame(); render();
}
function togglePlay() {
  if (!context) return;
  if (state.phase === 'running') { pause(); return; }
  if (['won', 'lost'].includes(state.phase)) state = createBreakout(newRoundId());
  state = launchBreakout(state);
  clearInput(); lastTime = null;
  canvas.focus({ preventScroll: true });
  canvas.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  say('接住小球！左右移动挡板，P 或 Escape 暂停。');
  persist(); render(); schedule();
}
function reset() {
  clearInput(); stopFrame();
  state = createBreakout(newRoundId());
  say('新的一局准备好了，最高分仍然保留。调整挡板，再发球吧。');
  persist(); render();
}
function moveTo(x) { state = setBreakoutPaddle(state, x); render(); }
function accept(next) {
  const previous = state;
  state = next;
  if (state.level !== previous.level) say(`第 ${previous.level} 关清空啦！第 ${state.level} 关已准备好，点发球继续。`);
  else if (state.phase === 'won') say(`三关都接住啦！本局 ${state.score} 分。最高分和通关纪录已保存。`);
  else if (state.phase === 'lost') say(`本局结束，共 ${state.score} 分。最高分已保留，想再试一次也行。`);
  else if (state.lives < previous.lives) say(`没接住也没关系，还剩 ${state.lives} 次机会。调整挡板，再发球吧。`);
  if (state.phase !== 'running' && previous.phase === 'running') clearInput();
  if (state.score !== previous.score || state.phase !== previous.phase || state.level !== previous.level || state.lives !== previous.lives) persist(state.phase === 'won' ? 'complete' : 'game-save');
}
function frame(time) {
  frameId = null;
  if (!playable()) { pause('离开游戏时已暂停，回来后手动继续就好。'); return; }
  let remaining = lastTime === null ? 0 : Math.min(.05, Math.max(0, (time - lastTime) / 1000));
  lastTime = time;
  let next = state;
  // Bounded fixed substeps: a slow frame never fast-forwards the ball through the scene.
  while (remaining > 0) { const step = Math.min(remaining, 1 / 120); next = stepBreakout(next, step, direction()); remaining = Math.max(0, remaining - step); }
  accept(next); render();
  if (state.phase === 'running' && time - lastSnapshotAt > 5000) { lastSnapshotAt = time; persist(); }
  schedule();
}
function roundRect(x, y, width, height, radius, fill, stroke = null) {
  context.beginPath(); context.roundRect(x, y, width, height, radius);
  context.fillStyle = fill; context.fill();
  if (stroke) { context.strokeStyle = stroke; context.lineWidth = 1; context.stroke(); }
}
function paint() {
  if (!context) return;
  context.clearRect(0, 0, 360, 420);
  context.fillStyle = '#fbfaf2'; context.fillRect(0, 0, 360, 420);
  context.fillStyle = '#e4e8da';
  for (let y = 20; y < 410; y += 20) for (let x = 20; x < 350; x += 20) { context.beginPath(); context.arc(x, y, .7, 0, Math.PI * 2); context.fill(); }
  context.font = '9px monospace'; context.fillStyle = '#a7ae98'; context.textAlign = 'left'; context.fillText('COZY BREAK / NO RUSH', 17, 26);
  context.textAlign = 'right'; context.fillText(`STAGE 0${state.level}`, 342, 26);
  const colors = ['#dbcde8', '#e8bac6', '#eacc9e', '#b7cda5'];
  for (const brick of breakoutBricks(state.level)) {
    const hp = state.bricks[brick.id]; if (!hp) continue;
    roundRect(brick.x, brick.y, brick.width, brick.height, 4, colors[brick.row], '#b2bba044');
    context.fillStyle = '#fffaf4';
    for (let i = 0; i < hp; i++) { context.beginPath(); context.arc(brick.x + brick.width / 2 + (i - (hp - 1) / 2) * 6, brick.y + 7.5, 1.5, 0, Math.PI * 2); context.fill(); }
  }
  // Original local vector drawing, not a copied character or remote texture.
  const { x, y } = state.ball;
  context.strokeStyle = '#78926c'; context.lineWidth = 1.3;
  context.fillStyle = '#fffdf7';
  context.beginPath(); context.ellipse(x - 2.5, y - 5, 1.5, 4, -.3, 0, Math.PI * 2); context.ellipse(x + 2.5, y - 5, 1.5, 4, .3, 0, Math.PI * 2); context.fill(); context.stroke();
  context.beginPath(); context.arc(x, y, 6, 0, Math.PI * 2); context.fill(); context.stroke();
  context.fillStyle = '#78926c'; context.beginPath(); context.arc(x - 2, y, .8, 0, Math.PI * 2); context.arc(x + 2, y, .8, 0, Math.PI * 2); context.fill();
  roundRect(state.paddleX - 39, BREAKOUT.paddleY, 78, 11, 5, '#91ab7d', '#708b60');
  roundRect(state.paddleX - 26, BREAKOUT.paddleY + 2, 52, 2, 1, '#bed2aa');
  context.setLineDash([3, 5]); context.strokeStyle = '#d6dccc'; context.beginPath(); context.moveTo(15, 407); context.lineTo(345, 407); context.stroke(); context.setLineDash([]);
}
function render() {
  paint();
  const remaining = state.bricks.filter(Boolean).length;
  const signature = `${state.level}:${state.score}:${state.lives}:${state.phase}:${remaining}:${bestScore}`;
  if (lastRendered !== signature) {
    lastRendered = signature;
    $('breakout-score').textContent = state.score;
    $('breakout-best').textContent = Math.max(bestScore, state.score);
    $('breakout-level').textContent = `${state.level} / 3`;
    $('breakout-lives').textContent = state.lives;
    $('breakout-left').textContent = remaining;
    playButton.textContent = { ready: '发球，开始玩', running: '暂停一下', paused: '继续这一局', won: '再来一局', lost: '再试一次' }[state.phase];
    $('breakout-overlay').hidden = state.phase === 'running';
    $('breakout-overlay-title').textContent = { ready: state.level === 1 ? '先接住一点快乐。' : `第 ${state.level} 关，接着来。`, paused: '暂停一下，也没关系。', won: '全部接住啦！', lost: '再试一次，也可以。' }[state.phase] ?? '';
    $('breakout-overlay-note').textContent = { ready: '调整挡板，按空格或点「发球」', paused: '球会等你，点「继续」再出发', won: `三关完成 · ${state.score} 分`, lost: `本局 ${state.score} 分 · 最高分已经保留` }[state.phase] ?? '';
    canvas.setAttribute('aria-label', `打砖块，第 ${state.level} 关，${remaining} 块砖，得分 ${state.score}，剩余 ${state.lives} 次机会`);
  }
  if (document.activeElement !== paddleInput) paddleInput.value = String(Math.round(state.paddleX));
}
function resize() {
  if (!context) return;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(360 * ratio); canvas.height = Math.round(420 * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0); render();
}
playButton.addEventListener('click', togglePlay);
$('breakout-reset').addEventListener('click', reset);
paddleInput.addEventListener('input', () => { moveTo(Number(paddleInput.value)); });
paddleInput.addEventListener('change', () => persist());
canvas.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (!['arrowleft', 'arrowright', 'a', 'd', ' ', 'p', 'escape'].includes(key)) return;
  event.preventDefault();
  if (key === ' ' || key === 'p') { if (!event.repeat) togglePlay(); return; }
  if (key === 'escape') { pause(); return; }
  const toLeft = ['arrowleft', 'a'].includes(key);
  if (!event.repeat && !(toLeft ? leftHeld : rightHeld)) moveTo(state.paddleX + (toLeft ? -12 : 12));
  if (toLeft) leftHeld = true; else rightHeld = true;
  schedule();
});
document.addEventListener('keyup', (event) => {
  const wasHeld = leftHeld || rightHeld;
  if (['ArrowLeft', 'a', 'A'].includes(event.key)) leftHeld = false;
  if (['ArrowRight', 'd', 'D'].includes(event.key)) rightHeld = false;
  if (wasHeld && !direction() && state.phase !== 'running') { stopFrame(); persist(); }
});
function pointerPosition(event) {
  const rect = canvas.getBoundingClientRect();
  return (event.clientX - rect.left) / rect.width * BREAKOUT.width;
}
canvas.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  event.preventDefault(); canvas.focus({ preventScroll: true });
  canvasPointer = event.pointerId; canvas.setPointerCapture(event.pointerId); moveTo(pointerPosition(event));
});
canvas.addEventListener('pointermove', (event) => {
  if (event.isPrimary && (event.pointerType === 'mouse' || canvasPointer === event.pointerId)) moveTo(pointerPosition(event));
});
canvas.addEventListener('pointerleave', () => { if (canvasPointer === null && state.phase !== 'running') persist(); });
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, (event) => {
  if (canvasPointer === event.pointerId) { canvasPointer = null; persist(); }
});
for (const button of panel.querySelectorAll('[data-breakout-direction]')) {
  button.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault(); button.focus({ preventScroll: true }); button.setPointerCapture(event.pointerId);
    buttonPointer = event.pointerId; buttonDirection = Number(button.dataset.breakoutDirection);
    moveTo(state.paddleX + buttonDirection * 18); schedule();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, (event) => {
    if (buttonPointer === event.pointerId) { buttonPointer = null; buttonDirection = 0; if (state.phase !== 'running') stopFrame(); persist(); }
  });
  button.addEventListener('click', (event) => { if (event.detail === 0) { moveTo(state.paddleX + Number(button.dataset.breakoutDirection) * 24); persist(); } });
}
function updateActivity() { if (!playable()) pause('离开游戏时已暂停，回来后手动继续就好。'); }
document.addEventListener('arcade:game-change', updateActivity);
document.addEventListener('visibilitychange', updateActivity);
document.addEventListener('scroll', () => {
  if (state.phase !== 'running') return;
  const rect = canvas.getBoundingClientRect();
  if (rect.bottom <= 0 || rect.top >= window.innerHeight) pause('游戏已经滚出视野，回来后再继续就好。');
}, { passive: true });
window.addEventListener('blur', () => pause('窗口失去焦点时已暂停，回来后手动继续。'));
document.addEventListener('focusin', (event) => { if (!panel.contains(event.target)) pause('离开游戏时已暂停，回来后手动继续就好。'); });
document.addEventListener('arcade:before-export', () => { persist(); });
window.addEventListener('pagehide', () => { pause('本局已经暂停，下次接着玩。'); store.flush(); });
window.addEventListener('pageshow', () => { pause('已接上这一局，准备好再手动继续。'); });
window.addEventListener('resize', resize);
store.subscribe((save, event) => {
  bestScore = save.stats.breakoutBest;
  if (event.reason === 'restore') {
    clearInput(); stopFrame();
    state = save.games.breakout ? resumeBreakoutSnapshot(save.games.breakout) : createBreakout(newRoundId());
    lastRendered = '';
    say(save.games.breakout ? '上次的砖块、得分和机会都在。点发球／继续接着玩。' : '左右移动挡板接住小球，清空三关砖块。');
  }
  if (event.reason === 'restore' || event.reason === 'complete') render();
});
if (!context) { playButton.disabled = true; say('这个浏览器暂不支持画布游戏，其他两款小游戏仍可以玩。'); }
else { canvas.textContent = '左右键或 A D 控制挡板，空格发球或继续，P 或 Escape 暂停。'; say(store.get().games.breakout ? '已接上上次的砖块。不会自动发球，准备好再继续。' : '左右移动挡板接住小球，清空三关砖块。'); }
resize();
if (!store.get().games.breakout) persist();
