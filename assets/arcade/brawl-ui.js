import { BRAWL, BRAWL_TYPES, BRAWL_STAGES, createBrawl, startBrawl, pauseBrawl, retryBrawl, nextBrawlStage, brawlCleared, brawlAction, brawlAttackSpec, stepBrawl, brawlCamera, resumeBrawlSnapshot, stepBrawlPractice } from './brawl.js';
import { createBrawlPractice, supplyPracticePillow, createBrawlSession, updateBrawlSession, enterBrawlPractice, leaveBrawlPractice, brawlSessionSnapshot, brawlComboHint } from './brawl-practice.js';
import { store } from './store.js';
import { newRoundId } from './save-data.js';
import { settleBrawl, brawlResult } from './brawl-result.js';
import { showLobby } from './games.js';
const $=id=>document.getElementById(id),panel=$('brawl-game'),canvas=$('brawl-board'),ctx=canvas.getContext('2d');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const savedGame=store.get().games.brawl;
let session=createBrawlSession(savedGame?resumeBrawlSnapshot(savedGame):createBrawl(newRoundId()),Boolean(savedGame)),state=session.state;
let feedback=store.get().settings.brawlFeedback,best=store.get().stats.brawlBest,coachVisible=true,coachSignature='';
let resultReceipt=null,resultSignature='',resultFocusPending=false;
const practicing=()=>session.mode==='practice';
function setState(next,touched=false){session=updateBrawlSession(session,next,touched);state=session.state;}
const simulate=(input,ms)=>practicing()?stepBrawlPractice(state,input,ms):stepBrawl(state,input,ms);
let frameId=null,lastFrame=null,lastSave=0,lastMessage=0,signature='',effects=[],audio=null,audioReady=false,lastSound=0;
const keys=new Set(),pointers=new Map();
const keyDirection={arrowleft:'left',arrowright:'right',arrowup:'up',arrowdown:'down',a:'left',d:'right',w:'up',s:'down'};
const keyAction={j:'light',k:'heavy',l:'dash',' ':'jump',e:'throw'};
const active=()=>!panel.hidden&&!document.hidden&&document.hasFocus()&&!document.querySelector('dialog[open]');
const input=()=>Object.fromEntries(['left','right','up','down'].map(dir=>[dir,[...keys].some(k=>keyDirection[k]===dir)||[...pointers.values()].some(p=>p.dir===dir)]));
const say=text=>{ $('brawl-status').textContent=text; };
function releaseInputs(){keys.clear();for(const [id,p]of pointers){pointers.delete(id);if(p.button.hasPointerCapture(id))p.button.releasePointerCapture(id);}for(const b of panel.querySelectorAll('[data-brawl-move]'))b.classList.remove('is-held');}
function stop(){if(frameId!==null)cancelAnimationFrame(frameId);frameId=null;lastFrame=null;effects=[];}
function persist(reason='game-save'){
  if(practicing())return;const saved=brawlSessionSnapshot(session);if(!saved)return;
  let receipt=null;
  store.update(save=>{save.games.brawl=saved;receipt=reason==='complete'?settleBrawl(save,saved):null;},reason);
  if(receipt)resultReceipt=receipt;lastSave=performance.now();
}
function schedule(){if(ctx&&active()&&state.phase==='playing'&&frameId===null)frameId=requestAnimationFrame(frame);}
function pause(message='已暂停。小兔、对手与抱枕都留在原处，手动继续才会动。'){
  const changed=state.phase==='playing';setState(pauseBrawl(state));releaseInputs();stop();
  if(audio?.state==='running')audio.suspend().catch(()=>{});audioReady=false;
  if(changed){say(practicing()?'练习已暂停，手动继续。练习不存档，正式冒险保持不变。':message);persist();}render();
}
async function unlockAudio(){
  if(!feedback.sound)return;
  try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw Error('audio');audio??=new Audio();await audio.resume();audioReady=audio.state==='running';}
  catch{audioReady=false;say('声音暂时不可用，游戏仍可静音游玩。');}
}
function sound(kind){
  const now=performance.now();if(!feedback.sound||!audioReady||audio?.state!=='running'||now-lastSound<75)return;lastSound=now;
  try{const osc=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime;osc.type='triangle';osc.frequency.setValueAtTime(kind==='block'?240:130,t);osc.frequency.exponentialRampToValueAtTime(60,t+.075);gain.gain.setValueAtTime(.045,t);gain.gain.exponentialRampToValueAtTime(.001,t+.09);osc.connect(gain);gain.connect(audio.destination);osc.start(t);osc.stop(t+.1);osc.onended=()=>{osc.disconnect();gain.disconnect();};}catch{/* Optional sound must never interrupt a game. */}
}
function start(){
  if(!ctx||!active())return;
  if(state.phase==='playing'){pause();return;}
  if(state.phase==='won'){reset();return;}
  if(state.phase==='resting'){retry();return;}
  setState(startBrawl(state),true);releaseInputs();lastFrame=null;canvas.focus({preventScroll:true});canvas.scrollIntoView({block:'start',behavior:'instant'});
  say('方向键 / WASD 移动，J 轻拳、K 重拳。两次轻拳接重拳会击飞；L 闪避，空格跳跃，E 捡起／投掷抱枕。');unlockAudio();persist();render();schedule();
}
function reset(){pause();resultReceipt=null;resultFocusPending=false;setState(practicing()?createBrawlPractice():createBrawl(newRoundId()),true);signature='';say(practicing()?'练习场重新布置好了。木桩和纸箱回到原处，正式冒险不变，点开始再练。':'新的森林冒险准备好了。个人纪录和小兔收藏保留着，准备好再开始。');persist();render();}
function selectMode(practice){
  if(practice===practicing())return;
  pause();session=practice?enterBrawlPractice(session):leaveBrawlPractice(session);state=session.state;signature='';coachSignature='';
  say(practice?'欢迎来练习。木桩不还手、不计分、不发奖励；正式冒险已留好，点开始再练。':'已回到正式冒险。角色、对手和进度保持原样，手动继续才会动。');render();
}
function retry(){if(practicing())return;releaseInputs();stop();setState(retryBrawl(state),true);say('这一段重新布置好了，体力恢复。之前清过的路段保留，不花币；点开始再出发。');persist();render();}
function advance(){if(practicing())return;const next=nextBrawlStage(state);if(next===state)return;setState(next,true);releaseInputs();stop();say(`${BRAWL_STAGES[state.stage].name}到了。这是新的检查点，体力补充了 25 点；准备好再开始。`);persist();render();}
function act(action){
  if(!ctx||!active())return;if(state.phase!=='playing'){say('先点开始或继续，准备好再出拳。');return;}
  const next=brawlAction(state,action,input());
  if(next===state){if(action==='throw')say('先打碎纸箱，靠近掉出的胡萝卜抱枕按 E 拾取，再按 E 投出去。');return;}
  setState(next,true);unlockAudio();persist();render();schedule();
}
function accept(result){
  const before=state;setState(result.state);const now=performance.now();
  for(const e of result.events){if(['hit','block','hurt','box','box-hit','defeat','land'].includes(e.type)){if(!reduced.matches)effects.push({...e,at:now});if(['hit','block','box'].includes(e.type))sound(e.type);}}
  effects=effects.filter(e=>now-e.at<420).slice(-35);
  if(!practicing()&&state.phase==='won'&&before.phase!=='won'){releaseInputs();persist('complete');const result=brawlResult(state,store.get().stats,resultReceipt);say(`森林清场啦！${state.score} 分，最佳 ${state.bestCombo} 连击。${result.newHighScore?'新最高分！':''}${result.newBestCombo?'新最佳连击！':''} ${result.rewardTitle}。`);resultFocusPending=true;}
  else if(state.phase==='resting'&&before.phase!=='resting'){say('小兔先坐下来歇一歇。可以免费重试这一段，之前清过的路段和个人纪录都保留。');releaseInputs();persist();}
  else if(state.stage!==before.stage){say(`${BRAWL_STAGES[state.stage].name}到了，检查点已保存。准备好后手动开始下一段。`);releaseInputs();persist();}
  else if(!brawlCleared(before)&&brawlCleared(state)){say('这一段清场啦！走到右边的木牌，或点「下一段」；打开纸箱也可以，不赶时间。');persist();}
  else if(now-lastMessage>900&&result.events.some(e=>e.type==='hit'||e.type==='hurt')){lastMessage=now;say(result.events.some(e=>e.type==='hurt')?'被抱枕碰到啦。换条路、跳跃或闪避，别站着硬换拳。':`${state.combo} 连击！${state.player.attack?.kind==='heavy'?'重拳会破盾、击退更远。':'再接一拳，或用重拳收尾。'}`);}
}
function frame(now){
  frameId=null;if(!active()){pause('离开游戏时已暂停，回来后手动继续。');return;}
  const dt=lastFrame===null?0:Math.min(50,Math.max(0,now-lastFrame));lastFrame=now;accept(simulate(input(),dt));
  if(!practicing()&&now-lastSave>5000)persist();render();if(state.phase==='playing')schedule();else{lastFrame=null;audioReady=false;if(audio?.state==='running')audio.suspend().catch(()=>{});}
}
function ellipse(x,y,rx,ry,fill,stroke){ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1.5;ctx.stroke();}}
function box(x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.lineWidth=1.4;ctx.strokeStyle=stroke;ctx.stroke();}}
function line(points,color,width=2){ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.stroke();}
function star(x,y,r,color){ctx.beginPath();for(let i=0;i<8;i++){const a=i*Math.PI/4,t=i%2?r*.3:r;i?ctx.lineTo(x+Math.cos(a)*t,y+Math.sin(a)*t):ctx.moveTo(x+Math.cos(a)*t,y+Math.sin(a)*t);}ctx.closePath();ctx.fillStyle=color;ctx.fill();}
function rabbit(p){
  const attack=p.attack,spec=attack?brawlAttackSpec(attack):null,activePunch=attack&&attack.time>=spec.windup&&attack.time<spec.windup+.12;
  const walk=!reduced.matches&&state.phase==='playing'&&!attack&&Object.values(input()).some(Boolean)?Math.sin(performance.now()/80)*2:0;
  ctx.save();ctx.translate(p.x,p.y-p.z-23+walk);ctx.scale(p.face,1);if(p.invuln>0)ctx.globalAlpha=.75;if(p.stun>0)ctx.rotate(-.18);
  ellipse(-8,19,8,4,'#fff9ec','#937f91');ellipse(8,19,8,4,'#fff9ec','#937f91');ellipse(0,5,15,17,'#fff9ec','#937f91');
  ellipse(-8,-33,5,18,'#fff9ec','#937f91');ellipse(8,-35,5,19,'#fff9ec','#937f91');ellipse(-8,-33,2,11,'#e8b5c2');ellipse(8,-35,2,12,'#e8b5c2');
  ellipse(0,-10,20,17,'#fff9ec','#937f91');ellipse(-7,-13,2.7,4,'#9275ab');ellipse(7,-13,2.7,4,'#9275ab');ellipse(-8,-14,1,1.5,'#fff');ellipse(6,-14,1,1.5,'#fff');
  ellipse(-13,-5,4,2,'#e6abb8');ellipse(13,-5,4,2,'#e6abb8');line([[-2,-4],[0,-2],[2,-4]],'#937f91',1.2);
  ctx.fillStyle='#a9cbbc';ctx.beginPath();ctx.moveTo(-9,2);ctx.lineTo(0,6);ctx.lineTo(9,2);ctx.lineTo(8,11);ctx.lineTo(0,7);ctx.lineTo(-8,11);ctx.closePath();ctx.fill();
  const reach=activePunch?(attack.kind==='heavy'?46:34):attack?12:0;
  line([[11,9],[21+reach,attack?.kind==='heavy'?3:7]],'#c4b5a8',4);ellipse(-17,11,9,9,'#e6a49e','#a36f70');ellipse(22+reach,activePunch?2:9,11,10,'#e6a49e','#a36f70');ellipse(21+reach,activePunch?-1:6,5,3,'#f7d4c4');
  if(p.holding){ellipse(-19,-4,13,7,'#edbb86','#a58166');line([[-23,-4],[-16,0]],'#b88c69',1);ellipse(-30,-4,4,5,'#a8c589');}
  if(p.dashTime>0&&!reduced.matches){line([[-39,7],[-26,7]],'#b5c9bb');line([[-45,-5],[-29,-5]],'#b5c9bb');}
  ctx.restore();
}
function foe(e){
  const dead=e.hp===0,fallen=e.stun>.55;ctx.save();ctx.translate(e.x,e.y-19);ctx.scale(e.face,1);if(dead){ctx.globalAlpha=.45;ctx.rotate(-.2);}else if(fallen)ctx.rotate(-.28);
  if(e.type==='mushroom'){box(-13,-7,26,30,9,'#f1dfbb','#aa917e');ellipse(0,-11,24,16,'#dba8b8','#a47c93');ellipse(-10,-14,4,4,'#fff1df');ellipse(8,-18,4,3,'#fff1df');}
  if(e.type==='acorn'){ellipse(0,2,18,22,'#d9c2a1','#9c826e');ellipse(0,-15,21,9,'#b7c797','#7b946b');line([[0,-23],[3,-29]],'#7b946b',3);ellipse(19,8,8,7,'#e2c0aa','#9c826e');}
  if(e.type==='shield'){box(-19,-20,38,43,8,'#d6c5a3','#9c866c');line([[-14,-16],[14,-16]],'#e9dbbf',3);box(e.guard>0?-28:11,-12,24,37,6,e.guard>0?'#f1d8a5':'#b9cab4','#7f987c');ctx.fillStyle='#7f987c';ctx.font='11px sans-serif';ctx.textAlign='center';ctx.fillText(e.guard>0?'✧':'盾',e.guard>0?-16:23,11);}
  if(e.type==='boss'){box(-33,-42,66,68,20,'#bed5da','#7b9da1');line([[-28,-25],[-22,-20]],'#e3edef',2);line([[24,13],[29,19]],'#e3edef',2);ellipse(-38,5,14,13,'#d8bed9','#9c7fa8');ellipse(37,5,14,13,'#d8bed9','#9c7fa8');star(0,-28,9,'#f0d699');}
  if(dead){line([[-8,-5],[-3,0]],'#8c7c78',1.5);line([[-8,0],[-3,-5]],'#8c7c78',1.5);line([[4,-5],[9,0]],'#8c7c78',1.5);line([[4,0],[9,-5]],'#8c7c78',1.5);}
  else{ellipse(-6,-3,2,3,'#6d7164');ellipse(6,-3,2,3,'#6d7164');line([[-3,6],[0,8],[3,6]],'#8e8677',1.2);}
  ctx.restore();
  if(!dead){const w=e.type==='boss'?64:36;box(e.x-w/2,e.y-(e.type==='boss'?76:51),w,4,2,'#dfdfce');box(e.x-w/2,e.y-(e.type==='boss'?76:51),w*e.hp/BRAWL_TYPES[e.type].hp,4,2,e.type==='boss'?'#aa88b8':'#839f7b');}
}
function practiceDummy(e){
  const tilt=!reduced.matches&&e.stun>0?-.09:0;
  box(e.x-23,e.y-3,46,8,3,'#b4a084','#8f7c66');line([[e.x,e.y-3],[e.x,e.y-45]],'#a58c70',7);
  ctx.save();ctx.translate(e.x,e.y-52);ctx.rotate(tilt);
  box(-29,-30,58,57,14,'#d9c8de','#9c87a6');line([[-22,-24],[-17,-20]],'#f7ecf5',2);line([[18,18],[22,22]],'#f7ecf5',2);
  ellipse(-8,-5,2.5,3,'#887596');ellipse(8,-5,2.5,3,'#887596');line([[-3,4],[0,6],[3,4]],'#887596',1.5);star(0,-19,6,'#efd7a3');
  ctx.restore();ctx.fillStyle=document.documentElement.dataset.theme==='night'?'#e2d4bc':'#786857';ctx.font='10px sans-serif';ctx.textAlign='center';ctx.fillText('抱枕木桩 · 不还手',e.x,e.y-94);
}
function paperBox(p){
  if(p.hp>0){box(p.x-22,p.y-29,44,32,4,'#d7c4a6','#a18b70');line([[p.x-17,p.y-25],[p.x+17,p.y-25]],'#efe0c5',2);line([[p.x,p.y-28],[p.x,p.y-2]],'#b29b80',3);star(p.x,p.y-14,5,'#efe0c5');if(p.hp<18)line([[p.x-10,p.y-8],[p.x-4,p.y-16],[p.x+1,p.y-11]],'#a18b70',1.5);}
  else if(!p.picked){ellipse(p.x,p.y-5,19,10,'#edbb86','#a58166');line([[p.x-10,p.y-8],[p.x+1,p.y-2]],'#bd8e69',1.4);ellipse(p.x-20,p.y-8,5,7,'#a8c589');}
}
function warning(e,night){
  if(!e.action||e.hp===0)return;const a=e.action,spec=BRAWL_TYPES[e.type],windup=spec.windup*(e.type==='boss'&&e.hp<=90?.78:1);if(a.time>=windup)return;
  ctx.save();ctx.strokeStyle=night?'#efc392':'#ba8964';ctx.fillStyle=night?'#efc39225':'#dca97b25';ctx.lineWidth=2;ctx.setLineDash([5,5]);
  if(e.type==='acorn'){ctx.beginPath();ctx.moveTo(e.x,e.y);ctx.lineTo(a.tx,a.ty);ctx.stroke();}
  else{ctx.beginPath();ctx.ellipse(e.x+a.face*spec.reach*.48,e.y,spec.reach*.7,e.type==='boss'?36:23,0,0,Math.PI*2);ctx.fill();ctx.stroke();}
  ctx.setLineDash([]);ctx.fillStyle=night?'#ffe0b1':'#af7757';ctx.font='bold 16px sans-serif';ctx.textAlign='center';ctx.fillText('!',e.x,e.y-(e.type==='boss'?90:65));ctx.restore();
}
function paint(){
  if(!ctx)return;const night=document.documentElement.dataset.theme==='night',now=performance.now(),camera=brawlCamera(state);
  ctx.clearRect(0,0,640,360);ctx.save();
  if(feedback.shake&&!reduced.matches&&effects.some(e=>e.type==='hit'&&now-e.at<85))ctx.translate(Math.sin(now*.07)*2,Math.cos(now*.09)*1.5);
  ctx.fillStyle=night?'#253832':'#eaf0de';ctx.fillRect(0,0,640,360);ctx.fillStyle=night?'#3b5145':'#d5e1c5';ctx.beginPath();ctx.moveTo(0,170);ctx.bezierCurveTo(140,130,290,185,430,143);ctx.bezierCurveTo(550,115,620,158,640,160);ctx.lineTo(640,360);ctx.lineTo(0,360);ctx.fill();
  ctx.save();ctx.translate(-camera,0);
  for(const x of [15,145,360,610,765]){box(x-6,64,12,115,6,night?'#4f6654':'#b4c4a3');ellipse(x,61,49,42,night?'#425e4c':'#bbcfa7');ellipse(x-18,42,32,28,night?'#486752':'#cadbb4');}
  ctx.fillStyle=night?'#444c3b':'#e5dfc8';ctx.beginPath();ctx.moveTo(0,178);ctx.bezierCurveTo(210,151,470,182,800,167);ctx.lineTo(800,337);ctx.lineTo(0,337);ctx.fill();
  for(let x=15;x<800;x+=83){ellipse(x,340,13,2,night?'#667155':'#b9c69a');star(x+12,335,3,night?'#b5a36d':'#ceb783');}
  box(720,105,65,32,6,night?'#58634d':'#c9cba8','#849574');ctx.fillStyle=night?'#e1e5c9':'#71805f';ctx.font='12px sans-serif';ctx.textAlign='center';ctx.fillText(practicing()?'练习场 ♡':state.stage===3?'终点 ✧':'下一段 →',752,125);line([[738,137],[738,177]],'#879675',5);
  for(const e of state.enemies)warning(e,night);
  const actors=[...state.props.map(p=>({kind:'box',y:p.y,data:p})),...state.enemies.map(e=>({kind:'enemy',y:e.y,data:e})),{kind:'rabbit',y:state.player.y,data:state.player}].sort((a,b)=>a.y-b.y);
  for(const actor of actors){const a=actor.data;ellipse(a.x,a.y+2,actor.kind==='enemy'&&a.type==='boss'?32:19,5,night?'#17231d55':'#7e927655');if(actor.kind==='box')paperBox(a);else if(actor.kind==='enemy'){if(practicing())practiceDummy(a);else foe(a);}else rabbit(a);}
  for(const b of state.projectiles){ellipse(b.x,b.y-13,b.owner==='player'?17:7,b.owner==='player'?8:6,b.owner==='player'?'#edbb86':'#c1a689','#a58166');if(b.owner==='player')ellipse(b.x-17,b.y-13,4,5,'#a8c589');}
  effects=effects.filter(e=>now-e.at<420);
  for(const e of effects){const t=(now-e.at)/420;ctx.globalAlpha=1-t;if(e.type==='hit'||e.type==='block'){star(e.x,e.y-20,10+t*9,e.type==='block'?'#d5c7e1':'#efcb89');ctx.fillStyle=night?'#f4ddae':'#9b7650';ctx.font='bold 13px monospace';ctx.textAlign='center';ctx.fillText(e.type==='block'?'挡':`-${e.amount}`,e.x,e.y-42-t*15);}else if(e.type==='land'){ctx.beginPath();ctx.ellipse(e.x,e.y,14+t*14,4,0,0,Math.PI*2);ctx.strokeStyle='#adb99a';ctx.stroke();}else if(e.type==='box')star(e.x,e.y-15,12,'#e1cb98');ctx.globalAlpha=1;}
  ctx.restore();
  ctx.fillStyle=night?'#c8d8ba':'#788d6a';ctx.font='10px monospace';ctx.textAlign='left';ctx.fillText(practicing()?'PILLOW PRACTICE / NO SCORE':`FOREST PLAYGROUND / 0${state.stage}`,16,21);ctx.textAlign='right';ctx.fillText('NO COINS NEEDED',624,21);
  if(state.combo>1){ctx.font='bold 22px monospace';ctx.textAlign='right';ctx.fillStyle=night?'#e6c6df':'#a481aa';ctx.fillText(`${state.combo} HIT`,619,60);}
  ctx.restore();
}
function renderCoach(){
  const hint=brawlComboHint(state),sign=JSON.stringify([hint.kind,hint.steps,hint.message,coachVisible]);
  $('brawl-coach-window').style.width=`${Math.round(hint.fraction*100)}%`;
  if(sign===coachSignature)return;coachSignature=sign;
  $('brawl-combo-coach').hidden=!coachVisible;$('brawl-coach-toggle').setAttribute('aria-expanded',String(coachVisible));$('brawl-coach-toggle').textContent=coachVisible?'收起连招提示':'显示连招提示';
  $('brawl-combo-coach').dataset.kind=hint.kind;$('brawl-coach-message').textContent=hint.message;
  panel.querySelectorAll('[data-coach-step]').forEach((el,i)=>{el.dataset.state=hint.steps[i];el.setAttribute('aria-label',`${i+1} · ${i===2?'重拳 K':'轻拳 J'} · ${{done:'已出手',next:'现在可接',queued:'已缓冲',waiting:'稍等再接',pending:'还未出手'}[hint.steps[i]]}`);});
  // This live region reports a finisher once; the changing buffer window stays silent.
  $('brawl-coach-announcement').textContent=hint.kind==='finisher'?hint.message:'';
}
function renderResult(){
  const save=!practicing()&&state.phase==='won'?store.get():null,result=save?brawlResult(state,save.stats,resultReceipt):null,status=save?store.status():null;
  const sign=JSON.stringify([result,status]);
  if(sign!==resultSignature){
    resultSignature=sign;$('brawl-result').hidden=!result;panel.dataset.result=String(Boolean(result));
    $('brawl-game-screen').hidden=Boolean(result);
    for(const el of panel.querySelectorAll('[data-brawl-gameplay]'))el.hidden=Boolean(result)||(el.id==='brawl-combo-coach'&&!coachVisible);
    if(result){
      $('brawl-result-score').textContent=result.score;$('brawl-result-combo').textContent=result.bestCombo;$('brawl-result-retries').textContent=result.retries;
      $('brawl-result-score-badge').hidden=!result.newHighScore;$('brawl-result-combo-badge').hidden=!result.newBestCombo;
      $('brawl-result-title').textContent=result.fresh?'这一条路，清场啦！':'森林冒险 · 通关留念';
      $('brawl-result-note').textContent=result.note;$('brawl-result-best').textContent=`个人最高 ${result.highScore} 分 · 最佳 ${result.highCombo} 连击`;
      $('brawl-result-reward-title').textContent=result.rewardTitle;$('brawl-result-reward').textContent=result.rewardText;
      const hasJournal=save.journal.entries.some(entry=>entry.id===result.journalId);$('brawl-result-journal').disabled=!hasJournal;
      $('brawl-result-journal-note').textContent=hasJournal?'首次冒险在旅行手帐里，也可以制作纪念卡。':'这份旧存档没有对应足迹，不会编造一条新记录。';
      $('brawl-result-save').textContent=status.storageState==='unavailable'||status.storageState==='corrupt'?'当前成绩保留在此页面；浏览器未能保存，请及时导出备份。':status.dirty?'成绩正在保存到当前浏览器…':'成绩已保存在当前浏览器，换设备前记得导出备份。';
    }
  }
  if(resultFocusPending&&result&&active()){resultFocusPending=false;$('brawl-result-title').focus({preventScroll:true});$('brawl-result').scrollIntoView({block:'start',behavior:'instant'});}
}
function render(){
  paint();renderCoach();renderResult();
  const sign=JSON.stringify([session.mode,state.hits,state.stage,state.phase,state.player.hp,state.player.holding,state.score,state.combo,state.bestCombo,state.enemies.map(e=>e.hp),best,brawlCleared(state),feedback]);if(sign===signature)return;signature=sign;
  $('brawl-stage-name').textContent=practicing()?'练习场 · 抱枕木桩':`0${state.stage} / 03 · ${BRAWL_STAGES[state.stage].name}`;
  $('brawl-stage-note').textContent=practicing()?'木桩不还手，也不会被打没。先试 J → J → K，再练跳跃、闪避或投掷。':BRAWL_STAGES[state.stage].note;
  $('brawl-mode-note').textContent=practicing()?'不还手 · 不计分':'一条小路 · 三段冒险';
  $('brawl-practice').setAttribute('aria-pressed',String(practicing()));$('brawl-adventure').setAttribute('aria-pressed',String(!practicing()));$('brawl-adventure').textContent=practicing()?'返回正式冒险':'正式冒险';
  $('brawl-practice-note').hidden=!practicing();$('brawl-practice-tools').hidden=!practicing();$('brawl-practice-hits').textContent=state.hits;
  $('brawl-score-cell').hidden=practicing();$('brawl-best-cell').hidden=practicing();$('brawl-left-label').textContent=practicing()?'木桩':'对手';
  $('brawl-supply').disabled=state.phase!=='playing'||state.player.holding;
  $('brawl-retry').hidden=practicing();$('brawl-reset').hidden=practicing();
  $('brawl-health').value=state.player.hp;$('brawl-health-value').textContent=state.player.hp;$('brawl-score').textContent=state.score;$('brawl-best').textContent=best;$('brawl-combo').textContent=state.combo;$('brawl-left').textContent=state.enemies.filter(e=>e.hp>0).length;
  $('brawl-holding').textContent=state.player.holding?'抱枕拿好了 · E 投出去':'靠近打开的纸箱 · E 捡抱枕';
  $('brawl-play').textContent={ready:'戴上拳套，出发',playing:'暂停一下',paused:'继续这一段',resting:'免费重试本段',won:'再闹一场'}[state.phase];
  for(const b of panel.querySelectorAll('[data-brawl-action],[data-brawl-move]'))b.disabled=state.phase!=='playing';
  $('brawl-retry').disabled=state.phase==='won';$('brawl-next').hidden=practicing()||!brawlCleared(state)||state.stage===3;
  const overlay=$('brawl-overlay');overlay.hidden=state.phase==='playing';$('brawl-overlay-title').textContent={ready:'戴上小拳套吧。',paused:'森林也按下暂停键。',resting:'先坐下来歇一歇。',won:'这一条路，清场啦！'}[state.phase]??'';
  $('brawl-overlay-note').textContent={ready:'这是玩偶们的小打小闹。\n先点开始，方向键移动、J / K 出拳。',paused:'小兔、对手、飞行中的抱枕都留好了。\n点继续，不会补算离线时间。',resting:'体力耗尽不会扣币。\n免费重试这一段，之前清过的路保留。',won:`${state.score} 分 · 最佳 ${state.bestCombo} 连击\n这次冒险的成绩单在下方。`}[state.phase]??'';
  $('brawl-overlay-play').textContent={ready:'开始这一段',paused:'继续这一段',resting:'免费重试本段',won:'再闹一场'}[state.phase]??'';
  if(practicing()){
    $('brawl-overlay-title').textContent=state.phase==='paused'?'歇一下，再练也行。':'抱枕木桩准备好啦。';
    $('brawl-overlay-note').textContent='不还手、不计分，随时回正式冒险。\n练习不存档，刷新后回正式冒险。';
    $('brawl-overlay-play').textContent=state.phase==='paused'?'继续练习':'开始练习';
    $('brawl-play').textContent=state.phase==='playing'?'暂停练习':state.phase==='paused'?'继续练习':'开始练习';
  }
  $('brawl-sound').checked=feedback.sound;$('brawl-shake').checked=feedback.shake;$('brawl-shake').disabled=reduced.matches;
  canvas.setAttribute('aria-label',`兔兔大乱斗，${practicing()?'练习场，不还手、不计分':BRAWL_STAGES[state.stage].name}，小兔体力 ${state.player.hp}，剩余 ${state.enemies.filter(e=>e.hp>0).length} 位对手，${state.score} 分，${state.combo} 连击。方向键移动，J 轻拳 K 重拳 L 闪避，空格跳跃，E 捡起或投掷抱枕，P 暂停。`);
}
function resize(){if(!ctx)return;const dpr=Math.min(2,devicePixelRatio||1);canvas.width=640*dpr;canvas.height=360*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);render();}
$('brawl-practice').addEventListener('click',()=>selectMode(true));$('brawl-adventure').addEventListener('click',()=>selectMode(false));
$('brawl-practice-reset').addEventListener('click',()=>{if(practicing())reset();});
$('brawl-supply').addEventListener('click',()=>{if(!practicing()||!active())return;setState(supplyPracticePillow(state));say('抱枕拿好了，按 E 投出去。可重复补充，不影响正式冒险。');render();});
$('brawl-coach-toggle').addEventListener('click',()=>{coachVisible=!coachVisible;renderCoach();});
$('brawl-result-replay').addEventListener('click',()=>{if(practicing()||state.phase!=='won')return;reset();canvas.focus({preventScroll:true});canvas.scrollIntoView({block:'start',behavior:'instant'});});
$('brawl-result-lobby').addEventListener('click',()=>showLobby());
$('brawl-result-journal').addEventListener('click',()=>{if(practicing()||state.phase!=='won')return;showLobby(false);document.dispatchEvent(new CustomEvent('arcade:journal-open',{detail:{id:'win:brawl'}}));});
$('brawl-play').addEventListener('click',start);$('brawl-overlay-play').addEventListener('click',start);$('brawl-retry').addEventListener('click',retry);$('brawl-reset').addEventListener('click',reset);$('brawl-next').addEventListener('click',advance);
for(const button of panel.querySelectorAll('[data-brawl-action]'))button.addEventListener('click',()=>act(button.dataset.brawlAction));
for(const button of panel.querySelectorAll('[data-brawl-move]')){
  const dir=button.dataset.brawlMove;
  button.addEventListener('pointerdown',event=>{if(!event.isPrimary&&event.pointerType!=='touch'||event.button!==0||state.phase!=='playing')return;event.preventDefault();button.focus({preventScroll:true});pointers.set(event.pointerId,{button,dir});button.setPointerCapture(event.pointerId);button.classList.add('is-held');schedule();});
  const release=event=>{const p=pointers.get(event.pointerId);if(p?.button!==button)return;pointers.delete(event.pointerId);if(button.hasPointerCapture(event.pointerId))button.releasePointerCapture(event.pointerId);if(![...pointers.values()].some(p=>p.button===button))button.classList.remove('is-held');};
  for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,release);
  button.addEventListener('click',event=>{if(event.detail===0&&state.phase==='playing'){accept(simulate({[dir]:true},50));render();schedule();}});
}
panel.addEventListener('keydown',event=>{
  if(event.altKey||event.ctrlKey||event.metaKey||event.target.matches('input,textarea,select'))return;const key=event.key.toLowerCase();
  if(keyDirection[key]){event.preventDefault();if(state.phase==='playing'){keys.add(key);schedule();}return;}
  if((key===' '||key==='enter')&&event.target.closest('button'))return;
  if(keyAction[key]){event.preventDefault();if(!event.repeat)act(keyAction[key]);return;}
  if(key==='p'||key==='escape'){event.preventDefault();if(!event.repeat)key==='escape'?pause():start();}
});
window.addEventListener('keyup',event=>{const direction=keyDirection[event.key.toLowerCase()];if(direction)keys.delete(event.key.toLowerCase());});
for(const id of ['brawl-sound','brawl-shake'])$(id).addEventListener('change',()=>{feedback={sound:$('brawl-sound').checked,shake:$('brawl-shake').checked};store.update(save=>{save.settings.brawlFeedback={...feedback};},'brawl-feedback');if(feedback.sound&&state.phase==='playing')unlockAudio();else if(!feedback.sound){audioReady=false;if(audio?.state==='running')audio.suspend().catch(()=>{});}signature='';render();});
function activity(){document.querySelector('.hero').classList.toggle('brawl-wide',!panel.hidden);if(!active())pause('离开游戏时已暂停。回来后点继续，接着刚才的冒险。');}
document.addEventListener('arcade:game-change',activity);document.addEventListener('visibilitychange',activity);window.addEventListener('blur',()=>pause());
document.addEventListener('focusin',event=>{if(!panel.contains(event.target))pause();});
document.addEventListener('scroll',()=>{if(state.phase==='playing'){const r=canvas.getBoundingClientRect();if(r.bottom<=0||r.top>=innerHeight)pause('画面滚出视野时已暂停，回来后再继续。');}},{passive:true});
document.addEventListener('arcade:before-export',()=>persist());window.addEventListener('pagehide',()=>{pause();store.flush();});window.addEventListener('pageshow',activity);window.addEventListener('resize',resize);
reduced.addEventListener('change',()=>{effects=[];signature='';render();});
store.subscribe((save,event)=>{feedback=save.settings.brawlFeedback;best=save.stats.brawlBest;if(event.reason==='restore'){resultReceipt=null;resultFocusPending=false;resultSignature='';releaseInputs();stop();audioReady=false;if(audio?.state==='running')audio.suspend().catch(()=>{});session=createBrawlSession(save.games.brawl?resumeBrawlSnapshot(save.games.brawl):createBrawl(newRoundId()),Boolean(save.games.brawl));state=session.state;coachSignature='';signature='';say('已接上这一段小冒险。输入已松开，准备好再手动继续。');}if(['restore','complete','theme','brawl-feedback'].includes(event.reason))render();else if(state.phase==='won')renderResult();});
new MutationObserver(()=>render()).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
if(!ctx){for(const el of panel.querySelectorAll('button,input'))el.disabled=true;say('浏览器不支持画布，仍可以玩迷宫、华容道和连连看。');}
else say(session.touched?'上次的小冒险还在，准备好再继续。':'这是一场森林玩偶的友好乱斗。没有倒计时，先点开始，再试试轻拳与重拳。');
resize();
