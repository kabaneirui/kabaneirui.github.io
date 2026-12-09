import { LINK_TILES, linkLevel, createLinkup, startLinkup, pauseLinkup, stepLinkup, selectLinkTile, hintLinkup, shuffleLinkup, findLinkPair, resumeLinkupSnapshot, formatLinkTime } from './linkup.js';
import { store } from './store.js';
import { newRoundId, rewardCompletion } from './save-data.js';

const $ = id => document.getElementById(id);
const panel = $('linkup-game'), board = $('linkup-board'), stage = $('linkup-stage');
const playButton = $('linkup-play'), levelSelect = $('linkup-level');
const symbols = ['', 'carrot', 'rabbit', 'link-strawberry', 'link-leaf', 'link-mushroom', 'link-star', 'link-moon', 'link-yarn'];
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let state = store.get().games.linkup ? resumeLinkupSnapshot(store.get().games.linkup) : createLinkup('sprout', newRoundId());
let best = store.get().stats.linkupBest;
let tiles = [], focused = 0, hinted = [], busy = false, lineTimer = null;
let frameId = null, lastTime = null, snapshotAt = 0, renderedSecond = -1;
const playable = () => !panel.hidden && !document.hidden && document.hasFocus() && !document.querySelector('dialog[open]');
const say = text => { $('linkup-status').textContent = text; };
function tick(now = performance.now()) {
  if (state.phase === 'playing' && lastTime !== null) state = stepLinkup(state, Math.min(100, Math.max(0, now - lastTime)));
  lastTime = state.phase === 'playing' ? now : null;
}
function persist(reason = 'game-save') {
  tick();
  const snapshot = { ...structuredClone(state), elapsedMs: Math.floor(state.elapsedMs) };
  store.update(save => {
    save.games.linkup = snapshot;
    if (state.phase === 'won') rewardCompletion(save, { game: 'linkup', roundId: state.roundId, puzzleKey: `linkup:${state.level}`, steps: state.pairs, level: state.level, elapsedMs: snapshot.elapsedMs });
  }, reason);
}
function stop() { if (frameId !== null) cancelAnimationFrame(frameId); frameId = null; lastTime = null; }
function clearLine() { clearTimeout(lineTimer); lineTimer = null; busy = false; $('linkup-route').setAttribute('points', ''); }
function drawLine(path) {
  clearLine();
  if (reducedMotion.matches) return;
  busy = true;
  $('linkup-route').setAttribute('points', path.map(point => `${point.col + .5},${point.row + .5}`).join(' '));
  lineTimer = setTimeout(() => { clearLine(); render(); }, 300);
}
function schedule() { if (playable() && state.phase === 'playing' && frameId === null) frameId = requestAnimationFrame(frame); }
function frame(now) {
  frameId = null;
  if (!playable()) { pause('离开游戏时已暂停。回来后点继续，接着收小菜园。'); return; }
  tick(now); renderTime();
  if (now - snapshotAt >= 5000) { snapshotAt = now; persist(); }
  schedule();
}
function renderTime() {
  const second = Math.floor(state.elapsedMs / 1000);
  if (second === renderedSecond) return;
  renderedSecond = second; $('linkup-time').textContent = formatLinkTime(state.elapsedMs);
}
function focusTile(index, moveFocus = true) {
  if (!state.cells[index]) return;
  tiles[focused]?.setAttribute('tabindex', '-1'); focused = index;
  tiles[index].tabIndex = 0;
  if (moveFocus) tiles[index].focus({ preventScroll: true });
}
function buildBoard() {
  const { cols, rows } = linkLevel(state.level);
  board.style.setProperty('--link-cols', cols + 2); board.style.setProperty('--link-rows', rows + 2);
  board.setAttribute('aria-rowcount', rows); board.setAttribute('aria-colcount', cols);
  $('linkup-line').setAttribute('viewBox', `0 0 ${cols + 2} ${rows + 2}`);
  board.replaceChildren(); tiles = []; focused = state.selected ?? state.cells.findIndex(Boolean);
  let row;
  for (let index = 0; index < state.cells.length; index++) {
    if (index % cols === 0) { row = document.createElement('div'); row.className = 'linkup-row'; row.setAttribute('role', 'row'); board.appendChild(row); }
    const tile = document.createElement('button'); tile.type = 'button'; tile.dataset.linkIndex = index;
    tile.setAttribute('role', 'gridcell'); tile.setAttribute('aria-rowindex', Math.floor(index / cols) + 1); tile.setAttribute('aria-colindex', index % cols + 1);
    tile.style.gridRow = Math.floor(index / cols) + 2; tile.style.gridColumn = index % cols + 2;
    row.appendChild(tile); tiles.push(tile);
  }
  levelSelect.value = state.level; stage.classList.toggle('is-tall', rows > cols); renderedSecond = -1; render();
}
function render() {
  const { cols, rows } = linkLevel(state.level);
  const activeIndex = tiles.indexOf(document.activeElement);
  if (!state.cells[focused]) focused = state.cells.findIndex(Boolean);
  board.setAttribute('aria-label', `胡萝卜连连看，${linkLevel(state.level).name}，${rows} 行 ${cols} 列，剩余 ${state.cells.length / 2 - state.pairs} 对`);
  for (let index = 0; index < tiles.length; index++) {
    const tile = tiles[index], value = state.cells[index];
    tile.className = `linkup-tile${!value ? ' is-empty' : ''}${index === state.selected ? ' is-selected' : ''}${hinted.includes(index) ? ' is-hint' : ''}`;
    tile.disabled = !value || ['paused', 'won'].includes(state.phase);
    tile.tabIndex = index === focused && !tile.disabled ? 0 : -1;
    tile.setAttribute('aria-selected', String(index === state.selected));
    tile.setAttribute('aria-label', `第 ${Math.floor(index / cols) + 1} 行，第 ${index % cols + 1} 列，${value ? LINK_TILES[value] : '已收走'}${hinted.includes(index) ? '，提示图案' : ''}`);
    if (tile.dataset.kind !== String(value)) { tile.dataset.kind = value; tile.innerHTML = value ? `<svg aria-hidden="true"><use href="#${symbols[value]}"/></svg>` : ''; }
  }
  if (activeIndex >= 0 && !state.cells[activeIndex] && focused >= 0 && state.phase === 'playing') focusTile(focused);
  $('linkup-pairs').textContent = `${state.pairs} / ${state.cells.length / 2}`;
  $('linkup-best').textContent = formatLinkTime(best[state.level]);
  $('linkup-hints').textContent = state.hints; $('linkup-shuffles').textContent = state.shuffles;
  $('linkup-hint').disabled = $('linkup-shuffle').disabled = busy || ['paused', 'won'].includes(state.phase);
  playButton.textContent = { ready: '开始收菜', playing: '暂停一下', paused: '继续收菜', won: '再收一园' }[state.phase];
  $('linkup-overlay').hidden = !['paused', 'won'].includes(state.phase);
  stage.classList.toggle('is-paused', state.phase === 'paused');
  const won = state.phase === 'won';
  $('linkup-overlay-eyebrow').textContent = won ? 'A LITTLE PATCH OF HAPPINESS' : 'TAKE A LITTLE BREAK';
  $('linkup-overlay-title').textContent = won ? '这一园，收好啦！' : '小菜园也歇一会儿。';
  $('linkup-overlay-note').textContent = won ? `${state.pairs} 对小快乐 · 用时 ${formatLinkTime(state.elapsedMs)}\n提示 ${state.hints} 次 · 洗牌 ${state.shuffles} 次\n通关与个人纪录已保存` : `已收 ${state.pairs} 对 · 用时 ${formatLinkTime(state.elapsedMs)}\n图案都在，离线不计时`;
  $('linkup-overlay-play').textContent = won ? '再收一园' : '继续收菜';
  renderTime();
  // A cleared / paused tile is disabled; keep keyboard focus in the cabinet
  // rather than dropping it onto the page body. Switching games does not steal focus.
  if (activeIndex >= 0 && !panel.hidden && ['paused', 'won'].includes(state.phase)) $('linkup-overlay-play').focus({ preventScroll: true });
}
function ensureMove() {
  if (state.phase !== 'playing' || findLinkPair(state.cells, state.level)) return false;
  state = shuffleLinkup(state); hinted = [];
  say('暂时没有能连的一对，已免费重排。剩余图案换了位置，已收进度和用时保留。');
  return true;
}
function togglePlay() {
  if (state.phase === 'playing') { pause(); return; }
  if (state.phase === 'won') { reset(); }
  clearLine(); state = startLinkup(state); lastTime = performance.now(); hinted = [];
  say('点两个一样的图案，连线最多转两次弯。可以走外圈；H 提示，S 洗牌，P 暂停。');
  ensureMove(); render(); focusTile(state.selected ?? state.cells.findIndex(Boolean)); persist(); schedule();
}
function pause(message = '已暂停。图案和用时都会等你，点继续再收菜。') {
  if (state.phase === 'playing') { tick(); state = pauseLinkup(state); clearLine(); hinted = []; say(message); persist(); }
  stop(); render();
}
function reset(level = levelSelect.value) {
  stop(); clearLine(); hinted = []; state = createLinkup(level, newRoundId());
  say('新的一园准备好了。个人纪录仍然保留，点两个相同图案就能开始。'); buildBoard(); persist();
}
function select(index) {
  if (!playable() || busy) return;
  tick(); const result = selectLinkTile(state, index); state = result.state;
  if (result.kind === 'ignored') return;
  hinted = []; focusTile(index, false);
  if (result.kind === 'matched') {
    drawLine(result.path);
    if (state.phase === 'won') { stop(); say(`「${linkLevel(state.level).name}」收好啦！用时 ${formatLinkTime(state.elapsedMs)}，通关和个人纪录已经保存。`); }
    else { say('收好一对小快乐啦，继续找下一对。'); ensureMove(); }
  } else if (result.kind === 'blocked') say('这两个还连不上。要相同图案，不能穿过其他图案，最多转两次弯。已改选后一个。');
  else if (result.kind === 'selected') say(`选中了${LINK_TILES[state.cells[index]]}。再找一个一样的，点一下；再点原图案可取消。`);
  else say('已经取消选择，慢慢找下一对。');
  render(); persist(state.phase === 'won' ? 'complete' : 'game-save'); schedule();
}
function hint() {
  if (!playable() || busy || !['ready', 'playing'].includes(state.phase)) return;
  tick(); if (ensureMove()) { render(); persist(); }
  const result = hintLinkup(state); state = result.state;
  if (!result.pair) return;
  hinted = [result.pair.first, result.pair.second];
  const { cols } = linkLevel(state.level);
  const places = hinted.map(index => `${Math.floor(index / cols) + 1} 行 ${index % cols + 1} 列`);
  say(`绿色边框的${LINK_TILES[state.cells[hinted[0]]]}可以连起来：${places.join(' 和 ')}。提示免费，不会代你消除。`);
  render(); focusTile(hinted[0]); persist(); schedule();
}
function rearrange() {
  if (!playable() || busy || !['ready', 'playing'].includes(state.phase)) return;
  tick(); clearLine(); hinted = []; state = shuffleLinkup(state);
  say('已免费洗牌。剩余图案换了位置，图案数量、已收进度和用时保留。'); render(); persist(); schedule();
}
board.addEventListener('click', event => { const tile = event.target.closest('[data-link-index]'); if (tile && board.contains(tile)) select(Number(tile.dataset.linkIndex)); });
board.addEventListener('focusin', event => { const tile = event.target.closest('[data-link-index]'); if (tile) focusTile(Number(tile.dataset.linkIndex), false); });
board.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const { cols, rows } = linkLevel(state.level);
  const directions = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  if (directions[event.key]) {
    event.preventDefault(); const [dr, dc] = directions[event.key];
    let row = Math.floor(focused / cols) + dr, col = focused % cols + dc;
    while (row >= 0 && row < rows && col >= 0 && col < cols) { const index = row * cols + col; if (state.cells[index]) { focusTile(index); break; } row += dr; col += dc; }
  } else if (['Home', 'End'].includes(event.key)) { event.preventDefault(); const indices = state.cells.map((v, i) => v ? i : -1).filter(i => i >= 0); focusTile(event.key === 'Home' ? indices[0] : indices.at(-1)); }
});
panel.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.target.matches('select, option, input, textarea') || !['h', 's', 'p', 'escape'].includes(event.key.toLowerCase())) return;
  event.preventDefault(); if (event.repeat) return;
  if (event.key.toLowerCase() === 'h') hint();
  else if (event.key.toLowerCase() === 's') rearrange();
  else if (event.key.toLowerCase() === 'p') togglePlay();
  else pause();
});
playButton.addEventListener('click', togglePlay); $('linkup-overlay-play').addEventListener('click', togglePlay);
$('linkup-reset').addEventListener('click', () => reset()); levelSelect.addEventListener('change', () => reset());
$('linkup-hint').addEventListener('click', hint); $('linkup-shuffle').addEventListener('click', rearrange);
function updateActivity() { if (!playable()) pause('离开游戏时已暂停。回来后手动继续，不补算离线时间。'); }
document.addEventListener('arcade:game-change', updateActivity); document.addEventListener('visibilitychange', updateActivity);
document.addEventListener('focusin', event => { if (!panel.contains(event.target)) pause('离开游戏时已暂停，回来后点继续就好。'); });
document.addEventListener('scroll', () => { if (state.phase !== 'playing') return; const rect = stage.getBoundingClientRect(); if (rect.bottom <= 0 || rect.top >= innerHeight) pause('小菜园滚出视野时已暂停，回来后再继续就好。'); }, { passive: true });
window.addEventListener('blur', () => pause('窗口失去焦点时已暂停，回来后点继续。'));
document.addEventListener('arcade:before-export', () => persist());
window.addEventListener('pagehide', () => { pause('本局已经暂停，下次接着收。'); store.flush(); });
window.addEventListener('pageshow', () => pause('已接上上次的小菜园，准备好再手动继续。'));
reducedMotion.addEventListener('change', () => { if (reducedMotion.matches) { clearLine(); render(); } });
store.subscribe((save, event) => {
  best = save.stats.linkupBest;
  if (event.reason === 'restore') {
    stop(); clearLine(); hinted = [];
    state = save.games.linkup ? resumeLinkupSnapshot(save.games.linkup) : createLinkup('sprout', newRoundId());
    buildBoard(); say(save.games.linkup ? state.phase === 'won' ? '上次的小菜园已经收好啦！纪录还在，可以再开一园。' : '已接上上次的图案、选择和用时。准备好后点继续，不会自动开始。' : '点两个相同图案，连线最多转两次弯。不倒计时，慢慢找。');
  }
  if (event.reason === 'complete') render();
});
buildBoard();
say(store.get().games.linkup ? state.phase === 'won' ? '上次的小菜园已经收好啦！纪录还在，可以再开一园。' : '已接上上次的小菜园。图案、选择和用时都在，准备好后再继续。' : '点两个相同图案，连线最多转两次弯。不倒计时，慢慢找。');
if (!store.get().games.linkup) persist();
