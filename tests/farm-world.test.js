import test from 'node:test';
import assert from 'node:assert/strict';
import {HOUR,DAY,CROPS,TREES,ANIMALS,createWorld,createDemoWorld,validateWorld,
  validateCommand,applyFarmAction,cropView,treeView,animalView,worldView,weatherAt,rainDuring,farmName,durationText} from '../assets/farm/world.js';
const start = Date.UTC(2026,11,10,0);
let seq = 0;
const cmd = (type,slot=0,kind) => ({id:`farm-test-${String(++seq).padStart(16,'0')}`,type,slot,...(kind?{kind}:{}),by:'小兔'});
const act = (s,type,slot,kind,now=start) => applyFarmAction(s,cmd(type,slot,kind),now).state;

test('initial world is bounded, fresh, separate and canonical',()=>{
  const a=createWorld(start),b=createWorld(start);assert.deepEqual(a,b);assert.notEqual(a.plots,b.plots);
  assert.equal(a.coins,120);assert.equal(a.revision,0);assert.equal(a.plots.length,12);assert.equal(a.trees.length,4);assert.equal(a.animals.length,4);
  assert.deepEqual(validateWorld(a),a);assert.throws(()=>createWorld(-1));assert.throws(()=>createWorld(NaN));
});
for(const [kind,c] of Object.entries(CROPS)) test(`${kind}: real-hour boundary and immutable harvest, not tick-dependent`,()=>{
  const original=createWorld(start),s=act(original,'plant',0,kind);assert.equal(original.plots[0],null);assert.equal(s.coins,120-c.cost);
  assert.equal(cropView(s.plots[0],start+(c.hours*HOUR)-1).ready,false);
  assert.throws(()=>act(s,'harvest',0,null,start+c.hours*HOUR-1));
  const at=start+c.hours*HOUR,view=cropView(s.plots[0],at,s.weatherSeed),done=act(s,'harvest',0,null,at);
  assert.equal(done.plots[0],null);assert.equal(done.harvests,1);assert.equal(done.coins,s.coins+(c.yield+(view.watered?1:0))*c.value);
  assert.equal(s.plots[0].kind,kind);assert.equal(done.updatedAt,at);
});
for(const [kind,t] of Object.entries(TREES)) test(`${kind}: tree persists and regrows from actual pick time`,()=>{
  let s=act(createWorld(start),'tree',0,kind);assert.equal(treeView(s.trees[0],start+t.hours*HOUR-1).ready,false);
  s=act(s,'fruit',0,null,start+t.hours*HOUR);assert.ok(s.trees[0]);assert.equal(treeView(s.trees[0],s.updatedAt).ready,false);
  assert.throws(()=>act(s,'fruit',0,null,s.updatedAt+t.regrow*HOUR-1));
  const next=act(s,'fruit',0,null,s.updatedAt+t.regrow*HOUR);assert.equal(next.harvests,2);assert.equal(next.trees[0].startedAt,start);
});
for(const [kind,a] of Object.entries(ANIMALS)) test(`${kind}: adulthood + gift interval, only one offline gift and no death`,()=>{
  let s=act(createWorld(start),'adopt',0,kind),entry=s.animals[0];
  assert.equal(animalView(entry,start+a.hours*HOUR).grown,true);assert.equal(animalView(entry,start+a.hours*HOUR).ready,false);
  assert.equal(animalView(entry,start+(a.hours+a.interval)*HOUR-1).ready,false);
  const late=start+365*DAY,next=act(s,'collect',0,null,late);assert.equal(next.coins,s.coins+a.value);assert.equal(next.harvests,1);
  assert.equal(animalView(next.animals[0],late+a.interval*HOUR-1).ready,false);assert.ok(next.animals[0]);
});
test('watering and free feeding have one-hour cooldown; watering never changes readyAt',()=>{
  let s=act(createWorld(start),'plant',0,'carrot');const ready=cropView(s.plots[0],start).readyAt;
  s=act(s,'water',0,null,start);assert.equal(cropView(s.plots[0],start).readyAt,ready);assert.equal(cropView(s.plots[0],start).watered,true);
  assert.throws(()=>act(s,'water',0,null,start+HOUR-1));s=act(s,'water',0,null,start+HOUR);
  assert.throws(()=>act(s,'water',0,null,start+2*HOUR));
  s=act(s,'adopt',0,'rabbit',start+HOUR);const coins=s.coins;s=act(s,'feed',0,null,start+HOUR);assert.equal(s.coins,coins);
  assert.throws(()=>act(s,'feed',0,null,start+2*HOUR-1));assert.doesNotThrow(()=>act(s,'feed',0,null,start+2*HOUR));
});
test('manual water adds one crop, fresh care adds two coins without speedups',()=>{
  let s=act(createWorld(start),'plant',0,'carrot');s=act(s,'water',0,null,start);
  assert.equal(act(s,'harvest',0,null,start+2*HOUR).coins,s.coins+(CROPS.carrot.yield+1)*CROPS.carrot.value);
  s=act(createWorld(start),'adopt',0,'rabbit');const at=start+32*HOUR;s=act(s,'feed',0,null,at);
  assert.equal(act(s,'collect',0,null,at).coins,s.coins+ANIMALS.rabbit.value+2);
});
test('shared deterministic weather uses UTC+8 day/night and six-hour bands',()=>{
  assert.deepEqual(weatherAt(start),weatherAt(start));assert.equal(weatherAt(start).night,false);
  assert.equal(weatherAt(Date.UTC(2026,11,10,11)).night,true);assert.equal(weatherAt(Date.UTC(2026,11,9,23)).night,false);
  assert.equal(weatherAt(Date.UTC(2026,11,9,22,59)).night,true);
  const band=Math.floor(start/(6*HOUR))*6*HOUR;assert.deepEqual(weatherAt(band),weatherAt(band+6*HOUR-1));
  const kinds=new Set(Array.from({length:100},(_,i)=>weatherAt(start+i*6*HOUR).kind));assert.deepEqual(kinds,new Set(['sunny','cloudy','rain','snow']));
  assert.ok(!Array.from({length:100},(_,i)=>weatherAt(Date.UTC(2026,6,1)+i*6*HOUR).kind).includes('snow'));
});
test('rain during growth waters crops even if visitors return after rain ends; late rain does not',()=>{
  let band=start;while(weatherAt(band).kind!=='rain')band+=6*HOUR;
  const s=act(createWorld(band),'plant',0,'carrot',band);assert.equal(cropView(s.plots[0],band+30*DAY).watered,true);
  assert.equal(rainDuring(band,band+HOUR,271828),true);assert.throws(()=>rainDuring(band,band+100*DAY,271828));
  let dry=start;while(weatherAt(dry).kind==='rain')dry+=6*HOUR;
  const p=act(createWorld(dry),'plant',0,'carrot',dry);assert.equal(cropView(p.plots[0],dry+30*DAY).watered,false);
});
test('failures are atomic, duplicate request ids replay and conflicting reuse fails',()=>{
  const s=createWorld(start),a=cmd('plant',0,'carrot'),first=applyFarmAction(s,a,start),before=structuredClone(first.state);
  const replay=applyFarmAction(first.state,a,start+HOUR);assert.equal(replay.replay,true);assert.deepEqual(replay.state,before);
  assert.throws(()=>applyFarmAction(first.state,{...a,slot:1},start+HOUR));
  assert.throws(()=>act(first.state,'plant',0,'pumpkin',start));assert.throws(()=>act(first.state,'harvest',0,null,start));assert.deepEqual(first.state,before);
  assert.throws(()=>applyFarmAction(first.state,cmd('water'),start-1));
});
test('shared funds bound all purchases, receipts and journal stay bounded across long play',()=>{
  let s=createWorld(start);s.coins=0;const before=structuredClone(s);assert.throws(()=>act(s,'adopt',0,'rabbit'));assert.deepEqual(s,before);
  s=act(createWorld(start),'adopt',0,'rabbit');for(let i=0;i<300;i++)s=act(s,'feed',0,null,start+i*HOUR);
  assert.equal(s.journal.length,40);assert.equal(s.receipts.length,256);assert.equal(s.revision,301);assert.deepEqual(validateWorld(s),s);
  s.coins=1000000;s=act(s,'collect',0,null,s.updatedAt);assert.equal(s.coins,1000000);
});
test('public views are read-only and do not leak idempotency receipts or derived fields into saves',()=>{
  const s=act(createDemoWorld(start),'plant',1,'pumpkin');const before=structuredClone(s),v=worldView(s,start);
  assert.deepEqual(v.receipts,[]);assert.equal(v.plots[0].ready,true);assert.deepEqual(s,before);
  const canonical=validateWorld(v);assert.equal(canonical.plots[0].ready,undefined);assert.equal(canonical.weather,undefined);
});
test('demo sample is explicit; fresh plants still require real hours',()=>{
  const s=createDemoWorld(start);assert.ok(cropView(s.plots[0],start).ready);assert.ok(treeView(s.trees[0],start).ready);assert.ok(animalView(s.animals[0],start).ready);
  const next=act(s,'plant',1,'carrot');assert.equal(cropView(next.plots[1],start+60*1000).ready,false);
});
for(const mutation of [s=>s.schema=2,s=>s.coins=-1,s=>s.plots.pop(),s=>s.updatedAt=start-1,s=>s.receipts=[{id:'x'}],s=>s.journal=[{at:start,by:'兔',text:'<script>'}],s=>s.plots[0]={id:'abcdefghijklmnop',kind:'constructor',by:'兔',startedAt:start,wateredAt:null}])
  test('malformed save is rejected: '+mutation.toString(),()=>{const s=createWorld(start);mutation(s);assert.throws(()=>validateWorld(s));});
for(const patch of [{type:'uproot'},{type:'save',state:{}},{now:start},{coins:100},{slot:12},{slot:-1},{slot:'0'},{id:'x'},{kind:'constructor'},{kind:'__proto__'},{by:'<兔>'}])
  test('untrusted command rejected: '+JSON.stringify(patch),()=>assert.throws(()=>validateCommand({...cmd('plant',0,'carrot'),...patch})));
test('nickname is plain short text and durations round up to real minutes',()=>{
  assert.equal(farmName(' 小兔 '),'小兔');for(const n of ['', '<b>', 'a\u0000', 'a'.repeat(13)])assert.throws(()=>farmName(n));
  assert.equal(durationText(1),'1 分钟');assert.equal(durationText(HOUR),'1 小时 0 分钟');assert.equal(durationText(-1),'可以收获');
});
