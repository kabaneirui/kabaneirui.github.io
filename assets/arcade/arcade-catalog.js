import { MINE_LEVELS, mineSafeCount, formatMineTime } from './minesweeper.js';
import { RHYTHM_LEVELS, rhythmScore, rhythmPercent } from './rhythm.js';
import { BRAWL_STAGES } from './brawl.js';
import { BUBBLE_LEVELS } from './bubble.js';
/** Display-only catalog. No game actions: opening a card must never reset a round. */
import { hasEscaped } from './huarong.js';
import { LINK_LEVELS, formatLinkTime } from './linkup.js';
import { COOP_LEVELS, formatCoopTime } from './coop.js';
import { miningLevel } from './mining.js';
export const GAME_CATALOG = Object.freeze({
  minesweeper: Object.freeze({ number: '10', name: '胡萝卜扫雷', english: 'A LITTLE GARDEN OF CLUES', tags: ['单人', '经典 / 推理'], description: '翻开小菜园，给地洞插一根胡萝卜。', color: 'mint' }),
  maze: Object.freeze({ number: '01', name: '兔子迷宫', english: 'A WAY TO THE CARROT', tags: ['单人', '画画 / 益智'], description: '画一条路，或陪小兔慢慢走。', color: 'mint' }),
  huarong: Object.freeze({ number: '02', name: '华容道', english: 'A LITTLE ROOM TO MOVE', tags: ['单人', '经典益智'], description: '十块棋子，腾一条解围的路。', color: 'lavender' }),
  breakout: Object.freeze({ number: '03', name: '打砖块', english: 'CATCH A LITTLE JOY', tags: ['单人', '反应 / 动作'], description: '接住小兔球，碰一碰彩色砖块。', color: 'peach' }),
  mining: Object.freeze({ number: '04', name: '兔子挖宝', english: 'TREASURES UNDERGROUND', tags: ['单人', '瞄准 / 动作'], description: '摇一摇钩爪，地下藏着小惊喜。', color: 'sand' }),
  linkup: Object.freeze({ number: '05', name: '胡萝卜连连看', english: 'PAIR BY PAIR', tags: ['单人', '连线 / 益智'], description: '两块小图案，一条相遇的线。', color: 'pink' }),
  coop: Object.freeze({ number: '06', name: '森林同行', english: 'BETTER TOGETHER', tags: ['本机双人', '合作 / 动作'], description: '你守机关，我去开门，一起回家。', color: 'forest' }),
  bubble: Object.freeze({ number: '07', name: '兔子泡泡龙', english: 'BUBBLES IN THE GARDEN', tags: ['单人', '瞄准 / 消除'], description: '借一点反弹，让小泡泡轻轻落下。', color: 'mint' }),
  rhythm: Object.freeze({ number: '09', name: '兔兔心跳', english: 'ONE KEY, A LITTLE HEARTBEAT', tags: ['单人', '节奏 / 空格'], description: '数到第七拍，和小兔一起心动。', color: 'lavender' }),
  brawl: Object.freeze({ number: '08', name: '兔兔大乱斗', english: 'PILLOW FIGHT IN THE WOODS', tags: ['单人', '动作 / 连招'], description: '戴上小拳套，去森林里闹一闹。', color: 'peach' }),
});
export const GAME_IDS = Object.freeze(Object.keys(GAME_CATALOG).sort((a,b)=>GAME_CATALOG[a].number.localeCompare(GAME_CATALOG[b].number)));
export const HUARONG_NAMES = Object.freeze({ practice: '入门', winding: '进阶', classic: '经典' });
export const coverFor = game => `/assets/arcade/game-covers/${game}.svg`;
export function gameCard(save, game) {
  if (!Object.hasOwn(GAME_CATALOG, game)) throw Error('未知游戏入口。');
  const data = save.games[game], wins = save.stats[`${game}Wins`];
  let continuing = false, progress = '还没出发，随时可以试试', action = '进去玩一会儿', record = wins ? `已完成 ${wins} 次` : '第一段冒险，等你来';
  if (data) {
    if (game === 'maze') {
      continuing = data.mode === 'walk' && data.phase !== 'won' && (data.steps > 0 || data.elapsedMs > 0);
      progress = data.phase === 'won' ? '上次已经找到胡萝卜啦' : continuing ? `自己走走 · 已走 ${data.steps} 步` : `${data.size} × ${data.size} 地图已留好`;
    } else if (game === 'huarong') {
      const won = hasEscaped(data.pieces);
      continuing = !won && (data.steps > 0 || data.elapsedMs > 0);
      progress = `${HUARONG_NAMES[data.level]} · ${won ? '上次已解围' : `已走 ${data.steps} 步`}`;
      const best = save.stats.huarongBest[data.level];
      if (best !== null) record = `${HUARONG_NAMES[data.level]}最佳 ${best} 步`;
    } else if (game === 'breakout') {
      continuing = !['won', 'lost'].includes(data.phase) && (data.phase !== 'ready' || data.score > 0 || data.level > 1 || data.lives < 3);
      progress = `第 ${data.level} / 3 关 · ${data.score} 分${data.phase === 'won' ? ' · 已通关' : data.phase === 'lost' ? ' · 本局结束' : ` · ${data.lives} 次机会`}`;
    } else if (game === 'mining') {
      continuing = !['won', 'lost'].includes(data.phase) && (data.phase !== 'ready' || data.timeLeft < 60 || data.level > 1 || data.score > 0);
      progress = `${miningLevel(data.level).name} · ${data.score} 分${data.phase === 'cleared' ? ' · 等你去下一关' : data.phase === 'won' ? ' · 已通关' : data.phase === 'lost' ? ' · 本局结束' : ''}`;
    } else if (game === 'linkup') {
      const level = LINK_LEVELS[data.level], total = level.cols * level.rows / 2;
      continuing = data.phase !== 'won' && (data.phase !== 'ready' || data.pairs > 0 || data.elapsedMs > 0);
      progress = `${level.name} · 已收 ${data.pairs} / ${total} 对${data.phase === 'won' ? ' · 已完成' : ''}`;
      if (save.stats.linkupBest[data.level] !== null) record = `${level.name}最快 ${formatLinkTime(save.stats.linkupBest[data.level])}`;
    } else if (game === 'coop') {
      continuing = data.phase !== 'won' && (data.phase !== 'ready' || data.elapsedMs > 0 || data.retries > 0 || data.collected.length > 0);
      progress = `${COOP_LEVELS[data.level].name} · ${data.collected.length} / 4 星${data.phase === 'won' ? ' · 已过关' : ''}`;
      if (save.stats.coopBest[data.level] !== null) record = `${COOP_LEVELS[data.level].name}最快 ${formatCoopTime(save.stats.coopBest[data.level])}`;
    }
    if (game === 'minesweeper') {
      const level = MINE_LEVELS[data.level];
      continuing = ['playing', 'paused'].includes(data.phase) || data.phase === 'ready' && data.flags.some(Boolean);
      progress = `${level.name} · 已翻 ${mineSafeCount(data)} / ${level.cols * level.rows - level.mines} 格${data.phase === 'won' ? ' · 已完成' : data.phase === 'lost' ? ' · 本局结束' : ''}`;
    }
    if (game === 'rhythm') {
      const result = rhythmScore(data); continuing = data.phase === 'playing' || data.phase === 'paused';
      progress = `${RHYTHM_LEVELS[data.level].name} · ${result.completed} / ${result.total} 小节${data.phase==='won'?' · 已过关':data.phase==='finished'?' · 本局结束':''}`;
      if(save.stats.rhythmBest[data.level]!==null)record=`${RHYTHM_LEVELS[data.level].name}最高 ${rhythmPercent(save.stats.rhythmBest[data.level])}`;
      if(data.phase==='finished')action='再听一遍 / 看看成绩';
    }
    if (game === 'brawl') {
      continuing = data.phase !== 'won' && data.phase !== 'ready';
      progress = `${BRAWL_STAGES[data.stage].name} · ${data.score} 分 · ${data.enemies.filter(e => e.hp > 0).length} 位对手${data.phase === 'won' ? ' · 已通关' : data.phase === 'resting' ? ' · 免费重试本段' : ''}`;
    }
    if (game === 'bubble') {
      continuing = !['won', 'stuck'].includes(data.phase) && (data.phase !== 'ready' || data.shots > 0);
      progress = `${BUBBLE_LEVELS[data.level].name} · ${data.score} 分 · ${data.shots} 球${data.phase === 'won' ? ' · 已清空' : data.phase === 'stuck' ? ' · 可以悔一球' : ''}`;
      if (save.stats.bubbleBest[data.level] !== null) record = `${BUBBLE_LEVELS[data.level].name}最高 ${save.stats.bubbleBest[data.level]} 分`;
      if (data.phase === 'stuck') { continuing = true; action = '免费悔球 / 再挑战'; }
    }
    if (continuing && data.phase !== 'stuck') action = '接着上次玩';
    else if (data.phase === 'won' || data.phase === 'lost' || game === 'huarong' && hasEscaped(data.pieces)) action = '看看纪录 / 再挑战';
  }
  if (game === 'minesweeper') {
    const level = data?.level ?? 'sprout', best = save.stats.minesweeperBest[level];
    if (best !== null) record = `${MINE_LEVELS[level].name}最快 ${formatMineTime(best)}`;
  }
  if (game === 'brawl' && save.stats.brawlBest > 0) record = `最高 ${save.stats.brawlBest} 分 · 最佳 ${save.stats.brawlBestCombo} 连击`;
  if (['breakout', 'mining'].includes(game) && save.stats[`${game}Best`] > 0) record = `个人最高 ${save.stats[`${game}Best`]} 分`;
  return { game, ...GAME_CATALOG[game], cover: coverFor(game), continuing, progress, action, record, wins };
}
export function continueGame(save) {
  const cards = GAME_IDS.map(game => gameCard(save, game));
  return cards.find(card => card.game === save.settings.activeGame && card.continuing) ?? cards.find(card => card.continuing) ?? null;
}
export function randomGame(random = Math.random) {
  const value = random();
  if (!Number.isFinite(value) || value < 0 || value >= 1) throw Error('随机值需要在 0 到 1 之间。');
  return GAME_IDS[Math.floor(value * GAME_IDS.length)];
}
