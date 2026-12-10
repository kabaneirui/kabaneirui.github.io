import {COTTAGE_FURNITURE,validateCottageLayout} from './cottage-layout.js?furnish-v1';
import {DECORATIONS,DECORATION_LIMIT,createDecorations,validateDecorations} from './decorations.js?decorations-v1';
import {validateLayout} from './layout.js?decorations-v1';
/** Shared farm rules: milliseconds are real time. Only the server chooses mutation timestamps. */
export const HOUR = 3600000, DAY = 24 * HOUR;
export const CROPS = Object.freeze({carrot:{name:'胡萝卜',hours:2,cost:2,yield:4,value:2},radish:{name:'白萝卜',hours:4,cost:3,yield:5,value:2},tomato:{name:'番茄',hours:8,cost:5,yield:6,value:3},pumpkin:{name:'南瓜',hours:12,cost:8,yield:4,value:6}});
export const TREES = Object.freeze({apple:{name:'苹果树',hours:24,regrow:12,cost:15,yield:4,value:5},peach:{name:'桃树',hours:48,regrow:24,cost:20,yield:5,value:6}});
export const ANIMALS = Object.freeze({rabbit:{name:'小兔',hours:24,interval:8,cost:20,product:'幸运草',value:5},chicken:{name:'小鸡',hours:36,interval:6,cost:18,product:'鸡蛋',value:5},sheep:{name:'小羊',hours:48,interval:12,cost:28,product:'羊毛',value:9}});
export const WEATHER_NAMES = Object.freeze({sunny:'晴朗',cloudy:'多云',rain:'小雨',snow:'飘雪'});
export class FarmError extends Error { constructor(message,status=400){super(message);this.status=status;} }
const check=(ok,message,status)=>{if(!ok)throw new FarmError(message,status);};
const integer=(n,min=0,max=8640000000000000)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const has=(object,key)=>typeof key==='string'&&Object.hasOwn(object,key);
export function farmName(value='路过的兔友'){check(typeof value==='string'&&value.trim().length>=1&&value.trim().length<=12&&!/[<>\p{C}]/u.test(value),'昵称需要 1–12 个字，不含标签或控制字符。');return value.trim();}
export function createWorld(now){check(integer(now),'农场时间不正确。');return {schema:1,createdAt:now,updatedAt:now,revision:0,weatherSeed:271828,coins:120,harvests:0,plots:Array(12).fill(null),trees:Array(4).fill(null),animals:Array(4).fill(null),journal:[],receipts:[]};}
export function validateWorld(raw){
  check(raw&&raw.schema===1&&integer(raw.createdAt)&&integer(raw.updatedAt,raw.createdAt)&&integer(raw.revision,0,1000000000)&&integer(raw.weatherSeed,0,0xffffffff)&&integer(raw.coins,0,1000000)&&integer(raw.harvests,0,1000000000),'农场存档格式不正确。');
  const state=structuredClone(raw);
  const entityIds=new Set();
  let layout,decorations,cottageLayout;try{cottageLayout=validateCottageLayout(raw.cottageLayout);layout=validateLayout(raw.layout);decorations=validateDecorations(raw.decorations,layout);}catch(e){throw new FarmError(e.message);}
  for(const item of decorations.items)if(item){check(integer(item.placedAt,state.createdAt,state.updatedAt),'装饰摆放时间不正确。');farmName(item.by);}
  for(const [key,length,types] of [['plots',12,CROPS],['trees',4,TREES],['animals',4,ANIMALS]]){
    check(Array.isArray(state[key])&&state[key].length===length,'农场格子数量不正确。');
    for(const entry of state[key])if(entry!==null){
      check(entry&&has(types,entry.kind)&&integer(entry.startedAt,state.createdAt,state.updatedAt)&&typeof entry.id==='string'&&/^[a-z0-9-]{16,64}$/i.test(entry.id),'农场生长记录不正确。');check(!entityIds.has(entry.id)&&typeof entry.by==='string','农场种植编号或昵称不正确。');entityIds.add(entry.id);farmName(entry.by);
      const fields=key==='plots'?['wateredAt']:key==='trees'?['pickedAt']:['fedAt','collectedAt'];
      for(const field of fields)check(entry[field]===null||integer(entry[field],entry.startedAt,state.updatedAt),'农场照顾时间不正确。');
    }
  }
  check(Array.isArray(state.journal)&&state.journal.length<=40&&Array.isArray(state.receipts)&&state.receipts.length<=256,'农场记录数量不正确。');
  for(const item of state.journal){check(item&&integer(item.at,state.createdAt,state.updatedAt)&&typeof item.text==='string'&&item.text.length<=100&&!/[<>\p{C}]/u.test(item.text),'农场日志不正确。');check(typeof item.by==='string','农场日志昵称不正确。');farmName(item.by);}
  const ids=new Set();for(const item of state.receipts){check(item&&typeof item.id==='string'&&/^[a-z0-9-]{16,64}$/i.test(item.id)&&!ids.has(item.id)&&typeof item.key==='string'&&item.key.length<=200&&integer(item.revision,1,state.revision),'农场操作收据不正确。');ids.add(item.id);}
  // Keep only canonical save fields; derived public-view fields never enter persisted state.
  return {
    ...Object.fromEntries(['schema','createdAt','updatedAt','revision','weatherSeed','coins','harvests'].map(k=>[k,state[k]])),
    ...Object.fromEntries(['plots','trees','animals'].map(group=>[group,state[group].map(e=>e===null?null:{
      id:e.id,kind:e.kind,startedAt:e.startedAt,by:farmName(e.by),
      ...Object.fromEntries((group==='plots'?['wateredAt']:group==='trees'?['pickedAt']:['fedAt','collectedAt']).map(k=>[k,e[k]]))
    })])),
    ...(raw.layout!==undefined?{layout}:{}),
    ...(raw.decorations!==undefined?{decorations}:{}),
    ...(raw.cottageLayout!==undefined?{cottageLayout}:{}),
    journal:state.journal.map(e=>({at:e.at,by:farmName(e.by),text:e.text})),
    receipts:state.receipts.map(e=>({id:e.id,key:e.key,revision:e.revision}))
  };
}
export function weatherAt(now,seed=271828){
  check(integer(now)&&integer(seed,0,0xffffffff),'天气时间不正确。');const band=Math.floor(now/(6*HOUR));let h=Math.imul((band^seed)>>>0,0x45d9f3b);h=(h^(h>>>16))>>>0;
  const month=new Date(now+8*HOUR).getUTCMonth()+1,roll=h%10;
  const kind=roll<4?'sunny':roll<7?'cloudy':roll<9?'rain':([12,1,2].includes(month)?'snow':'rain');
  const hour=new Date(now+8*HOUR).getUTCHours();return {kind,name:WEATHER_NAMES[kind],night:hour<7||hour>=19,nextAt:(band+1)*6*HOUR};
}
export function rainDuring(start,end,seed){check(integer(start)&&integer(end,start)&&end-start<=12*HOUR,'作物补水区间不正确。');for(let t=Math.floor(start/(6*HOUR))*6*HOUR;t<=end;t+=6*HOUR)if(weatherAt(t,seed).kind==='rain')return true;return false;}
export function cropView(entry,now,seed=271828,options={}){if(!entry)return null;const c=CROPS[entry.kind],readyAt=entry.startedAt+c.hours*HOUR,progress=Math.max(0,Math.min(1,(now-entry.startedAt)/(c.hours*HOUR)));return {name:c.name,kind:entry.kind,ready:now>=readyAt,readyAt,progress,stage:progress>=1?'ripe':progress>=.5?'growing':'sprout',watered:entry.wateredAt!==null||(!options.realWeather&&rainDuring(entry.startedAt,Math.min(now,readyAt),seed))};}
export function treeView(entry,now){if(!entry)return null;const t=TREES[entry.kind],readyAt=entry.pickedAt===null?entry.startedAt+t.hours*HOUR:entry.pickedAt+t.regrow*HOUR;return {name:t.name,kind:entry.kind,ready:now>=readyAt,readyAt,grown:now>=entry.startedAt+t.hours*HOUR};}
export function animalView(entry,now){if(!entry)return null;const a=ANIMALS[entry.kind],adultAt=entry.startedAt+a.hours*HOUR,readyAt=Math.max(adultAt,entry.collectedAt??adultAt)+a.interval*HOUR;return {name:a.name,kind:entry.kind,grown:now>=adultAt,adultAt,readyAt,ready:now>=readyAt,product:a.product,fed:entry.fedAt!==null&&now-entry.fedAt<DAY};}
export function worldView(raw,now,options={}){const s=validateWorld(raw);return {...s,receipts:[],weather:weatherAt(now,s.weatherSeed),plots:s.plots.map(e=>e?{...e,...cropView(e,now,s.weatherSeed,options)}:null),trees:s.trees.map(e=>e?{...e,...treeView(e,now)}:null),animals:s.animals.map(e=>e?{...e,...animalView(e,now)}:null)};}
export function validateCommand(raw){
  check(raw&&typeof raw==='object'&&!Array.isArray(raw)&&Object.keys(raw).every(k=>['id','type','slot','kind','by','group','x','y','width','height','zone','rotation','expectedRevision'].includes(k)),'只能提交农场操作，不能上传整份存档。');
  check(typeof raw.id==='string'&&/^[a-z0-9-]{16,64}$/i.test(raw.id),'操作编号不正确。');
  if(raw.type==='furnish'){
    check(Object.keys(raw).every(k=>['id','type','slot','by','x','y','expectedRevision'].includes(k)),'室内布置不能附带种类、旋转或整份存档。');
    check(integer(raw.expectedRevision,0,1000000000)&&integer(raw.slot,0,COTTAGE_FURNITURE.length-1),'室内布置需要当前版本与已有家具位。');
    check(integer(raw.x,0,768)&&integer(raw.y,0,512)&&raw.x%16===0&&raw.y%16===0,'家具位置需要按 16 格对齐。');
    return {id:raw.id,type:raw.type,slot:raw.slot,by:farmName(raw.by),x:raw.x,y:raw.y,expectedRevision:raw.expectedRevision};
  }
  if(['decorate','redecorate','undecorate'].includes(raw.type)){
    const fields=raw.type==='decorate'?['kind','x','y','rotation']:raw.type==='redecorate'?['x','y','rotation']:[];
    check(Object.keys(raw).every(k=>['id','type','slot','by','expectedRevision',...fields].includes(k)),'装修操作包含不支持的参数。');
    check(integer(raw.expectedRevision,0,1000000000)&&integer(raw.slot,0,DECORATION_LIMIT-1),'装修需要当前版本与已有装饰位。');
    if(raw.type==='decorate')check(has(DECORATIONS,raw.kind),'装饰种类不正确。');
    for(const f of fields)if(f!=='kind')check(integer(raw[f],0,f==='rotation'?3:768)&&(f==='rotation'||raw[f]%16===0),'装修坐标或朝向不正确。');
    return {id:raw.id,type:raw.type,slot:raw.slot,by:farmName(raw.by),expectedRevision:raw.expectedRevision,...Object.fromEntries(fields.map(k=>[k,raw[k]]))};
  }
  if(['move','pasture','rehome'].includes(raw.type)){
    check(integer(raw.expectedRevision,0,1000000000),'布局操作需要当前存档版本。');
    const fields=raw.type==='move'?['group','x','y']:raw.type==='pasture'?['x','y','width','height']:['zone'];
    check(Object.keys(raw).every(k=>['id','type','slot','by','expectedRevision',...fields].includes(k)),'布局操作包含不支持的参数。');
    check(raw.type!=='move'||['plots','trees'].includes(raw.group),'只能移动菜地或果树。');
    check(integer(raw.slot,0,raw.type==='move'?(raw.group==='plots'?11:3):raw.type==='pasture'?1:3),'庄园布局位置不正确。');
    for(const f of fields)if(f!=='group')check(integer(raw[f],0,f==='zone'?1:768),'庄园布局坐标不正确。');
    return {id:raw.id,type:raw.type,slot:raw.slot,by:farmName(raw.by),expectedRevision:raw.expectedRevision,...Object.fromEntries(fields.map(k=>[k,raw[k]]))};
  }
  check(Object.keys(raw).every(k=>['id','type','slot','kind','by'].includes(k)),'照顾操作不能附带布局参数。');
  check(['plant','water','harvest','tree','fruit','adopt','feed','collect'].includes(raw.type),'不支持这个农场操作。');
  const types=['plant','water','harvest'].includes(raw.type)?CROPS:['tree','fruit'].includes(raw.type)?TREES:ANIMALS;
  check(integer(raw.slot,0,types===CROPS?11:3),'农场位置不正确。');
  if(['plant','tree','adopt'].includes(raw.type))check(has(types,raw.kind),'种类不正确。');else check(raw.kind===undefined,'这个操作不接受种类参数。');
  return {id:raw.id,type:raw.type,slot:raw.slot,...(raw.kind?{kind:raw.kind}:{}),by:farmName(raw.by)};
}
export function applyFarmAction(raw,command,now,options={}){
  const state=validateWorld(raw),action=validateCommand(command);check(integer(now,state.updatedAt),'服务器时间不能倒退。');
  const decorating=['decorate','redecorate','undecorate'].includes(action.type),editing=action.type==='furnish'||decorating||['move','pasture','rehome'].includes(action.type);
  const key=editing?JSON.stringify(Object.fromEntries(Object.entries(action).filter(([k])=>k!=='id'))):JSON.stringify([action.type,action.slot,action.kind??null,action.by]);const previous=state.receipts.find(r=>r.id===action.id);
  if(previous){check(previous.key===key,'这个操作编号已用于其他操作。',409);return {state,replay:true,message:'此操作已完成，没有重复扣费或收获。'};}
  let text='';const pay=cost=>{check(state.coins>=cost,'公共仓库的胡萝卜币不足，先收获一些吧。',409);state.coins-=cost;};
  const gain=value=>{state.coins=Math.min(1000000,state.coins+value);state.harvests++;};
  const fresh=()=>({id:action.id,kind:action.kind,startedAt:now,by:action.by});
  if(action.type==='furnish'){
    check(action.expectedRevision===state.revision,'其他兔友刚刚更新了庄园，请重新预览室内布置。',409);
    const next=validateCottageLayout(state.cottageLayout);next.positions[action.slot]={x:action.x,y:action.y};
    try{state.cottageLayout=validateCottageLayout(next);}catch(e){throw new FarmError(e.message,409);}
    text=`重新布置了小屋里的${COTTAGE_FURNITURE[action.slot].name}`;
  }else if(decorating){
    check(action.expectedRevision===state.revision,'其他兔友刚刚更新了庄园，请刷新后重新预览装修。',409);
    const decorations=state.decorations??createDecorations(),item=decorations.items[action.slot];
    if(action.type==='decorate'){check(!item,'这件装饰位已经被使用，请重新选择。',409);decorations.items[action.slot]={id:action.id,kind:action.kind,x:action.x,y:action.y,rotation:action.rotation,by:action.by,placedAt:now};text=`摆放了${DECORATIONS[action.kind].name}`;}
    else{check(item,'这件装饰已被其他兔友收起，请刷新。',409);if(action.type==='redecorate'){Object.assign(item,{x:action.x,y:action.y,rotation:action.rotation});text=`调整了${DECORATIONS[item.kind].name}的位置与朝向`;}else{decorations.items[action.slot]=null;text=`收起了${DECORATIONS[item.kind].name}`;}}
    try{state.decorations=validateDecorations(decorations,state.layout);}catch(e){throw new FarmError(e.message,409);}
  }else if(editing){
    check(action.expectedRevision===state.revision,'其他兔友刚刚更新了庄园，请刷新后重新规划。',409);
    const layout=validateLayout(state.layout);
    if(action.type==='move'){layout[action.group][action.slot]={x:action.x,y:action.y};text=`重新安排了 ${action.slot+1} 号${action.group==='plots'?'菜地':'果树'}`;}
    else if(action.type==='pasture'){layout.pastures[action.slot]={x:action.x,y:action.y,width:action.width,height:action.height};text=`规划了 ${action.slot+1} 号散养区域`;}
    else{check(state.animals[action.slot],'先迎接这位动物伙伴。',409);layout.animalZones[action.slot]=action.zone;text=`让 ${action.slot+1} 号小伙伴搬到 ${action.zone+1} 号散养区`;}
    try{state.layout=validateLayout(layout);validateDecorations(state.decorations,state.layout);}catch(e){throw new FarmError(e.message,409);}
  }else if(['plant','water','harvest'].includes(action.type)){
    const plot=state.plots[action.slot];
    if(action.type==='plant'){check(!plot,'这块地已有人种下作物，请一起照顾它。',409);pay(CROPS[action.kind].cost);state.plots[action.slot]={...fresh(),wateredAt:null};text=`在 ${action.slot+1} 号地种下${CROPS[action.kind].name}`;}
    else{check(plot,'这里还没有作物。',409);const view=cropView(plot,now,state.weatherSeed,options);
      if(action.type==='water'){check(!view.ready,'已经成熟啦，直接收获吧。',409);check(plot.wateredAt===null||now-plot.wateredAt>=HOUR,'这块地最近浇过水，过一小时再来。',409);plot.wateredAt=now;text=`给 ${action.slot+1} 号地浇了水`;}
      else{check(view.ready,'作物还在按真实时间生长，暂时不能收获。',409);const c=CROPS[plot.kind],amount=c.yield+(view.watered?1:0);gain(amount*c.value);state.plots[action.slot]=null;text=`收获了 ${amount} 根／颗${c.name}，放进公共仓库`;}
    }
  }else if(['tree','fruit'].includes(action.type)){
    const tree=state.trees[action.slot];
    if(action.type==='tree'){check(!tree,'这里已经有一棵果树。',409);pay(TREES[action.kind].cost);state.trees[action.slot]={...fresh(),pickedAt:null};text=`种下了一棵${TREES[action.kind].name}`;}
    else{check(tree&&treeView(tree,now).ready,'果实还没有成熟。',409);const t=TREES[tree.kind];gain(t.yield*t.value);tree.pickedAt=now;text=`采下${t.name}的果实，果树会继续结果`;}
  }else{
    const animal=state.animals[action.slot];
    if(action.type==='adopt'){check(!animal,'这处牧场已经有小伙伴入住。',409);pay(ANIMALS[action.kind].cost);state.animals[action.slot]={...fresh(),fedAt:null,collectedAt:null};text=`迎来一只${ANIMALS[action.kind].name}`;}
    else{check(animal,'这里还没有动物。',409);const view=animalView(animal,now);
      if(action.type==='feed'){check(animal.fedAt===null||now-animal.fedAt>=HOUR,'它刚刚吃过，过一小时再来看它。',409);animal.fedAt=now;text=`照顾了${view.name}，它很开心`;}
      else{check(view.ready,'小伙伴的礼物还没有准备好。',409);gain(ANIMALS[animal.kind].value+(view.fed?2:0));animal.collectedAt=now;text=`收下${view.name}准备的${view.product}`;}
    }
  }
  state.revision++;state.updatedAt=now;state.journal.push({at:now,by:action.by,text});state.journal=state.journal.slice(-40);state.receipts.push({id:action.id,key,revision:state.revision});state.receipts=state.receipts.slice(-256);
  return {state:validateWorld(state),replay:false,message:text+'。'};
}
export function createDemoWorld(now){const s=createWorld(now-3*DAY);s.updatedAt=now;s.plots[0]={id:'demo-carrot-00000001',kind:'carrot',startedAt:now-3*HOUR,by:'示例小兔',wateredAt:now-2*HOUR};s.trees[0]={id:'demo-apple-000000001',kind:'apple',startedAt:now-2*DAY,by:'示例小兔',pickedAt:null};s.animals[0]={id:'demo-rabbit-00000001',kind:'rabbit',startedAt:now-2*DAY,by:'示例小兔',fedAt:null,collectedAt:null};return validateWorld(s);}
export function durationText(ms){const minutes=Math.ceil(Math.max(0,ms)/60000);if(!minutes)return '可以收获';if(minutes<60)return `${minutes} 分钟`;return `${Math.floor(minutes/60)} 小时 ${minutes%60} 分钟`;}
