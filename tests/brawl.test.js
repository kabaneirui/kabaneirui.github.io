import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BRAWL, BRAWL_TYPES, BRAWL_STAGES, brawlStage, createBrawl, startBrawl, pauseBrawl, retryBrawl, nextBrawlStage, brawlCleared, brawlAttackSpec, brawlAction, stepBrawl, brawlCamera, brawlSegmentDistance, validateBrawl, resumeBrawlSnapshot, brawlSnapshot, validateBrawlFeedback } from '../assets/arcade/brawl.js';
import { createSave, validateSave, parseBackup, rewardCompletion } from '../assets/arcade/save-data.js';
import { createStore, STORAGE_KEY } from '../assets/arcade/store.js';
import { GAME_IDS, gameCard, continueGame } from '../assets/arcade/arcade-catalog.js';
import { JOURNAL_LIMIT, JOURNAL_DEFINITIONS } from '../assets/arcade/journal.js';
const read=path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
function advanceTime(state,ms,input={}){const events=[];for(let time=0;time<ms;time+=50){const out=stepBrawl(state,input,Math.min(50,ms-time));state=out.state;events.push(...out.events);}return{state,events};}
// An input-only player. Never changes hp, score, positions, layouts, phases or enemy arrays.
function playRoute({stopAt=4,round='route-test',jump=true,validate=true}={}){
  let state=startBrawl(createBrawl(round)),ticks=0,hits=0,hurt=0,previousStage=1;
  while(state.phase!=='won'&&ticks++<5000){
    if(state.stage===stopAt)return{state,ticks,hits,hurt};
    if(state.phase==='ready')state=startBrawl(state);
    if(state.phase==='resting')state=startBrawl(retryBrawl(state));
    const p=state.player,enemy=state.enemies.filter(e=>e.hp>0).sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0],input={};
    if(enemy){const dx=enemy.x-p.x,dy=enemy.y-p.y;if(Math.abs(dy)>8)input[dy>0?'down':'up']=true;if(Math.abs(dx)>48||Math.sign(dx)!==p.face)input[dx>0?'right':'left']=true;
      if(Math.abs(dx)<70&&Math.abs(dy)<25)state=brawlAction(state,'heavy',input);
      if(jump&&enemy.action&&p.z===0)state=brawlAction(state,'jump',input);
    }else input.right=true;
    const out=stepBrawl(state,input,50);state=out.state;hits+=out.events.filter(e=>e.type==='hit').length;hurt+=out.events.filter(e=>e.type==='hurt').length;
    if(validate)validateBrawl(state);assert.ok(state.stage>=previousStage);previousStage=state.stage;
  }
  assert.equal(state.phase,'won');assert.ok(ticks<5000);return{state,ticks,hits,hurt};
}
function closeArena(stage=1){let state=stage===1?startBrawl(createBrawl()):startBrawl(playRoute({stopAt:stage}).state);state.player.x=300;state.player.y=250;
  state.enemies.forEach((e,i)=>{e.x=i?750:345;e.y=i?315:250;e.cooldown=2.9;});return state;}
function storage(value=null){return{getItem:()=>value,setItem(key,text){assert.equal(key,STORAGE_KEY);value=text;},get value(){return value;}};}
function reward(save,state){return rewardCompletion(save,{game:'brawl',roundId:state.roundId,puzzleKey:'brawl:forest',score:state.score,bestCombo:state.bestCombo});}

test('brawl begins parked with original three road segments, three small enemy types and one boss',()=>{
  const s=createBrawl();assert.equal(s.phase,'ready');assert.equal(s.player.hp,100);assert.equal(s.score,0);assert.deepEqual(validateBrawl(s),s);
  assert.equal(Object.keys(BRAWL_STAGES).length,3);assert.equal(Object.keys(BRAWL_TYPES).length,4);assert.equal(brawlStage(3).enemies.filter(e=>e.type==='boss').length,1);assert.throws(()=>brawlStage('constructor'));
  assert.equal(brawlAction(s,'light'),s);assert.equal(stepBrawl(s,{right:true},1000).state,s);assert.equal(pauseBrawl(s),s);
});
test('simulation inputs and snapshots are immutable and cannot run while paused',()=>{
  const s=startBrawl(createBrawl()),before=structuredClone(s),out=stepBrawl(s,{right:true},50);assert.deepEqual(s,before);assert.ok(out.state.player.x>s.player.x);
  const paused=pauseBrawl(out.state);assert.equal(stepBrawl(paused,{right:true},999999).state,paused);assert.equal(brawlAction(paused,'heavy'),paused);
  assert.deepEqual(resumeBrawlSnapshot(out.state),paused);assert.equal(validateBrawl(null),null);assert.equal(validateBrawl(undefined),null);
});
test('horizontal and diagonal movement share normalized speed, clamp to forest bounds and move the camera',()=>{
  const a=startBrawl(createBrawl()),h=stepBrawl(a,{right:true},50).state,d=stepBrawl(a,{right:true,up:true},50).state;
  assert.ok(Math.abs(Math.hypot(d.player.x-a.player.x,d.player.y-a.player.y)-(h.player.x-a.player.x))<1e-7);
  let s=structuredClone(a);s.player.x=773;s.player.y=319;s=stepBrawl(s,{right:true,down:true},50).state;assert.ok(s.player.x<=774&&s.player.y<=320);
  s.player.x=27;s.player.y=175;s=stepBrawl(s,{left:true,up:true},50).state;assert.ok(s.player.x>=26&&s.player.y>=174);
  assert.equal(brawlCamera(a),0);s.player.x=774;assert.equal(brawlCamera(s),160);
});
test('a solid paper box blocks ground movement; jumping can pass its footprint',()=>{
  let s=startBrawl(createBrawl());s.player.x=186;s.player.y=290;
  const blocked=advanceTime(s,400,{right:true}).state;assert.ok(blocked.player.x<192);
  const jumped=advanceTime(brawlAction(s,'jump'),400,{right:true}).state;assert.ok(jumped.player.x>210);validateBrawl(jumped);
});
test('one light attack deals damage once per target, even across many active frames',()=>{
  const s=closeArena(),first=s.enemies[0],out=advanceTime(brawlAction(s,'light'),400);
  assert.equal(out.events.filter(e=>e.type==='hit').length,1);assert.equal(out.state.enemies[0].hp,first.hp-10);assert.equal(out.state.hits,1);assert.equal(out.state.bestCombo,1);validateBrawl(out.state);
});
test('attacks respect facing and the depth lane; a distant or behind opponent is not hit',()=>{
  for(const edit of [s=>s.enemies[0].y=315,s=>s.player.face=-1,s=>s.enemies[0].x=480]){const s=closeArena();edit(s);const out=advanceTime(brawlAction(s,'light'),200);assert.equal(out.events.filter(e=>e.type==='hit').length,0);}
});
test('buffered light-light-heavy becomes the range-88, damage-30 finisher, not a button spam loop',()=>{
  let s=startBrawl(createBrawl());s=brawlAction(s,'light');assert.equal(s.player.attack.chain,1);
  const tooEarly=brawlAction(s,'light');assert.equal(tooEarly,s);
  s=advanceTime(s,150).state;s=brawlAction(s,'light');assert.equal(s.player.buffer,'light');
  s=advanceTime(s,180).state;assert.equal(s.player.attack.chain,2);assert.equal(s.player.attack.kind,'light');
  s=advanceTime(s,120).state;s=brawlAction(s,'heavy');s=advanceTime(s,220).state;
  assert.equal(s.player.attack.kind,'heavy');assert.equal(s.player.attack.chain,3);assert.equal(brawlAttackSpec(s.player.attack).damage,30);assert.equal(brawlAttackSpec(s.player.attack).reach,88);validateBrawl(s);
});
test('third light punch finishes a chain; old chains expire and heavy attacks reset the sequence',()=>{
  let s=startBrawl(createBrawl());for(let n=1;n<=3;n++){s=brawlAction(s,'light');assert.equal(s.player.attack.chain,n);s=advanceTime(s,350).state;}
  s=advanceTime(s,900).state;s=brawlAction(s,'light');assert.equal(s.player.attack.chain,1);
  s=advanceTime(s,350).state;s=brawlAction(s,'heavy');assert.equal(s.player.chain,0);assert.equal(s.player.chainTTL,0);
});
test('shield front blocks a light punch; heavy attacks break guard and hitstun, and a back attack is not guarded',()=>{
  const s=closeArena(2);s.enemies[0].face=-1;
  const light=advanceTime(brawlAction(s,'light'),180);assert.equal(light.state.enemies[0].hp,42);assert.equal(light.events.filter(e=>e.type==='block').length,1);assert.equal(light.state.combo,0);
  const heavy=advanceTime(brawlAction(s,'heavy'),260);assert.equal(heavy.state.enemies[0].hp,22);assert.ok(heavy.state.enemies[0].guard>0);assert.ok(heavy.state.enemies[0].stun>0);
  const back=closeArena(2);back.player.x=380;back.player.face=-1;back.enemies[0].x=345;back.enemies[0].action={time:0,tx:300,ty:250,face:-1,hit:false};
  const rear=advanceTime(brawlAction(back,'light'),180);assert.equal(rear.events.filter(e=>e.type==='hit').length,1);assert.equal(rear.state.enemies[0].hp,34);
});
test('knockback, hitstun and the bounded impact freeze interrupt enemy actions',()=>{
  let s=closeArena();s.enemies[0].action={time:0,tx:300,ty:250,face:-1,hit:false};s=brawlAction(s,'heavy');s=advanceTime(s,200).state;
  assert.ok(s.enemies[0].stun>0);assert.equal(s.enemies[0].action,null);assert.ok(s.enemies[0].knock>0);assert.ok(s.hitstop>0);
  const before=structuredClone(s),frozen=stepBrawl(s,{left:true},10).state;assert.equal(frozen.player.x,before.player.x);assert.equal(frozen.enemies[0].x,before.enemies[0].x);assert.ok(frozen.hitstop<s.hitstop);validateBrawl(frozen);
});
test('jump has one launch, reaches a bounded height, lands and cannot accumulate held-key air jumps',()=>{
  const start=startBrawl(createBrawl()),jump=brawlAction(start,'jump');assert.ok(jump.player.vz>0);assert.equal(brawlAction(jump,'jump'),jump);
  let s=jump,height=0;for(let i=0;i<20;i++){const out=stepBrawl(s,{},50);s=out.state;height=Math.max(height,s.player.z);validateBrawl(s);}
  assert.ok(height>45&&height<60);assert.equal(s.player.z,0);assert.equal(s.player.vz,0);assert.notEqual(brawlAction(s,'jump'),s);
});
test('dash uses normalized held direction, respects cooldown and does not interrupt a live punch',()=>{
  const a=startBrawl(createBrawl()),dash=brawlAction(a,'dash',{right:true,up:true});assert.ok(Math.abs(Math.hypot(dash.player.dashX,dash.player.dashY)-1)<1e-7);
  assert.equal(brawlAction(dash,'dash'),dash);assert.equal(brawlAction(dash,'light'),dash);
  let s=advanceTime(dash,300).state;assert.equal(s.player.dashTime,0);assert.ok(s.player.dashCooldown>0);assert.equal(brawlAction(s,'dash'),s);
  s=advanceTime(s,650).state;assert.notEqual(brawlAction(s,'dash'),s);const punch=brawlAction(a,'light');assert.equal(brawlAction(punch,'dash'),punch);
});
test('telegraphed melee hits a stationary player once and gives temporary multi-hit protection',()=>{
  let s=closeArena();s.enemies[0].action={time:.44,tx:300,ty:250,face:-1,hit:false};
  const hit=advanceTime(s,80);assert.equal(hit.state.player.hp,90);assert.equal(hit.events.filter(e=>e.type==='hurt').length,1);assert.ok(hit.state.player.invuln>0);assert.equal(hit.state.player.attack,null);
  s=hit.state;s.enemies[1].x=330;s.enemies[1].y=250;s.enemies[1].action={time:.44,tx:300,ty:250,face:-1,hit:false};const second=advanceTime(s,60);assert.equal(second.state.player.hp,90);
});
test('moving out of the lane, airborne height and dash dodge avoid committed attacks',()=>{
  for(const method of ['jump','dash','lane']){let s=closeArena();s.enemies[0].action={time:.2,tx:300,ty:250,face:-1,hit:false};
    if(method==='jump')s=brawlAction(s,'jump');else if(method==='dash'){s.enemies[0].action.time=.44;s=brawlAction(s,'dash',{left:true});}
    const out=advanceTime(s,method==='dash'?90:300,method==='lane'?{up:true}:{});assert.equal(out.state.player.hp,100,method);
  }
});
test('ranged enemy commits its target during windup, launches a finite projectile and does not shoot every frame',()=>{
  const s=closeArena();s.enemies[2].x=550;s.enemies[2].y=250;s.enemies[2].action={time:.64,tx:300,ty:250,face:-1,hit:false};
  const out=advanceTime(s,100);assert.equal(out.events.filter(e=>e.type==='throw').length,1);assert.equal(out.state.projectiles.length,1);assert.equal(out.state.projectiles[0].owner,'enemy');assert.ok(out.state.projectiles[0].vx<0);validateBrawl(out.state);
});
test('boss half-health charges sooner, telegraphs first and only applies one hit during a rush',()=>{
  const s=closeArena(3);s.enemies[0].hp=90;s.enemies[0].x=360;s.enemies[0].face=-1;s.enemies[0].action={time:.6,tx:300,ty:250,face:-1,hit:false};
  const early=advanceTime(s,40);assert.equal(early.state.enemies[0].x,360);assert.equal(early.state.player.hp,100);
  const rush=advanceTime(early.state,220);assert.ok(rush.state.enemies[0].x<360);assert.equal(rush.events.filter(e=>e.type==='hurt').length,1);assert.equal(rush.state.player.hp,82);validateBrawl(rush.state);
});
test('paper boxes need damage before pickup, and thrown carrot pillows consume the held item',()=>{
  let s=startBrawl(createBrawl());s.player.x=175;s.player.y=290;assert.equal(brawlAction(s,'throw'),s);
  s=advanceTime(brawlAction(s,'heavy'),600).state;assert.equal(s.props[0].hp,0);assert.equal(s.score,10);assert.equal(s.props[0].picked,false);
  s=brawlAction(s,'throw');assert.equal(s.player.holding,true);assert.equal(s.props[0].picked,true);
  s=brawlAction(s,'throw');assert.equal(s.player.holding,false);assert.equal(s.projectiles.filter(p=>p.owner==='player').length,1);validateBrawl(s);
  const before=structuredClone(s);assert.equal(brawlAction(s,'throw'),s);assert.deepEqual(s,before);
});
test('swept projectile collision hits the first target or blocking box without tunneling',()=>{
  const s=closeArena();s.projectiles=[{owner:'player',x:310,y:250,vx:430,vy:0,life:1}];s.enemies[0].x=345;s.enemies[1].x=385;s.enemies[1].y=250;
  const out=advanceTime(s,150);assert.equal(out.state.projectiles.length,0);assert.equal(out.state.enemies[0].hp,2);assert.equal(out.state.enemies[1].hp,28);
  const box=startBrawl(createBrawl());box.projectiles=[{owner:'player',x:170,y:290,vx:430,vy:0,life:1}];const blocked=advanceTime(box,300);assert.equal(blocked.state.props[0].hp,8);assert.equal(blocked.state.projectiles.length,0);
  assert.equal(brawlSegmentDistance({x:0,y:0},{x:100,y:0},{x:50,y:10}).distance,10);assert.equal(brawlSegmentDistance({x:0,y:0},{x:0,y:0},{x:3,y:4}).distance,5);
});
test('enemy projectiles respect jump and dash invulnerability and expire instead of accumulating forever',()=>{
  for(const mode of ['ground','jump','dash']){let s=closeArena();s.projectiles=[{owner:'enemy',x:320,y:250,vx:-190,vy:0,life:1}];if(mode==='jump'){s.player.z=40;s.player.vz=0;}if(mode==='dash')s=brawlAction(s,'dash',{left:true});
    const out=stepBrawl(s,{},50);assert.equal(out.state.player.hp,mode==='ground'?92:100);validateBrawl(out.state);
  }
  const s=startBrawl(createBrawl());s.projectiles=[{owner:'enemy',x:790,y:180,vx:190,vy:0,life:1}];assert.equal(advanceTime(s,100).state.projectiles.length,0);
});
test('delta clamping, fixed substeps and pause prevent long-frame or offline catchup',()=>{
  const s=startBrawl(createBrawl());assert.deepEqual(stepBrawl(s,{right:true},99999),stepBrawl(s,{right:true},50));
  for(const ms of [0,-1,NaN,Infinity])assert.equal(stepBrawl(s,{},ms).state,s);
  const p=pauseBrawl(brawlAction(s,'jump'));assert.equal(stepBrawl(p,{},999999999).state,p);
});
test('cleared checkpoints prepare manual starts, bank prior scores and supply at most 25 health',()=>{
  const stage2=playRoute({stopAt:2}).state;assert.equal(stage2.phase,'ready');assert.equal(stage2.history.length,1);assert.ok(stage2.score>=165);validateBrawl(stage2);
  assert.equal(nextBrawlStage(stage2),stage2);assert.equal(stepBrawl(stage2,{right:true},1000).state,stage2);assert.equal(brawlCleared(stage2),false);
  const stage3=playRoute({stopAt:3}).state;assert.equal(stage3.stage,3);assert.equal(stage3.history.length,2);assert.ok(stage3.score>=360);
});
test('health exhaustion offers a free checkpoint retry, preserving prior stages and all-time combo but not farmed current score',()=>{
  let s=startBrawl(playRoute({stopAt:2}).state);s.player.hp=8;s.player.x=300;s.player.y=250;s.enemies[0].x=340;s.enemies[0].y=250;s.enemies[0].action={time:.64,tx:300,ty:250,face:-1,hit:false};
  s=advanceTime(s,100).state;assert.equal(s.phase,'resting');validateBrawl(s);assert.equal(stepBrawl(s,{right:true},50).state,s);
  const retry=retryBrawl(s);assert.equal(retry.phase,'ready');assert.equal(retry.player.hp,100);assert.equal(retry.stage,2);assert.deepEqual(retry.history,s.history);assert.equal(retry.retries,s.retries+1);assert.equal(retry.bestCombo,s.bestCombo);assert.equal(retry.score,165);validateBrawl(retry);
});
for(const jump of [true,false])test(`all three segments including the boss clear through real movement/attack inputs (${jump?'jumping':'checkpoint retries'})`,()=>{
  const result=playRoute({jump,round:`route-${jump}`}),s=result.state;assert.equal(s.stage,3);assert.equal(s.phase,'won');assert.equal(s.score,760);assert.equal(s.history.length,2);assert.ok(result.hits>20);assert.ok(s.bestCombo>1);assert.equal(retryBrawl(s),s);assert.equal(nextBrawlStage(s),s);assert.deepEqual(validateBrawl(s),s);
});
test('random movement/actions preserve bounds, finite health, scoring and importable snapshots across 2500 simulation frames',()=>{
  let rng=12345,state=startBrawl(createBrawl()),frames=0;
  for(let n=0;n<2500;n++){
    rng=(Math.imul(rng,1664525)+1013904223)>>>0;const input={left:Boolean(rng&1),right:Boolean(rng&2),up:Boolean(rng&4),down:Boolean(rng&8)};
    if(state.phase==='resting')state=startBrawl(retryBrawl(state));if(state.phase==='ready')state=startBrawl(state);
    if(n%3===0)state=brawlAction(state,['light','heavy','jump','dash','throw'][rng%5],input);
    state=stepBrawl(state,input,50).state;frames++;validateBrawl(state);
    if(n%61===0){const paused=resumeBrawlSnapshot(JSON.parse(JSON.stringify(brawlSnapshot(state))));validateBrawl(paused);state=startBrawl(paused);}
  }
  assert.equal(frames,2500);
});
test('mid-punch, jump and projectile snapshots resume paused without repeat damage or held-key/buffer input',()=>{
  let s=closeArena();s=brawlAction(s,'light');s=advanceTime(s,150).state;s=brawlAction(s,'heavy');assert.equal(s.player.buffer,'heavy');
  const snapshot=brawlSnapshot(s);assert.equal(snapshot.player.buffer,null);assert.deepEqual(snapshot.player.attack.hits,s.player.attack.hits);
  const restored=resumeBrawlSnapshot(JSON.parse(JSON.stringify(snapshot)));assert.equal(restored.phase,'paused');const after=advanceTime(startBrawl(restored),200);assert.equal(after.events.filter(e=>e.type==='hit').length,0);
  let flight=closeArena();flight=brawlAction(flight,'jump');flight.projectiles=[{owner:'enemy',x:500,y:250,vx:-190,vy:0,life:1}];const round=resumeBrawlSnapshot(JSON.parse(JSON.stringify(flight)));assert.deepEqual(round.player,flight.player);assert.deepEqual(round.projectiles,flight.projectiles);
});
const invalids={
  'unknown stage':s=>s.stage=4,'bad phase':s=>s.phase='won','bad id':s=>s.roundId='<script>','missing history':s=>s.history=null,
  'unknown enemy':s=>s.enemies[0].type='penguin','extra enemy':s=>s.enemies.push(s.enemies[0]),'hp overflow':s=>s.player.hp=101,'nonfinite position':s=>s.player.x=NaN,
  'foreign prop':s=>s.props[0].x++,'unopened pickup':s=>s.props[0].picked=true,'fake score':s=>s.score=760,'invented combo':s=>s.bestCombo=5,'invalid input buffer':s=>s.player.buffer='run',
  'out of arena':s=>s.player.y=400,'airborne on ground':s=>s.player.vz=-1,'zero-vector dash':s=>s.player.dashTime=.1,'projectile overflow':s=>s.projectiles=Array(17).fill({}),
};
for(const[name,mutate]of Object.entries(invalids))test(`brawl rejects ${name} rather than overwriting a valid session`,()=>{const s=createBrawl();mutate(s);assert.throws(()=>validateBrawl(s),/大乱斗/);});
test('rejects impossible attacks, hit sets, dead enemy actions and mismatched projectile velocities',()=>{
  for(const edit of [s=>s.player.attack.hits=['not-in-this-stage'],s=>s.player.attack.hits=['m1','m1'],s=>s.player.attack.time=5,s=>s.player.stun=.2]){const s=brawlAction(startBrawl(createBrawl()),'light');edit(s);assert.throws(()=>validateBrawl(s));}
  const dead=createBrawl();dead.enemies[0].hp=0;dead.enemies[0].action={time:0,tx:100,ty:200,face:-1,hit:false};assert.throws(()=>validateBrawl(dead));
  const bad=createBrawl();bad.projectiles=[{owner:'player',x:100,y:200,vx:10,vy:0,life:1}];assert.throws(()=>validateBrawl(bad));
});
test('checkpoint histories cannot skip a stage, invent crate ids or omit the banked score',()=>{
  const s=playRoute({stopAt:3}).state;
  for(const edit of [s=>s.history.reverse(),s=>s.history[0].boxes=['invented'],s=>s.history.pop(),s=>s.score=0]){const c=structuredClone(s);edit(c);assert.throws(()=>validateBrawl(c));}
});
test('whitelists nested fields instead of importing arbitrary objects or event payloads',()=>{
  const s=brawlAction(startBrawl(createBrawl()),'light');s.injected=true;s.events=[{html:'evil'}];s.player.injected=true;s.player.attack.injected=true;s.enemies[0].injected=true;s.props[0].injected=true;
  const clean=validateBrawl(s);assert.equal(clean.injected,undefined);assert.equal(clean.events,undefined);assert.equal(clean.player.injected,undefined);assert.equal(clean.player.attack.injected,undefined);assert.equal(clean.enemies[0].injected,undefined);assert.equal(clean.props[0].injected,undefined);
});
test('legacy seven-game migration adds only empty brawl stats, game and silent feedback defaults',()=>{
  const s=createSave(1000);s.pet.name='糯米';s.pet.coins=15;s.pet.growth.xp=40;s.settings.theme='system';const before=structuredClone(s);
  delete s.games.brawl;delete s.stats.brawlWins;delete s.stats.brawlBest;delete s.stats.brawlBestCombo;delete s.settings.brawlFeedback;assert.deepEqual(validateSave(s),before);assert.equal(before.version,1);assert.equal(STORAGE_KEY,'march-rabbit:save:v1');
});
test('feedback has explicit silent/still defaults, round-trips and rejects invalid imported settings',()=>{
  assert.deepEqual(validateBrawlFeedback(undefined),{sound:false,shake:false});for(const sound of [true,false])for(const shake of [true,false])assert.deepEqual(validateBrawlFeedback({sound,shake}),{sound,shake});
  for(const invalid of [null,true,{}, {sound:'true',shake:false},{sound:false,shake:0}])assert.throws(()=>validateBrawlFeedback(invalid));
  const s=createSave(1000);s.settings.brawlFeedback={sound:true,shake:true};assert.deepEqual(parseBackup(JSON.stringify(s)),s);
});
test('one full-route victory rewards 6 coins and 8 affection; repeated save or replay cannot farm rewards',()=>{
  const s=createSave(1000),won=playRoute().state;assert.equal(reward(s,won),true);assert.equal(s.stats.brawlWins,1);assert.equal(s.stats.brawlBest,760);assert.equal(s.stats.brawlBestCombo,won.bestCombo);assert.equal(s.pet.coins,26);assert.equal(s.pet.growth.xp,8);
  const before=structuredClone(s);assert.equal(reward(s,won),false);assert.deepEqual(s,before);
  const again=playRoute({round:'second-run'}).state;reward(s,again);assert.equal(s.stats.brawlWins,2);assert.equal(s.pet.coins,26);assert.equal(s.pet.growth.xp,8);
});
test('invalid reward metadata never mutates coins, journal or records',()=>{
  for(const meta of [{score:0,bestCombo:1,puzzleKey:'brawl:forest'},{score:760,bestCombo:0,puzzleKey:'brawl:forest'},{score:760,bestCombo:1,puzzleKey:'brawl:other'}]){const s=createSave(1000),before=structuredClone(s);assert.throws(()=>rewardCompletion(s,{game:'brawl',roundId:'invalid',...meta}));assert.deepEqual(s,before);}
});
test('store persists live combat, imports atomically and captures only one dated brawl milestone',t=>{
  const disk=storage(),store=createStore(disk,1000);t.after(()=>store.dispose());const before=store.get(),live=brawlAction(startBrawl(createBrawl('combat-save')),'jump');
  store.update(s=>s.games.brawl=live);store.flush();assert.deepEqual(parseBackup(disk.value).games.brawl,live);
  const won=playRoute().state;store.update(s=>{s.games.brawl=won;reward(s,won);},'complete');const date=store.get().journal.entries.find(e=>e.id==='win:brawl').at;assert.ok(date>=1000);
  store.update(s=>reward(s,won),'complete');assert.equal(store.get().journal.entries.filter(e=>e.id==='win:brawl').length,1);assert.equal(store.get().journal.entries.find(e=>e.id==='win:brawl').at,date);assert.equal(JOURNAL_LIMIT,37);assert.ok(JOURNAL_DEFINITIONS['win:brawl']);
  for(const game of GAME_IDS.filter(id=>id!=='brawl'))assert.deepEqual(store.get().games[game],before.games[game]);assert.equal(store.get().pet.name,before.pet.name);
  const current=store.get(),bad=structuredClone(current);bad.games.brawl.score=0;assert.throws(()=>store.replace(bad));assert.deepEqual(store.get(),current);
  disk.setItem=()=>{throw Error('quota');};assert.throws(()=>store.replace(createSave(1000)),/导入未生效/);assert.deepEqual(store.get(),current);assert.deepEqual(parseBackup(store.exportText()),current);
});
test('brawl lobby models ready, paused, resting and won progress without starting or altering the combat',()=>{
  const s=createSave(1000);s.games.brawl=createBrawl();assert.equal(gameCard(s,'brawl').continuing,false);
  s.games.brawl=pauseBrawl(startBrawl(s.games.brawl));s.settings.activeGame='brawl';assert.equal(continueGame(s).game,'brawl');assert.equal(gameCard(s,'brawl').continuing,true);
  s.games.brawl.phase='resting';assert.match(gameCard(s,'brawl').progress,/免费重试/);s.games.brawl=playRoute().state;s.stats.brawlBest=760;s.stats.brawlBestCombo=6;
  const before=structuredClone(s);assert.equal(gameCard(s,'brawl').continuing,false);assert.match(gameCard(s,'brawl').record,/760.*6/);assert.deepEqual(s,before);
});
test('markup and UI expose original art, accessible controls, optional sound/shake and safe shared-module cache pins',()=>{
  const html=read('index.html'),ui=read('assets/arcade/brawl-ui.js'),css=read('assets/arcade/brawl.css');
  for(const id of ['brawl-game','brawl-board','brawl-health','brawl-health-value','brawl-score','brawl-best','brawl-combo','brawl-left','brawl-stage-name','brawl-stage-note','brawl-holding','brawl-overlay','brawl-overlay-title','brawl-overlay-note','brawl-overlay-play','brawl-play','brawl-retry','brawl-reset','brawl-next','brawl-sound','brawl-shake','brawl-status','brawl-instructions','lobby-open-brawl','choose-brawl','record-brawl','record-brawl-best','record-brawl-combo'])assert.ok(html.includes(`id="${id}"`),id);
  for(const a of ['light','heavy','dash','jump','throw'])assert.match(html,new RegExp(`data-brawl-action="${a}"`));for(const dir of ['up','down','left','right'])assert.match(html,new RegExp(`data-brawl-move="${dir}"`));
  assert.match(html,/id="brawl-board"[^>]*tabindex="0"[^>]*aria-describedby=/);assert.match(html,/id="brawl-status"[^>]*role="status"/);assert.match(css,/min-height:44px/);assert.match(css,/html\[data-theme="night"\] \.cabinet\.brawl-cabinet/);
  assert.match(ui,/pointercancel.*lostpointercapture/);assert.match(ui,/prefers-reduced-motion/);assert.match(ui,/visibilitychange/);assert.match(ui,/arcade:before-export/);assert.match(ui,/event\.altKey\|\|event\.ctrlKey\|\|event\.metaKey/);
  assert.doesNotMatch(ui,/fetch\(|localStorage|setInterval/);assert.doesNotMatch(read('assets/arcade/game-covers/brawl.svg'),/https?:\/\/(?!www\.w3\.org)/);
  const map=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]);for(const name of ['store','save-data','arcade-catalog','journal'])assert.equal(map.imports[`/assets/arcade/${name}.js`],`/assets/arcade/${name}.js?minesweeper-v1`);assert.equal(map.imports['/assets/arcade/games.js'],'/assets/arcade/games.js?shelf-v1');
});
