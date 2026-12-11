import { GAME_IDS, GAME_CATALOG, gameCard } from './arcade-catalog.js';
import { SHELF_CATEGORIES, RECENT_GAMES_KEY, readRecentGames, rememberRecentGame, normalizeShelfQuery, shelfCategory, shelfGames, pickShelfGame } from './shelf.js?shelf-v1';

/** Keep the ten original live cards mounted; filter only their visibility. */
export function mountArcadeShelf(root, {
  hostWindow = typeof window === 'undefined' ? null : window,
  openGame = () => {}, getSave = () => null, getStorage = () => hostWindow.sessionStorage,
} = {}) {
  if (!root || !hostWindow) return null;
  const doc = root.ownerDocument, $ = id => doc.getElementById(id);
  const input = $('lobby-search'), form = $('lobby-search-form'), reset = $('lobby-filter-reset');
  const count = $('lobby-filter-count'), empty = $('lobby-search-empty'), random = $('lobby-random');
  const randomLabel = $('lobby-random-label'), recentRoot = $('lobby-recent-list'), recentHint = $('lobby-recent-hint'), clear = $('lobby-recent-clear');
  const categories = [...root.querySelectorAll('[data-shelf-category]')];
  const cards = GAME_IDS.map(game => ({ game, node: doc.querySelector(`[data-lobby-game="${game}"]`) }));
  const recentButtons = [...root.querySelectorAll('[data-recent-slot]')];
  if ([input, form, reset, count, empty, random, randomLabel, recentRoot, recentHint, clear].some(node => !node) ||
    cards.some(card => !card.node) || recentButtons.length !== 3 || recentButtons.some(button => !button.querySelector('[data-recent-name]') || !button.querySelector('[data-recent-action]')) ||
    categories.length !== SHELF_CATEGORIES.length || SHELF_CATEGORIES.some(category => !categories.some(button => button.dataset.shelfCategory === category.id))) return null;
  const original = cards.map(card => [card.node, card.node.hidden]);
  const oldRandom = { disabled: random.disabled, label: randomLabel.textContent, aria: random.getAttribute('aria-label') };
  const cleanups = [];
  let category = 'all', query = '', visible = [...GAME_IDS], recent = [], storage = null, disposed = false, composing = false;
  try { storage = getStorage(); recent = readRecentGames(storage?.getItem(RECENT_GAMES_KEY)); } catch { storage = null; }
  const on = (node, type, handler) => { node.addEventListener(type, handler); cleanups.push(() => node.removeEventListener(type, handler)); };
  const layout = () => doc.dispatchEvent(new hostWindow.CustomEvent('arcade:doodle-layout'));
  function persist() {
    try { if (recent.length) storage?.setItem(RECENT_GAMES_KEY, JSON.stringify({ version: 1, games: recent })); else storage?.removeItem(RECENT_GAMES_KEY); }
    catch { storage = null; }
  }
  function refreshRecent(save = getSave()) {
    if (disposed) return;
    recentRoot.hidden = recent.length === 0; clear.hidden = recent.length === 0;
    recentHint.textContent = storage ? '按本标签页最近进入的顺序；未开局也会留下入口。不写入游戏备份。' : '按本次访问最近进入的顺序；未开局也会留下入口。刷新后可能不保留。';
    if (!recent.length) recentHint.textContent = '进入一台街机后，这里会留下快捷入口。旧存档不会被猜测为最近玩过。';
    recentButtons.forEach((button, index) => {
      const game = recent[index]; button.hidden = !game;
      if (!game) { delete button.dataset.recentGame; return; }
      button.dataset.recentGame = game;
      const card = save ? gameCard(save, game) : null, action = card?.continuing ? '继续' : '进入';
      button.querySelector('[data-recent-name]').textContent = GAME_CATALOG[game].name;
      button.querySelector('[data-recent-action]').textContent = `${action} ↗`;
      button.setAttribute('aria-label', `${GAME_CATALOG[game].name}，${card?.action ?? '进去玩一会儿'}${card ? `，${card.progress}` : ''}`);
    });
  }
  function filter() {
    if (disposed) return;
    visible = shelfGames(category, query);
    for (const card of cards) card.node.hidden = !visible.includes(card.game);
    for (const button of categories) button.setAttribute('aria-pressed', String(button.dataset.shelfCategory === category));
    count.textContent = `${shelfCategory(category).name} · ${visible.length} / ${GAME_IDS.length} 台${query ? ' · 名称 / 关键词筛选中' : ''}`;
    empty.hidden = visible.length !== 0; random.disabled = visible.length === 0;
    const filtered = category !== 'all' || !!query;
    randomLabel.textContent = filtered ? '从结果里随机挑' : oldRandom.label;
    random.setAttribute('aria-label', visible.length ? `从当前 ${visible.length} 台街机中随机挑选，不自动开始游戏` : '当前没有匹配的街机，请先清除筛选');
    reset.disabled = !filtered && !input.value;
    layout();
  }
  on(form, 'submit', event => event.preventDefault());
  on(input, 'compositionstart', () => { composing = true; });
  on(input, 'compositionend', () => { composing = false; query = normalizeShelfQuery(input.value); filter(); });
  on(input, 'input', event => { if (composing || event.isComposing) return; query = normalizeShelfQuery(input.value); filter(); });
  for (const button of categories) on(button, 'click', () => {
    if (!SHELF_CATEGORIES.some(item => item.id === button.dataset.shelfCategory)) return;
    category = button.dataset.shelfCategory; filter();
  });
  on(reset, 'click', () => { category = 'all'; query = ''; input.value = ''; composing = false; filter(); input.focus({ preventScroll: true }); });
  on(clear, 'click', () => { recent = []; persist(); refreshRecent(); input.focus({ preventScroll: true }); layout(); });
  for (const button of recentButtons) on(button, 'click', () => {
    const game = button.dataset.recentGame;
    if (!button.hidden && recent.includes(game) && GAME_IDS.includes(game)) openGame(game);
  });
  // A distinct event is emitted only by an explicit open, never by loading, pausing or restoring a save.
  on(doc, 'arcade:game-open', event => {
    if (!GAME_IDS.includes(event.detail?.game)) return;
    recent = rememberRecentGame(recent, event.detail.game); persist(); refreshRecent(); layout();
  });
  refreshRecent(); root.hidden = false; filter();
  return {
    get games() { return [...visible]; }, get recent() { return [...recent]; },
    pick: randomSource => disposed ? null : pickShelfGame(visible, randomSource), refresh: refreshRecent,
    dispose() {
      if (disposed) return; disposed = true;
      for (const cleanup of cleanups) cleanup();
      for (const [node, hidden] of original) node.hidden = hidden;
      random.disabled = oldRandom.disabled; randomLabel.textContent = oldRandom.label;
      if (oldRandom.aria === null) random.removeAttribute('aria-label'); else random.setAttribute('aria-label', oldRandom.aria);
      root.hidden = true; layout();
    },
  };
}
