import { MINE_LEVELS, createMinesweeper, mineLevel, mineNumbers, mineSafeCount, mineFlagCount, revealMinesweeper, flagMinesweeper, chordMinesweeper, pauseMinesweeper, resumeMinesweeper, stepMinesweeper, mineSnapshot, formatMineTime } from './minesweeper.js';
import { store } from './store.js';
import { newRoundId, rewardCompletion } from './save-data.js';
const $ = id => document.getElementById(id);
const panel = $('minesweeper-game'), board = $('minesweeper-board'), levelSelect = $('minesweeper-level');
const art = '/assets/arcade/retro-art/minesweeper/';
let state = store.get().games.minesweeper ? mineSnapshot(store.get().games.minesweeper) : createMinesweeper('sprout', newRoundId());
let best = store.get().stats.minesweeperBest, tiles = [], focused = 0, timer = null, lastTime = null, savedAt = 0;
let receipt = null;
const playable = () => !panel.hidden && !document.hidden && document.hasFocus() && !document.querySelector('dialog[open]');
const say = text => { $('minesweeper-status').textContent = text; };
function tick(now = performance.now()) {
  if (state.phase === 'playing' && lastTime !== null) state = stepMinesweeper(state, Math.max(0, now - lastTime));
  lastTime = state.phase === 'playing' ? now : null;
}
function stop() { clearTimeout(timer); timer = null; lastTime = null; }
function persist(reason = 'game-save') {
  tick();
  const snapshot = mineSnapshot(state);
  store.update(save => {
    save.games.minesweeper = snapshot;
    if (state.phase !== 'won') return;
    const beforeCoins = save.pet.coins, beforeXp = save.pet.growth.xp, previous = save.stats.minesweeperBest[state.level];
    const completed = rewardCompletion(save, { game: 'minesweeper', roundId: state.roundId, puzzleKey: `minesweeper:${state.level}`, steps: mineSafeCount(state), level: state.level, elapsedMs: snapshot.elapsedMs });
    if (completed) receipt = { coins: save.pet.coins - beforeCoins, xp: save.pet.growth.xp - beforeXp, newBest: previous === null || snapshot.elapsedMs < previous };
  }, reason);
}
function schedule() {
  if (timer !== null || state.phase !== 'playing' || !playable()) return;
  timer = setTimeout(() => {
    timer = null;
    if (!playable()) { pause('离开时已暂停，回来手动继续，不补算离线时间。'); return; }
    tick(); renderTime();
    if (performance.now() - savedAt >= 5000) { savedAt = performance.now(); persist(); }
    schedule();
  }, 250);
}
function renderTime() { $('minesweeper-time').textContent = formatMineTime(state.elapsedMs); }
function focusTile(index, move = true) {
  tiles[focused]?.setAttribute('tabindex', '-1'); focused = index;
  tiles[index].tabIndex = state.phase === 'paused' ? -1 : 0;
  if (move) tiles[index].focus({ preventScroll: true });
}
function buildBoard() {
  const { cols, rows } = mineLevel(state.level);
  board.replaceChildren(); tiles = []; focused = 0;
  board.style.setProperty('--mine-cols', cols);
  board.classList.toggle('is-small', cols === 9);
  board.setAttribute('aria-rowcount', rows); board.setAttribute('aria-colcount', cols);
  for (let index = 0; index < cols * rows; index++) {
    if (index % cols === 0) { const row = document.createElement('div'); row.className = 'mine-row'; row.setAttribute('role', 'row'); board.appendChild(row); }
    const tile = document.createElement('button'); tile.type = 'button'; tile.dataset.mineIndex = index;
    tile.setAttribute('role', 'gridcell'); tile.setAttribute('aria-rowindex', Math.floor(index / cols) + 1); tile.setAttribute('aria-colindex', index % cols + 1);
    board.lastElementChild.appendChild(tile); tiles.push(tile);
  }
  levelSelect.value = state.level;
  $('minesweeper-scroll').scrollLeft = 0; $('minesweeper-scroll').scrollTop = 0;
  render();
}
function render() {
  const { cols, rows, mines } = mineLevel(state.level), numbers = mineNumbers(state);
  const safeCount = mineSafeCount(state);
  const ended = ['won', 'lost'].includes(state.phase), paused = state.phase === 'paused';
  board.inert = paused;
  board.setAttribute('aria-label', `胡萝卜扫雷，${rows} 行 ${cols} 列，${paused ? '已暂停' : state.phase === 'won' ? '已完成' : state.phase === 'lost' ? '本局结束' : state.phase === 'ready' ? '尚未开始' : '游玩中'}`);
  for (let index = 0; index < tiles.length; index++) {
    const tile = tiles[index], open = state.revealed[index], flag = state.flags[index];
    const hole = numbers[index] === -1 && (open || ended), wrong = state.phase === 'lost' && flag && numbers[index] !== -1;
    tile.className = `mine-cell${open || hole ? ' is-open' : ''}${index === state.exploded ? ' is-exploded' : ''}${wrong ? ' is-wrong' : ''}`;
    tile.dataset.number = open && numbers[index] > 0 ? numbers[index] : '';
    tile.tabIndex = !paused && index === focused ? 0 : -1;
    tile.setAttribute('aria-disabled', String(paused || ended));
    const label = hole ? index === state.exploded ? '踩到的地洞' : flag ? '已正确标记的地洞' : '地洞' : wrong ? '插错的胡萝卜旗' : flag ? '已插胡萝卜旗' : open ? numbers[index] ? `周围 ${numbers[index]} 个地洞` : '空白，周围没有地洞' : '未翻开';
    tile.setAttribute('aria-label', `第 ${Math.floor(index / cols) + 1} 行，第 ${index % cols + 1} 列，${label}`);
    const icon = flag ? 'carrot' : hole ? 'hole' : null;
    const signature = `${icon}:${open && numbers[index] > 0 ? numbers[index] : ''}`;
    if (tile.dataset.face !== signature) {
      tile.dataset.face = signature;
      if (icon) { const img = document.createElement('img'); img.src = `${art}${icon}.svg`; img.alt = ''; img.width = img.height = 24; tile.replaceChildren(img); }
      else tile.textContent = open && numbers[index] > 0 ? String(numbers[index]) : '';
    }
  }
  $('minesweeper-flags').textContent = String(mines - mineFlagCount(state)).padStart(3, '0');
  $('minesweeper-progress').textContent = `已翻 ${safeCount} / ${cols * rows - mines} 格`;
  $('minesweeper-best').textContent = `本档最快 ${formatMineTime(best[state.level])}`;
  $('minesweeper-scroll-note').textContent = cols > 9 ? '大菜园可左右滑动 / 方向键选格' : '首点和周围八格安全';
  $('minesweeper-face-icon').src = `${art}${state.phase === 'won' ? 'rabbit-win' : state.phase === 'lost' ? 'rabbit-lost' : 'rabbit'}.svg`;
  for (const [mode, id] of [['reveal', 'minesweeper-reveal-mode'], ['flag', 'minesweeper-flag-mode']]) $(id).setAttribute('aria-pressed', String(state.mode === mode));
  $('minesweeper-play').disabled = state.phase === 'ready';
  $('minesweeper-play').textContent = { ready: '翻开一格开始', playing: '暂停一下', paused: '继续这一园', won: '再开一园', lost: '再试一园' }[state.phase];
  $('minesweeper-overlay').hidden = !paused;
  $('minesweeper-result').hidden = !ended;
  $('minesweeper-result').classList.toggle('is-won', state.phase === 'won');
  if (ended) {
    const won = state.phase === 'won';
    $('minesweeper-result-eyebrow').textContent = won ? 'A LITTLE GARDEN, WELL EXPLORED' : 'NO PRESSURE / TRY ANOTHER PATCH';
    $('minesweeper-result-title').textContent = won ? '这一园，安全收好啦！' : '碰到地洞啦，也没关系。';
    $('minesweeper-result-note').textContent = won ? `${MINE_LEVELS[state.level].name} · 用时 ${formatMineTime(state.elapsedMs)}${receipt?.newBest ? ' · 新的个人纪录！' : ''}。通关与最佳用时已记入本地存档。` : '可以看看地洞的位置；打叉的胡萝卜旗插错了。失败不扣币，也不消耗小兔体力。';
    $('minesweeper-result-reward').textContent = !won ? '小兔陪你再试一园，已有纪录都保留。' : receipt && (receipt.coins || receipt.xp) ? `本次获得：胡萝卜币 +${receipt.coins} · 亲密度 +${receipt.xp}。` : '奖励按每档首次完成领取，刷新和重玩不会重复发放。';
  }
  renderTime();
}
function pause(message = '已暂停。格子和用时都在，准备好再继续。') {
  if (state.phase === 'playing') { tick(); state = pauseMinesweeper(state); say(message); persist(); }
  stop(); render();
  if (state.phase === 'paused' && !panel.hidden && board.contains(document.activeElement)) $('minesweeper-resume').focus({ preventScroll: true });
}
function togglePlay() {
  if (!playable()) return;
  if (state.phase === 'playing') { pause(); return; }
  if (['won', 'lost'].includes(state.phase)) { reset(); return; }
  if (state.phase !== 'paused') return;
  state = resumeMinesweeper(state); lastTime = performance.now();
  say('继续这一园。数字是周围地洞数，插好旗后可以再点数字快速翻开。');
  render(); focusTile(focused); persist(); schedule();
}
function reset(level = levelSelect.value) {
  stop(); receipt = null; state = createMinesweeper(level, newRoundId());
  say('新菜园准备好了。第一下和周围八格安全，最佳用时保留。');
  buildBoard(); persist();
}
function setMode(mode) {
  state = { ...state, mode };
  say(mode === 'flag' ? '插旗模式：点格子插上或拔掉胡萝卜旗，不会翻开地洞。' : '翻开模式：点未标记的格子；再点数字可以尝试快速翻开邻格。');
  render(); persist();
}
function act(index, flag = state.mode === 'flag') {
  if (!playable() || !['ready', 'playing'].includes(state.phase)) return;
  tick();
  const next = flag ? flagMinesweeper(state, index) : state.revealed[index] ? chordMinesweeper(state, index) : revealMinesweeper(state, index);
  focusTile(index, false);
  if (next === state) {
    if (flag && !state.flags[index] && mineFlagCount(state) >= mineLevel(state.level).mines) say('胡萝卜旗已用满，可以先拔掉一根再标记。');
    else if (!flag && state.revealed[index]) say('快速翻开需要周围旗数等于这个数字；记得确认旗的位置。');
    return;
  }
  state = next;
  if (state.phase === 'playing') {
    lastTime = performance.now();
    say(flag ? state.flags[index] ? '插好一根胡萝卜旗。标记只是你的判断，数字会给你线索。' : '胡萝卜旗拔掉了，这个格子可以继续翻开。' : '数字表示周围八格的地洞数。慢慢推理，不用赶。');
  } else if (state.phase === 'won') { stop(); say('这一园安全收好啦！通关和个人最佳用时已记入本地存档。'); }
  else if (state.phase === 'lost') { stop(); say('踩到地洞啦，失败不扣币。可以看看布局，再开一园。'); }
  persist(state.phase === 'won' ? 'complete' : 'game-save'); render(); schedule();
}
board.addEventListener('click', event => { const tile = event.target.closest('[data-mine-index]'); if (tile && board.contains(tile)) act(Number(tile.dataset.mineIndex)); });
board.addEventListener('contextmenu', event => { const tile = event.target.closest('[data-mine-index]'); if (tile && board.contains(tile)) { event.preventDefault(); act(Number(tile.dataset.mineIndex), true); } });
board.addEventListener('focusin', event => { const tile = event.target.closest('[data-mine-index]'); if (tile) focusTile(Number(tile.dataset.mineIndex), false); });
board.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const { cols, rows } = mineLevel(state.level), row = Math.floor(focused / cols), col = focused % cols;
  const movement = { ArrowUp: [Math.max(0, row - 1), col], ArrowDown: [Math.min(rows - 1, row + 1), col], ArrowLeft: [row, Math.max(0, col - 1)], ArrowRight: [row, Math.min(cols - 1, col + 1)] };
  if (movement[event.key]) {
    event.preventDefault(); const [r, c] = movement[event.key]; focusTile(r * cols + c);
    tiles[focused].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  } else if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); focusTile(event.key === 'Home' ? row * cols : (row + 1) * cols - 1); tiles[focused].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); }
  else if (event.key.toLowerCase() === 'f') { event.preventDefault(); if (!event.repeat) act(focused, true); }
  else if (event.repeat && (event.key === ' ' || event.key === 'Enter')) event.preventDefault();
});
panel.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.target.matches('select, option, input, textarea')) return;
  if (event.key === 'Escape') { event.preventDefault(); pause(); }
  if (event.key.toLowerCase() === 'p') { event.preventDefault(); if (!event.repeat) togglePlay(); }
});
$('minesweeper-reveal-mode').addEventListener('click', () => setMode('reveal'));
$('minesweeper-flag-mode').addEventListener('click', () => setMode('flag'));
$('minesweeper-play').addEventListener('click', togglePlay); $('minesweeper-resume').addEventListener('click', togglePlay);
$('minesweeper-face').addEventListener('click', () => reset()); $('minesweeper-reset').addEventListener('click', () => reset());
levelSelect.addEventListener('change', () => reset());
function updateActivity() { if (!playable()) pause('离开时已暂停，回来手动继续。格子和用时都会等你。'); }
document.addEventListener('arcade:game-change', updateActivity); document.addEventListener('visibilitychange', updateActivity);
document.addEventListener('focusin', updateActivity);
window.addEventListener('blur', () => pause('窗口失去焦点时已暂停，回来手动继续。'));
document.addEventListener('arcade:before-export', () => { pause('本局已暂停并保留，备份包含当前布局和用时。'); persist(); });
window.addEventListener('pagehide', () => { pause(); store.flush(); });
window.addEventListener('pageshow', () => { if (state.phase === 'playing') pause(); });
store.subscribe((save, event) => {
  best = save.stats.minesweeperBest;
  if (event.reason === 'restore') {
    stop(); receipt = null; state = save.games.minesweeper ? mineSnapshot(save.games.minesweeper) : createMinesweeper('sprout', newRoundId());
    buildBoard(); say(save.games.minesweeper ? '已接上上次的格子、旗和用时。准备好再继续，不会自动开始。' : '第一下放心翻开，数字是周围八格的地洞数。');
  } else if (event.reason === 'complete') render();
});
buildBoard();
if (store.get().games.minesweeper) say(['won', 'lost'].includes(state.phase) ? '已接上上局结果，纪录保留。可以看看布局，或再开一园。' : '已接上上次的菜园；格子、旗和用时都在，准备好再继续。');
