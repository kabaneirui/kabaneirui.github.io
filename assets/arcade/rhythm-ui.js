import { RHYTHM_LEVELS, rhythmChart, createRhythm, startRhythm, pauseRhythm, advanceRhythm, pressRhythm, rhythmPosition, rhythmScore, rhythmSnapshot, resumeRhythmSnapshot, rhythmPercent } from './rhythm.js';
import { RhythmAudio, heardAudioTime, rhythmClockTime } from './rhythm-audio.js';
import { settleRhythm, rhythmResult } from './rhythm-result.js';
import { store } from './store.js';
import { newRoundId } from './save-data.js';
import { showLobby } from './games.js';
const $=id=>document.getElementById(id),panel=$('rhythm-game'),stage=$('rhythm-stage'),reduced=matchMedia('(prefers-reduced-motion: reduce)');
let options=store.get().settings.rhythm,saved=store.get().games.rhythm,state=saved?resumeRhythmSnapshot(saved):createRhythm('meadow',newRoundId(),options.offsetMs),touched=Boolean(saved),chart=rhythmChart(state.level);
let ctx=null,synth=null,audioMode=false,originAudio=0,originWall=0,originElapsed=0,leadRemaining=0,frameId=null,lastFrame=null,lastSave=0,generation=0,starting=false,spaceHeld=false,pointer=null,receipt=null,signature='',resultSignature='';
const active=()=>!panel.hidden&&!document.hidden&&document.hasFocus()&&!document.querySelector('dialog[open]');
const say=text=>{$('rhythm-status').textContent=text;};
function release(){spaceHeld=false;if(pointer!==null){const id=pointer;pointer=null;if($('rhythm-hit').hasPointerCapture(id))$('rhythm-hit').releasePointerCapture(id);}}
function stop(){generation++;starting=false;if(frameId!==null)cancelAnimationFrame(frameId);frameId=null;lastFrame=null;leadRemaining=0;synth?.stop();audioMode=false;if(ctx?.state==='running')ctx.suspend().catch(()=>{});release();}
function persist(reason='game-save'){
  if(!touched)return;const snapshot=rhythmSnapshot(state);let nextReceipt=null;
  store.update(save=>{save.games.rhythm=snapshot;if(reason==='complete')nextReceipt=settleRhythm(save,state);},reason);
  if(nextReceipt)receipt=nextReceipt;lastSave=performance.now();
}
function clock(now=performance.now()){
  if(audioMode){const heard=heardAudioTime(ctx,now);leadRemaining=Math.max(0,(originAudio-heard)*1000);return rhythmClockTime(originElapsed,originAudio,heard);}
  leadRemaining=Math.max(0,originWall-now);return originElapsed+Math.max(0,now-originWall);
}
function pause(message='已暂停。从当前小节重新数拍，之前的成绩保留。按空格继续。'){
  const changed=state.phase==='playing';state=pauseRhythm(state);stop();if(changed){say(message);persist();}render();
}
async function begin(){
  if(starting||!active())return;
  if(['won','finished'].includes(state.phase)){state=createRhythm(state.level,newRoundId(),options.offsetMs);receipt=null;chart=rhythmChart(state.level);stage.dataset.hit='';$('rhythm-judgement').textContent='不用赶，准备好再出发。';}
  if(state.phase==='playing'){pause();return;}
  const token=++generation,elapsed=state.elapsedMs,lead=state.phase==='paused'&&elapsed>0?3:0;starting=true;let audible=false;
  try{
    if(options.sound&&options.volume>0){
      const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw Error('unsupported');ctx??=new Audio({latencyHint:'interactive'});await ctx.resume();
      if(token!==generation||!active())return;if(ctx.state!=='running')throw Error('suspended');synth??=new RhythmAudio(ctx);originAudio=synth.start(chart,elapsed,options.volume,lead);audible=true;
    }
  }catch{synth?.stop();if(token===generation)say('音频暂时不可用，已切为静音。仍可跟着辅助灯练习，声音设置保留。');}
  if(token!==generation||!active()){starting=false;if(ctx?.state==='running')ctx.suspend().catch(()=>{});return;}
  starting=false;audioMode=audible;originElapsed=elapsed;originWall=performance.now()+200+lead*chart.phrases[rhythmPosition(state).phrase].beatMs;
  state=startRhythm({...state,offsetMs:options.offsetMs});touched=true;
  if(audible||!options.sound||options.volume===0)say(lead?'三拍预备后，从这一小节重新开始。听六声，第七拍空格。':'先听三拍预备。之后听六声，第七拍空格，第八拍歇一下。');
  lastFrame=null;persist();render();
  // Reveal the playfield before focusing it: results keep this subtree hidden.
  stage.focus({preventScroll:true});stage.scrollIntoView({block:'start',behavior:'instant'});schedule();
}
function finish(){
  stop();persist('complete');const result=rhythmResult(state,store.get().stats,receipt);say(`${result.title} ${result.percent}，${result.perfect} 次 Perfect，${result.miss} 次漏拍。${result.reward}`);render();
  if(active()){$('rhythm-result-title').focus({preventScroll:true});$('rhythm-result').scrollIntoView({block:'start',behavior:'instant'});}
}
function schedule(){if(state.phase==='playing'&&frameId===null&&active())frameId=requestAnimationFrame(frame);}
function frame(now){
  frameId=null;if(!active()){pause('离开游戏时已暂停并停止声音。按空格继续，从这一小节重新数拍。');return;}
  if(audioMode&&ctx.state!=='running'){pause('声音被浏览器暂停了。按空格继续，从当前小节重新开始。');return;}
  if(lastFrame!==null&&now-lastFrame>250){pause('画面暂时卡顿，已暂停并重播当前小节，不会补算漏拍。按空格继续。');return;}
  lastFrame=now;state=advanceRhythm(state,clock(now));if(['won','finished'].includes(state.phase)){finish();return;}
  if(now-lastSave>5000)persist();render();schedule();
}
function stamp(event){return Number.isFinite(event.timeStamp)&&Math.abs(event.timeStamp-performance.now())<1000?event.timeStamp:performance.now();}
function hit(at=performance.now()){
  if(!active()||starting)return;if(state.phase!=='playing'){begin();return;}const time=clock(at);if(leadRemaining>0){$('rhythm-judgement').textContent='三拍预备中，先听，再按。';return;}
  const result=pressRhythm(state,time);state=result.state;
  if(['won','finished'].includes(state.phase)){finish();return;}
  if(result.event?.type==='hit'){
    const e=result.event,label={perfect:'Perfect · 合上啦',good:'Good · 跟上啦',near:'接近 · 下一拍再稳一点'}[e.grade],timing=e.offsetMs===0?'正好':`${e.offsetMs<0?'偏早':'偏晚'} ${Math.abs(e.offsetMs)} ms`;
    $('rhythm-judgement').textContent=`${label} · ${timing}`;stage.dataset.hit=e.grade;if(audioMode)synth.hit();say(`${label}，${timing}。`);
  }else if(result.event){$('rhythm-judgement').textContent='这一拍先等一等 · 多按会扣成绩';stage.dataset.hit='extra';say('这一拍先等一等，多按不会加分。');}
  touched=true;persist();render();schedule();
}
function reset(level=state.level){pause();state=createRhythm(level,newRoundId(),options.offsetMs);chart=rhythmChart(level);touched=true;receipt=null;signature='';resultSignature='';stage.dataset.hit='';$('rhythm-judgement').textContent='不用赶，准备好再出发。';say('新的旋律准备好了。纪录保留，按空格开始。');persist();render();}
function renderResult(){
  const save=['won','finished'].includes(state.phase)?store.get():null,result=save?rhythmResult(state,save.stats,receipt):null,sign=JSON.stringify([result,save?.stats.rhythmBest[state.level],save?.journal.entries]);
  if(sign===resultSignature)return;resultSignature=sign;$('rhythm-result').hidden=!result;$('rhythm-playfield').hidden=Boolean(result);$('rhythm-reset').hidden=Boolean(result);$('rhythm-play').hidden=Boolean(result);
  if(!result)return;
  $('rhythm-result-title').textContent=result.title;$('rhythm-result-score').textContent=result.percent;$('rhythm-result-rank').textContent=result.rank;
  for(const key of ['perfect','good','near','miss','extra'])$(`rhythm-result-${key}`).textContent=result[key];
  $('rhythm-result-record').textContent=`${result.newBest?'新个人纪录 ✧ · ':''}${result.name}最高 ${rhythmPercent(save.stats.rhythmBest[state.level]??result.score)}`;
  $('rhythm-result-reward').textContent=result.reward;$('rhythm-result-note').textContent=result.note;
  $('rhythm-journal').disabled=!save.journal.entries.some(e=>e.id===result.journalId);$('rhythm-next').hidden=state.level==='forest';
}
function render(){
  const pos=rhythmPosition(state),score=rhythmScore(state),lead=state.phase==='playing'&&leadRemaining>0,count=lead?Math.max(1,4-Math.ceil(leadRemaining/chart.phrases[pos.phrase].beatMs)):pos.count;
  $('rhythm-progress').style.width=`${Math.round(pos.progress*100)}%`;
  const sign=JSON.stringify([state.phase,state.level,pos.phrase,pos.beat,count,options,score,starting]);renderResult();if(sign===signature)return;signature=sign;
  $('rhythm-level').value=state.level;$('rhythm-level-note').textContent=RHYTHM_LEVELS[state.level].note;$('rhythm-phrase').textContent=`${pos.phrase+1} / ${score.total}`;$('rhythm-bpm').textContent=pos.bpm;$('rhythm-score').textContent=rhythmPercent(score.score);$('rhythm-perfect').textContent=score.perfect;
  const best=store.get().stats.rhythmBest[state.level];$('rhythm-best').textContent=`个人最高 ${best===null?'—':rhythmPercent(best)}`;
  stage.dataset.assist=String(options.assist);$('rhythm-count').textContent=state.phase==='playing'?(count?count:options.assist?(pos.beat===8?'♡':pos.beat):'♡'):'♡';
  $('rhythm-beat-note').textContent=state.phase==='playing'?(count?'三拍预备，先听再按':!options.assist?'听六声，第七拍空格':pos.rest?'第八拍歇一下，再数新一轮':pos.beat===7?'第七拍 · 现在按空格':pos.silent?'提示音藏起来了，节拍还在':'跟着节拍数，不要提前按'):state.phase==='paused'?'按空格继续 · 当前小节重新数拍':'听见六声提示，第七拍按空格';
  $('rhythm-mode-label').textContent=state.phase==='playing'?(audioMode?'原创合成音 · 播放中':'静音练习 · 辅助灯'):state.phase==='paused'?'已暂停 · 不补算离线':'准备好再开始';
  for(const el of panel.querySelectorAll('[data-rhythm-beat]')){const beat=Number(el.dataset.rhythmBeat);el.dataset.active=String(options.assist&&state.phase==='playing'&&!count&&beat===pos.beat);el.dataset.silent=String(chart.phrases[pos.phrase].silent.includes(beat));}
  $('rhythm-hit-label').textContent=starting?'正在准备声音…':state.phase==='playing'?'第七拍按一下 · 手机点这里':state.phase==='paused'?'按空格继续 · 手机点这里':'按空格开始 · 手机点这里';
  $('rhythm-play').textContent=starting?'正在准备声音…':state.phase==='playing'?'暂停一下':state.phase==='paused'?'空格 · 继续':'空格 · 开始';$('rhythm-play').disabled=starting;
  $('rhythm-sound').checked=options.sound;$('rhythm-assist').checked=options.assist;$('rhythm-volume').value=options.volume;$('rhythm-volume-value').textContent=`${options.volume}%`;if(document.activeElement!==$('rhythm-offset'))$('rhythm-offset').value=options.offsetMs;
  // No live region on beat numbers: only deliberate hits and state changes are announced.
}
$('rhythm-play').addEventListener('click',begin);$('rhythm-reset').addEventListener('click',()=>reset());$('rhythm-level').addEventListener('change',event=>reset(event.target.value));
$('rhythm-replay').addEventListener('click',begin);$('rhythm-lobby').addEventListener('click',()=>showLobby());$('rhythm-next').addEventListener('click',()=>{const levels=Object.keys(RHYTHM_LEVELS),next=levels[levels.indexOf(state.level)+1];if(next){reset(next);stage.focus({preventScroll:true});stage.scrollIntoView({block:'start',behavior:'instant'});}});
$('rhythm-journal').addEventListener('click',()=>{const id=`win:rhythm:${state.level}`;showLobby(false);document.dispatchEvent(new CustomEvent('arcade:journal-open',{detail:{id}}));});
$('rhythm-hit').addEventListener('pointerdown',event=>{if(event.button!==0||!event.isPrimary||pointer!==null)return;event.preventDefault();pointer=event.pointerId;$('rhythm-hit').setPointerCapture(event.pointerId);hit(stamp(event));});
for(const type of ['pointerup','pointercancel','lostpointercapture'])$('rhythm-hit').addEventListener(type,event=>{if(pointer===event.pointerId){const id=pointer;pointer=null;if($('rhythm-hit').hasPointerCapture(id))$('rhythm-hit').releasePointerCapture(id);}});
$('rhythm-hit').addEventListener('click',event=>{if(event.detail===0)hit(stamp(event));});
document.addEventListener('keydown',event=>{
  if(event.defaultPrevented||panel.hidden||event.altKey||event.ctrlKey||event.metaKey||event.target.closest('input,textarea,select,[contenteditable="true"],dialog[open],#pixel-doodle'))return;
  if(event.key==='Escape'){event.preventDefault();pause();return;}
  if(event.code!=='Space'&&event.key!==' ')return;
  if(event.target.closest('button,a')&&!event.target.closest('#rhythm-hit'))return;
  event.preventDefault();if(event.repeat||spaceHeld)return;spaceHeld=true;hit(stamp(event));
});
window.addEventListener('keyup',event=>{if(event.code==='Space'||event.key===' ')spaceHeld=false;});
function changeOptions(){
  const offset=Number($('rhythm-offset').value);if(!Number.isSafeInteger(offset)||offset< -250||offset>250){$('rhythm-offset').value=options.offsetMs;say('延迟补偿需要是 −250～250 的整数毫秒。');return;}
  const next={sound:$('rhythm-sound').checked,volume:Number($('rhythm-volume').value),assist:$('rhythm-assist').checked,offsetMs:offset};
  if(next.sound!==options.sound||next.volume!==options.volume||next.offsetMs!==options.offsetMs)pause('设置已调整。按空格继续，从这一小节重新数拍。');
  options=next;if(['ready','paused'].includes(state.phase))state={...state,offsetMs:options.offsetMs};store.update(save=>{save.settings.rhythm={...options};},'rhythm-options');persist();signature='';render();
}
for(const id of ['rhythm-sound','rhythm-volume','rhythm-assist','rhythm-offset'])$(id).addEventListener('change',changeOptions);
$('rhythm-volume').addEventListener('input',changeOptions);
// Commit valid edits immediately. Leave an empty/minus draft alone until blur,
// and never let a beat redraw overwrite the number currently being typed.
$('rhythm-offset').addEventListener('input',event=>{const field=event.target,n=Number(field.value);if(field.value!==''&&!field.validity.badInput&&Number.isSafeInteger(n)&&n>=-250&&n<=250)changeOptions();});
function activity(){document.querySelector('.hero').classList.toggle('rhythm-wide',!panel.hidden);if(!active())pause();}
document.addEventListener('arcade:game-change',activity);document.addEventListener('visibilitychange',activity);window.addEventListener('blur',()=>pause());
document.addEventListener('focusin',event=>{if(!panel.contains(event.target))pause();});
document.addEventListener('scroll',()=>{if(state.phase==='playing'){const r=stage.getBoundingClientRect();if(r.bottom<=0||r.top>=innerHeight)pause('画面离开视野，已暂停并停止声音。按空格继续，重新数当前小节。');}},{passive:true});
document.addEventListener('arcade:before-export',()=>persist());window.addEventListener('pagehide',()=>{pause();store.flush();});
store.subscribe((save,event)=>{
  options=save.settings.rhythm;
  if(event.reason==='restore'){stop();saved=save.games.rhythm;state=saved?resumeRhythmSnapshot(saved):createRhythm('meadow',newRoundId(),options.offsetMs);chart=rhythmChart(state.level);touched=Boolean(saved);receipt=null;signature='';resultSignature='';say('存档已接好。不会自动开声音，按空格从当前小节继续。');}
  if(['restore','complete','rhythm-options','theme'].includes(event.reason)){signature='';render();}
});
reduced.addEventListener('change',render);say(saved?'上次的旋律还在。按空格继续，不会补算离线时间。':'准备好后，按空格开始。只用一键，听六声，第七拍轻轻按下。');render();
