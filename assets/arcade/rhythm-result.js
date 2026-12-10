import { rhythmScore, rhythmPercent, RHYTHM_LEVELS } from './rhythm.js';
import { rewardCompletion } from './save-data.js';
/** A session-only receipt. Exporting/restoring a completed song never runs this transaction. */
export function settleRhythm(save,state){
  if(!['won','finished'].includes(state.phase))return null;const result=rhythmScore(state),previous=save.stats.rhythmBest[state.level],key=`rhythm:${state.level}`,first=!save.stats.rewardedPuzzles.includes(key),coins=save.pet.coins,xp=save.pet.growth.xp;
  if(state.phase==='won'){
    if(!rewardCompletion(save,{game:'rhythm',level:state.level,roundId:state.roundId,puzzleKey:key,score:result.score}))return null;
  }else save.stats.rhythmBest[state.level]=Math.max(previous??0,result.score);
  return {roundId:state.roundId,newBest:previous===null||result.score>previous,first:state.phase==='won'&&first,coins:save.pet.coins-coins,xp:save.pet.growth.xp-xp};
}
export function rhythmResult(state,stats,receipt=null){
  if(!['won','finished'].includes(state.phase))return null;const result=rhythmScore(state),fresh=receipt?.roundId===state.roundId,claimed=stats.rewardedPuzzles.includes(`rhythm:${state.level}`);
  return {...result,title:state.phase==='won'?'这一程，心跳合上啦！':'这一段旋律，弹完啦。',name:RHYTHM_LEVELS[state.level].name,percent:rhythmPercent(result.score),newBest:Boolean(fresh&&receipt.newBest),
    reward:fresh&&receipt.first?`首次小礼物：胡萝卜币 +${receipt.coins}，亲密度 +${receipt.xp}${receipt.xp<8?'（按当前亲密度上限／已有奖励记录）':''}。`:state.phase==='finished'?'达到 60% 就能过关。没有扣币或失败惩罚，随时再听一遍。':claimed?'首次奖励已领取，重玩只更新次数与纪录，不重复发奖。':'这是存档里的成绩，查看时不会补发奖励。',
    note:fresh?'只和上次的自己比一比，就很好。':'从存档里翻出的成绩，不会重新庆祝或重复发奖。',journalId:`win:rhythm:${state.level}`};
}
