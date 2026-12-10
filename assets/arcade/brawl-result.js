import { rewardCompletion } from './save-data.js';

const finished = state => state?.mode === undefined && state?.phase === 'won';
/** Called inside a store transaction. The receipt is session-only, never a save field. */
export function settleBrawl(save, state) {
  if (!finished(state)) return null;
  const previousScore = save.stats.brawlBest, previousCombo = save.stats.brawlBestCombo;
  const firstReward = !save.stats.rewardedPuzzles.includes('brawl:forest');
  const coins = save.pet.coins, xp = save.pet.growth.xp;
  const recorded = rewardCompletion(save, { game: 'brawl', roundId: state.roundId, puzzleKey: 'brawl:forest', score: state.score, bestCombo: state.bestCombo });
  if (!recorded) return null;
  return Object.freeze({
    roundId: state.roundId, score: state.score, bestCombo: state.bestCombo, retries: state.retries,
    newHighScore: state.score > previousScore, newBestCombo: state.bestCombo > previousCombo,
    firstReward, coinsAdded: save.pet.coins - coins, xpAdded: save.pet.growth.xp - xp,
    affectionAtLimit: save.pet.growth.xp === 100,
  });
}
/** Read-only rendering, including an honest, non-celebratory view of restored wins. */
export function brawlResult(state, stats, receipt = null) {
  if (!finished(state)) return null;
  const fresh = receipt?.roundId === state.roundId && receipt.score === state.score && receipt.bestCombo === state.bestCombo && receipt.retries === state.retries;
  const rewardClaimed = stats.rewardedPuzzles.includes('brawl:forest');
  let rewardTitle, rewardText;
  if (fresh && receipt.firstReward) {
    rewardTitle = '第一次走完森林 · 小礼物收好啦';
    const affection = receipt.xpAdded === 8 ? '亲密度 +8' : receipt.xpAdded > 0 ? `亲密度 +${receipt.xpAdded}（已到上限 100）` : receipt.affectionAtLimit ? '亲密度已满，不再增加' : '亲密度奖励已领取，不再增加';
    rewardText = `胡萝卜币 +${receipt.coinsAdded} · ${affection}。首次奖励只领取一次，重玩不需要花币。`;
  } else if (fresh) {
    rewardTitle = '又走完一程，纪录留下了';
    rewardText = '首次奖励已经领取过，本次不重复增加胡萝卜币或亲密度。重玩只更新通关次数与个人纪录。';
  } else {
    rewardTitle = '这张成绩单，从存档里翻出来了';
    rewardText = rewardClaimed ? '首次奖励已经领取过。查看、刷新或返回大厅不会重复发奖，也不会把旧成绩说成新纪录。' : '首次奖励只领取一次。这是存档中的通关成绩，查看本页不会补发奖励或猜测当时的纪录。';
  }
  return {
    score: state.score, bestCombo: state.bestCombo, retries: state.retries,
    highScore: Math.max(stats.brawlBest, state.score), highCombo: Math.max(stats.brawlBestCombo, state.bestCombo),
    newHighScore: Boolean(fresh && receipt.newHighScore), newBestCombo: Boolean(fresh && receipt.newBestCombo),
    fresh: Boolean(fresh), rewardTitle, rewardText,
    journalId: 'win:brawl',
    note: state.retries === 0 ? '这一程没有重试。小拳套，表现不错呀。' : `途中重试了 ${state.retries} 次，还是走到了终点。慢慢来，也算数。`,
  };
}
