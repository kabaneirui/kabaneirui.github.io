import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MANOR_ANIMALS,ANIMAL_FOOT_ANCHOR,animalArtPath,animalFrame} from '../assets/farm/animal-visual.js';
import {estateFacing} from '../assets/farm/estate-map.js';
import {animalLifePose} from '../assets/farm/animal-life.js';
import {createLayout} from '../assets/farm/layout.js';
import {createManorWalker,advanceManorWalker} from '../assets/farm/manor-map.js';
import {drawEstateAnimal,drawEstate} from '../assets/farm/estate-render.js';
import {mountManorGame} from '../assets/farm/manor-game.js';
import {createDemoWorld,worldView} from '../assets/farm/world.js';
const now=Date.UTC(2026,11,10,8),headings=['front-right','front-left','back-right','back-left'];

test('all three species share transparent 256px front/back art and one foot anchor',()=>{
  assert.deepEqual(MANOR_ANIMALS,['rabbit','sheep','chicken']);assert.equal(ANIMAL_FOOT_ANCHOR,232/256);
  for(const kind of MANOR_ANIMALS)for(const view of ['front','back']){
    const path=animalArtPath(kind,view),png=readFileSync(new URL('../assets/farm/'+path,import.meta.url));
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16),256);assert.equal(png.readUInt32BE(20),256);assert.equal(png[25],6);
    assert.notDeepEqual(png,readFileSync(new URL('../assets/farm/'+animalArtPath(kind,view==='front'?'back':'front'),import.meta.url)));
  }
  assert.equal(animalArtPath('constructor'),null);assert.equal(animalArtPath('rabbit','unknown'),null);
});
test('four views select genuine front/back art; left headings mirror only that view',()=>{
  for(const kind of MANOR_ANIMALS)for(const heading of headings)assert.deepEqual(animalFrame(kind,heading),{key:`${kind}-${heading.split('-')[0]}`,flip:heading.endsWith('left')});
  assert.deepEqual(animalFrame('rabbit','unknown'),{key:'rabbit-front',flip:false});assert.equal(animalFrame('unknown'),null);
});
test('world-axis velocity is projected correctly instead of confusing world up with screen up',()=>{
  for(const [dx,dy,expected]of [[1,0,'front-right'],[-1,0,'back-left'],[0,1,'front-left'],[0,-1,'back-right']])assert.equal(estateFacing(dx,dy),expected);
  assert.equal(estateFacing(1,1,'back-left'),'front-left');assert.equal(estateFacing(1,-1,'back-left'),'back-right');
});
test('stationary, tiny, invalid and axis-boundary velocities retain a stable previous view',()=>{
  for(const heading of headings)for(const [x,y]of [[0,0],[1e-7,-1e-7],[NaN,1],[1,Infinity]])assert.equal(estateFacing(x,y,heading),heading);
  assert.equal(estateFacing(0,0,'invalid'),'front-right');
});
test('free-roaming headings match actual projected motion and visit all four views inside each zone',()=>{
  const layout=createLayout(),before=structuredClone(layout);layout.animalZones=[1,0,0,1];
  for(let slot=0;slot<4;slot++){
    const seen=new Set();
    for(let t=0;t<2000;t++){
      const time=now+t*251,pose=animalLifePose(layout,slot,time),next=animalLifePose(layout,slot,time+10),previous=animalLifePose(layout,slot,time-10),zone=layout.pastures[pose.zone];
      assert.ok(pose.x>zone.x&&pose.x<zone.x+zone.width&&pose.y>zone.y&&pose.y<zone.y+zone.height);
      const dx=next.x-previous.x,dy=next.y-previous.y,sx=dx-dy,sy=(dx+dy)/2;
      if(pose.moving&&next.moving&&previous.moving&&Math.abs(sx)>.0001&&Math.abs(sy)>.0001)assert.equal(pose.heading,estateFacing(dx,dy,pose.heading));
      if(pose.moving)seen.add(pose.heading);assert.equal(pose.moving,pose.action==='walk');
    }
    assert.deepEqual([...seen].sort(),[...headings].sort());
  }
  assert.deepEqual({...layout,animalZones:before.animalZones},before);
});
test('turning is presentation-only and disabling effects freezes autonomous animals at any clock time',()=>{
  const layout=createLayout(),before=structuredClone(layout);
  for(let slot=0;slot<4;slot++){
    assert.deepEqual(animalLifePose(layout,slot,now,{effects:false}),animalLifePose(layout,slot,now+1e10,{effects:false}));
    assert.equal(animalLifePose(layout,slot,now,{effects:false}).moving,false);assert.equal(animalLifePose(layout,slot,now,{effects:false}).heading,slot%2?'front-left':'front-right');
  }
  assert.deepEqual(layout,before);
});
test('the player rabbit turns on every world-axis path and keeps its last view when stopped',()=>{
  for(const [dx,dy,expected]of [[16,0,'front-right'],[-16,0,'back-left'],[0,16,'front-left'],[0,-16,'back-right']]){
    const walker=createManorWalker(),goal={x:walker.x+dx,y:walker.y+dy};walker.path=[{x:walker.x,y:walker.y},goal];
    for(let i=0;i<30;i++)advanceManorWalker(walker,.016);
    assert.equal(walker.heading,expected);assert.equal(walker.moving,false);assert.equal(walker.x,goal.x);assert.equal(walker.y,goal.y);
    advanceManorWalker(walker,.1);assert.equal(walker.heading,expected);
  }
  const walker=createManorWalker();walker.heading='back-right';walker.path=[{x:walker.x,y:walker.y}];advanceManorWalker(walker,.05);assert.equal(walker.heading,'back-right');
});
function context(){const calls=[];return {calls,createLinearGradient:()=>({addColorStop(){}}),beginPath(){},closePath(){},moveTo(){},lineTo(){},fill(){},stroke(){},ellipse(){},fillText(){},measureText:text=>({width:text.length*10}),fillRect(...a){assert.ok(a.every(Number.isFinite));},drawImage(...a){calls.push(['image',...a]);},save(){calls.push(['save']);},restore(){calls.push(['restore']);},translate(...a){calls.push(['translate',...a]);},scale(...a){calls.push(['scale',...a]);}};}
test('sprite turns restore canvas transforms and preserve the same foot and shadow position',()=>{
  const p={x:300,y:200},size=64;
  for(const heading of headings){const c=context(),frame=animalFrame('rabbit',heading),image={name:frame.key};drawEstateAnimal(c,{[frame.key]:image},'rabbit',p,size,heading);
    assert.deepEqual(c.calls[0],['save']);assert.deepEqual(c.calls[1],['translate',300,200]);assert.deepEqual(c.calls.at(-1),['restore']);
    assert.deepEqual(c.calls.find(a=>a[0]==='image'),['image',image,-32,-size*ANIMAL_FOOT_ANCHOR,64,64]);
    assert.equal(c.calls.some(a=>a[0]==='scale'),frame.flip);if(frame.flip)assert.deepEqual(c.calls.find(a=>a[0]==='scale'),['scale',-1,1]);
  }
});
test('an unloaded back view temporarily uses the matching new front view, never a mixed old icon',()=>{
  const c=context(),image={name:'new-chicken'};drawEstateAnimal(c,{'chicken-front':image,chicken:{name:'old-pixel'}},'chicken',{x:1,y:2},64,'back-left');assert.equal(c.calls.find(a=>a[0]==='image')[1],image);
  const missing=context();drawEstateAnimal(missing,{chicken:{}},'chicken',{x:1,y:2},64,'front-right');assert.deepEqual(missing.calls,[]);
});
test('the scene renders all species and the player in directional art without changing shared records',()=>{
  const world=createDemoWorld(now);for(const [i,kind]of MANOR_ANIMALS.entries())world.animals[i]={...world.animals[0],id:`visual-animal-${i}-000000`,kind};
  const viewed=worldView(world,now),before=structuredClone(viewed),walker=createManorWalker(),images=Object.fromEntries(MANOR_ANIMALS.flatMap(kind=>['front','back'].map(view=>[`${kind}-${view}`,{kind,view}])));
  for(const heading of headings){walker.heading=heading;const c=context();drawEstate(c,{world:viewed,walker,images,now,time:100,terrain:{}});
    for(const kind of MANOR_ANIMALS)assert.ok(c.calls.some(a=>a[0]==='image'&&a[1]?.kind===kind));
    assert.equal(c.calls.filter(a=>a[0]==='image'&&a[1]?.kind).length,4);
  }
  assert.deepEqual(viewed,before);
});
class Events{listeners=new Map();addEventListener(k,f){if(!this.listeners.has(k))this.listeners.set(k,new Set());this.listeners.get(k).add(f);}removeEventListener(k,f){this.listeners.get(k)?.delete(f);}}
test('the controller loads all six views once and clears pending image callbacks on disposal',t=>{
  const names=['document','window','Image','requestAnimationFrame','cancelAnimationFrame','IntersectionObserver'],saved=new Map(names.map(n=>[n,Object.getOwnPropertyDescriptor(globalThis,n)]));
  t.after(()=>{for(const[n,d]of saved){if(d)Object.defineProperty(globalThis,n,d);else delete globalThis[n];}});
  const loaded=[],c=context(),canvas=Object.assign(new Events(),{getContext:()=>c}),frames=new Map();let seq=0;
  Object.assign(globalThis,{document:Object.assign(new Events(),{hidden:false,createElement:()=>({getContext:()=>context()})}),window:Object.assign(new Events(),{matchMedia:()=>({matches:false})}),Image:class{constructor(){loaded.push(this);}},requestAnimationFrame:f=>{frames.set(++seq,f);return seq;},cancelAnimationFrame:id=>frames.delete(id),IntersectionObserver:undefined});
  const game=mountManorGame(canvas,{now:()=>now});const urls=loaded.map(i=>i.src);
  for(const kind of MANOR_ANIMALS)for(const view of ['front','back'])assert.equal(urls.filter(u=>u.endsWith(`${kind}-${view}-v3.png`)).length,1);
  assert.ok(!urls.some(u=>/\/(rabbit|sheep|chicken)(-v2\.png|\.svg)$/.test(u)));
  game.update(worldView(createDemoWorld(now),now),null);assert.equal(loaded.length,36);const callback=loaded[0].onload;game.dispose();assert.ok(loaded.every(i=>i.onload===null));const count=c.calls.length;callback();assert.equal(c.calls.length,count);assert.equal(frames.size,0);
});
