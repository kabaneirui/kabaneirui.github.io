import { MINE_LEVELS } from './minesweeper.js';
import { RHYTHM_LEVELS } from './rhythm.js';
import { BUBBLE_LEVELS } from './bubble.js';
/** A finite, local milestone scrapbook. No streaks, farming, arbitrary HTML or invented dates. */
import { GIFTS, unlockedGifts } from './pet-growth.js';
import { GAME_CATALOG, GAME_IDS, HUARONG_NAMES, coverFor } from './arcade-catalog.js';
import { COOP_LEVELS } from './coop.js';
import { LINK_LEVELS } from './linkup.js';
import { miningLevel } from './mining.js';
const definition = (category, title, text, image) => Object.freeze({ category, title, text, image });
const definitions = {
  arrival: definition('company', '初次见面，小兔住下来了', '从这里开始，不必赶路。玩一会儿，或者只是来看看我，都很好。', '/assets/arcade/pet-art/idle.webp'),
  'care:pat': definition('company', '第一次轻轻摸摸', '被温柔地摸了摸，今天的这个小角落，也变暖了一点。', '/assets/arcade/pet-art/happy.webp'),
  'care:feed': definition('company', '一根胡萝卜的幸福', '有人记得给我一根胡萝卜。照顾不用花币，也不用赶时间。', '/assets/arcade/pet-art/feed.webp'),
  'care:wash': definition('company', '洗完澡，香香软软', '把绒毛洗得干干净净，继续做一只自在的小兔。', '/assets/arcade/pet-art/wash.webp'),
  'care:rest': definition('company', '放心睡一个小觉', '第一次安心躺下休息。离开多久都没关系，我会在这里等你。', '/assets/arcade/pet-art/sleep.webp'),
  'treasure:gem': definition('game', '口袋里多了一颗薄荷宝石', '钩爪把第一颗薄荷宝石带回了地面。它的颜色很像森林里的风。', coverFor('mining')),
  'treasure:chest': definition('game', '挖到第一只星星宝箱', '第一只宝箱顺着绳子回到了地面。把这份小惊喜留在手帐里。', coverFor('mining')),
};
for (const [key, name] of Object.entries({ plant: '小盆栽', scarf: '暖暖围巾', lamp: '阅读小灯' })) definitions[`decor:${key}`] = definition('collection', `${name}，有了自己的位置`, `第一次收藏了${name}。摆出来或先收好，都由你决定。`, '/assets/arcade/pet-art/idle.webp');
for (const [key, gift] of Object.entries(GIFTS)) definitions[`gift:${key}`] = definition('collection', `收到一份${gift.name}`, `${gift.description} 这是一份已经解锁的礼物，不需要每天来领取。`, `/assets/arcade/pet-gifts/${key}.svg`);
for (const game of GAME_IDS) {
  const levels = game === 'minesweeper' ? Object.fromEntries(Object.entries(MINE_LEVELS).map(([key, value]) => [key, value.name])) : game === 'rhythm' ? Object.fromEntries(Object.entries(RHYTHM_LEVELS).map(([key,value])=>[key,value.name])) : game === 'huarong' ? HUARONG_NAMES : game === 'linkup' ? Object.fromEntries(Object.entries(LINK_LEVELS).map(([key, value]) => [key, value.name])) : game === 'bubble' ? Object.fromEntries(Object.entries(BUBBLE_LEVELS).map(([key, value]) => [key, value.name])) : game === 'coop' ? Object.fromEntries(Object.entries(COOP_LEVELS).map(([key, value]) => [key, value.name])) : null;
  if (levels) for (const [level, name] of Object.entries(levels)) definitions[`win:${game}:${level}`] = definition('game', game === 'coop' ? `一起走出了${name}` : `${GAME_CATALOG[game].name} · ${name}初次完成`, game === 'coop' ? '四颗星、两只小兔、两个出口。这一程，是一起走出来的。' : '第一次把这一片小挑战完成了。纪录已经留下，不需要和别人比较。', coverFor(game));
  else definitions[`win:${game}`] = definition('game', `${GAME_CATALOG[game].name}，第一次走到终点`, game === 'maze' ? '胡萝卜在路的那头等到了小兔。第一条完成的路，好好留在这里。' : '三关小挑战都完成了。把这次冒险放进口袋，下次再来玩。', coverFor(game));
}
export const JOURNAL_DEFINITIONS = Object.freeze(definitions);
export const JOURNAL_LIMIT = Object.keys(definitions).length;
const timestamp = value => Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000;
export function createJournal(now = Date.now()) { return { entries: [{ id: 'arrival', at: now }] }; }
function milestones(save) {
  const result = ['arrival'];
  for (const [action, count] of Object.entries(save.pet.care)) if (count > 0) result.push(`care:${action}`);
  for (const key of save.pet.owned) result.push(`decor:${key}`);
  for (const key of unlockedGifts(save.pet.growth)) result.push(`gift:${key}`);
  for (const game of GAME_IDS) {
    if (['huarong', 'linkup', 'coop', 'bubble', 'rhythm', 'minesweeper'].includes(game)) {
      for (const [level, best] of Object.entries(save.stats[`${game}Best`])) if (best !== null && (game !== 'rhythm' || best >= 6000)) result.push(`win:${game}:${level}`);
    } else if (save.stats[`${game}Wins`] > 0) result.push(`win:${game}`);
  }
  const mining = save.games.mining;
  if (mining) {
    const items = miningLevel(mining.level).items.filter(item => mining.collected.includes(item.id));
    for (const kind of ['gem', 'chest']) if (items.some(item => item.kind === kind)) result.push(`treasure:${kind}`);
  }
  return result;
}
/** Old progress is retained as undated memories; creation time is the one known date. */
export function migrateJournal(save) { return { entries: milestones(save).map(id => ({ id, at: id === 'arrival' ? save.createdAt : null })) }; }
export function validateJournal(raw, save) {
  if (raw === undefined) return migrateJournal(save);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.entries) || raw.entries.length > JOURNAL_LIMIT) throw Error('旅行手帐格式不正确。');
  const eligible = new Set(milestones(save)), seen = new Set();
  const entries = raw.entries.map(entry => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) || !Object.hasOwn(definitions, entry.id) || seen.has(entry.id) || !(entry.at === null || timestamp(entry.at)) || entry.at !== null && (entry.at < save.createdAt || entry.at > save.updatedAt)) throw Error('旅行手帐的足迹或日期不正确。');
    // Treasure may have been found in a previous stage that is no longer in the current snapshot.
    if (!entry.id.startsWith('treasure:') && !eligible.has(entry.id)) throw Error('旅行手帐包含尚未发生的足迹。');
    seen.add(entry.id); return { id: entry.id, at: entry.at };
  });
  return { entries };
}
/** Called only after a validated local update, never on import / external restore. */
export function captureJournal(before, after, now = Date.now()) {
  if (!timestamp(now)) throw Error('旅行手帐记录时间不正确。');
  const oldMilestones = new Set(milestones(before)), known = new Set(after.journal.entries.map(entry => entry.id));
  const entries = after.journal.entries.map(entry => ({ ...entry }));
  for (const id of milestones(after)) if (!oldMilestones.has(id) && !known.has(id)) { entries.push({ id, at: Math.max(now, after.createdAt) }); known.add(id); }
  return { entries };
}
export function journalCards(journal, category = 'all') {
  if (!['all', 'game', 'company', 'collection'].includes(category)) throw Error('未知手帐分类。');
  return journal.entries.map((entry, order) => ({ ...entry, ...definitions[entry.id], order }))
    .filter(entry => category === 'all' || entry.category === category)
    .sort((a, b) => a.at === null && b.at === null ? b.order - a.order : a.at === null ? 1 : b.at === null ? -1 : b.at - a.at || b.order - a.order);
}
export function journalDate(at) { return at === null ? '早些时候 · 日期未记录' : new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(at)); }

/** Locate an existing milestone in its category, without creating or dating anything. */
export function journalLocation(journal, id, pageSize = 4) {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1) throw Error('手帐页大小不正确。');
  const entry = journalCards(journal).find(card => card.id === id);
  if (!entry) return null;
  const index = journalCards(journal, entry.category).findIndex(card => card.id === id);
  return { category: entry.category, page: Math.floor(index / pageSize), id: entry.id };
}
