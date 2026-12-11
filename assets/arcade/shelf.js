import { GAME_CATALOG, GAME_IDS } from './arcade-catalog.js';

/** Display-only indexing. It never opens a game or infers dates from old saves. */
export const SHELF_CATEGORIES = Object.freeze([
  { id: 'all', name: '全部街机', games: GAME_IDS },
  { id: 'puzzle', name: '益智', games: ['maze', 'huarong', 'linkup', 'bubble', 'minesweeper'] },
  { id: 'action', name: '动作', games: ['breakout', 'mining', 'coop', 'bubble', 'brawl'] },
  { id: 'coop', name: '双人', games: ['coop'] },
  { id: 'rhythm', name: '音游', games: ['rhythm'] },
].map(item => Object.freeze({ ...item, games: Object.freeze([...item.games]) })));
export const RECENT_GAMES_KEY = 'march-rabbit-shelf-session-v1';
export const RECENT_GAMES_LIMIT = 3;
export const SHELF_QUERY_LIMIT = 60;
const aliases = Object.freeze({
  maze: '迷宫 maze', huarong: '华容道 hrd huarong', breakout: '打砖块 breakout',
  mining: '黄金矿工 挖宝 mining', linkup: '连连看 连线 linkup',
  coop: '双人 合作 森林 冰火人 coop', bubble: '泡泡龙 消除 bubble',
  brawl: '大乱斗 格斗 狂扁 brawl', rhythm: '音游 节奏 空格 心跳 rhythm',
  minesweeper: '扫雷 推理 minesweeper',
});
const validGame = game => typeof game === 'string' && GAME_IDS.includes(game);
export const shelfCategory = id => SHELF_CATEGORIES.find(item => item.id === id) ?? SHELF_CATEGORIES[0];
export function normalizeShelfQuery(raw) {
  if (typeof raw !== 'string') return '';
  // Literal matching only: limit work before normalization; no user-controlled regular expressions.
  return raw.slice(0, SHELF_QUERY_LIMIT).normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ');
}
export function shelfGames(category = 'all', query = '') {
  const allowed = shelfCategory(category).games, words = normalizeShelfQuery(query).split(' ').filter(Boolean);
  return GAME_IDS.filter(game => {
    if (!allowed.includes(game)) return false;
    const card = GAME_CATALOG[game];
    const text = `${card.name} ${card.english} ${card.tags.join(' ')} ${aliases[game]}`.normalize('NFKC').toLowerCase();
    return words.every(word => text.includes(word));
  });
}
export function pickShelfGame(games, random = Math.random) {
  if (!Array.isArray(games) || games.some(game => !validGame(game)) || new Set(games).size !== games.length) throw Error('街机列表不正确。');
  if (!games.length) return null;
  const value = random();
  if (!Number.isFinite(value) || value < 0 || value >= 1) throw Error('随机值需要在 0 到 1 之间。');
  return games[Math.floor(value * games.length)];
}
export function readRecentGames(raw) {
  if (typeof raw !== 'string' || raw.length > 512) return [];
  try {
    const data = JSON.parse(raw);
    if (data?.version !== 1 || !Array.isArray(data.games) || data.games.length > RECENT_GAMES_LIMIT ||
      data.games.some(game => !validGame(game)) || new Set(data.games).size !== data.games.length) return [];
    return [...data.games];
  } catch { return []; }
}
export function rememberRecentGame(games, game) {
  const known = Array.isArray(games) ? games.filter(validGame) : [];
  return [...new Set(validGame(game) ? [game, ...known] : known)].slice(0, RECENT_GAMES_LIMIT);
}
