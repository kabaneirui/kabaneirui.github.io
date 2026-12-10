import { BUBBLE, BUBBLE_COLORS, BUBBLE_LEVELS, bubbleLevel, bubbleCenter, traceBubble, bubbleShotPoint, createBubble, aimBubble, swapBubble, startBubble, pauseBubble, fireBubble, stepBubble, undoBubble, resumeBubbleSnapshot } from './bubble.js';
import { store } from './store.js';
import { newRoundId, rewardCompletion } from './save-data.js';
const $ = id => document.getElementById(id);
const panel = $('bubble-game'), canvas = $('bubble-board'), ctx = canvas.getContext('2d');
const play = $('bubble-play'), aim = $('bubble-aim'), levels = $('bubble-level');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let state = store.get().games.bubble ? resumeBubbleSnapshot(store.get().games.bubble) : createBubble('meadow', newRoundId(), Math.floor(Math.random() * 0xffffffff) + 1);
let best = store.get().stats.bubbleBest, touched = Boolean(store.get().games.bubble), pointer = null;
let frameId = null, lastTime = null, effect = null, signature = '';
const playable = () => !panel.hidden && !document.hidden && document.hasFocus() && !document.querySelector('dialog[open]');
const say = text => { $('bubble-status').textContent = text; };
function stop() { if (frameId !== null) cancelAnimationFrame(frameId); frameId = null; lastTime = null; effect = null; }
function releasePointer() { const id = pointer; pointer = null; if (id !== null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id); }
function persist(reason = 'game-save') {
  if (!touched) return;
  const snapshot = structuredClone(state);
  store.update(save => {
    save.games.bubble = snapshot;
    if (state.phase === 'won') rewardCompletion(save, { game: 'bubble', level: state.level, roundId: state.roundId, puzzleKey: `bubble:${state.level}`, score: state.score });
  }, reason);
}
function schedule() { if (ctx && playable() && state.phase === 'playing' && (state.shot || effect) && frameId === null) frameId = requestAnimationFrame(frame); }
function accept(next) {
  const before = state; state = next;
  if (before.shot && !state.shot) {
    const removed = state.removed - before.removed, dropped = state.dropped - before.dropped;
    if (state.phase === 'won') say(`这一关清空啦！${state.score} 分，${state.shots} 次发射。首次小奖励和个人纪录已保存。`);
    else if (state.phase === 'stuck') say('泡泡碰到小花边啦，先歇一下。可以免费悔一球，或重新布置这一关，不扣币。');
    else if (removed) say(`消除了 ${removed} 颗${dropped ? `，又掉落了 ${dropped} 颗` : ''}，本次 +${removed * 10 + dropped * 20} 分。`);
    else say('这一颗先留在这里。再凑一颗同色，或按 X 换球。');
    if (state.phase === 'playing' && !reducedMotion.matches && (removed || dropped)) effect = { at: performance.now(), positions: before.cells.flatMap((color, i) => color && !state.cells[i] ? [bubbleCenter(i)] : []) };
    if (state.phase !== 'playing') { effect = null; releasePointer(); }
    persist(state.phase === 'won' ? 'complete' : 'game-save');
  }
}
function frame(now) {
  frameId = null;
  if (!playable()) { pause('离开游戏时已暂停，泡泡会停在原处。回来后手动继续。'); return; }
  const delta = lastTime === null ? 0 : Math.min(50, Math.max(0, now - lastTime)); lastTime = now;
  if (state.shot) accept(stepBubble(state, delta));
  if (effect && now - effect.at > 300) effect = null;
  render(); schedule();
}
function pause(message = '已暂停。当前泡泡和下一颗都留好了，点继续再出发。') {
  const changed = state.phase === 'playing'; state = pauseBubble(state); releasePointer(); stop();
  if (changed) { say(message); persist(); } render();
}
function start() {
  if (!ctx || !playable()) return;
  if (state.phase === 'playing') { pause(); return; }
  if (state.phase === 'won' || state.phase === 'stuck') { reset(state.level); return; }
  state = startBubble(state); touched = true; lastTime = null;
  canvas.focus({ preventScroll: true }); canvas.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  say(state.shot ? '接着刚才那一球。P 或 Escape 随时暂停。' : '瞄准后点画面或按空格发射；手机拖动后松手。X 换下一颗，U 免费悔一球。');
  persist(); render(); schedule();
}
function reset(level = state.level) {
  releasePointer(); stop();
  state = createBubble(level, newRoundId(), Math.floor(Math.random() * 0xffffffff) + 1); touched = true; signature = '';
  say(`${bubbleLevel(level).name}准备好了。个人纪录和小兔收藏都保留着，准备好再点开始。`); persist(); render();
}
function shoot() {
  if (!ctx || !playable()) return;
  if (state.phase !== 'playing') { say('先点「开始」或「继续」，准备好再发射。'); return; }
  const next = fireBubble(state);
  if (next === state) { if (!state.shot) say('这个角度没有空位，换一个方向再试试。'); return; }
  state = next; touched = true; effect = null; lastTime = null; releasePointer();
  persist(); render(); schedule();
}
function setAim(value) { state = aimBubble(state, value); render(); }
function swap() { const next = swapBubble(state); if (next === state) return; state = next; touched = true; say(`换成了${BUBBLE_COLORS[state.current].name}，下一颗是${BUBBLE_COLORS[state.next].name}。`); persist(); render(); }
function undo() {
  const next = undoBubble(state); if (next === state || !ctx || !playable()) return;
  releasePointer(); stop(); state = next; touched = true;
  say('上一球已经放回发射台，棋盘和分数恢复到发射前。不花币，换个角度再试试。');
  persist(); render(); if (state.phase === 'playing') canvas.focus({ preventScroll: true });
}
function pointAim(event) {
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width * BUBBLE.width, y = (event.clientY - rect.top) / rect.height * BUBBLE.height;
  return Math.atan2(x - BUBBLE.launcherX, Math.max(25, BUBBLE.launcherY - y)) * 180 / Math.PI;
}
function circle(x, y, r, fill, stroke, lineWidth = 1.2) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}
function icon(color, x, y, scale = 1) {
  const { stroke, mark } = BUBBLE_COLORS[color]; ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.strokeStyle = stroke; ctx.fillStyle = stroke; ctx.lineWidth = 1.3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  if (mark === 'leaf') { ctx.ellipse(0, 0, 4, 7, .6, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-4, 6); ctx.lineTo(3, -5); ctx.stroke(); }
  if (mark === 'carrot') { ctx.moveTo(-5, -3); ctx.lineTo(5, -3); ctx.lineTo(-2, 7); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0,-3); ctx.lineTo(-2,-7); ctx.moveTo(0,-3); ctx.lineTo(4,-7); ctx.stroke(); }
  if (mark === 'star') { for (let i=0;i<10;i++) { const a=i*Math.PI/5-Math.PI/2, r=i%2?3.2:7; if(i===0)ctx.moveTo(Math.cos(a)*r,Math.sin(a)*r);else ctx.lineTo(Math.cos(a)*r,Math.sin(a)*r); } ctx.closePath(); ctx.stroke(); }
  if (mark === 'moon') { ctx.arc(0,0,7,-Math.PI*.5,Math.PI*.5,true); ctx.quadraticCurveTo(-2,0,0,-7); ctx.stroke(); }
  if (mark === 'drop') { ctx.moveTo(0,-7); ctx.bezierCurveTo(-12,6,-2,10,0,7);ctx.bezierCurveTo(10,8,8,0,0,-7);ctx.stroke(); }
  ctx.restore();
}
function bubble(color, x, y, radius = 14) {
  const p = BUBBLE_COLORS[color]; circle(x,y,radius,p.fill,p.stroke); circle(x-radius*.35,y-radius*.4,2.2,'#fffdf3cc'); icon(color,x,y,radius/14);
}
function rabbit(x, y) {
  ctx.save(); ctx.translate(x,y); ctx.fillStyle='#fffdf3';ctx.strokeStyle='#71916b';ctx.lineWidth=1.4;
  ctx.beginPath();ctx.ellipse(-8,-18,4,13,-.15,0,Math.PI*2);ctx.ellipse(8,-18,4,13,.15,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.beginPath();ctx.ellipse(0,1,18,14,0,0,Math.PI*2);ctx.fill();ctx.stroke();
  circle(-6,0,1.5,'#597758');circle(6,0,1.5,'#597758');circle(-12,5,3,'#e8b5bf');circle(12,5,3,'#e8b5bf');
  ctx.beginPath();ctx.moveTo(-2,5);ctx.lineTo(0,7);ctx.lineTo(2,5);ctx.stroke();ctx.restore();
}
function paint() {
  if (!ctx) return;
  const night = document.documentElement.dataset.theme === 'night';
  const paper=night?'#203027':'#faf8ee', line=night?'#60775c':'#c5d5b9', muted=night?'#b7c6b0':'#718269';
  ctx.clearRect(0,0,BUBBLE.width,BUBBLE.height);ctx.fillStyle=paper;ctx.fillRect(0,0,BUBBLE.width,BUBBLE.height);
  ctx.strokeStyle=line;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(15,38);ctx.lineTo(15,365);ctx.moveTo(345,38);ctx.lineTo(345,365);ctx.stroke();
  ctx.font='9px monospace';ctx.textAlign='left';ctx.fillStyle=muted;ctx.fillText('LITTLE BUBBLES / NO RUSH',22,25);
  ctx.textAlign='right';ctx.fillText(`0${Object.keys(BUBBLE_LEVELS).indexOf(state.level)+1}`,338,25);
  ctx.setLineDash([3,6]);ctx.strokeStyle=night?'#bfa683':'#c5aa87';ctx.beginPath();ctx.moveTo(20,352);ctx.lineTo(340,352);ctx.stroke();ctx.setLineDash([]);
  ctx.font='9px sans-serif';ctx.textAlign='center';ctx.fillText('小花边 · 碰到也可以免费悔球',180,369);
  for (let i=0;i<state.cells.length;i++) if(state.cells[i]) {const p=bubbleCenter(i);bubble(state.cells[i],p.x,p.y);}
  const trace=traceBubble(state.cells,state.shot?.angle ?? state.angle);
  if (!state.shot && ['ready','playing'].includes(state.phase)) {
    ctx.strokeStyle=night?'#b7d5a6':'#879d74';ctx.lineWidth=1.5;ctx.setLineDash([3,7]);ctx.beginPath();ctx.moveTo(trace.path[0].x,trace.path[0].y);
    for(const p of trace.path.slice(1))ctx.lineTo(p.x,p.y);ctx.stroke();ctx.setLineDash([]);
    for(const p of trace.path.slice(1,-1))circle(p.x,p.y,3,night?'#d8c2e4':'#b29dc7');
    if(trace.target!==null){const p=bubbleCenter(trace.target);ctx.globalAlpha=.4;bubble(state.current,p.x,p.y);ctx.globalAlpha=1;}
  }
  if(state.shot){const p=bubbleShotPoint(trace,state.shot.distance);bubble(state.shot.color,p.x,p.y);}
  rabbit(180,410);
  circle(180,450,22,night?'#3c5140':'#e4ebd7',line);
  if(!state.shot)bubble(state.current,180,450);
  ctx.fillStyle=muted;ctx.font='9px sans-serif';ctx.fillText('现在这一颗',180,487);
  bubble(state.next,275,449,12);ctx.font='9px sans-serif';ctx.fillText('下一颗 · X 换球',275,479);
  if(effect){ const progress=Math.min(1,(performance.now()-effect.at)/300);ctx.globalAlpha=1-progress;
    for(const p of effect.positions){ctx.strokeStyle=night?'#c4dbb3':'#8cab77';ctx.lineWidth=1.2;ctx.beginPath();ctx.arc(p.x,p.y+progress*10,8+progress*12,0,Math.PI*2);ctx.stroke();}ctx.globalAlpha=1; }
}
function render() {
  paint(); const remaining=state.cells.filter(Boolean).length, stage=bubbleLevel(state.level);
  const nextSignature=JSON.stringify([state.level,state.phase,state.score,state.shots,state.removed,state.dropped,Boolean(state.shot),Boolean(state.undo),state.current,state.next,state.angle,remaining,best]);
  if(signature===nextSignature)return;signature=nextSignature;
  levels.value=state.level; $('bubble-score').textContent=state.score; $('bubble-best').textContent=best[state.level]??'—'; $('bubble-left').textContent=remaining; $('bubble-shots').textContent=state.shots;
  $('bubble-current').textContent=BUBBLE_COLORS[state.current].name; $('bubble-next').textContent=BUBBLE_COLORS[state.next].name;
  $('bubble-angle').textContent=`${Math.round(state.angle)}°`; if(document.activeElement!==aim)aim.value=state.angle;
  const blocked=Boolean(state.shot)||['won','stuck'].includes(state.phase);
  aim.disabled=blocked; $('bubble-swap').disabled=blocked;
  $('bubble-fire').disabled=state.phase!=='playing'||Boolean(state.shot)||traceBubble(state.cells,state.angle).target===null;
  $('bubble-undo').disabled=!state.undo||state.phase==='won';
  play.textContent={ready:'开始这一关',playing:'暂停一下',paused:'继续这一关',won:'再玩这一关',stuck:'重新布置'}[state.phase];
  const overlay=$('bubble-overlay');overlay.hidden=!['paused','won','stuck'].includes(state.phase);
  $('bubble-overlay-title').textContent={paused:'泡泡会等你。',won:'这一片，清空啦！',stuck:'先换个角度试试。'}[state.phase]??'';
  $('bubble-overlay-note').textContent=state.phase==='won'?`${stage.name} · ${state.score} 分 · ${state.shots} 球\n消除 ${state.removed} 颗，掉落 ${state.dropped} 颗`:state.phase==='stuck'?'小花边不是惩罚。\n下面可以免费悔一球，或重新布置。':'棋盘、发射中的泡泡和下一颗都留好了。\n点继续，不会自动发射。';
  $('bubble-overlay-play').hidden=state.phase==='stuck';$('bubble-overlay-play').textContent=state.phase==='won'?'再玩这一关':'继续这一关';
  const order=Object.keys(BUBBLE_LEVELS), nextLevel=order[order.indexOf(state.level)+1];
  $('bubble-next-level').hidden=state.phase!=='won'||!nextLevel;
  canvas.setAttribute('aria-label',`兔子泡泡龙，${stage.name}，剩余 ${remaining} 颗，${state.score} 分，${state.shots} 次发射；当前 ${BUBBLE_COLORS[state.current].name}，下一颗 ${BUBBLE_COLORS[state.next].name}，角度 ${Math.round(state.angle)} 度。方向键瞄准，空格发射，X 换球，U 悔球，P 暂停。`);
}
function resize() { if(!ctx)return;const dpr=Math.min(2,window.devicePixelRatio||1);canvas.width=BUBBLE.width*dpr;canvas.height=BUBBLE.height*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);render(); }
play.addEventListener('click',start);$('bubble-overlay-play').addEventListener('click',start);
$('bubble-reset').addEventListener('click',()=>reset());levels.addEventListener('change',()=>reset(levels.value));
$('bubble-next-level').addEventListener('click',()=>{const order=Object.keys(BUBBLE_LEVELS);reset(order[order.indexOf(state.level)+1]);});
$('bubble-fire').addEventListener('click',()=>{canvas.focus({preventScroll:true});shoot();});$('bubble-swap').addEventListener('click',swap);$('bubble-undo').addEventListener('click',undo);
aim.addEventListener('input',()=>setAim(Number(aim.value)));aim.addEventListener('change',()=>{touched=true;persist();});
canvas.addEventListener('pointerdown',event=>{
  if(!event.isPrimary||event.button!==0||pointer!==null||state.shot||!['ready','playing'].includes(state.phase))return;
  event.preventDefault();canvas.focus({preventScroll:true});pointer=event.pointerId;canvas.setPointerCapture(pointer);setAim(pointAim(event));
});
canvas.addEventListener('pointermove',event=>{if(event.isPrimary&&(pointer===event.pointerId||event.pointerType==='mouse'&&pointer===null)&&['ready','playing'].includes(state.phase)&&!state.shot)setAim(pointAim(event));});
canvas.addEventListener('pointerup',event=>{if(pointer!==event.pointerId)return;setAim(pointAim(event));releasePointer();shoot();});
for(const type of ['pointercancel','lostpointercapture'])canvas.addEventListener(type,event=>{if(pointer===event.pointerId)releasePointer();});
canvas.addEventListener('pointerleave',()=>{if(pointer===null&&touched)persist();});
canvas.addEventListener('keydown',event=>{
  if(event.altKey||event.ctrlKey||event.metaKey)return;const key=event.key.toLowerCase();
  if(!['arrowleft','arrowright','a','d',' ','x','u','p','escape'].includes(key))return;event.preventDefault();
  if(['arrowleft','arrowright','a','d'].includes(key)){setAim(state.angle+(['arrowleft','a'].includes(key)?-2:2));touched=true;persist();return;}
  if(event.repeat)return;if(key===' ')shoot();else if(key==='x')swap();else if(key==='u')undo();else if(key==='escape')pause();else start();
});
function checkActivity(){if(!playable())pause('离开游戏时已暂停。回来后点继续，接着刚才那一球。');}
document.addEventListener('arcade:game-change',checkActivity);document.addEventListener('visibilitychange',checkActivity);
document.addEventListener('focusin',event=>{if(!panel.contains(event.target))pause();});window.addEventListener('blur',()=>pause());
document.addEventListener('scroll',()=>{if(state.phase!=='playing')return;const rect=canvas.getBoundingClientRect();if(rect.bottom<=0||rect.top>=innerHeight)pause('画面滚出视野时已暂停，回来后再继续。');},{passive:true});
document.addEventListener('arcade:before-export',()=>persist());
window.addEventListener('pagehide',()=>{pause();store.flush();});window.addEventListener('pageshow',checkActivity);window.addEventListener('resize',resize);
reducedMotion.addEventListener('change',()=>{effect=null;render();});
store.subscribe((save,event)=>{
  best=save.stats.bubbleBest;
  if(event.reason==='restore'){releasePointer();stop();touched=Boolean(save.games.bubble);state=save.games.bubble?resumeBubbleSnapshot(save.games.bubble):createBubble('meadow',newRoundId());signature='';say('棋盘、分数、下一颗和悔球记录都接上了。准备好后手动继续。');}
  if(['restore','complete','theme'].includes(event.reason))render();
});
if(!ctx){for(const el of panel.querySelectorAll('button,input,select'))el.disabled=true;say('这个浏览器不支持画布，仍可以玩兔子迷宫、华容道和连连看。');}
else say(touched?'上次的棋盘和泡泡都在，准备好再手动继续。':'慢慢瞄准，没有倒计时。三颗同色相连就消除，悬空泡泡会一起掉落。');
new MutationObserver(() => render()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
resize();
