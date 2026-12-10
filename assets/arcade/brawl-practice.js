/** Disposable practice and a read-only combo coach. No storage, rewards or browser APIs. */
import { BRAWL_TYPES, createBrawl, pauseBrawl, brawlSnapshot, brawlAttackSpec } from './brawl.js';

export function createBrawlPractice() {
  const state=createBrawl('practice-only');
  state.mode='practice';state.player.x=230;
  state.enemies=[{id:'pillow-dummy',type:'boss',x:280,y:265,hp:BRAWL_TYPES.boss.hp,face:-1,cooldown:0,stun:0,knock:0,guard:0,action:null}];
  state.props=[{id:'practice-box1',x:160,y:192,hp:18,picked:false},{id:'practice-box2',x:430,y:295,hp:18,picked:false}];
  return state;
}
export function supplyPracticePillow(state) {
  if(state.mode!=='practice'||state.phase!=='playing'||state.player.holding)return state;
  return {...state,player:{...state.player,holding:true}};
}
export function createBrawlSession(state,touched=false) {
  if(state.mode==='practice')throw Error('正式冒险不能从练习场创建。');
  return {mode:'adventure',state,adventure:null,touched};
}
export function updateBrawlSession(session,state,touched=false) {
  if((state.mode==='practice')!==(session.mode==='practice'))throw Error('练习与正式冒险不可混用。');
  return {...session,state,touched:session.touched||(session.mode==='adventure'&&touched)};
}
export function enterBrawlPractice(session) {
  if(session.mode==='practice')return session;
  return {...session,mode:'practice',adventure:pauseBrawl(session.state),state:createBrawlPractice()};
}
export function leaveBrawlPractice(session) {
  if(session.mode!=='practice')return session;
  return {...session,mode:'adventure',state:session.adventure,adventure:null};
}
export function brawlSessionSnapshot(session) {
  if(!session.touched)return null;
  return brawlSnapshot(session.mode==='practice'?session.adventure:session.state);
}

/** Uses simulation time and the exact input buffer rules, never wall-clock timers. */
export function brawlComboHint(state) {
  const p=state.player,a=p.attack,chain=p.chainTTL>0?p.chain:0;
  let completed=Math.min(2,chain),next=chain>0?Math.min(2,chain):0;
  let ready=true,queued=false,remaining=0,fraction=0,message=next===2?'现在接重拳 K，打出击飞收尾':'先轻拳 J，再接一拳 J';
  let kind='idle';
  if(a?.kind==='heavy') {
    if(a.chain===3){completed=3;next=-1;ready=false;kind='finisher';message=a.hits.some(id=>state.enemies.some(e=>e.id===id))?'击飞收尾命中！下一轮从 J 开始':'击飞收尾出手；面向同一条路上的对手';}
    else {completed=0;next=0;ready=a.time>=.1;kind='recovery';message='普通重拳出手中，下一轮从轻拳 J 开始';}
  }else if(a?.kind==='light') {
    ready=a.time>=.1;remaining=Math.max(0,brawlAttackSpec(a).duration-a.time);
    fraction=ready?Math.min(1,remaining/(brawlAttackSpec(a).duration-.1)):0;
    queued=(next===1&&p.buffer==='light')||(next===2&&p.buffer==='heavy');
    kind=queued?'queued':ready?'window':'windup';
    message=queued?(next===1?'第二拳已接好，等它出手':'重拳已接好，等击飞收尾'):!ready?'这一拳出手中，稍等一下再接':next===2?'现在接重拳 K，打出击飞收尾':'现在再接轻拳 J';
    if(p.buffer==='heavy'&&next===1)message='已接普通重拳；改按 J 可接第二轻拳';
    if(p.buffer==='light'&&next===2)message='已接第三轻拳；改按 K 可接击飞收尾';
  }else if(chain>0) {
    kind='window';remaining=p.chainTTL;fraction=Math.min(1,remaining/.8);message=next===2?'现在接重拳 K，打出击飞收尾':'现在再接轻拳 J';
  }
  if(state.phase!=='playing'){ready=false;queued=false;kind='paused';remaining=0;fraction=0;message=state.phase==='paused'?'已暂停，继续后再接拳':'准备好再开始；提示可以随时收起';}
  else if(p.stun>0||p.dashTime>0){ready=false;queued=false;kind='blocked';remaining=0;fraction=0;message=p.stun>0?'先稳住，受击恢复后再从 J 开始':'闪避中，落稳后再出拳';}
  return {kind,ready,queued,next,completed,remaining,fraction,message,steps:[0,1,2].map(i=>i<completed?'done':i===next?(queued?'queued':ready?'next':'waiting'):'pending')};
}
