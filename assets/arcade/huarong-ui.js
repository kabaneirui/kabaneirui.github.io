import { createHuarong, movePiece, canMove, hasEscaped } from './huarong.js';
import { store } from './store.js';
import { MAX_UNDO, newRoundId, rewardCompletion } from './save-data.js';
import { createActiveClock } from './active-clock.js?runtime-v1';

const $ = (id) => document.getElementById(id);
const panel = $('huarong-game');
const board = $('huarong-board');
const level = $('huarong-level');
const status = $('huarong-status');
const hintButton = $('huarong-hint');
const undoButton = $('huarong-undo');
const directionNames = { up: '上', down: '下', left: '左', right: '右' };
const directionArrows = { up: '↑', down: '↓', left: '←', right: '→' };
const buttons = new Map();
let pieces = createHuarong();
let selected = 'cao';
let history = [];
let moveCount = 0;
let roundId = newRoundId();
let plan = null;
let hintedMove = null;
let worker = null;
let requestId = 0;
let hintTimeout = null;
let startTime = null;
let endTime = null;
let pausedAt = null;
let clockSuspended = false;
let drag = null;

function say(message, kind = '') {
  status.textContent = message;
  status.className = `game-status ${kind}`;
}

function updateTime() {
  const seconds = startTime === null ? 0 : Math.floor(((endTime ?? pausedAt ?? performance.now()) - startTime) / 1000);
  $('huarong-elapsed').textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  timeClock.sync(); saveClock.sync();
}

function render() {
  for (const piece of pieces) {
    const button = buttons.get(piece.id);
    button.style.gridColumn = `${piece.x + 1} / span ${piece.w}`;
    button.style.gridRow = `${piece.y + 1} / span ${piece.h}`;
    button.classList.toggle('is-selected', piece.id === selected);
    button.classList.toggle('is-hint', hintedMove?.id === piece.id);
    button.dataset.hint = hintedMove?.id === piece.id ? directionArrows[hintedMove.direction] : '';
    button.setAttribute('aria-pressed', String(piece.id === selected));
    button.setAttribute('aria-label', `${piece.name}，第 ${piece.y + 1} 行、第 ${piece.x + 1} 列，${piece.w} × ${piece.h} 棋子`);
  }
  $('huarong-steps').textContent = moveCount;
  const piece = pieces.find((p) => p.id === selected);
  $('huarong-selection').textContent = `已选：${piece.name}`;
  const won = hasEscaped(pieces);
  for (const button of panel.querySelectorAll('[data-slide]')) button.disabled = won || !canMove(pieces, selected, button.dataset.slide);
  undoButton.disabled = history.length === 0;
  hintButton.disabled = won || worker !== null;
  updateTime();
}

function cancelHint() {
  requestId++;
  worker?.terminate();
  worker = null;
  clearTimeout(hintTimeout);
  hintTimeout = null;
  $('huarong-hint-label').textContent = '提示下一步';
  hintButton.disabled = hasEscaped(pieces);
}

function selectPiece(id, focus = false) {
  if (!pieces.some((p) => p.id === id)) return;
  selected = id;
  if (hintedMove && hintedMove.id !== id) hintedMove = null;
  render();
  persistHuarong();
  if (focus) buttons.get(id).focus({ preventScroll: true });
  if (!hasEscaped(pieces) && !hintedMove) {
    const name = pieces.find((p) => p.id === id).name;
    const available = Object.keys(directionNames).filter((dir) => canMove(pieces, id, dir));
    say(available.length ? `选中了${name}。可以向${available.map((dir) => directionNames[dir]).join('、')}移动。` : `${name}暂时动不了。先挪开旁边的棋子吧。`);
  }
}

function slide(direction, announceBlocked = true) {
  if (hasEscaped(pieces)) return false;
  const next = movePiece(pieces, selected, direction);
  if (!next) {
    if (announceBlocked) say('这边没有空位。棋子不能重叠，也不能越过边框。');
    return false;
  }
  cancelHint();
  if (startTime === null) startTime = performance.now();
  if (plan?.[0]?.id === selected && plan[0].direction === direction) plan.shift();
  else plan = null;
  history.push(pieces);
  if (history.length > MAX_UNDO) history.shift();
  moveCount++;
  pieces = next;
  hintedMove = null;
  if (hasEscaped(pieces)) {
    endTime = performance.now();
    store.update((save) => rewardCompletion(save, { game: 'huarong', roundId, puzzleKey: `huarong:${level.value}`, steps: moveCount, level: level.value }), 'complete');
    say(`解围成功！你用 ${moveCount} 步把曹操送到了出口。可以悔一步，或换个布局再挑战。`, 'success');
  } else {
    say(`${pieces.find((p) => p.id === selected).name}向${directionNames[direction]}移动了一格。慢慢来，总有办法。`);
  }
  render();
  persistHuarong();
  return true;
}

function showHint() {
  if (!plan?.length || hasEscaped(pieces)) return;
  hintedMove = plan[0];
  selected = hintedMove.id;
  render();
  const name = pieces.find((p) => p.id === selected).name;
  say(`试试把${name}向${directionNames[hintedMove.direction]}移动一格（${directionArrows[hintedMove.direction]}）。高亮的棋子就是下一步。`);
}

function requestHint() {
  if (hasEscaped(pieces)) return;
  if (plan?.length) { showHint(); return; }
  cancelHint();
  const currentRequest = requestId;
  say('正在想一条解围路线，棋盘仍然可以操作…');
  $('huarong-hint-label').textContent = '想一想…';
  try {
    worker = new Worker(new URL('./huarong-worker.js', import.meta.url), { type: 'module' });
    hintButton.disabled = true;
    worker.addEventListener('message', ({ data }) => {
      if (data.requestId !== requestId) return;
      cancelHint();
      plan = data.path;
      if (plan?.length) showHint();
      else say(data.reason === 'limit' ? '这局需要再想一想。先挪挪棋子，稍后再试提示。' : '暂时没找到路线。可以悔一步，或者重来。');
    });
    worker.addEventListener('error', () => {
      if (currentRequest !== requestId) return;
      cancelHint();
      say('提示暂时不可用，不过可以继续玩。你也可以先试试入门布局。');
    });
    worker.postMessage({ requestId: currentRequest, pieces });
    hintTimeout = setTimeout(() => {
      if (currentRequest !== requestId) return;
      cancelHint();
      say('这次思考有点久，已停止提示计算。可以继续玩，或稍后再试。');
    }, 8000);
  } catch {
    cancelHint();
    say('浏览器暂不支持提示计算，可以正常移动棋子。');
  }
}

function reset() {
  cancelHint();
  pieces = createHuarong(level.value);
  selected = 'cao';
  history = [];
  moveCount = 0;
  roundId = newRoundId();
  plan = null;
  hintedMove = null;
  drag = null;
  startTime = endTime = pausedAt = null;
  say(level.value === 'practice' ? '离出口不远了！先挪开出口旁的棋子，再移动曹操。' : '移动棋子，给曹操腾出通向下方出口的路。');
  render();
  persistHuarong();
}

function undo() {
  if (!history.length) return;
  cancelHint();
  pieces = history.pop();
  moveCount--;
  plan = null;
  hintedMove = null;
  if (endTime !== null) startTime += performance.now() - endTime;
  endTime = null;
  say('已退回上一步。换个方向，再想想看。');
  render();
  persistHuarong();
}

for (const piece of pieces) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `huarong-piece ${piece.id === 'cao' ? 'piece-cao' : piece.w === 1 && piece.h === 1 ? 'piece-soldier' : 'piece-general'}${piece.h === 2 && piece.w === 1 ? ' piece-vertical' : ''}`;
  button.dataset.piece = piece.id;
  button.innerHTML = `<span class="piece-name">${piece.name}</span><span class="piece-decoration" aria-hidden="true">${piece.id === 'cao' ? '主公' : piece.id === 'guan' ? '横刀' : piece.id.startsWith('soldier') ? '卒' : '将'}</span>`;
  button.addEventListener('click', () => selectPiece(piece.id));
  board.appendChild(button);
  buttons.set(piece.id, button);
}

board.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || hasEscaped(pieces)) return;
  const button = event.target.closest('[data-piece]');
  if (!button) return;
  event.preventDefault();
  selectPiece(button.dataset.piece, true);
  const rect = board.getBoundingClientRect();
  drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, cell: (rect.width - 10) / 4 };
  button.setPointerCapture(event.pointerId);
});
board.addEventListener('pointermove', (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  for (let i = 0; i < 4; i++) {
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    const horizontal = Math.abs(dx) > Math.abs(dy);
    const delta = horizontal ? dx : dy;
    if (Math.abs(delta) < drag.cell * 0.7) break;
    const direction = horizontal ? delta > 0 ? 'right' : 'left' : delta > 0 ? 'down' : 'up';
    if (!slide(direction, false)) break;
    if (horizontal) drag.x += Math.sign(delta) * drag.cell;
    else drag.y += Math.sign(delta) * drag.cell;
  }
});
function stopDrag(event) {
  if (event.pointerId !== drag?.pointerId) return;
  drag = null;
}
board.addEventListener('pointerup', stopDrag);
board.addEventListener('pointercancel', stopDrag);
board.addEventListener('lostpointercapture', stopDrag);

const keyDirections = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' };
panel.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.target.matches('select, option')) return;
  const direction = keyDirections[event.key] ?? keyDirections[event.key.toLowerCase()];
  if (direction) {
    event.preventDefault();
    const piece = event.target.closest('[data-piece]');
    if (piece && piece.dataset.piece !== selected) selectPiece(piece.dataset.piece);
    slide(direction);
  }
});
panel.querySelector('.huarong-controls').addEventListener('click', (event) => {
  const button = event.target.closest('[data-slide]');
  if (button) slide(button.dataset.slide);
});
hintButton.addEventListener('click', requestHint);
undoButton.addEventListener('click', undo);
$('huarong-reset').addEventListener('click', reset);
level.addEventListener('change', reset);

function updateActivity() {
  if (clockSuspended || panel.hidden || document.hidden) {
    if (startTime !== null && endTime === null && pausedAt === null) pausedAt = performance.now();
    if (worker) { cancelHint(); say('已停止提示计算。回来后可以继续玩。'); }
    drag = null;
    if (startTime !== null) persistHuarong();
  } else if (pausedAt !== null) {
    startTime += performance.now() - pausedAt;
    pausedAt = null;
  }
  timeClock.sync(); saveClock.sync();
}
document.addEventListener('arcade:game-change', updateActivity);
document.addEventListener('visibilitychange', updateActivity);
window.addEventListener('pagehide', () => { clockSuspended = true; updateActivity(); });
window.addEventListener('pageshow', () => { clockSuspended = false; updateActivity(); });
function huarongSnapshot() {
  return { level: level.value, pieces: structuredClone(pieces), selected, history: structuredClone(history), steps: moveCount, roundId, elapsedMs: startTime === null ? 0 : Math.max(0, Math.floor((endTime ?? pausedAt ?? performance.now()) - startTime)) };
}
function persistHuarong() { store.update((save) => { save.games.huarong = huarongSnapshot(); }, 'game-save'); }
function restoreHuarong(data) {
  cancelHint();
  level.value = data?.level ?? 'classic';
  pieces = data ? structuredClone(data.pieces) : createHuarong();
  selected = data?.selected ?? 'cao';
  history = data ? structuredClone(data.history) : [];
  moveCount = data?.steps ?? 0;
  roundId = data?.roundId ?? newRoundId();
  plan = hintedMove = drag = null;
  const now = performance.now();
  startTime = moveCount > 0 || data?.elapsedMs > 0 ? now - (data?.elapsedMs ?? 0) : null;
  endTime = hasEscaped(pieces) ? now : null;
  pausedAt = startTime !== null && endTime === null && (clockSuspended || panel.hidden || document.hidden) ? now : null;
  say(data ? hasEscaped(pieces) ? '上次已经解围成功！可以换个布局继续挑战。' : '上次的棋盘和悔棋记录都在，接着想想看。' : '移动棋子，给曹操腾出通向下方出口的路。', hasEscaped(pieces) ? 'success' : '');
  render();
}
store.subscribe((save, event) => { if (event.reason === 'restore') restoreHuarong(save.games.huarong); });
document.addEventListener('arcade:before-export', persistHuarong);
const clockAllowed = () => !clockSuspended && !panel.hidden && !document.hidden && startTime !== null && endTime === null && pausedAt === null;
const timeClock = createActiveClock({ allowed: clockAllowed, onTick: updateTime });
const saveClock = createActiveClock({ allowed: clockAllowed, onTick: persistHuarong, interval: 5000 });
const savedHuarong = store.get().games.huarong;
restoreHuarong(savedHuarong);
if (!savedHuarong) persistHuarong();
