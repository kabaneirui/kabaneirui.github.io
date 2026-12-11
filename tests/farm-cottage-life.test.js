import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cottageLifePlan,createCottageLife} from '../assets/farm/cottage-life.js';
import {createCottageLayout,validateCottageLayout,cottageFurniture,roomPointWalkable} from '../assets/farm/cottage-layout.js';
const advance=(life,seconds,env={})=>{const events=[];for(let i=0;i<Math.ceil(seconds*20);i++){const event=life.tick(.05,env);if(event)events.push(event);}return events;};
for(const [index,id]of ['desk','rug','window','bookshelf','walk','fireplace'].entries())test(`daytime life selects ${id} from the current layout`,()=>{
 const layout=createCottageLayout();layout.positions[1]={x:432,y:240};validateCottageLayout(layout);const before=structuredClone(layout),plan=cottageLifePlan(index,{layout,weather:'unknown'});
 assert.equal(plan.kind,id==='walk'?'walk':'furniture');assert.equal(plan.furniture?.id,id==='walk'?undefined:id);if(id==='desk')assert.equal(plan.furniture.y,240);
 if(plan.kind==='walk')assert.ok(roomPointWalkable(plan.goal.x,plan.goal.y,cottageFurniture(layout)));else assert.equal(plan.furniture.automatic,true);assert.deepEqual(layout,before);
});
test('only supplied night, rain and snow select bedtime or weather-related activities',()=>{
 assert.equal(cottageLifePlan(0,{night:true,weather:'rain'}).furniture.id,'bed');assert.equal(cottageLifePlan(0,{weather:'rain'}).furniture.id,'window');assert.match(cottageLifePlan(0,{weather:'rain'}).mood,/雨点/);assert.equal(cottageLifePlan(0,{weather:'snow'}).furniture.id,'fireplace');assert.equal(cottageLifePlan(0).furniture.id,'desk');assert.equal(cottageLifePlan(NaN).furniture.id,'desk');
});
test('first activity waits for visible idle time and emits one request, not a request per frame',()=>{
 const life=createCottageLife();assert.equal(advance(life,7).length,0);const events=advance(life,2);assert.equal(events.length,1);assert.equal(events[0].type,'start');assert.equal(events[0].plan.furniture.id,'desk');assert.equal(advance(life,100).length,0);assert.equal(life.get().active,null);assert.ok(life.get().pending);
});
test('disabled and blocked clocks freeze, invalid and huge deltas never run offline catch-up',()=>{
 const life=createCottageLife();advance(life,100,{enabled:false});advance(life,100,{blocked:true});assert.equal(life.get().elapsed,0);for(const dt of [NaN,Infinity,-1])assert.equal(life.tick(dt),null);assert.equal(life.get().elapsed,0);life.tick(3600);assert.equal(life.get().elapsed,.05);assert.equal(life.get().pending,null);
});
test('a reached activity rests, then idles before another route; bubble lasts five seconds and is low frequency',()=>{
 const life=createCottageLife();advance(life,9);assert.equal(life.arrive(true).furniture.id,'desk');assert.ok(life.get().mood);advance(life,6);assert.equal(life.get().mood,null);const finished=advance(life,9);assert.equal(finished.length,1);assert.equal(finished[0].type,'finish');assert.equal(advance(life,19).length,0);assert.equal(advance(life,2)[0].plan.furniture.id,'rug');life.arrive(true);assert.equal(life.get().mood,null);
});
test('night sleep persists without repeated messages and can end when daylight resumes',()=>{
 const life=createCottageLife(),env={night:true,weather:'unknown'};advance(life,9,env);life.arrive(true);assert.equal(life.get().active.furniture.id,'bed');assert.equal(advance(life,200,env).length,0);assert.equal(life.get().mood,null);assert.equal(life.tick(.05,{night:false}).type,'finish');
});
test('manual interruption clears automatic paths and mood, waits thirty active idle seconds and preserves cooldown',()=>{
 const life=createCottageLife();advance(life,9);life.arrive(true);life.interrupt();assert.equal(life.get().active,null);assert.equal(life.get().pending,null);assert.equal(life.get().mood,null);assert.equal(advance(life,29).length,0);assert.equal(advance(life,2).length,1);life.arrive(true);assert.equal(life.get().mood,null);
});
test('unreachable approaches retry slowly; reset is local and defensive copies cannot modify a routine',()=>{
 const life=createCottageLife();advance(life,9);const state=life.get();state.pending.furniture.x=0;assert.notEqual(life.get().pending.furniture.x,0);assert.equal(life.arrive(false),null);assert.equal(advance(life,23).length,0);assert.equal(advance(life,2).length,1);life.reset();assert.equal(life.get().elapsed,0);assert.equal(life.get().pending,null);assert.equal(life.get().nextAt,8);assert.equal(life.arrive(true),null);
});
test('home life module has no network, clock, timer, browser storage, save mutation or global input',()=>{
 const source=readFileSync(new URL('../assets/farm/cottage-life.js',import.meta.url),'utf8');assert.doesNotMatch(source,/fetch\(|Date\.|setTimeout|setInterval|localStorage|indexedDB|applyFarmAction|document\.|window\.|GITHUB_TOKEN/);
});
