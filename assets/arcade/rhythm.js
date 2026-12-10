/** Original, single-button seven-count rhythm game. All timings are absolute milliseconds. */
export const RHYTHM = Object.freeze({ perfect:55, good:100, window:160, pass:6000, maxExtra:100 });
export const RHYTHM_LEVELS = Object.freeze({
  meadow:Object.freeze({name:'草地心跳',note:'听见六声提示，第七拍按空格。先跟着小灯数拍。',bpms:[100],phrases:6,coins:3}),
  moon:Object.freeze({name:'月光空拍',note:'部分小节的第五、六声提示会藏起来。节拍没有停，继续在心里数。',bpms:[108],phrases:8,coins:4}),
  forest:Object.freeze({name:'森林变奏',note:'每两小节会换速度。每段前会显示新 BPM，仍在第七拍按空格。',bpms:[96,96,112,112,124,124,104,104,116,116],phrases:10,coins:5}),
});
const check=(ok,message)=>{if(!ok)throw Error(`兔兔心跳：${message}`);};
const integer=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const charts=new Map();
export function rhythmLevel(level){check(Object.hasOwn(RHYTHM_LEVELS,level),'未知关卡。');return RHYTHM_LEVELS[level];}
export function rhythmChart(level='meadow'){
  const def=rhythmLevel(level);if(charts.has(level))return charts.get(level);
  const firstBeat=60000/def.bpms[0],countInMs=Math.round(3*firstBeat),phrases=[],cues=[],music=[];let cursor=countInMs;
  for(let i=0;i<3;i++)cues.push(Object.freeze({at:Math.round(i*firstBeat),kind:'count',beat:i+1,phrase:-1}));
  const notes=[261.63,293.66,329.63,392,440];
  for(let i=0;i<def.phrases;i++){
    const bpm=def.bpms[i%def.bpms.length],beatMs=60000/bpm,start=Math.round(cursor),target=Math.round(cursor+6*beatMs),end=Math.round(cursor+8*beatMs);
    const silent=level==='moon'&&i%3!==0?[5,6]:level==='forest'&&i>=6?[6]:[];
    phrases.push(Object.freeze({index:i,start,target,end,bpm,beatMs,beats:Object.freeze(Array.from({length:8},(_,n)=>Math.round(cursor+n*beatMs))),silent:Object.freeze(silent)}));
    for(let beat=1;beat<=6;beat++)if(!silent.includes(beat))cues.push(Object.freeze({at:Math.round(cursor+(beat-1)*beatMs),kind:'cue',beat,phrase:i}));
    // A short original pentatonic arrangement; no seventh-beat cue and no external recordings.
    music.push(Object.freeze({at:start,hz:notes[i%5]/2,duration:beatMs*.7,kind:'bass'}));
    for(const [beat,n]of [[1,i],[3,i+2],[5,i+3],[8,i+1]])music.push(Object.freeze({at:Math.round(cursor+(beat-1)*beatMs),hz:notes[n%5],duration:beatMs*.35,kind:'melody'}));
    cursor+=8*beatMs;
  }
  const chart=Object.freeze({level,countInMs,phrases:Object.freeze(phrases),cues:Object.freeze(cues),music:Object.freeze(music),durationMs:Math.round(cursor)});charts.set(level,chart);return chart;
}
export function createRhythm(level='meadow',roundId='rhythm-round',offsetMs=0){
  const chart=rhythmChart(level);check(typeof roundId==='string'&&/^[a-zA-Z0-9:_-]{1,100}$/.test(roundId),'本局编号不正确。');check(integer(offsetMs,-250,250),'校准偏移不正确。');
  return {level,roundId,phase:'ready',elapsedMs:0,offsetMs,judgements:Array(chart.phrases.length).fill(null),extras:Array(chart.phrases.length).fill(0)};
}
export function startRhythm(state){return ['ready','paused'].includes(state.phase)?{...state,phase:'playing'}:state;}
export function rhythmPosition(state){
  const chart=rhythmChart(state.level),ms=state.elapsedMs;
  if(ms<chart.countInMs)return {phrase:0,beat:0,count:Math.min(3,Math.floor(ms/(chart.countInMs/3))+1),bpm:chart.phrases[0].bpm,silent:false,rest:false,progress:ms/chart.durationMs};
  const phrase=chart.phrases.find(p=>ms<p.end)??chart.phrases.at(-1),beat=Math.max(1,phrase.beats.filter(at=>at<=ms).length);
  return {phrase:phrase.index,beat,count:0,bpm:phrase.bpm,silent:phrase.silent.includes(beat),rest:beat===8,progress:ms/chart.durationMs};
}
export function rhythmScore(state){
  const count={perfect:0,good:0,near:0,miss:0};for(const hit of state.judgements)if(hit)count[hit.grade]++;
  const extra=state.extras.reduce((a,b)=>a+b,0),points=count.perfect*100+count.good*80+count.near*50-state.extras.reduce((n,e)=>n+Math.min(100,e*5),0);
  const score=Math.round(Math.max(0,points)/state.judgements.length*100),hits=count.perfect+count.good+count.near,completed=hits+count.miss;
  return {...count,extra,hits,completed,total:state.judgements.length,score,passed:score>=RHYTHM.pass,rank:score>=9500?'S':score>=8500?'A':score>=7000?'B':score>=6000?'C':'D'};
}
/** A pause replays only the current phrase. Prior completed phrases stay, partial input is rolled back. */
export function pauseRhythm(state){
  if(state.phase!=='playing')return state;
  const chart=rhythmChart(state.level),i=state.elapsedMs<chart.countInMs?0:rhythmPosition(state).phrase,start=state.elapsedMs<chart.countInMs?0:chart.phrases[i].start;
  return {...state,phase:'paused',elapsedMs:start,judgements:state.judgements.map((hit,n)=>n<i?hit:null),extras:state.extras.map((e,n)=>n<i?e:0)};
}
export function advanceRhythm(state,timeMs){
  if(state.phase!=='playing')return state;check(Number.isFinite(timeMs),'时间不正确。');const chart=rhythmChart(state.level),elapsedMs=Math.max(state.elapsedMs,Math.min(chart.durationMs,Math.max(0,Math.round(timeMs))));
  const judgements=state.judgements.map((hit,i)=>hit??(elapsedMs>chart.phrases[i].target+RHYTHM.window+state.offsetMs?{grade:'miss',offsetMs:null}:null));
  let next={...state,elapsedMs,judgements};if(elapsedMs===chart.durationMs){next.phase=rhythmScore(next).passed?'won':'finished';}return next;
}
export function pressRhythm(state,timeMs){
  if(state.phase!=='playing')return {state,event:null};check(Number.isFinite(timeMs),'按键时间不正确。');
  const at=Math.max(0,Math.round(timeMs)),next=advanceRhythm(state,Math.max(state.elapsedMs,at));if(next.phase!=='playing')return {state:next,event:null};
  const chart=rhythmChart(state.level),effective=at-state.offsetMs,nearest=chart.phrases.reduce((a,p)=>Math.abs(effective-p.target)<Math.abs(effective-a.target)?p:a,chart.phrases[0]),offsetMs=effective-nearest.target;
  if(Math.abs(offsetMs)<=RHYTHM.window&&!next.judgements[nearest.index]){
    const grade=Math.abs(offsetMs)<=RHYTHM.perfect?'perfect':Math.abs(offsetMs)<=RHYTHM.good?'good':'near',judgements=[...next.judgements];judgements[nearest.index]={grade,offsetMs};
    return {state:{...next,judgements},event:{type:'hit',grade,offsetMs,phrase:nearest.index}};
  }
  const i=rhythmPosition(next).phrase,extras=[...next.extras];extras[i]=Math.min(RHYTHM.maxExtra,extras[i]+1);
  return {state:{...next,extras},event:{type:'extra',phrase:i}};
}
export function validateRhythm(raw){
  if(raw===undefined||raw===null)return null;check(object(raw),'存档不完整。');const chart=rhythmChart(raw.level);
  check(typeof raw.roundId==='string'&&/^[a-zA-Z0-9:_-]{1,100}$/.test(raw.roundId),'本局编号不正确。');check(['ready','playing','paused','won','finished'].includes(raw.phase),'状态不正确。');
  check(integer(raw.elapsedMs,0,chart.durationMs)&&integer(raw.offsetMs,-250,250),'计时或校准偏移不正确。');check(Array.isArray(raw.judgements)&&raw.judgements.length===chart.phrases.length&&Array.isArray(raw.extras)&&raw.extras.length===chart.phrases.length,'小节记录不完整。');
  const judgements=raw.judgements.map((hit,i)=>{
    const target=chart.phrases[i].target,deadline=target+RHYTHM.window+raw.offsetMs;
    if(hit===null){check(raw.elapsedMs<=deadline,'已经过期的小节未判定。');return null;}
    check(object(hit)&&['perfect','good','near','miss'].includes(hit.grade),'判定不正确。');
    if(hit.grade==='miss'){check(hit.offsetMs===null&&raw.elapsedMs>deadline,'漏拍记录不正确。');return {grade:'miss',offsetMs:null};}
    check(integer(hit.offsetMs,-RHYTHM.window,RHYTHM.window),'击打偏移不正确。');const abs=Math.abs(hit.offsetMs),grade=abs<=RHYTHM.perfect?'perfect':abs<=RHYTHM.good?'good':'near';
    check(hit.grade===grade&&raw.elapsedMs>=target+raw.offsetMs+hit.offsetMs,'判定等级或击打时间不正确。');return {grade,offsetMs:hit.offsetMs};
  });
  const extras=raw.extras.map(e=>{check(integer(e,0,RHYTHM.maxExtra),'多按次数不正确。');return e;});
  const clean={level:raw.level,roundId:raw.roundId,phase:raw.phase,elapsedMs:raw.elapsedMs,offsetMs:raw.offsetMs,judgements,extras};
  const ended=raw.elapsedMs===chart.durationMs;check(ended===['won','finished'].includes(raw.phase),'结束时间不正确。');if(ended)check((raw.phase==='won')===rhythmScore(clean).passed,'通关成绩不正确。');
  if(raw.phase==='ready')check(raw.elapsedMs===0&&judgements.every(h=>h===null)&&extras.every(e=>e===0),'准备状态不是起点。');
  if(raw.phase==='paused'){
    const index=raw.elapsedMs===0?0:chart.phrases.findIndex(p=>p.start===raw.elapsedMs);check(index>=0,'暂停记录不是小节起点。');
    check(judgements.slice(index).every(h=>h===null)&&extras.slice(index).every(e=>e===0),'暂停后仍有未开始的小节记录。');
  }
  for(let i=0;i<chart.phrases.length;i++)if(raw.elapsedMs<chart.phrases[i].start&&i>0)check(extras[i]===0,'未来的小节有多按记录。');
  return clean;
}
export function rhythmSnapshot(state){return validateRhythm(pauseRhythm(state));}
export function resumeRhythmSnapshot(raw){const state=validateRhythm(raw);return state?pauseRhythm(state):null;}
export function validateRhythmOptions(raw){
  if(raw===undefined)return {sound:true,volume:35,offsetMs:0,assist:true};check(object(raw)&&typeof raw.sound==='boolean'&&typeof raw.assist==='boolean'&&integer(raw.volume,0,100)&&integer(raw.offsetMs,-250,250),'声音或校准设置不正确。');
  return {sound:raw.sound,volume:raw.volume,offsetMs:raw.offsetMs,assist:raw.assist};
}
export function rhythmPercent(score){return `${(score/100).toFixed(1)}%`;}
