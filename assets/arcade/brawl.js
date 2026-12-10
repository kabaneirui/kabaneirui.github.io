/** Original, non-graphic forest beat-em-up. Pure simulation; no DOM, clocks or random network data. */
export const BRAWL = Object.freeze({ width:640, height:360, arenaWidth:800, minX:26, maxX:774, minY:174, maxY:320, health:100, speed:150, gravity:800, jumpSpeed:300, maxFrameMs:50, step:1/120 });
export const BRAWL_TYPES = Object.freeze({
  mushroom:Object.freeze({name:'捣蛋蘑菇',hp:28,speed:48,points:50,windup:.45,duration:.95,reach:52,damage:10,cooldown:.9}),
  acorn:Object.freeze({name:'松果投手',hp:24,speed:58,points:65,windup:.65,duration:1.1,reach:300,damage:8,cooldown:1.4}),
  shield:Object.freeze({name:'纸箱盾卫',hp:44,speed:36,points:80,windup:.65,duration:1.2,reach:56,damage:13,cooldown:1.2}),
  boss:Object.freeze({name:'巨型抱枕队长',hp:180,speed:43,points:350,windup:.85,duration:1.5,reach:92,damage:18,cooldown:1.3}),
});
const enemy = (id,type,x,y,delay) => Object.freeze({id,type,x,y,delay});
const prop = (id,x,y) => Object.freeze({id,x,y});
export const BRAWL_STAGES = Object.freeze({
  1:Object.freeze({name:'林间热身',note:'先对付蘑菇；看见蓄力的小圈，就换一条路或跳开。',enemies:Object.freeze([enemy('m1','mushroom',340,250,.5),enemy('m2','mushroom',530,292,1),enemy('a1','acorn',640,210,1.5)]),props:Object.freeze([prop('box1',220,290),prop('box2',430,186)])}),
  2:Object.freeze({name:'纸箱巡逻队',note:'盾卫正面会挡轻拳。绕到身后，或用重拳破防；纸箱里有可投掷的胡萝卜抱枕。',enemies:Object.freeze([enemy('s1','shield',350,230,.6),enemy('a2','acorn',600,210,1.2),enemy('m3','mushroom',510,300,.9)]),props:Object.freeze([prop('box3',200,192),prop('box4',440,292)])}),
  3:Object.freeze({name:'抱枕队长登场',note:'队长蓄力后向前冲撞。上下移开、跳跃或闪避；半血后它会更积极，别站着硬换拳。',enemies:Object.freeze([enemy('boss','boss',520,250,1),enemy('m4','mushroom',650,305,1.8)]),props:Object.freeze([prop('box5',230,285),prop('box6',360,188)])}),
});
const clone = value => structuredClone(value);
const clamp = (v,a,b) => Math.min(b,Math.max(a,v));
const object = v => v !== null && typeof v==='object' && !Array.isArray(v);
const check = (ok,message) => { if(!ok) throw Error(`大乱斗${message}。`); };
const finite = (v,a,b) => typeof v==='number' && Number.isFinite(v) && v>=a && v<=b;
const integer = (v,a,b) => Number.isSafeInteger(v) && v>=a && v<=b;
const tick = (v,dt) => Math.max(0,v-dt);
const norm = (x,y) => { const l=Math.hypot(x,y); return l?{x:x/l,y:y/l}:{x:0,y:0}; };
export function brawlStage(stage) { check(Object.hasOwn(BRAWL_STAGES,stage),'路段不正确');return BRAWL_STAGES[stage]; }
function makePlayer() { return {x:64,y:265,z:0,vz:0,face:1,hp:BRAWL.health,invuln:0,stun:0,knock:0,dashTime:0,dashX:0,dashY:0,dashCooldown:0,holding:false,attack:null,chain:0,chainTTL:0,buffer:null}; }
function makeEnemies(stage) { return brawlStage(stage).enemies.map(e=>({id:e.id,type:e.type,x:e.x,y:e.y,hp:BRAWL_TYPES[e.type].hp,face:-1,cooldown:e.delay,stun:0,knock:0,guard:0,action:null})); }
function makeProps(stage) { return brawlStage(stage).props.map(p=>({id:p.id,x:p.x,y:p.y,hp:18,picked:false})); }
export function createBrawl(roundId='brawl-round') { return {stage:1,phase:'ready',roundId,player:makePlayer(),enemies:makeEnemies(1),props:makeProps(1),projectiles:[],history:[],score:0,combo:0,bestCombo:0,comboTTL:0,hits:0,retries:0,hitstop:0}; }
export const brawlCleared = state => state.enemies.every(e=>e.hp===0);
export function startBrawl(state) { return ['ready','paused'].includes(state.phase)?{...state,phase:'playing',player:{...state.player,buffer:null}}:state; }
export function pauseBrawl(state) { return state.phase==='playing'?{...state,phase:'paused',player:{...state.player,buffer:null}}:state; }
function stagePoints(stage,boxes) { return brawlStage(stage).enemies.reduce((n,e)=>n+BRAWL_TYPES[e.type].points,0)+boxes.length*10; }
function bankScore(history) { return history.reduce((n,h)=>n+stagePoints(h.stage,h.boxes),0); }
function computedScore(state) { return bankScore(state.history)+state.enemies.reduce((n,e)=>n+(e.hp===0?BRAWL_TYPES[e.type].points:0),0)+state.props.filter(p=>p.hp===0).length*10; }
export function nextBrawlStage(state) {
  if(state.mode==='practice'||!brawlCleared(state)||state.stage===3||!['playing','paused'].includes(state.phase))return state;
  const stage=state.stage+1, player=makePlayer();player.hp=Math.min(100,state.player.hp+25);
  const next={...state,stage,phase:'ready',player,enemies:makeEnemies(stage),props:makeProps(stage),projectiles:[],history:[...state.history,{stage:state.stage,boxes:state.props.filter(p=>p.hp===0).map(p=>p.id)}],combo:0,comboTTL:0,hitstop:0};
  next.score=computedScore(next);return next;
}
export function retryBrawl(state) {
  if(state.mode==='practice'||state.phase==='won')return state;
  const next={...state,phase:'ready',player:makePlayer(),enemies:makeEnemies(state.stage),props:makeProps(state.stage),projectiles:[],combo:0,comboTTL:0,hitstop:0,retries:Math.min(1000000,state.retries+1)};
  next.score=computedScore(next);return next; // Only this checkpoint resets; prior cleared stages stay banked.
}
export function brawlAttackSpec(attack) {
  const finisher=attack.kind==='heavy'&&attack.chain===3;
  return attack.kind==='light'?{windup:.075,duration:.31,reach:57,damage:attack.chain===3?14:10,knock:attack.chain===3?175:90,stun:attack.chain===3?.65:.4}: {windup:.18,duration:.55,reach:finisher?88:75,damage:finisher?30:22,knock:finisher?240:170,stun:.8};
}
function beginAttack(p,kind) {
  const chain=p.chainTTL>0?p.chain%3+1:1, level=kind==='heavy'&&p.chain>=2&&p.chainTTL>0?3:chain;
  p.attack={kind,chain:level,time:0,face:p.face,hits:[]};p.buffer=null;
  if(kind==='light'){p.chain=chain;p.chainTTL=.8;}else{p.chain=0;p.chainTTL=0;}
}
export function brawlAction(state,action,input={}) {
  if(state.phase!=='playing'||!['light','heavy','dash','jump','throw'].includes(action)||state.player.stun>0)return state;
  const next=clone(state),p=next.player;
  if(action==='light'||action==='heavy') {
    if(p.dashTime>0)return state;
    if(p.attack){if(p.attack.time>=.1)p.buffer=action;else return state;}else beginAttack(p,action);
  }else if(action==='jump') {
    if(p.z>0||p.dashTime>0)return state;p.vz=BRAWL.jumpSpeed;p.z=.001;
  }else if(action==='dash') {
    if(p.attack||p.dashTime>0||p.dashCooldown>0||p.z>0)return state;
    const v=norm(Number(Boolean(input.right))-Number(Boolean(input.left)),Number(Boolean(input.down))-Number(Boolean(input.up)));
    p.dashX=v.x||(!v.y?p.face:0);p.dashY=v.y;p.dashTime=.22;p.dashCooldown=.85;
  }else {
    if(p.attack||p.dashTime>0||next.projectiles.length>=16)return state;
    if(p.holding){next.projectiles.push({owner:'player',x:p.x+p.face*24,y:p.y,vx:p.face*430,vy:0,life:1.6});p.holding=false;}
    else {const box=next.props.find(b=>b.hp===0&&!b.picked&&Math.hypot(b.x-p.x,b.y-p.y)<54);if(!box)return state;box.picked=true;p.holding=true;}
  }
  return next;
}
function move(actor,dx,dy,props,air=false) {
  const blocked=(x,y)=>!air&&props.some(p=>p.hp>0&&Math.abs(x-p.x)<29&&Math.abs(y-p.y)<22);
  const x=clamp(actor.x+dx,BRAWL.minX,BRAWL.maxX),y=clamp(actor.y+dy,BRAWL.minY,BRAWL.maxY);
  if(!blocked(x,actor.y))actor.x=x;
  if(!blocked(actor.x,y))actor.y=y;
}
function registerHit(state,events,x,y,amount,blocked=false) {
  events.push({type:blocked?'block':'hit',x,y,amount});
  if(blocked)return;
  state.hits=Math.min(1000000,state.hits+1);state.combo=Math.min(1000000,state.combo+1);state.bestCombo=Math.max(state.bestCombo,state.combo);state.comboTTL=1.5;state.hitstop=.035;
}
function damageEnemy(state,e,amount,direction,knock,stun,sourceX,breakGuard,events) {
  if(e.hp===0)return;
  const guarded=e.type==='shield'&&e.guard===0&&e.stun===0&&(sourceX-e.x)*e.face>=0&&!breakGuard;
  const dealt=guarded?2:amount;e.hp=Math.max(0,e.hp-dealt);
  if(!guarded){e.knock=direction*knock;e.stun=stun;e.action=null;if(breakGuard)e.guard=2;}
  registerHit(state,events,e.x,e.y,dealt,guarded);
  if(e.hp===0){e.action=null;e.knock=0;e.stun=0;events.push({type:'defeat',x:e.x,y:e.y,kind:e.type});}
}
function damagePlayer(state,amount,direction,events) {
  const p=state.player;if(p.hp===0||p.invuln>0||p.dashTime>0||p.z>24)return false;
  p.hp=Math.max(0,p.hp-amount);p.invuln=1;p.stun=.27;p.knock=direction*120;p.attack=null;p.buffer=null;p.chain=0;p.chainTTL=0;
  state.combo=0;state.comboTTL=0;events.push({type:'hurt',x:p.x,y:p.y,amount});return true;
}
function updatePlayer(state,input,dt,events) {
  const p=state.player;
  for(const key of ['invuln','stun','dashCooldown','chainTTL'])p[key]=tick(p[key],dt);
  if(p.chainTTL===0)p.chain=0;
  if(p.z>0||p.vz>0){p.vz-=BRAWL.gravity*dt;p.z+=p.vz*dt;if(p.z<=0){p.z=0;p.vz=0;events.push({type:'land',x:p.x,y:p.y});}}
  if(Math.abs(p.knock)>1){move(p,p.knock*dt,0,state.props,p.z>15);p.knock*=Math.exp(-10*dt);}else p.knock=0;
  if(p.dashTime>0){move(p,p.dashX*360*dt,p.dashY*360*dt,state.props);p.dashTime=tick(p.dashTime,dt);}
  else if(p.stun===0&&!p.attack){const v=norm(Number(Boolean(input.right))-Number(Boolean(input.left)),Number(Boolean(input.down))-Number(Boolean(input.up)));if(v.x)p.face=Math.sign(v.x);move(p,v.x*BRAWL.speed*dt,v.y*BRAWL.speed*dt,state.props,p.z>15);}
  if(!p.attack)return;
  const attack=p.attack,spec=brawlAttackSpec(attack);attack.time+=dt;
  if(attack.time>=spec.windup&&attack.time<spec.windup+.105){
    for(const e of state.enemies){const dx=(e.x-p.x)*attack.face;if(e.hp>0&&dx>=-15&&dx<=spec.reach&&Math.abs(e.y-p.y)<29&&!attack.hits.includes(e.id)){
      attack.hits.push(e.id);damageEnemy(state,e,spec.damage,attack.face,spec.knock,spec.stun,p.x,attack.kind==='heavy',events);
    }}
    for(const b of state.props){const dx=(b.x-p.x)*attack.face;if(b.hp>0&&dx>=-15&&dx<=spec.reach&&Math.abs(b.y-p.y)<30&&!attack.hits.includes(b.id)){
      attack.hits.push(b.id);b.hp=Math.max(0,b.hp-spec.damage);events.push({type:b.hp?'box-hit':'box',x:b.x,y:b.y});state.hitstop=.025;
    }}
  }
  if(attack.time>=spec.duration){const buffered=p.buffer;p.attack=null;p.buffer=null;if(buffered)beginAttack(p,buffered);}
}
function updateEnemies(state,dt,events) {
  const p=state.player;
  for(const e of state.enemies){
    if(e.hp===0)continue;
    const spec=BRAWL_TYPES[e.type];e.guard=tick(e.guard,dt);e.cooldown=tick(e.cooldown,dt);e.stun=tick(e.stun,dt);
    if(Math.abs(e.knock)>1){move(e,e.knock*dt,0,state.props);e.knock*=Math.exp(-8*dt);}else e.knock=0;
    if(e.stun>0)continue;
    if(e.action){
      const a=e.action,fast=e.type==='boss'&&e.hp<=90,windup=spec.windup*(fast?.78:1);a.time+=dt;
      if(e.type==='boss'&&a.time>=windup&&a.time<windup+.22)move(e,a.face*330*dt,0,state.props);
      if(a.time>=windup&&!a.hit){
        if(e.type==='acorn') {if(state.projectiles.length<16){const v=norm(a.tx-e.x,a.ty-e.y);state.projectiles.push({owner:'enemy',x:e.x,y:e.y,vx:v.x*190,vy:v.y*190,life:2.3});}a.hit=true;events.push({type:'throw',x:e.x,y:e.y});}
        else if(a.time<windup+.23){const dx=(p.x-e.x)*a.face;if(dx>=-20&&dx<spec.reach&&Math.abs(p.y-e.y)<(e.type==='boss'?39:25)){a.hit=damagePlayer(state,spec.damage,a.face,events)||p.invuln>0;}}
      }
      if(a.time>=spec.duration){e.action=null;e.cooldown=spec.cooldown*(fast?.65:1);}continue;
    }
    const dx=p.x-e.x,dy=p.y-e.y,d=Math.hypot(dx,dy);e.face=dx>=0?1:-1;
    const inRange=e.type==='acorn'?d<300&&d>95:Math.abs(dx)<spec.reach-8&&Math.abs(dy)<21;
    if(inRange&&e.cooldown===0){e.action={time:0,tx:p.x,ty:p.y,face:e.face,hit:false};continue;}
    const v=e.type==='acorn'&&d<120?norm(-dx,-dy):norm(Math.abs(dx)>spec.reach*.65?dx:0,Math.abs(dy)>7?dy:0);
    const speed=spec.speed*(e.type==='boss'&&e.hp<=90?1.2:1);
    const old={x:e.x,y:e.y};move(e,v.x*speed*dt,v.y*speed*dt,state.props);
    // A simple lane sidestep gets pursuers around solid paper boxes instead of trapping them forever.
    if(Math.hypot(e.x-old.x,e.y-old.y)<speed*dt*.2&&Math.hypot(v.x,v.y)>0)move(e,0,(e.y>247?-1:1)*speed*dt,state.props);
  }
}
export function brawlSegmentDistance(a,b,p) {const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy,t=l?clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/l,0,1):0;return {distance:Math.hypot(a.x+t*dx-p.x,a.y+t*dy-p.y),t};}
function updateProjectiles(state,dt,events) {
  const kept=[];
  for(const ball of state.projectiles){
    const from={x:ball.x,y:ball.y};ball.x+=ball.vx*dt;ball.y+=ball.vy*dt;ball.life=tick(ball.life,dt);
    const targets=ball.owner==='player'?state.enemies.filter(e=>e.hp>0).map(e=>({kind:'enemy',target:e})): [{kind:'player',target:state.player}];
    for(const box of state.props.filter(b=>b.hp>0))targets.push({kind:'box',target:box});
    const hit=targets.map(t=>({...t,...brawlSegmentDistance(from,ball,t.target)})).filter(t=>t.distance<(t.kind==='box'?24:20)).sort((a,b)=>a.t-b.t)[0];
    if(hit){
      const direction=Math.sign(ball.vx)||1;
      if(hit.kind==='enemy')damageEnemy(state,hit.target,26,direction,200,.75,from.x,true,events);
      else if(hit.kind==='player')damagePlayer(state,8,direction,events);
      else {hit.target.hp=Math.max(0,hit.target.hp-10);events.push({type:hit.target.hp?'box-hit':'box',x:hit.target.x,y:hit.target.y});}
    }else if(ball.life>0&&ball.x>=0&&ball.x<=800&&ball.y>=150&&ball.y<=340)kept.push(ball);
  }
  state.projectiles=kept;
}
/** Delta is bounded and subdivided; background time is never simulated. Events are transient, not saved. */
function simulateBrawl(state,input,elapsedMs,practice) {
  if(state.phase!=='playing'||!Number.isFinite(elapsedMs)||elapsedMs<=0)return {state,events:[]};
  let next=clone(state),left=Math.min(BRAWL.maxFrameMs,elapsedMs)/1000;const events=[];
  while(left>1e-9&&next.phase==='playing'){
    if(next.hitstop>0){const used=Math.min(left,next.hitstop);next.hitstop=tick(next.hitstop,used);left-=used;continue;}
    const dt=Math.min(left,BRAWL.step);left-=dt;next.comboTTL=tick(next.comboTTL,dt);if(next.comboTTL===0)next.combo=0;
    updatePlayer(next,input,dt,events);
    if(practice){for(const e of next.enemies){e.stun=tick(e.stun,dt);e.guard=tick(e.guard,dt);}}
    else updateEnemies(next,dt,events);
    updateProjectiles(next,dt,events);
    if(practice){
      // Anchored, inexhaustible pillow dummy: same punch/throw physics, no AI or rewards.
      for(const e of next.enemies){e.hp=BRAWL_TYPES[e.type].hp;e.knock=0;e.action=null;}
      next.score=0;continue;
    }
    next.score=computedScore(next);
    if(next.player.hp===0){next.phase='resting';next.player.buffer=null;next.player.attack=null;events.push({type:'rest'});}
    else if(brawlCleared(next)){
      next.projectiles=[];
      if(next.stage===3){next.phase='won';next.player.attack=null;next.player.buffer=null;next.hitstop=0;events.push({type:'win'});}
      else if(next.player.x>=750){next=nextBrawlStage(next);events.push({type:'checkpoint',stage:next.stage});}
    }
  }
  return {state:next,events};
}
export function stepBrawl(state,input={},elapsedMs=0) {
  if(state.mode==='practice')return {state,events:[]};
  return simulateBrawl(state,input,elapsedMs,false);
}
export function stepBrawlPractice(state,input={},elapsedMs=0) {
  if(state.mode!=='practice')return {state,events:[]};
  return simulateBrawl(state,input,elapsedMs,true);
}
export const brawlCamera = state => clamp(state.player.x-240,0,BRAWL.arenaWidth-BRAWL.width);
function num(v,a,b,label){check(finite(v,a,b),`${label}不正确`);return v;}
function int(v,a,b,label){check(integer(v,a,b),`${label}不正确`);return v;}
function flag(v,label){check(typeof v==='boolean',`${label}不正确`);return v;}
function face(v){check(v===-1||v===1,'朝向不正确');return v;}
function actorPosition(raw){check(object(raw),'角色不完整');return{x:num(raw.x,26,774,'横坐标'),y:num(raw.y,174,320,'纵坐标')};}
export function validateBrawl(raw) {
  if(raw===undefined||raw===null)return null;
  check(object(raw),'存档不正确');check(raw.mode===undefined,'练习场不能作为正式存档');const stage=int(raw.stage,1,3,'路段');brawlStage(stage);
  check(typeof raw.roundId==='string'&&/^[a-zA-Z0-9:_-]{1,100}$/.test(raw.roundId),'本局编号不正确');
  check(['ready','playing','paused','resting','won'].includes(raw.phase),'阶段不正确');
  check(Array.isArray(raw.history)&&raw.history.length===stage-1,'检查点不连续');
  const history=raw.history.map((h,i)=>{check(object(h)&&h.stage===i+1&&Array.isArray(h.boxes)&&new Set(h.boxes).size===h.boxes.length&&h.boxes.every(id=>brawlStage(h.stage).props.some(b=>b.id===id)),'检查点不正确');return{stage:h.stage,boxes:[...h.boxes]};});
  const r=raw.player;check(object(r),'小兔记录不完整');
  const player={...actorPosition(r),z:num(r.z,0,60,'跳跃高度'),vz:num(r.vz,-310,300,'跳跃速度'),face:face(r.face),hp:int(r.hp,0,100,'小兔体力'),invuln:num(r.invuln,0,1,'保护时间'),stun:num(r.stun,0,.27,'受击时间'),knock:num(r.knock,-120,120,'受击速度'),dashTime:num(r.dashTime,0,.22,'闪避时间'),dashX:num(r.dashX,-1,1,'闪避方向'),dashY:num(r.dashY,-1,1,'闪避方向'),dashCooldown:num(r.dashCooldown,0,.85,'闪避冷却'),holding:flag(r.holding,'抱枕'),attack:null,chain:int(r.chain,0,3,'连招段数'),chainTTL:num(r.chainTTL,0,.8,'连招时间'),buffer:r.buffer};
  check(r.buffer===null||['light','heavy'].includes(r.buffer),'连招缓冲不正确');check(r.buffer===null||r.attack!==null,'连招缺少起点');
  check(player.z>0||player.vz===0,'地面跳跃状态不正确');
  if(player.dashTime>0)check(Math.abs(Math.hypot(player.dashX,player.dashY)-1)<1e-6&&player.dashCooldown>0&&r.attack===null,'闪避状态不正确');
  const definitions=brawlStage(stage);
  check(Array.isArray(raw.enemies)&&raw.enemies.length===definitions.enemies.length,'敌人数量不正确');
  const enemies=definitions.enemies.map((def,i)=>{
    const e=raw.enemies[i],spec=BRAWL_TYPES[def.type];check(object(e)&&e.id===def.id&&e.type===def.type,'敌人身份不正确');
    const clean={id:e.id,type:e.type,...actorPosition(e),hp:int(e.hp,0,spec.hp,'敌人体力'),face:face(e.face),cooldown:num(e.cooldown,0,3,'敌人冷却'),stun:num(e.stun,0,.8,'敌人受击'),knock:num(e.knock,-240,240,'敌人击退'),guard:num(e.guard,0,2,'破防时间'),action:null};
    if(e.action!==null){const a=e.action;check(object(a)&&e.hp>0,'敌人动作不正确');clean.action={time:num(a.time,0,spec.duration,'敌人动作进度'),tx:num(a.tx,26,774,'敌人瞄准'),ty:num(a.ty,174,320,'敌人瞄准'),face:face(a.face),hit:flag(a.hit,'敌人命中')};}
    check(e.hp>0||e.action===null&&e.stun===0&&e.knock===0,'离场敌人仍在行动');return clean;
  });
  check(Array.isArray(raw.props)&&raw.props.length===definitions.props.length,'纸箱数量不正确');
  const props=definitions.props.map((def,i)=>{const b=raw.props[i];check(object(b)&&b.id===def.id&&b.x===def.x&&b.y===def.y,'纸箱位置不正确');const hp=int(b.hp,0,18,'纸箱耐久'),picked=flag(b.picked,'抱枕拾取');check(!picked||hp===0,'纸箱未打开');return{id:def.id,x:def.x,y:def.y,hp,picked};});
  if(r.attack!==null){const a=r.attack;check(object(a)&&['light','heavy'].includes(a.kind)&&integer(a.chain,1,3),'小兔出拳不正确');const spec=brawlAttackSpec(a),targets=[...enemies,...props].map(e=>e.id);check(Array.isArray(a.hits)&&new Set(a.hits).size===a.hits.length&&a.hits.every(id=>targets.includes(id)),'出拳命中记录不正确');player.attack={kind:a.kind,chain:a.chain,time:num(a.time,0,spec.duration,'出拳进度'),face:face(a.face),hits:[...a.hits]};check(player.hp>0&&player.stun===0,'受击时仍在出拳');}
  check(Array.isArray(raw.projectiles)&&raw.projectiles.length<=16,'投掷物过多');
  const projectiles=raw.projectiles.map(b=>{check(object(b)&&['enemy','player'].includes(b.owner),'投掷物不正确');const v={owner:b.owner,x:num(b.x,0,800,'投掷位置'),y:num(b.y,150,340,'投掷位置'),vx:num(b.vx,-430,430,'投掷速度'),vy:num(b.vy,-190,190,'投掷速度'),life:num(b.life,0,2.3,'投掷时间')};check(v.life>0&&Math.abs(Math.hypot(v.vx,v.vy)-(v.owner==='player'?430:190))<1e-6,'投掷速度不匹配');if(v.owner==='player')check(v.vy===0&&v.life<=1.6,'抱枕轨迹不正确');return v;});
  check(projectiles.filter(b=>b.owner==='player').length+Number(player.holding)<=props.filter(p=>p.picked).length,'抱枕没有拾取来源');
  const clean={stage,phase:raw.phase,roundId:raw.roundId,player,enemies,props,projectiles,history,score:int(raw.score,0,2000,'分数'),combo:int(raw.combo,0,1000000,'连击数'),bestCombo:int(raw.bestCombo,0,1000000,'最佳连击'),comboTTL:num(raw.comboTTL,0,1.5,'连击窗口'),hits:int(raw.hits,0,1000000,'命中数'),retries:int(raw.retries,0,1000000,'重试数'),hitstop:num(raw.hitstop,0,.035,'打击停顿')};
  check(clean.score===computedScore(clean),'分数与清场记录不一致');check(clean.combo<=clean.bestCombo&&clean.bestCombo<=clean.hits&&(clean.comboTTL>0||clean.combo===0),'连击记录不一致');
  check((clean.phase==='won')===(stage===3&&brawlCleared(clean)&&player.hp>0),'通关状态不正确');check((clean.phase==='resting')===(player.hp===0),'体力状态不正确');
  check(clean.phase!=='ready'||player.x===64&&player.y===265&&player.z===0&&player.attack===null&&enemies.every(e=>e.hp===BRAWL_TYPES[e.type].hp)&&props.every(p=>p.hp===18)&&projectiles.length===0,'准备状态不是检查点起点');
  return clean;
}
export function resumeBrawlSnapshot(raw){const state=validateBrawl(raw);return state&&state.phase==='playing'?pauseBrawl(state):state;}
export function brawlSnapshot(state){const copy=clone(state);copy.player.buffer=null;return validateBrawl(copy);}

export function validateBrawlFeedback(raw) {
  if(raw===undefined)return {sound:false,shake:false};
  check(object(raw)&&typeof raw.sound==='boolean'&&typeof raw.shake==='boolean','反馈设置不正确');return {sound:raw.sound,shake:raw.shake};
}
