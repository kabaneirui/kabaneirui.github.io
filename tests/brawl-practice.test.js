import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BRAWL_TYPES, createBrawl, startBrawl, pauseBrawl, brawlAction, stepBrawl, stepBrawlPractice, retryBrawl, nextBrawlStage, validateBrawl, brawlSnapshot, resumeBrawlSnapshot } from '../assets/arcade/brawl.js';
import { createBrawlPractice, supplyPracticePillow, createBrawlSession, updateBrawlSession, enterBrawlPractice, leaveBrawlPractice, brawlSessionSnapshot, brawlComboHint } from '../assets/arcade/brawl-practice.js';
import { createSave, validateSave, parseBackup } from '../assets/arcade/save-data.js';
import { createStore, STORAGE_KEY } from '../assets/arcade/store.js';
const read=path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
function advance(state,ms,input={}){const events=[];for(let t=0;t<ms;t+=50){const out=stepBrawlPractice(state,input,Math.min(50,ms-t));state=out.state;events.push(...out.events);}return {state,events};}
const playing=()=>startBrawl(createBrawlPractice());
function quiet(){const s=startBrawl(createBrawl());s.enemies.forEach(e=>{e.x=770;e.y=320;e.cooldown=3;});return s;}
function coreAdvance(state,ms){for(let t=0;t<ms;t+=50)state=stepBrawl(state,{},Math.min(50,ms-t)).state;return state;}

// Practice uses the very same player/action/throw simulation, but an independent session.
test('practice starts parked with one inexhaustible pillow target within first-punch reach',()=>{
  const s=createBrawlPractice();assert.equal(s.mode,'practice');assert.equal(s.phase,'ready');assert.equal(s.player.hp,100);assert.equal(s.enemies.length,1);assert.equal(s.enemies[0].id,'pillow-dummy');assert.equal(s.props.length,2);
  assert.equal(stepBrawlPractice(s,{right:true},50).state,s);assert.equal(brawlAction(s,'light'),s);assert.equal(s.score,0);
});
test('practice and adventure simulation entry points cannot accidentally run the other mode',()=>{
  const p=playing(),a=startBrawl(createBrawl());assert.equal(stepBrawl(p,{right:true},50).state,p);assert.equal(stepBrawlPractice(a,{right:true},50).state,a);
  assert.equal(retryBrawl(p),p);assert.equal(nextBrawlStage(p),p);
});
test('a practice punch hits once, keeps the dummy anchored and never produces defeat or score',()=>{
  const s=playing(),before=structuredClone(s),out=advance(brawlAction(s,'light'),450);
  assert.deepEqual(s,before);assert.equal(out.events.filter(e=>e.type==='hit').length,1);assert.equal(out.state.hits,1);assert.equal(out.state.enemies[0].hp,BRAWL_TYPES.boss.hp);assert.equal(out.state.enemies[0].x,280);assert.equal(out.state.enemies[0].knock,0);assert.equal(out.state.score,0);assert.equal(out.state.phase,'playing');assert.ok(!out.events.some(e=>['win','defeat','checkpoint','hurt'].includes(e.type)));
});
test('practice does not attack or chase a rabbit standing beside the dummy for a minute',()=>{
  const s=advance(playing(),60000).state;assert.equal(s.player.hp,100);assert.equal(s.enemies[0].x,280);assert.equal(s.enemies[0].y,265);assert.equal(s.enemies[0].action,null);assert.equal(s.projectiles.length,0);assert.equal(s.phase,'playing');
});
test('actual practice light-light-heavy input produces three hits and the real finisher',()=>{
  let s=brawlAction(playing(),'light');s=advance(s,150).state;s=brawlAction(s,'light');
  for(let i=0;i<12&&s.player.attack.chain===1;i++)s=advance(s,50).state;
  assert.equal(s.player.attack.chain,2);while(s.player.attack.time<.1)s=advance(s,25).state;
  s=brawlAction(s,'heavy');assert.equal(brawlComboHint(s).kind,'queued');
  while(s.player.attack.kind==='light')s=advance(s,25).state;
  assert.equal(s.player.attack.chain,3);assert.equal(brawlComboHint(s).kind,'finisher');
  s=advance(s,250).state;assert.equal(s.hits,3);assert.match(brawlComboHint(s).message,/命中/);assert.equal(s.score,0);
});
test('jump, normalized movement and bounded dash work in practice without new physics',()=>{
  const s=playing(),h=advance(s,50,{left:true}).state,d=advance(s,50,{left:true,up:true}).state;
  assert.ok(Math.abs(Math.hypot(d.player.x-s.player.x,d.player.y-s.player.y)-(s.player.x-h.player.x))<1e-7);
  let jump=brawlAction(s,'jump');jump=advance(jump,200).state;assert.ok(jump.player.z>40);jump=advance(jump,650).state;assert.equal(jump.player.z,0);
  const dash=advance(brawlAction(s,'dash',{left:true}),200).state;assert.ok(dash.player.x<s.player.x-50);assert.ok(dash.player.dashCooldown>0);
});
test('practice pillow supply requires an active practice session and never duplicates a held pillow',()=>{
  const ready=createBrawlPractice(),formal=startBrawl(createBrawl());assert.equal(supplyPracticePillow(ready),ready);assert.equal(supplyPracticePillow(formal),formal);
  const s=playing(),out=supplyPracticePillow(s);assert.equal(s.player.holding,false);assert.equal(out.player.holding,true);assert.equal(supplyPracticePillow(out),out);assert.equal(out.score,0);
});
test('supplied pillow uses continuous throw collision and may be replenished after throwing',()=>{
  let s=brawlAction(supplyPracticePillow(playing()),'throw');assert.equal(s.projectiles.length,1);assert.equal(s.player.holding,false);
  const out=advance(s,150);assert.equal(out.events.filter(e=>e.type==='hit').length,1);assert.equal(out.state.enemies[0].hp,180);assert.equal(out.state.projectiles.length,0);assert.equal(out.state.score,0);assert.ok(supplyPracticePillow(out.state).player.holding);
});
test('practice boxes use real durability, pickup and throw rules but never add score',()=>{
  let s=playing();s.player.x=392;s.player.y=295;s=brawlAction(s,'heavy');s=advance(s,650).state;
  assert.equal(s.props[1].hp,0);assert.equal(s.score,0);s=brawlAction(s,'throw');assert.equal(s.player.holding,true);assert.equal(s.props[1].picked,true);
  s=brawlAction(s,'throw');assert.equal(s.player.holding,false);assert.equal(s.projectiles.length,1);assert.equal(s.score,0);
});
test('practice pauses with a flying pillow and does not move or accept actions until resumed',()=>{
  const s=pauseBrawl(brawlAction(supplyPracticePillow(playing()),'throw')),before=structuredClone(s);
  assert.equal(advance(s,5000,{right:true}).state,s);assert.equal(brawlAction(s,'heavy'),s);assert.deepEqual(s,before);assert.equal(startBrawl(s).projectiles.length,1);
});
test('random practice inputs stay bounded with no wins, damage, rewards or score',()=>{
  let s=playing(),seed=127,hitCount=0;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<2500;i++){
    const input={left:rnd()<.2,right:rnd()<.2,up:rnd()<.2,down:rnd()<.2};if(i%7===0)s=supplyPracticePillow(s);if(i%3===0)s=brawlAction(s,['light','heavy','jump','dash','throw'][Math.floor(rnd()*5)],input);
    const out=stepBrawlPractice(s,input,50);s=out.state;hitCount+=out.events.filter(e=>e.type==='hit').length;
    assert.equal(s.score,0);assert.equal(s.player.hp,100);assert.equal(s.phase,'playing');assert.equal(s.stage,1);assert.ok(s.player.x>=26&&s.player.x<=774&&s.player.y>=174&&s.player.y<=320);assert.ok(s.player.z>=0&&s.player.z<=60);assert.ok(s.projectiles.length<=16);assert.equal(s.enemies[0].hp,180);assert.equal(s.enemies[0].x,280);assert.ok(!out.events.some(e=>['win','checkpoint','hurt'].includes(e.type)));
  }
  assert.ok(hitCount>0);
});
test('practice snapshots cannot be imported into the adventure or full backup',()=>{
  const p=playing();assert.throws(()=>validateBrawl(p),/练习场/);assert.throws(()=>brawlSnapshot(p),/练习场/);assert.throws(()=>resumeBrawlSnapshot(p),/练习场/);
  const save=createSave(1000);save.games.brawl=p;assert.throws(()=>validateSave(save),/练习场/);assert.throws(()=>parseBackup(JSON.stringify(save)),/练习场/);
});
test('entering practice banks the exact paused adventure and clears only pending inputs',()=>{
  let a=quiet();a.player.x=400;a=coreAdvance(brawlAction(a,'light'),150);a=brawlAction(a,'heavy');assert.equal(a.player.buffer,'heavy');
  const before=structuredClone(a),session=createBrawlSession(a,true),p=enterBrawlPractice(session);
  assert.deepEqual(a,before);assert.equal(p.adventure.phase,'paused');assert.equal(p.adventure.player.buffer,null);assert.deepEqual(p.adventure,pauseBrawl(a));assert.equal(p.state.mode,'practice');assert.equal(p.state.phase,'ready');assert.equal(enterBrawlPractice(p),p);
});
test('thousands of practice frames leave formal progress, coins, records and journal unchanged',()=>{
  const save=createSave(1000);save.games.brawl=pauseBrawl(coreAdvance(brawlAction(quiet(),'heavy'),250));const before=structuredClone(save);
  let session=enterBrawlPractice(createBrawlSession(save.games.brawl,true));session=updateBrawlSession(session,startBrawl(session.state),true);
  for(let i=0;i<1000;i++){let s=session.state;if(i%15===0)s=brawlAction(s,'heavy');session=updateBrawlSession(session,stepBrawlPractice(s,{},50).state,true);}
  const exported={...save,games:{...save.games,brawl:brawlSessionSnapshot(session)}};assert.deepEqual(parseBackup(JSON.stringify(exported)),before);assert.deepEqual(save,before);assert.equal(session.touched,true);
});
test('first-time practice never turns an untouched adventure into a saved game',()=>{
  let session=enterBrawlPractice(createBrawlSession(createBrawl(),false));session=updateBrawlSession(session,startBrawl(session.state),true);session=updateBrawlSession(session,advance(brawlAction(session.state,'heavy'),650).state,true);
  assert.equal(session.touched,false);assert.equal(brawlSessionSnapshot(session),null);const back=leaveBrawlPractice(session);assert.equal(back.state.phase,'ready');assert.equal(back.touched,false);assert.equal(brawlSessionSnapshot(back),null);
});
test('leaving practice restores formal ready, paused, resting and won states, never auto-starts',()=>{
  for(const phase of ['ready','paused','resting','won']){const a=createBrawl();a.phase=phase;const session=createBrawlSession(a,true),back=leaveBrawlPractice(enterBrawlPractice(session));assert.deepEqual(back.state,a);assert.equal(back.mode,'adventure');assert.equal(back.adventure,null);assert.equal(leaveBrawlPractice(back),back);}
});
test('cross-mode session updates and practice-rooted adventures are rejected',()=>{
  const a=createBrawlSession(createBrawl());assert.throws(()=>createBrawlSession(createBrawlPractice()));assert.throws(()=>updateBrawlSession(a,createBrawlPractice()));assert.throws(()=>updateBrawlSession(enterBrawlPractice(a),createBrawl()));
});
test('a store export during practice saves only formal progress without any milestone or reward',()=>{
  let text=null;const disk={getItem:()=>text,setItem:(key,value)=>{assert.equal(key,STORAGE_KEY);text=value;}};const store=createStore(disk,1000);
  store.update(s=>{s.games.brawl=pauseBrawl(quiet());});store.flush();const before=store.get();let session=enterBrawlPractice(createBrawlSession(before.games.brawl,true));session=updateBrawlSession(session,advance(brawlAction(startBrawl(session.state),'heavy'),650).state);
  assert.deepEqual(parseBackup(store.exportText()),before);assert.deepEqual(brawlSessionSnapshot(session),before.games.brawl);store.dispose();
});
// Combo hint is a pure view: input buffering is still owned entirely by the simulation.
test('coach starts with the first J and never changes state',()=>{
  const s=quiet(),before=structuredClone(s),hint=brawlComboHint(s);assert.equal(hint.next,0);assert.equal(hint.kind,'idle');assert.deepEqual(hint.steps,['next','pending','pending']);assert.equal(hint.ready,true);assert.deepEqual(s,before);
});
test('coach does not invite an input in the first 100ms windup',()=>{
  let s=brawlAction(quiet(),'light');s=coreAdvance(s,75);const hint=brawlComboHint(s);assert.equal(hint.kind,'windup');assert.equal(hint.ready,false);assert.equal(hint.next,1);assert.equal(hint.steps[1],'waiting');assert.equal(hint.fraction,0);assert.equal(brawlAction(s,'light'),s);
});
test('coach lights the second J precisely when the buffer is accepted',()=>{
  const s=coreAdvance(brawlAction(quiet(),'light'),125),hint=brawlComboHint(s);assert.equal(hint.kind,'window');assert.equal(hint.ready,true);assert.equal(hint.next,1);assert.equal(hint.steps[1],'next');assert.ok(hint.fraction>0&&hint.fraction<=1);assert.equal(brawlAction(s,'light').player.buffer,'light');
});
test('coach distinguishes a queued second punch from one that has already started',()=>{
  let s=brawlAction(coreAdvance(brawlAction(quiet(),'light'),125),'light');const hint=brawlComboHint(s);assert.equal(hint.kind,'queued');assert.equal(hint.completed,1);assert.equal(hint.steps[1],'queued');assert.match(hint.message,/已接好/);
  s=coreAdvance(s,225);assert.equal(s.player.attack.chain,2);assert.equal(brawlComboHint(s).next,2);
});
test('coach lights K after two light punches and shows the heavy input as queued before execution',()=>{
  let s=quiet();for(let i=0;i<2;i++){s=brawlAction(s,'light');s=coreAdvance(s,350);}let hint=brawlComboHint(s);assert.equal(hint.next,2);assert.equal(hint.steps[2],'next');assert.match(hint.message,/重拳 K/);
  s=brawlAction(s,'light');s=coreAdvance(s,125);s=brawlAction(s,'heavy');hint=brawlComboHint(s);assert.equal(hint.kind,'queued');assert.equal(hint.steps[2],'queued');
});
test('finisher indication is not a fabricated hit when the punch misses',()=>{
  let s=quiet();for(let i=0;i<2;i++)s=coreAdvance(brawlAction(s,'light'),350);s=brawlAction(s,'heavy');const hint=brawlComboHint(s);assert.equal(hint.kind,'finisher');assert.equal(hint.completed,3);assert.deepEqual(hint.steps,['done','done','done']);assert.match(hint.message,/出手/);assert.doesNotMatch(hint.message,/命中/);
});
test('coach expires with the real chain window and never fabricates a heavy finisher',()=>{
  let s=coreAdvance(brawlAction(quiet(),'light'),350);const t1=brawlComboHint(s);s=coreAdvance(s,125);const t2=brawlComboHint(s);assert.ok(t2.fraction<t1.fraction);s=coreAdvance(s,1000);assert.equal(brawlComboHint(s).next,0);assert.equal(brawlComboHint(s).kind,'idle');assert.equal(brawlAction(s,'heavy').player.attack.chain,1);
});
test('third light punch may still transition to the real heavy finisher',()=>{
  let s=quiet();for(let i=0;i<3;i++)s=coreAdvance(brawlAction(s,'light'),350);assert.equal(s.player.chain,3);assert.equal(brawlComboHint(s).next,2);assert.equal(brawlAction(s,'heavy').player.attack.chain,3);
});
test('changing the pending input shows the actual buffer, not a false successful combo',()=>{
  let s=brawlAction(coreAdvance(brawlAction(quiet(),'light'),125),'heavy');let hint=brawlComboHint(s);assert.equal(hint.kind,'window');assert.match(hint.message,/普通重拳/);assert.equal(hint.queued,false);
  s=brawlAction(s,'light');assert.equal(brawlComboHint(s).kind,'queued');
});
test('paused, parked, resting and won states never advertise an active timing window',()=>{
  const s=coreAdvance(brawlAction(quiet(),'light'),150);for(const phase of ['paused','ready','resting','won']){const hint=brawlComboHint({...s,phase});assert.equal(hint.ready,false);assert.equal(hint.fraction,0);assert.equal(hint.remaining,0);assert.equal(hint.kind,'paused');assert.ok(!hint.steps.includes('next'));}
});
test('stun and dash suppress the timing coach; ordinary heavy is not a finisher',()=>{
  const s=quiet();for(const p of [{...s.player,stun:.1},{...s.player,dashTime:.1}]){const hint=brawlComboHint({...s,player:p});assert.equal(hint.kind,'blocked');assert.equal(hint.ready,false);}
  const hint=brawlComboHint(brawlAction(s,'heavy'));assert.equal(hint.kind,'recovery');assert.notEqual(hint.completed,3);
});
test('paused practice clears buffered input and the coach resumes without auto-queuing',()=>{
  let s=advance(brawlAction(playing(),'light'),150).state;s=brawlAction(s,'light');s=pauseBrawl(s);assert.equal(s.player.buffer,null);assert.equal(brawlComboHint(s).queued,false);s=startBrawl(s);assert.equal(brawlComboHint(s).queued,false);assert.equal(brawlComboHint(s).kind,'window');
});
test('coach fractions and stages stay finite and bounded during random practice input',()=>{
  let s=playing();for(let i=0;i<300;i++){if(i%5===0)s=brawlAction(s,i%2?'heavy':'light');s=advance(s,50).state;const hint=brawlComboHint(s);assert.ok(hint.fraction>=0&&hint.fraction<=1);assert.ok(Number.isFinite(hint.remaining));assert.equal(hint.steps.length,3);assert.ok(hint.completed>=0&&hint.completed<=3);}
});
test('markup exposes optional accessible practice and coach controls, safe cache pins and no new storage',()=>{
  const html=read('index.html'),ui=read('assets/arcade/brawl-ui.js'),css=read('assets/arcade/brawl.css'),model=read('assets/arcade/brawl-practice.js');
  for(const id of ['brawl-practice','brawl-adventure','brawl-practice-note','brawl-practice-tools','brawl-practice-reset','brawl-supply','brawl-practice-hits','brawl-combo-coach','brawl-coach-toggle','brawl-coach-window','brawl-coach-message','brawl-coach-announcement'])assert.ok(html.includes(`id="${id}"`),id);
  assert.match(html,/id="brawl-coach-toggle"[^>]*aria-controls="brawl-combo-coach"[^>]*aria-expanded=/);assert.match(html,/id="brawl-practice"[^>]*aria-pressed=/);assert.doesNotMatch(html.match(/<div id="brawl-combo-coach"[^>]*>/)[0],/aria-live/);
  assert.match(ui,/if\(practicing\(\)\)return;const saved=brawlSessionSnapshot/);assert.match(ui,/stepBrawlPractice\(state,input,ms\)/);assert.match(ui,/coachVisible=!coachVisible/);assert.match(ui,/event.reason==='restore'/);assert.match(css,/min-height:44px/);assert.match(css,/prefers-reduced-motion:reduce/);
  assert.doesNotMatch(model,/localStorage|rewardCompletion|fetch\(|window\.|document\.|Date\.now/);
  const map=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]);assert.equal(map.imports['/assets/arcade/brawl.js'],'/assets/arcade/brawl.js?practice-v1');assert.match(read('assets/arcade/app.js'),/brawl-ui\.js\?result-v1/);
});

test('the active controls stay next to the canvas before optional coach, tools and long explanations',()=>{
  const html=read('index.html'),ui=read('assets/arcade/brawl-ui.js');const start=html.indexOf('id="brawl-game"'),board=html.indexOf('id="brawl-board"',start),touch=html.indexOf('class="brawl-touch"',start),coach=html.indexOf('class="brawl-coach-heading"',start),note=html.indexOf('id="brawl-stage-note"',start);
  assert.ok(board<touch&&touch<coach&&coach<note);assert.match(ui,/canvas\.scrollIntoView\(\{block:'start'/);
});
