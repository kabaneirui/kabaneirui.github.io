import './retro-ui.js?retro-v1';
import './pointer-effects-ui.js?aquarium-v1';
import './theme-ui.js?retro-v1';
import './music-ui.js?music-friend-v1';
import { createMaze, solveMaze, movePlayer } from './maze.js';
import { store } from './store.js';
import { newRoundId, puzzleHash, rewardCompletion } from './save-data.js';
import './pet-ui.js?sharing-community-v1';
import './minesweeper-ui.js?minesweeper-v1';
import './huarong-ui.js';
import './breakout-ui.js';
import './mining-ui.js';
import './linkup-ui.js';
import './coop-ui.js';
import './bubble-ui.js';
import './brawl-ui.js?result-v1';
import './rhythm-ui.js?doodle-fix-v1';
import './games.js';
import './lobby-ui.js?shelf-v1';
import './journal-ui.js?result-v1';

const $ = (id) => document.getElementById(id);
const board = $('maze-board');
let boardCells = [];
const drawButton = $('draw-mode');
const walkButton = $('walk-mode');
const solveButton = $('solve-game');
const sizeSelect = $('maze-size');
const status = $('game-status');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const savedMaze = store.get().games.maze;
let maze = savedMaze ? { size: savedMaze.size, cells: [...savedMaze.cells], start: savedMaze.size + 1, goal: savedMaze.size * (savedMaze.size - 2) + savedMaze.size - 2 } : createMaze(11);
let roundId = savedMaze?.roundId ?? newRoundId();
let originalCells = [...maze.cells];
let mode = 'draw';
let player = maze.start;
let steps = 0;
let trail = new Set();
let visited = new Set();
let phase = 'ready';
let runId = 0;
let startTime = null;
let endTime = null;
let painting = false;
let paintValue = 1;
let painted = new Set();
let focusedCell = maze.start;
let pendingClick = null;
let paintPointerId = null;

function say(message, kind = '') {
  status.textContent = message;
  status.className = `game-status ${kind}`;
}

function updateStats() {
  $('steps').textContent = steps;
  const total = startTime === null ? 0 : Math.floor(((endTime ?? performance.now()) - startTime) / 1000);
  $('elapsed').textContent = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function resetState(message = true) {
  runId++;
  roundId = newRoundId();
  phase = 'ready';
  player = maze.start;
  steps = 0;
  startTime = null;
  endTime = null;
  trail.clear();
  visited.clear();
  solveButton.disabled = false;
  $('start-label').textContent = mode === 'draw' ? '让兔子找路' : '给我一点提示';
  updateStats();
  if (message) say(mode === 'draw' ? '兔子准备好了。改改地图，或者直接出发！' : '用方向键 / WASD 或下方按钮，走到胡萝卜那里。');
}

function describeCell(index) {
  const place = `第 ${Math.floor(index / maze.size) + 1} 行，第 ${index % maze.size + 1} 列`;
  const content = index === player ? '兔子' : index === maze.goal ? '胡萝卜' : maze.cells[index] ? '墙壁' : '通路';
  return `${place}，${content}`;
}

function renderCell(index) {
  const cell = boardCells[index];
  cell.className = `maze-cell${maze.cells[index] ? ' wall' : ''}${visited.has(index) ? ' visited' : ''}${trail.has(index) ? ' trail' : ''}${index === player ? ' player' : ''}${index === maze.goal ? ' goal' : ''}`;
  cell.setAttribute('aria-label', describeCell(index));
  // Symbols are authored locally; no external image or font requests.
  const symbol = index === player ? 'rabbit' : index === maze.goal ? 'carrot' : null;
  cell.innerHTML = symbol ? `<svg aria-hidden="true"><use href="#${symbol}"/></svg>` : '';
}

function render() {
  for (let i = 0; i < maze.cells.length; i++) renderCell(i);
  updateStats();
}

function buildBoard() {
  board.style.setProperty('--size', maze.size);
  board.setAttribute('aria-rowcount', maze.size);
  board.setAttribute('aria-colcount', maze.size);
  focusedCell = maze.start;
  board.replaceChildren();
  boardCells = [];
  let row;
  for (let i = 0; i < maze.cells.length; i++) {
    if (i % maze.size === 0) {
      row = document.createElement('div');
      row.className = 'maze-row';
      row.setAttribute('role', 'row');
      board.appendChild(row);
    }
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.dataset.index = i;
    cell.setAttribute('role', 'gridcell');
    cell.setAttribute('aria-rowindex', Math.floor(i / maze.size) + 1);
    cell.setAttribute('aria-colindex', i % maze.size + 1);
    cell.tabIndex = i === focusedCell ? 0 : -1;
    row.appendChild(cell);
    boardCells.push(cell);
  }
  render();
}

function focusCell(index, focus = true) {
  boardCells[focusedCell]?.setAttribute('tabindex', '-1');
  focusedCell = index;
  boardCells[index].tabIndex = 0;
  if (focus) boardCells[index].focus({ preventScroll: true });
}

function editCell(index, value) {
  if (index === maze.start || index === maze.goal || painted.has(index)) return;
  painted.add(index);
  if (maze.cells[index] === value) return;
  if (phase !== 'ready' || steps || visited.size || trail.size) resetState(false);
  maze.cells[index] = value;
  originalCells = [...maze.cells];
  render();
  say('地图已修改。试试看，兔子还能找到路吗？');
  persistMaze();
}

function finish() {
  phase = 'won';
  endTime = performance.now();
  solveButton.disabled = false;
  $('start-label').textContent = mode === 'draw' ? '再看兔子走一次' : '再走一次';
  const shortest = solveMaze(maze).path.length - 1;
  say(mode === 'draw' ? `找到胡萝卜啦！最短路线 ${steps} 步。换张地图，再来一局？` : `找到胡萝卜啦！你走了 ${steps} 步${steps === shortest ? '，正好是最短路线！' : `，最短路线是 ${shortest} 步。`}`, 'success');
  render();
  store.update((save) => rewardCompletion(save, { game: 'maze', roundId, puzzleKey: `${puzzleHash(maze)}:${mode}`, steps }), 'complete');
  persistMaze();
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function autoSolve() {
  resetState(false);
  const { path, visited: explored } = solveMaze(maze);
  if (!path.length) {
    visited = new Set(explored);
    render();
    say('哎呀，路被堵住了。擦掉几堵墙，再让兔子试试吧。', 'error');
    persistMaze();
    return;
  }
  phase = 'running';
  solveButton.disabled = true;
  $('start-label').textContent = '兔子找路中…';
  startTime = performance.now();
  const thisRun = runId;
  say('兔子正在找最短的路，留下的绿色格子是它的足迹。');
  if (reducedMotion.matches) {
    visited = new Set(explored);
    trail = new Set(path);
    player = maze.goal;
    steps = path.length - 1;
    finish();
    return;
  }
  // Run a finite animation. Reset / new map / editing cancel using runId.
  for (let i = 1; i < path.length; i++) {
    await sleep(90);
    if (thisRun !== runId) return;
    trail.add(player);
    player = path[i];
    steps++;
    render();
  }
  finish();
}

function walk(direction) {
  if (mode !== 'walk' || phase === 'won') return;
  const next = movePlayer(maze, player, direction);
  if (next === player) return;
  if (startTime === null) startTime = performance.now();
  phase = 'running';
  visited.clear();
  trail.add(player);
  player = next;
  steps++;
  focusCell(player, board.contains(document.activeElement));
  render();
  if (player === maze.goal) finish();
  else { say('慢慢来，胡萝卜在等你。'); persistMaze(); }
}

function setMode(nextMode) {
  mode = nextMode;
  painting = false;
  pendingClick = null;
  drawButton.classList.toggle('is-active', mode === 'draw');
  walkButton.classList.toggle('is-active', mode === 'walk');
  drawButton.setAttribute('aria-pressed', String(mode === 'draw'));
  walkButton.setAttribute('aria-pressed', String(mode === 'walk'));
  $('dpad').hidden = mode !== 'walk';
  $('mode-instruction').textContent = mode === 'draw' ? '点击 / 拖动格子，添加或擦掉墙' : '用方向键 / WASD，陪兔子走到终点';
  board.setAttribute('aria-label', mode === 'draw' ? '兔子迷宫，方向键选择格子，空格修改墙壁' : '兔子迷宫，用方向键或 WASD 移动兔子');
  resetState();
  render();
  persistMaze();
}

function newMaze() {
  painting = false;
  pendingClick = null;
  maze = createMaze(Number(sizeSelect.value));
  originalCells = [...maze.cells];
  resetState();
  buildBoard();
  persistMaze();
}

drawButton.addEventListener('click', () => setMode('draw'));
walkButton.addEventListener('click', () => setMode('walk'));
$('new-maze').addEventListener('click', newMaze);
sizeSelect.addEventListener('change', newMaze);
$('reset-game').addEventListener('click', () => {
  maze.cells = [...originalCells];
  resetState();
  render();
  persistMaze();
});
solveButton.addEventListener('click', () => {
  if (mode === 'draw') autoSolve();
  else if (phase === 'won') {
    resetState();
    render();
    persistMaze();
  } else {
    const { path } = solveMaze({ ...maze, start: player });
    if (!path.length) return say('这张地图没有通路。切到「画个迷宫」，擦掉几堵墙吧。', 'error');
    visited = new Set(path);
    render();
    say(`浅绿色格子是一条通路。从这里到胡萝卜，还需要 ${path.length - 1} 步。`);
    persistMaze();
  }
});

board.addEventListener('pointerdown', (event) => {
  if (mode !== 'draw' || event.button !== 0) return;
  const cell = event.target.closest('[data-index]');
  if (!cell) return;
  event.preventDefault();
  const index = Number(cell.dataset.index);
  focusCell(index);
  painting = true;
  paintPointerId = event.pointerId;
  paintValue = maze.cells[index] ? 0 : 1;
  painted = new Set();
  pendingClick = index;
  board.setPointerCapture(event.pointerId);
  editCell(index, paintValue);
});
board.addEventListener('pointermove', (event) => {
  if (!painting || mode !== 'draw' || event.pointerId !== paintPointerId) return;
  const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-index]');
  if (cell && board.contains(cell)) editCell(Number(cell.dataset.index), paintValue);
});
function endPaint(event) {
  if (event.pointerId !== paintPointerId) return;
  painting = false;
  paintPointerId = null;
  if (board.hasPointerCapture(event.pointerId)) board.releasePointerCapture(event.pointerId);
}
board.addEventListener('pointerup', endPaint);
board.addEventListener('pointercancel', endPaint);
board.addEventListener('lostpointercapture', () => { painting = false; });
// Keyboard and assistive-technology activation doesn't dispatch pointerdown.
board.addEventListener('click', (event) => {
  const cell = event.target.closest('[data-index]');
  if (!cell || mode !== 'draw') return;
  const index = Number(cell.dataset.index);
  if (pendingClick !== null && event.detail !== 0) { pendingClick = null; return; }
  pendingClick = null;
  painted = new Set();
  editCell(index, maze.cells[index] ? 0 : 1);
});

const directions = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' };
board.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const direction = directions[event.key.toLowerCase()] ?? directions[event.key];
  if (!direction) return;
  event.preventDefault();
  if (mode === 'walk') { walk(direction); return; }
  const offsets = { up: -maze.size, down: maze.size, left: -1, right: 1 };
  const next = focusedCell + offsets[direction];
  if (next < 0 || next >= maze.cells.length) return;
  if ((direction === 'left' || direction === 'right') && Math.floor(next / maze.size) !== Math.floor(focusedCell / maze.size)) return;
  focusCell(next);
});
// Arrow keys also work while a game control is focused; page scrolling stays
// untouched outside the cabinet. Native selects keep their normal keyboard UI.
$('maze-game').addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (mode !== 'walk' || board.contains(event.target) || event.target.matches('select, option, input, textarea')) return;
  const direction = directions[event.key.toLowerCase()] ?? directions[event.key];
  if (direction) { event.preventDefault(); walk(direction); }
});
$('dpad').addEventListener('click', (event) => {
  const button = event.target.closest('[data-direction]');
  if (button) walk(button.dataset.direction);
});

// Pause hidden games as well as background tabs. Pending auto-play is canceled.
function updateMazeActivity() {
  if (document.hidden || $('maze-game').hidden) {
    if (phase === 'running') {
      if (mode === 'draw') { resetState(false); render(); say('刚才那局已停止。回来后可以重新出发。'); }
      else if (endTime === null) endTime = performance.now();
      persistMaze();
    }
  } else if (phase === 'running' && mode === 'walk' && endTime !== null) {
    startTime += performance.now() - endTime;
    endTime = null;
  }
}
document.addEventListener('visibilitychange', updateMazeActivity);
document.addEventListener('arcade:game-change', updateMazeActivity);
setInterval(() => { if (!$('maze-game').hidden && !document.hidden && startTime !== null && endTime === null) updateStats(); }, 250);
function mazeSnapshot() {
  const autoRunning = mode === 'draw' && phase === 'running';
  return {
    size: maze.size, cells: [...maze.cells], mode, phase: autoRunning ? 'ready' : phase,
    player: autoRunning ? maze.start : player, steps: autoRunning ? 0 : steps,
    trail: autoRunning ? [] : [...trail], visited: autoRunning ? [] : [...visited], roundId,
    elapsedMs: autoRunning || startTime === null ? 0 : Math.max(0, Math.floor((endTime ?? performance.now()) - startTime)),
  };
}
function persistMaze() { store.update((save) => { save.games.maze = mazeSnapshot(); }, 'game-save'); }
function restoreMaze(snapshot) {
  runId++;
  painting = false;
  pendingClick = null;
  const data = snapshot ?? null;
  maze = data ? { size: data.size, cells: [...data.cells], start: data.size + 1, goal: data.size * (data.size - 2) + data.size - 2 } : createMaze(11);
  originalCells = [...maze.cells];
  roundId = data?.roundId ?? newRoundId();
  mode = data?.mode ?? 'draw';
  player = data?.player ?? maze.start;
  steps = data?.steps ?? 0;
  trail = new Set(data?.trail ?? []);
  visited = new Set(data?.visited ?? []);
  phase = data?.phase ?? 'ready';
  // A partially played auto-animation is deliberately not resumed.
  if (mode === 'draw' && phase === 'running') { phase = 'ready'; player = maze.start; steps = 0; trail.clear(); visited.clear(); }
  const now = performance.now();
  startTime = phase === 'ready' ? null : now - (data?.elapsedMs ?? 0);
  endTime = phase === 'won' ? now : null;
  sizeSelect.value = String(maze.size);
  drawButton.classList.toggle('is-active', mode === 'draw');
  walkButton.classList.toggle('is-active', mode === 'walk');
  drawButton.setAttribute('aria-pressed', String(mode === 'draw'));
  walkButton.setAttribute('aria-pressed', String(mode === 'walk'));
  $('dpad').hidden = mode !== 'walk';
  $('mode-instruction').textContent = mode === 'draw' ? '点击 / 拖动格子，添加或擦掉墙' : '用方向键 / WASD，陪兔子走到终点';
  board.setAttribute('aria-label', mode === 'draw' ? '兔子迷宫，方向键选择格子，空格修改墙壁' : '兔子迷宫，用方向键或 WASD 移动兔子');
  solveButton.disabled = false;
  $('start-label').textContent = mode === 'draw' ? '让兔子找路' : phase === 'won' ? '再走一次' : '给我一点提示';
  buildBoard();
  say(data ? phase === 'won' ? '上次已经找到胡萝卜啦！换张地图，继续探险吧。' : '已接上上次的地图，慢慢玩。' : '兔子准备好了。改改地图，或者直接出发！', phase === 'won' ? 'success' : '');
  updateMazeActivity();
}
store.subscribe((save, event) => { if (event.reason === 'restore') restoreMaze(save.games.maze); });
document.addEventListener('arcade:before-export', persistMaze);
setInterval(() => { if (phase === 'running' && !$('maze-game').hidden && !document.hidden) persistMaze(); }, 5000);
$('year').textContent = new Date().getFullYear();
restoreMaze(savedMaze);
if (!savedMaze) persistMaze();
