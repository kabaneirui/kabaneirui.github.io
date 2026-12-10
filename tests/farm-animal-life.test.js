import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {animalLifePose,animalLifeLabel,ANIMAL_ACTIVITIES} from '../assets/farm/animal-life.js';
import {animalActivityArtPath,animalFrame,MANOR_ANIMALS} from '../assets/farm/animal-visual.js';
import {createLayout,validateLayout} from '../assets/farm/layout.js';
import {estateFacing,estateProject} from '../assets/farm/estate-map.js';
import {drawEstate,drawEstateAnimal} from '../assets/farm/estate-render.js';
import {mountManorGame} from '../assets/farm/manor-game.js';
import {createDemoWorld,worldView} from '../assets/farm/world.js';
import {createManorWalker} from '../assets/farm/manor-map.js';
const now=Date.UTC(2026,11,10,8);
const inside=(pose,rect)=>pose.x>rect.x+20&&pose.x<rect.x+rect.width-20&&pose.y>rect.y+20&&pose.y<rect.y+rect.height-20;

test('independent activity and sleep originals have matching transparent 256px foot-aligned canvases',()=>{
  for(const kind of MANOR_ANIMALS)for(const action of [ANIMAL_ACTIVITIES[kind],'sleep']){
    const png=readFileSync(new URL('../assets/farm/'+animalActivityArtPath(kind,action),import.meta.url));
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(png.readUInt32BE(16),256);assert.equal(png.readUInt32BE(20),256);assert.equal(png[25],6);
    assert.notDeepEqual(png,readFileSync(new URL(`../assets/farm/art/estate/${kind}-front-v3.png`,import.meta.url)));
    for(const heading of ['front-right','front-left','back-right','back-left'])assert.deepEqual(animalFrame(kind,heading,action),{key:`${kind}-${action}`,flip:heading.endsWith('left')});
  }
  for(const [kind,action]of [['rabbit','graze'],['chicken','groom'],['constructor','sleep'],['rabbit','constructor']])assert.equal(animalActivityArtPath(kind,action),null);
});
test('every species alternates moving, standing and its own activity, with staggered routines and all four directions',()=>{
  const layout=createLayout(),before=structuredClone(layout);
  for(const kind of MANOR_ANIMALS)for(let slot=0;slot<4;slot++){
    const actions=new Set(),headings=new Set();
    for(let i=0;i<1500;i++){
      const pose=animalLifePose(layout,slot,now+i*211,{kind});actions.add(pose.action);if(pose.moving)headings.add(pose.heading);
      assert.ok(inside(pose,layout.pastures[pose.zone]));assert.equal(pose.moving,pose.action==='walk');
      const next=animalLifePose(layout,slot,now+i*211+5,{kind}),prev=animalLifePose(layout,slot,now+i*211-5,{kind});
      if(pose.moving&&next.moving&&prev.moving)assert.equal(estateFacing(next.x-prev.x,next.y-prev.y,pose.heading),pose.heading);
    }
    assert.deepEqual([...actions].sort(),['walk','idle',ANIMAL_ACTIVITIES[kind]].sort());assert.equal(headings.size,4);
  }
  assert.deepEqual(layout,before);
  assert.notDeepEqual(animalLifePose(layout,0,now),animalLifePose(layout,1,now));
});
test('routes remain continuous across leg boundaries and each stationary interval keeps exactly one location',()=>{
  const layout=createLayout();
  for(const kind of MANOR_ANIMALS)for(let slot=0;slot<4;slot++)for(let i=0;i<1500;i++){
    const a=animalLifePose(layout,slot,now+i*173,{kind}),b=animalLifePose(layout,slot,now+i*173+1,{kind});
    assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<.04,'no teleport at cycle boundary');
    if(!a.moving&&!b.moving)assert.equal(Math.hypot(a.x-b.x,a.y-b.y),0);
  }
});
test('small, resized and reassigned pastures bound daytime and sleeping positions after years away',()=>{
  const layout=createLayout();layout.pastures[1]={x:544,y:288,width:144,height:176};layout.animalZones=[1,0,1,0];validateLayout(layout);
  for(const kind of MANOR_ANIMALS)for(let slot=0;slot<4;slot++)for(const time of [0,now,now+1e12,Number.NaN])for(const night of [false,true]){
    const pose=animalLifePose(layout,slot,time,{kind,night});assert.equal(pose.zone,layout.animalZones[slot]);assert.ok(inside(pose,layout.pastures[pose.zone]));assert.ok(Number.isFinite(pose.phase));
  }
});
test('night gives a stable sleeping posture; morning restores the daytime routine without changing shared records',()=>{
  const layout=createLayout(),before=structuredClone(layout);
  for(const kind of MANOR_ANIMALS)for(let slot=0;slot<4;slot++){
    const pose=animalLifePose(layout,slot,now,{kind,night:true});assert.equal(pose.action,'sleep');assert.equal(pose.moving,false);
    assert.deepEqual(pose,animalLifePose(layout,slot,now+8*3600000,{kind,night:true}));
    assert.notEqual(animalLifePose(layout,slot,now,{kind,night:false}).action,'sleep');
    for(const night of [false,true])assert.deepEqual(animalLifePose(layout,slot,now,{kind,night,effects:false}),animalLifePose(layout,slot,now+1e12,{kind,night,effects:false}));
  }
  assert.deepEqual(layout,before);assert.match(animalLifeLabel('sheep',false),/吃草/);assert.match(animalLifeLabel('chicken',false),/啄地/);assert.match(animalLifeLabel('rabbit',true),/成长和礼物照常/);
});
function context(){const calls=[];return {calls,createLinearGradient:()=>({addColorStop(){}}),beginPath(){},closePath(){},moveTo(){},lineTo(){},fill(){},stroke(){},ellipse(){},fillText(...a){calls.push(['text',...a]);},measureText:t=>({width:t.length*10}),fillRect(...a){assert.ok(a.every(Number.isFinite));},drawImage(...a){calls.push(['image',...a]);},save(){},restore(){},translate(...a){calls.push(['translate',...a]);},scale(){}};}
test('night scene renders three independent sleeping poses and never changes growth, coins or archive data',()=>{
  const state=createDemoWorld(now);for(const [slot,kind]of MANOR_ANIMALS.entries())state.animals[slot]={...state.animals[0],id:`life-visual-animal-${slot}-000000`,kind};
  const world=worldView(state,now);world.weather.night=true;const before=structuredClone(world),images=Object.fromEntries(MANOR_ANIMALS.flatMap(kind=>['front','back',ANIMAL_ACTIVITIES[kind],'sleep'].map(action=>[`${kind}-${action}`,{kind,action}])));
  const c=context();drawEstate(c,{world,walker:createManorWalker(),now,images,terrain:{},effects:false});
  for(const kind of MANOR_ANIMALS)assert.ok(c.calls.some(a=>a[0]==='image'&&a[1]?.kind===kind&&a[1]?.action==='sleep'));
  assert.equal(c.calls.filter(a=>a[0]==='text'&&a[1]==='z').length,3);assert.deepEqual(world,before);
});
test('activity art keeps the same ground anchor and falls back to the new front sprite while loading',()=>{
  const c=context(),front={name:'front'},activity={name:'graze'};
  drawEstateAnimal(c,{'sheep-front':front,'sheep-graze':activity},'sheep',{x:120,y:200},76,'front-left','graze');assert.equal(c.calls.find(a=>a[0]==='image')[1],activity);
  const missing=context();drawEstateAnimal(missing,{'sheep-front':front},'sheep',{x:120,y:200},76,'front-left','graze');assert.equal(missing.calls.find(a=>a[0]==='image')[1],front);assert.deepEqual(c.calls.find(a=>a[0]==='translate'),missing.calls.find(a=>a[0]==='translate'));
});
class Events{listeners=new Map();addEventListener(k,f){if(!this.listeners.has(k))this.listeners.set(k,new Set());this.listeners.get(k).add(f);}removeEventListener(k,f){this.listeners.get(k)?.delete(f);}fire(k,e={}){for(const f of this.listeners.get(k)||[])f(e);}}
function runtime(t,{reduce=false}={}){
  const names=['document','window','Image','requestAnimationFrame','cancelAnimationFrame','IntersectionObserver'],saved=new Map(names.map(n=>[n,Object.getOwnPropertyDescriptor(globalThis,n)]));t.after(()=>{for(const[n,d]of saved){if(d)Object.defineProperty(globalThis,n,d);else delete globalThis[n];}});
  const c=context(),frames=new Map(),loaded=[],motion=Object.assign(new Events(),{matches:reduce});let seq=0,observer;
  const doc=Object.assign(new Events(),{hidden:false,createElement:()=>({getContext:()=>context()})}),win=Object.assign(new Events(),{matchMedia:()=>motion}),canvas=Object.assign(new Events(),{getContext:()=>c,getBoundingClientRect:()=>({left:0,top:0,width:1280,height:840}),focus(){}});
  Object.assign(globalThis,{document:doc,window:win,Image:class{constructor(){loaded.push(this);}},requestAnimationFrame:f=>{frames.set(++seq,f);return seq;},cancelAnimationFrame:id=>frames.delete(id),IntersectionObserver:class{constructor(fn){observer=this;this.fn=fn;}observe(){}disconnect(){this.disconnected=true;}}});
  const pump=time=>{const pending=[...frames];frames.clear();for(const[,f]of pending)f(time);};return {doc,win,canvas,c,frames,loaded,motion,pump,get observer(){return observer;}};
}
test('controller uses the same life positions for click hit testing as the renderer, including sleeping animals',t=>{
  const f=runtime(t),selected=[],world=worldView(createDemoWorld(now),now);world.weather.night=true;const game=mountManorGame(f.canvas,{now:()=>now,onSelect:x=>selected.push(x)});game.update(world,null);
  const p=animalLifePose(createLayout(),0,now,{kind:world.animals[0].kind,night:true}),screen=estateProject(p.x,p.y);f.canvas.fire('pointerdown',{button:0,clientX:screen.x,clientY:screen.y});assert.equal(selected.at(-1)?.group,'animals');assert.equal(selected.at(-1)?.slot,0);game.dispose();
});
test('new images are loaded once, hidden and offscreen scenes stop frames, and media changes disable animation',t=>{
  const f=runtime(t),changes=[];const game=mountManorGame(f.canvas,{now:()=>now,onEffects:x=>changes.push(x)});
  assert.equal(f.loaded.length,30);for(const kind of MANOR_ANIMALS)for(const action of [ANIMAL_ACTIVITIES[kind],'sleep'])assert.equal(f.loaded.filter(i=>i.src.endsWith(`${kind}-${action}-v4.png`)).length,1);
  f.pump(100);assert.ok(f.frames.size);f.doc.hidden=true;f.doc.fire('visibilitychange');assert.equal(f.frames.size,0);f.doc.hidden=false;f.doc.fire('visibilitychange');assert.ok(f.frames.size);
  f.observer.fn([{isIntersecting:false}]);assert.equal(f.frames.size,0);f.observer.fn([{isIntersecting:true}]);assert.ok(f.frames.size);
  f.motion.fire('change',{matches:true});f.pump(200);assert.equal(f.frames.size,0);assert.deepEqual(changes,[false]);game.dispose();assert.equal(f.frames.size,0);assert.ok(f.loaded.every(i=>i.onload===null));assert.ok([...f.motion.listeners.values()].every(s=>s.size===0));assert.equal(f.observer.disconnected,true);
});
test('reduced motion still permits intentional player movement while autonomous routines stay frozen',t=>{
  const f=runtime(t,{reduce:true}),game=mountManorGame(f.canvas,{now:()=>now});f.pump(100);assert.equal(f.frames.size,0);game.move('up');f.pump(116);assert.ok(f.frames.size);for(let i=0;i<50;i++)f.pump(132+i*16);assert.equal(f.frames.size,0);game.dispose();
});
test('portable life modules do not persist poses, add requests or touch economic and weather rules',()=>{
  for(const name of ['animal-life.js','animal-visual.js','estate-render.js','manor-game.js'])assert.doesNotMatch(readFileSync(new URL('../assets/farm/'+name,import.meta.url),'utf8'),/fetch\(|localStorage|applyFarmAction|\.coins\s*=|GITHUB_TOKEN|RATE_LIMIT_SALT/);
});
