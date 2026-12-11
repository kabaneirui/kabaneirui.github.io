/** User-chosen relative weights and durations; visual only, never pet stats. */
export const PET_IDLE_ACTIONS=Object.freeze([
  ['look','待机晃头',30,2000,'轻轻左右歪头、眨眼和呼吸'],
  ['yawn','打哈欠',10,2500,'张嘴打哈欠，眯眼后伸懒腰'],
  ['roll','打滚',8,3000,'原地滚一圈，晃一晃站稳'],
  ['grimace','鬼脸',6,1500,'鼓腮、歪嘴，眯一只眼'],
  ['nuzzle','蹭屏幕',10,2000,'小碎步踏踏，脑袋蹭一下'],
  ['walk','踱步闲逛',15,4000,'安全空位内来回慢走，停下张望'],
  ['shake','抖毛 / 抖身子',7,1200,'小幅快速抖动全身'],
  ['sit','蹲坐发呆',20,3500,'乖乖蹲坐，偶尔眨眼'],
  ['hop','蹦跳一下',9,1000,'轻轻跳一下，落地站稳'],
  ['scratch','挠痒痒',7,2000,'抬起小手挠脑袋'],
  ['doze','打瞌睡点头',8,2500,'脑袋一点一点，不进入实际睡眠'],
  ['tail','摇尾巴',12,1800,'侧过身，轻轻摆动小尾巴'],
  ['peek','好奇探头',10,2000,'往前探身，歪头张望'],
].map(([id,label,weight,duration,description])=>Object.freeze({id,label,weight,duration,description})));
export const PET_LISTEN_ACTIONS=Object.freeze([
  ['sway','听歌轻摇',24],['bounce','听歌小跳',16],['nod','听歌点头',20],
].map(([id,label,weight])=>Object.freeze({id,label,weight,duration:3600})));
export const PET_GESTURE_FRAMES=Object.freeze(Object.fromEntries(Object.entries({
  look:[[0,'head-left'],[500,'head-blink'],[800,'head-right'],[1400,'head-left'],[1850,'idle']],
  yawn:[[0,'blink'],[300,'yawn-open'],[1450,'yawn-open'],[1700,'stretch'],[2250,'idle']],
  roll:[[0,'blink'],[300,'sit-blink'],[2000,'sit-open'],[2400,'idle']],
  grimace:[[0,'head-left'],[200,'grimace'],[1250,'idle']],
  nuzzle:[[0,'walk-2'],[220,'walk-1'],[440,'nuzzle-left'],[850,'nuzzle-right'],[1300,'nuzzle-left'],[1750,'idle']],
  shake:[[0,'shake-left'],[120,'shake-right'],[240,'shake-left'],[360,'shake-right'],[480,'shake-left'],[600,'shake-right'],[720,'shake-left'],[840,'shake-right'],[1000,'idle']],
  sit:[[0,'sit-open'],[900,'sit-blink'],[1120,'sit-open'],[2200,'sit-blink'],[2430,'sit-open'],[3200,'idle']],
  hop:[[0,'happy'],[600,'idle'],[850,'blink']],
  scratch:[[0,'scratch-up'],[350,'scratch-down'],[600,'scratch-up'],[850,'scratch-down'],[1100,'scratch-up'],[1400,'scratch-down'],[1750,'idle']],
  doze:[[0,'doze-up'],[400,'doze-down'],[850,'doze-up'],[1200,'doze-down'],[1650,'doze-up'],[2100,'doze-down'],[2350,'blink']],
  tail:[[0,'tail-left'],[200,'tail-right'],[400,'tail-left'],[600,'tail-right'],[800,'tail-left'],[1000,'tail-right'],[1200,'tail-left'],[1400,'tail-right'],[1650,'idle']],
  peek:[[0,'peek-left'],[650,'peek-right'],[1200,'peek-left'],[1750,'idle']],
}).map(([id,frames])=>[id,Object.freeze(frames.map(frame=>Object.freeze(frame)))])));
export const PET_GESTURE_POSES=Object.freeze([...new Set(Object.values(PET_GESTURE_FRAMES).flat().map(f=>f[1]))].filter(id=>!['idle','blink','stretch','happy','walk-1','walk-2'].includes(id)));
export function petGestureArt(pose){return PET_GESTURE_POSES.includes(pose)?`/assets/arcade/pixel-pet/gestures/${pose}.webp?pet-gestures-v1`:null;}
/** Additive, smooth state biases; each stat is read only and missing values are neutral. */
const STATE_BIASES = Object.freeze(Object.fromEntries(Object.entries({
  look: { tired: .4, lonely: .45 },
  yawn: { tired: 2.5, lively: -.3, full: .35 },
  roll: { tired: -.6, lively: .6, happy: .7, lonely: -.3, hungry: -.35, dirty: -.25 },
  grimace: { happy: .8, lonely: -.35 },
  nuzzle: { happy: .5, lonely: .9, hungry: 1 },
  walk: { tired: -.65, lively: .65, hungry: -.3 },
  shake: { dirty: 2.2 },
  sit: { tired: 1.5, lonely: .9, hungry: .3, full: .35 },
  hop: { tired: -.7, lively: .8, happy: .8, lonely: -.4, hungry: -.4 },
  scratch: { dirty: 2.5 },
  doze: { tired: 3, lively: -.4, full: .25 },
  tail: { happy: 1, lonely: -.3, full: .2 },
  peek: { happy: .3, lonely: .25, hungry: 1.1 },
  sway: { tired: .4, happy: .3 },
  bounce: { tired: -.65, lively: .6, happy: .55, lonely: -.35, hungry: -.35 },
  nod: { tired: .6 },
  toy: { tired: -.5, lively: .45, happy: .5, lonely: -.25, hungry: -.35 },
}).map(([id,bias]) => [id,Object.freeze(bias)])));
const stateValue = value => Number.isFinite(value) ? Math.max(0,Math.min(100,value)) : 50;
const lowState = value => Math.max(0,(50-stateValue(value))/50);
const highState = value => Math.max(0,(stateValue(value)-50)/50);
/** Multiplies the user's base weight, NOT the normalized probability. Never disables an action. */
export function petStateWeightMultiplier(id,state) {
  if (!state || !Object.hasOwn(STATE_BIASES,id)) return 1;
  const strengths = {
    tired: lowState(state.energy), lively: highState(state.energy),
    lonely: lowState(state.mood), happy: highState(state.mood),
    dirty: lowState(state.cleanliness), hungry: lowState(state.fullness), full: highState(state.fullness),
  };
  const bias = Object.entries(STATE_BIASES[id]).reduce((sum,[key,value]) => sum + strengths[key]*value,0);
  return Math.max(.35,Math.min(4,1+bias));
}
export function petActionPool(context,{music=false,lastAction=context?.lastAction}={}){
  if(!context)return [];
  return [...PET_IDLE_ACTIONS,...(music?PET_LISTEN_ACTIONS:[]),...(['yarn','carrot'].includes(context.toy)?[{id:'toy',weight:7,duration:4000}]:[])].filter(a=>a.id!==lastAction&&(a.id!=='walk'||context.activity==='free'&&context.canWalk)).map(action=>{
    const factor=petStateWeightMultiplier(action.id,context.petState);
    return factor===1?action:{...action,weight:action.weight*factor};
  });
}
export function choosePetAction(context,random=Math.random,options={}){
  const pool=petActionPool(context,options);if(!pool.length)return null;
  const value=random(),unit=Number.isFinite(value)?Math.max(0,Math.min(.999999,value)):.5;
  let slot=unit*pool.reduce((sum,a)=>sum+a.weight,0);
  for(const action of pool){slot-=action.weight;if(slot<0)return action;}return pool.at(-1);
}
/** Forward, pause to look, return; no saved movement, never leaves the planned segment. */
export function petWalkPhase(progress){
  const p=Math.max(0,Math.min(1,progress));
  if(p<.4)return {distance:p/.4,direction:1,paused:false};
  if(p<.55)return {distance:1,direction:1,paused:true};
  if(p<.95)return {distance:1-(p-.55)/.4,direction:-1,paused:false};
  return {distance:0,direction:-1,paused:true};
}
