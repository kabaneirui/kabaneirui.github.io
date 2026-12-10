import { validateMinesweeper, MINE_LEVELS, MAX_MINE_TIME } from './minesweeper.js';
import { validateMusicOptions } from './music.js';
import { validateRhythm, validateRhythmOptions, RHYTHM_LEVELS, RHYTHM } from './rhythm.js';
import { validateBrawl, validateBrawlFeedback } from './brawl.js';
import { validateBubble, BUBBLE_LEVELS } from './bubble.js';
import { validateTheme } from './theme.js';
import { createJournal, validateJournal } from './journal.js';
import { validateCoop, COOP_LEVELS, COOP } from './coop.js';
import { validateLinkup, LINK_LEVELS, MAX_LINK_TIME } from './linkup.js';
import { validateMining } from './mining.js';
import { validateBreakout } from './breakout.js';
import { createHuarong, isValidBoard, hasEscaped } from './huarong.js';
import { DEFAULT_COMPANION } from './companion-geometry.js';
import { createGrowth, validateGrowth, rewardCare, rewardPuzzle } from './pet-growth.js';

export const SAVE_SCHEMA = 'march-rabbit-save';
export const SAVE_VERSION = 1;
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
export const MAX_UNDO = 200;
export const FURNITURE = Object.freeze({ plant: { name: '小盆栽', price: 6 }, scarf: { name: '暖暖围巾', price: 8 }, lamp: { name: '阅读小灯', price: 10 } });
const MAX_COUNTER = 1000000;
const increment = (value, amount = 1) => Math.min(MAX_COUNTER, value + amount);
const clone = (value) => structuredClone(value);
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
function check(condition, message) { if (!condition) throw new Error(message); }
function integer(value, min, max, label) { check(Number.isSafeInteger(value) && value >= min && value <= max, `${label}不正确。`); return value; }
function ids(value, max, label) {
  check(Array.isArray(value) && value.length <= max && value.every((id) => typeof id === 'string' && /^[a-zA-Z0-9:_-]{1,100}$/.test(id)) && new Set(value).size === value.length, `${label}不正确。`);
  return [...value];
}
export function validName(name) { return typeof name === 'string' && name.trim() === name && Array.from(name).length >= 1 && Array.from(name).length <= 12 && !/[\u0000-\u001f\u007f]/.test(name); }
export function createSave(now = Date.now()) {
  return {
    schema: SAVE_SCHEMA, version: SAVE_VERSION, createdAt: now, updatedAt: now, journal: createJournal(now),
    pet: { name: '团团', fullness: 75, mood: 80, energy: 75, cleanliness: 85, sleeping: false, coins: 20, care: { pat: 0, feed: 0, wash: 0, rest: 0 }, owned: [], equipped: [], growth: createGrowth() },
    games: { minesweeper: null, rhythm: null, brawl: null, bubble: null, maze: null, huarong: null, breakout: null, mining: null, linkup: null, coop: null },
    stats: { minesweeperWins: 0, minesweeperBest: { sprout: null, patch: null, garden: null }, rhythmWins: 0, rhythmBest: { meadow: null, moon: null, forest: null }, brawlWins: 0, brawlBest: 0, brawlBestCombo: 0, bubbleWins: 0, bubbleBest: { meadow: null, cloud: null, stars: null }, mazeWins: 0, huarongWins: 0, breakoutWins: 0, breakoutBest: 0, miningWins: 0, miningBest: 0, coopWins: 0, coopBest: { brook: null, workshop: null, canopy: null }, linkupWins: 0, linkupBest: { sprout: null, patch: null, garden: null }, huarongBest: { practice: null, winding: null, classic: null }, completedRounds: [], rewardedPuzzles: [] },
    settings: { music: validateMusicOptions(), rhythm: validateRhythmOptions(), brawlFeedback: {sound:false,shake:false}, theme: 'day', activeGame: 'maze', companion: { ...DEFAULT_COMPANION } },
  };
}

function validateMaze(raw) {
  if (raw === null) return null;
  check(object(raw) && [11, 15].includes(raw.size), '迷宫尺寸不正确。');
  const size = raw.size;
  const length = size * size;
  check(Array.isArray(raw.cells) && raw.cells.length === length && raw.cells.every((cell) => cell === 0 || cell === 1), '迷宫地图不正确。');
  const start = size + 1;
  const goal = size * (size - 2) + size - 2;
  check(raw.cells[start] === 0 && raw.cells[goal] === 0, '兔子和胡萝卜的格子必须是通路。');
  integer(raw.player, 0, length - 1, '兔子位置');
  check(raw.cells[raw.player] === 0, '兔子不能站在墙里。');
  check(['draw', 'walk'].includes(raw.mode) && ['ready', 'running', 'won'].includes(raw.phase), '迷宫玩法或状态不正确。');
  check(raw.phase !== 'won' || raw.player === goal, '迷宫通关状态不正确。');
  const positions = (value) => {
    check(Array.isArray(value) && value.length <= length && new Set(value).size === value.length, '迷宫足迹不正确。');
    value.forEach((i) => { integer(i, 0, length - 1, '足迹位置'); check(raw.cells[i] === 0, '足迹不能穿墙。'); });
    return [...value];
  };
  return { size, cells: [...raw.cells], player: raw.player, mode: raw.mode, phase: raw.phase, steps: integer(raw.steps, 0, 1000000, '迷宫步数'), elapsedMs: integer(raw.elapsedMs, 0, 31536000000, '迷宫用时'), trail: positions(raw.trail), visited: positions(raw.visited), roundId: ids([raw.roundId], 1, '迷宫局编号')[0] };
}

function validatedPieces(raw) {
  const standard = createHuarong();
  check(Array.isArray(raw) && raw.length === standard.length && raw.every(object), '华容道棋子数量不正确。');
  const result = standard.map((piece) => {
    const input = raw.find((p) => object(p) && p.id === piece.id);
    check(input && input.w === piece.w && input.h === piece.h, '华容道棋子形状不正确。');
    return { ...piece, x: input.x, y: input.y };
  });
  check(new Set(raw.map((p) => p.id)).size === standard.length && isValidBoard(result), '华容道棋盘重叠或越界。');
  return result;
}
function validateHuarong(raw) {
  if (raw === null) return null;
  check(object(raw) && ['practice', 'winding', 'classic'].includes(raw.level), '华容道布局不正确。');
  const pieces = validatedPieces(raw.pieces);
  check(pieces.some((p) => p.id === raw.selected), '选中的棋子不正确。');
  check(Array.isArray(raw.history) && raw.history.length <= MAX_UNDO, '悔棋历史过长。');
  const history = raw.history.map(validatedPieces);
  for (let i = 0; i < history.length; i++) {
    const before = history[i];
    const after = history[i + 1] ?? pieces;
    const changed = before.map((p, j) => Math.abs(p.x - after[j].x) + Math.abs(p.y - after[j].y)).filter(Boolean);
    check(changed.length === 1 && changed[0] === 1 && !hasEscaped(before), '悔棋历史不是连续的合法移动。');
  }
  return { level: raw.level, pieces, selected: raw.selected, history, steps: integer(raw.steps, history.length, 1000000, '华容道步数'), elapsedMs: integer(raw.elapsedMs, 0, 31536000000, '华容道用时'), roundId: ids([raw.roundId], 1, '华容道局编号')[0] };
}

function validateCompanion(raw) {
  // Version 1 backups made before the desktop pet keep all progress.
  if (raw === undefined) return { ...DEFAULT_COMPANION };
  check(object(raw) && typeof raw.minimized === 'boolean' && ['normal', 'small'].includes(raw.size), '桌宠显示设置不正确。');
  for (const axis of ['x', 'y']) check(Number.isFinite(raw[axis]) && raw[axis] >= 0 && raw[axis] <= 1, '桌宠位置不正确。');
  const activity = raw.activity === undefined ? DEFAULT_COMPANION.activity : raw.activity;
  const chatter = raw.chatter === undefined ? DEFAULT_COMPANION.chatter : raw.chatter;
  check(['free', 'stay'].includes(activity) && typeof chatter === 'boolean', '桌宠日常设置不正确。');
  return { x: raw.x, y: raw.y, minimized: raw.minimized, size: raw.size, activity, chatter };
}

/** Whitelist every field; never merge an imported object into live state. */
export function validateSave(raw) {
  check(object(raw) && raw.schema === SAVE_SCHEMA, '这不是三月兔的街机角存档。');
  check(raw.version === SAVE_VERSION, '不支持这个存档版本，请使用当前版本的备份。');
  check(object(raw.pet) && object(raw.pet.care) && object(raw.games) && object(raw.stats) && object(raw.stats.huarongBest) && object(raw.settings), '存档缺少必要内容。');
  const pet = raw.pet;
  check(validName(pet.name), '兔子的小名需要是 1～12 个字。');
  check(typeof pet.sleeping === 'boolean', '兔子的休息状态不正确。');
  const owned = ids(pet.owned, 3, '装饰收藏');
  const equipped = ids(pet.equipped, 3, '已布置装饰');
  check(owned.every((key) => Object.hasOwn(FURNITURE, key)) && equipped.every((key) => owned.includes(key)), '装饰未解锁或不存在。');
  const createdAt = integer(raw.createdAt, 0, 8640000000000000, '领养日期');
  const updatedAt = integer(raw.updatedAt, createdAt, 8640000000000000, '保存日期');
  const care = Object.fromEntries(['pat', 'feed', 'wash', 'rest'].map((key) => [key, integer(pet.care[key], 0, 1000000, '照顾次数')]));
  const huarongBest = Object.fromEntries(['practice', 'winding', 'classic'].map((key) => [key, raw.stats.huarongBest[key] === null ? null : integer(raw.stats.huarongBest[key], 1, 1000000, '最佳步数')]));
  const rawLinkBest = raw.stats.linkupBest === undefined ? { sprout: null, patch: null, garden: null } : raw.stats.linkupBest;
  check(object(rawLinkBest), '连连看最佳用时不正确。');
  const linkupBest = Object.fromEntries(Object.keys(LINK_LEVELS).map(key => [key, rawLinkBest[key] === null ? null : integer(rawLinkBest[key], 0, MAX_LINK_TIME, '连连看最佳用时')]));
  const rawCoopBest = raw.stats.coopBest === undefined ? { brook: null, workshop: null, canopy: null } : raw.stats.coopBest;
  check(object(rawCoopBest), '森林同行最佳用时不正确。');
  const coopBest = Object.fromEntries(Object.keys(COOP_LEVELS).map(key => [key, rawCoopBest[key] === null ? null : integer(rawCoopBest[key], 0, COOP.maxTime, '森林同行最佳用时')]));
  check(['maze', 'huarong', 'breakout', 'mining', 'linkup', 'coop', 'bubble', 'brawl', 'rhythm', 'minesweeper'].includes(raw.settings.activeGame), '当前游戏不正确。');
  const rawBubbleBest = raw.stats.bubbleBest === undefined ? { meadow: null, cloud: null, stars: null } : raw.stats.bubbleBest;
  check(object(rawBubbleBest), '泡泡龙最佳分数不正确。');
  const bubbleBest = Object.fromEntries(Object.keys(BUBBLE_LEVELS).map(key => [key, rawBubbleBest[key] === null ? null : integer(rawBubbleBest[key], 1, 1000000, '泡泡龙最佳分数')]));
  const rawRhythmBest = raw.stats.rhythmBest === undefined ? { meadow: null, moon: null, forest: null } : raw.stats.rhythmBest;
  check(object(rawRhythmBest), '兔兔心跳个人纪录不正确。');
  const rhythmBest = Object.fromEntries(Object.keys(RHYTHM_LEVELS).map(key => [key, rawRhythmBest[key] === null ? null : integer(rawRhythmBest[key], 0, 10000, '兔兔心跳个人纪录')]));
  const rawMineBest = raw.stats.minesweeperBest === undefined ? { sprout: null, patch: null, garden: null } : raw.stats.minesweeperBest;
  check(object(rawMineBest), '扫雷最佳用时不正确。');
  const minesweeperBest = Object.fromEntries(Object.keys(MINE_LEVELS).map(key => [key, rawMineBest[key] === null ? null : integer(rawMineBest[key], 0, MAX_MINE_TIME, '扫雷最佳用时')]));
  const clean = {
    schema: SAVE_SCHEMA, version: SAVE_VERSION, createdAt, updatedAt,
    pet: { name: pet.name, fullness: integer(pet.fullness, 0, 100, '饱腹值'), mood: integer(pet.mood, 0, 100, '心情值'), energy: integer(pet.energy, 0, 100, '精力值'), cleanliness: integer(pet.cleanliness, 0, 100, '干净值'), sleeping: pet.sleeping, coins: integer(pet.coins, 0, 1000000, '胡萝卜币'), care, owned, equipped, growth: validateGrowth(pet.growth) },
    games: { minesweeper: validateMinesweeper(raw.games.minesweeper), rhythm: validateRhythm(raw.games.rhythm), brawl: validateBrawl(raw.games.brawl), bubble: validateBubble(raw.games.bubble), maze: validateMaze(raw.games.maze), huarong: validateHuarong(raw.games.huarong), breakout: validateBreakout(raw.games.breakout), mining: validateMining(raw.games.mining), linkup: validateLinkup(raw.games.linkup), coop: validateCoop(raw.games.coop) },
    stats: { minesweeperWins: integer(raw.stats.minesweeperWins === undefined ? 0 : raw.stats.minesweeperWins, 0, 1000000, '扫雷完成次数'), minesweeperBest, rhythmWins: integer(raw.stats.rhythmWins === undefined ? 0 : raw.stats.rhythmWins, 0, 1000000, '兔兔心跳通关次数'), rhythmBest, brawlWins: integer(raw.stats.brawlWins === undefined ? 0 : raw.stats.brawlWins, 0, 1000000, '大乱斗通关次数'), brawlBest: integer(raw.stats.brawlBest === undefined ? 0 : raw.stats.brawlBest, 0, 1000000, '大乱斗最高分'), brawlBestCombo: integer(raw.stats.brawlBestCombo === undefined ? 0 : raw.stats.brawlBestCombo, 0, 1000000, '大乱斗最佳连击'), bubbleWins: integer(raw.stats.bubbleWins === undefined ? 0 : raw.stats.bubbleWins, 0, 1000000, '泡泡龙过关次数'), bubbleBest, coopWins: integer(raw.stats.coopWins === undefined ? 0 : raw.stats.coopWins, 0, 1000000, '森林同行通关次数'), coopBest, linkupWins: integer(raw.stats.linkupWins === undefined ? 0 : raw.stats.linkupWins, 0, 1000000, '连连看通关次数'), linkupBest, miningWins: integer(raw.stats.miningWins === undefined ? 0 : raw.stats.miningWins, 0, 1000000, '挖宝通关次数'), miningBest: integer(raw.stats.miningBest === undefined ? 0 : raw.stats.miningBest, 0, 1000000, '挖宝最高分'), breakoutWins: integer(raw.stats.breakoutWins === undefined ? 0 : raw.stats.breakoutWins, 0, 1000000, '打砖块通关次数'), breakoutBest: integer(raw.stats.breakoutBest === undefined ? 0 : raw.stats.breakoutBest, 0, 1000000, '打砖块最高分'), mazeWins: integer(raw.stats.mazeWins, 0, 1000000, '迷宫通关次数'), huarongWins: integer(raw.stats.huarongWins, 0, 1000000, '华容道通关次数'), huarongBest, completedRounds: ids(raw.stats.completedRounds, 250, '通关记录'), rewardedPuzzles: ids(raw.stats.rewardedPuzzles, 500, '奖励记录') },
    settings: { music: validateMusicOptions(raw.settings.music), rhythm: validateRhythmOptions(raw.settings.rhythm), brawlFeedback: validateBrawlFeedback(raw.settings.brawlFeedback), theme: validateTheme(raw.settings.theme), activeGame: raw.settings.activeGame, companion: validateCompanion(raw.settings.companion) },
  };
  clean.journal = validateJournal(raw.journal, clean);
  return clean;
}
export function parseBackup(text) {
  check(typeof text === 'string' && new TextEncoder().encode(text).byteLength <= MAX_BACKUP_BYTES, '存档文件超过 2 MB，无法导入。');
  let value;
  try { value = JSON.parse(text); } catch { throw new Error('JSON 格式不正确，原存档没有被修改。'); }
  return validateSave(value);
}

export function careForPet(pet, action, now = Date.now()) {
  check(['pat', 'feed', 'wash', 'rest'].includes(action), '未知的照顾方式。');
  const next = clone(pet);
  next.growth ??= createGrowth();
  if (action === 'rest') {
    next.sleeping = !next.sleeping;
    if (next.sleeping) { next.energy = Math.min(100, next.energy + 15); next.care.rest = increment(next.care.rest); next.growth = rewardCare(next.growth, action, now); }
    return next;
  }
  next.sleeping = false;
  next.growth = rewardCare(next.growth, action, now);
  next.care[action] = increment(next.care[action]);
  if (action === 'pat') next.mood = Math.min(100, next.mood + 12);
  if (action === 'feed') { next.fullness = Math.min(100, next.fullness + 25); next.mood = Math.min(100, next.mood + 5); }
  if (action === 'wash') { next.cleanliness = Math.min(100, next.cleanliness + 30); next.mood = Math.min(100, next.mood + 3); }
  return next;
}
export function arrangePet(pet, key) {
  check(Object.hasOwn(FURNITURE, key), '不存在这个装饰。');
  const next = clone(pet);
  if (!next.owned.includes(key)) {
    check(next.coins >= FURNITURE[key].price, '胡萝卜币还不够。可以先玩一局，照顾兔子始终免费。');
    next.coins -= FURNITURE[key].price;
    next.owned.push(key);
    next.equipped.push(key);
  } else if (next.equipped.includes(key)) next.equipped = next.equipped.filter((item) => item !== key);
  else next.equipped.push(key);
  return next;
}
export function rewardCompletion(save, { game, roundId, puzzleKey, steps, level, score, elapsedMs, bestCombo }) {
  if (save.stats.completedRounds.includes(roundId)) return false;
  check(['maze', 'huarong', 'breakout', 'mining', 'linkup', 'coop', 'bubble', 'brawl', 'rhythm', 'minesweeper'].includes(game), '未知游戏。');
  ids([roundId, puzzleKey], 2, '本局记录');
  if (['breakout', 'mining', 'bubble', 'brawl', 'rhythm'].includes(game)) integer(score, 1, 1000000, '游戏得分');
  else integer(steps, 1, 1000000, '通关步数');
  if (game === 'minesweeper') { check(Object.hasOwn(MINE_LEVELS, level) && puzzleKey === `minesweeper:${level}`, '扫雷难度不正确。'); integer(elapsedMs, 0, MAX_MINE_TIME, '扫雷用时'); }
  if (game === 'rhythm') { check(Object.hasOwn(RHYTHM_LEVELS, level) && puzzleKey === `rhythm:${level}`, '未知心跳关卡。'); integer(score, RHYTHM.pass, 10000, '心跳通关成绩'); }
  if (game === 'brawl') { check(puzzleKey === 'brawl:forest', '未知大乱斗冒险。'); integer(bestCombo, 1, 1000000, '大乱斗最佳连击'); }
  if (game === 'bubble') { check(Object.hasOwn(BUBBLE_LEVELS, level) && puzzleKey === `bubble:${level}`, '未知泡泡龙关卡。'); }
  if (game === 'huarong') check(['practice', 'winding', 'classic'].includes(level), '未知布局。');
  if (game === 'linkup') { check(Object.hasOwn(LINK_LEVELS, level), '未知布局。'); integer(elapsedMs, 0, MAX_LINK_TIME, '连连看用时'); }
  if (game === 'coop') { check(Object.hasOwn(COOP_LEVELS, level), '未知关卡。'); integer(elapsedMs, 0, COOP.maxTime, '森林同行用时'); }
  save.stats.completedRounds = [...save.stats.completedRounds, roundId].slice(-250);
  const winKey = { maze: 'mazeWins', huarong: 'huarongWins', breakout: 'breakoutWins', mining: 'miningWins', linkup: 'linkupWins', coop: 'coopWins', bubble: 'bubbleWins', brawl: 'brawlWins', rhythm: 'rhythmWins', minesweeper: 'minesweeperWins' }[game];
  save.stats[winKey] = increment(save.stats[winKey]);
  if (['breakout', 'mining'].includes(game)) save.stats[`${game}Best`] = Math.max(save.stats[`${game}Best`], score);
  if (game === 'brawl') { save.stats.brawlBest = Math.max(save.stats.brawlBest, score); save.stats.brawlBestCombo = Math.max(save.stats.brawlBestCombo, bestCombo); }
  if (game === 'rhythm') save.stats.rhythmBest[level] = Math.max(save.stats.rhythmBest[level] ?? 0, score);
  if (game === 'bubble') save.stats.bubbleBest[level] = Math.max(save.stats.bubbleBest[level] ?? 0, score);
  if (game === 'coop') {
    const previous = save.stats.coopBest[level];
    save.stats.coopBest[level] = previous === null ? elapsedMs : Math.min(previous, elapsedMs);
  }
  if (game === 'linkup') {
    const previous = save.stats.linkupBest[level];
    save.stats.linkupBest[level] = previous === null ? elapsedMs : Math.min(previous, elapsedMs);
  }
  if (game === 'minesweeper') {
    const previous = save.stats.minesweeperBest[level];
    save.stats.minesweeperBest[level] = previous === null ? elapsedMs : Math.min(previous, elapsedMs);
  }
  if (game === 'huarong') {
    const previous = save.stats.huarongBest[level];
    save.stats.huarongBest[level] = previous === null ? steps : Math.min(previous, steps);
  }
  if (!save.stats.rewardedPuzzles.includes(puzzleKey)) {
    save.pet.growth = rewardPuzzle(save.pet.growth ?? createGrowth(), puzzleKey);
    save.pet.coins = increment(save.pet.coins, game === 'minesweeper' ? MINE_LEVELS[level].coins : game === 'rhythm' ? RHYTHM_LEVELS[level].coins : game === 'maze' ? 3 : game === 'breakout' ? 5 : game === 'mining' || game === 'brawl' ? 6 : game === 'linkup' ? LINK_LEVELS[level].coins : game === 'coop' ? COOP_LEVELS[level].coins : game === 'bubble' ? BUBBLE_LEVELS[level].coins : { practice: 3, winding: 4, classic: 5 }[level]);
    save.stats.rewardedPuzzles = [...save.stats.rewardedPuzzles, puzzleKey].slice(-500);
  }
  return true;
}
export function petAchievements(save) {
  return [
    { id: 'pat', label: '第一次摸摸', unlocked: save.pet.care.pat > 0 },
    { id: 'feed', label: '喂饱小兔', unlocked: save.pet.care.feed > 0 },
    { id: 'maze', label: '迷宫探险家', unlocked: save.stats.mazeWins > 0 },
    { id: 'huarong', label: '解围小能手', unlocked: save.stats.huarongWins > 0 },
    { id: 'decor', label: '小窝装饰师', unlocked: save.pet.owned.length > 0 },
  ];
}
export function puzzleHash(maze) {
  let hash = 2166136261;
  for (const cell of maze.cells) hash = Math.imul(hash ^ cell, 16777619);
  return `maze:${maze.size}:${(hash >>> 0).toString(16)}`;
}
export function newRoundId() { return `round-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`; }
