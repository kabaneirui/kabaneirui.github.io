import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MANOR,MANOR_TARGETS,MANOR_SPAWN,manorTarget,manorPoint,isManorWalkable,manorPath,createManorWalker,advanceManorWalker} from '../assets/farm/manor-map.js';
import {drawManor} from '../assets/farm/manor-render.js';
import {mountManorGame} from '../assets/farm/manor-game.js';
import {createDemoWorld,worldView} from '../assets/farm/world.js';
const now=Date.UTC(2026,11,10,8);
test('one visual target matches every authoritative slot; no extra resource slots are invented',()=>{
  assert.equal(MANOR_TARGETS.length,20);assert.equal(new Set(MANOR_TARGETS.map(t=>`${t.group}:${t.slot}`)).size,20);
  for(const [group,count] of [['plots',12],['trees',4],['animals',4]])for(let slot=0;slot<count;slot++){const t=manorTarget(group,slot);assert.ok(t);assert.ok(t.x>=0&&t.y>=0&&t.x+t.width<=MANOR.width&&t.y+t.height<=MANOR.height);}
  assert.equal(manorTarget('plots',12),null);assert.equal(manorTarget('constructor',0),null);
});
test('pointer coordinates respect scaled and horizontally scrolled map rectangles',()=>{
  assert.deepEqual(manorPoint(210,170,{left:18,top:42,width:384,height:256}),{x:384,y:256});
  assert.deepEqual(manorPoint(0,0,{left:-96,top:0,width:768,height:512}),{x:96,y:0});
  assert.deepEqual(manorPoint(-999,999,{left:0,top:0,width:768,height:512}),{x:0,y:512});
  assert.equal(manorPoint(1,1,{left:0,top:0,width:0,height:10}),null);assert.equal(manorPoint(NaN,0,{left:0,top:0,width:10,height:10}),null);
});
test('house, pond, resources and world edges block walking, while the entrance stays open',()=>{
  assert.equal(isManorWalkable(120,120),false);assert.equal(isManorWalkable(660,100),false);assert.equal(isManorWalkable(90,285),false);
  assert.equal(isManorWalkable(0,0),false);assert.equal(isManorWalkable(NaN,0),false);assert.equal(isManorWalkable(MANOR_SPAWN.x,MANOR_SPAWN.y),true);
});
test('every resource is reachable from the gate without crossing a solid cell',()=>{
  for(const target of MANOR_TARGETS){const goal={x:target.x+target.width/2,y:target.y+target.height/2},path=manorPath(MANOR_SPAWN,goal);assert.ok(path.length>0);assert.ok(path.length<1536);
    let previous=MANOR_SPAWN;for(const p of path){assert.equal(isManorWalkable(p.x,p.y),true);assert.equal(Math.abs(p.x-previous.x)+Math.abs(p.y-previous.y),16);previous=p;}
    assert.ok(Math.hypot(previous.x-goal.x,previous.y-goal.y)<60);
  }
  assert.deepEqual(manorPath(MANOR_SPAWN,{x:NaN,y:0}),[]);
});
test('blocked destinations choose a reachable edge, not a teleport through the house or pond',()=>{
  for(const goal of [{x:130,y:140},{x:665,y:100},{x:-1000,y:9999}]){const path=manorPath(MANOR_SPAWN,goal);assert.ok(path.length);assert.ok(path.every(p=>isManorWalkable(p.x,p.y)));}
});
test('walker advances by frame time, clamps background gaps and stops exactly at the destination',()=>{
  const walker=createManorWalker();walker.path=[{x:376,y:456},{x:376,y:440}];advanceManorWalker(walker,100);assert.ok(walker.y>456);assert.equal(walker.facing,'up');
  for(let i=0;i<50;i++)advanceManorWalker(walker,.016);assert.equal(walker.y,440);assert.equal(walker.moving,false);assert.equal(walker.path.length,0);
  const before={...walker};advanceManorWalker(walker,NaN);assert.deepEqual(walker,before);
});
function context(){return {createLinearGradient:()=>({addColorStop(){}}),beginPath(){},closePath(){},moveTo(){},lineTo(){},fill(){},stroke(){},ellipse(){},fillText(){},measureText:text=>({width:text.length*10}),fillStyle:'',strokeStyle:'',lineWidth:1,fillRect(...a){assert.ok(a.every(Number.isFinite));},strokeRect(...a){assert.ok(a.every(Number.isFinite));},drawImage(){},save(){},restore(){},translate(){},scale(){}};}
test('renderer accepts disconnected, growing, ripe, night and weather states without mutating saves',()=>{
  const world=worldView(createDemoWorld(now),now),before=structuredClone(world),walker=createManorWalker();
  for(const kind of ['sunny','cloudy','rain','snow'])for(const night of [false,true])drawManor(context(),{world:{...world,weather:{...world.weather,kind,night}},walker,selected:manorTarget('plots',0),now,time:1234,images:{carrot:{},apple:{},rabbit:{}}});
  drawManor(context(),{world:null,walker,now,effects:false});assert.deepEqual(world,before);
});
class Events{listeners=new Map();addEventListener(k,f){if(!this.listeners.has(k))this.listeners.set(k,new Set());this.listeners.get(k).add(f);}removeEventListener(k,f){this.listeners.get(k)?.delete(f);}fire(k,event={}){for(const f of this.listeners.get(k)||[])f(event);}}
function runtime(t,{reduce=false}={}){
  const names=['document','window','Image','requestAnimationFrame','cancelAnimationFrame','IntersectionObserver'],saved=new Map(names.map(n=>[n,Object.getOwnPropertyDescriptor(globalThis,n)]));
  t.after(()=>{for(const [n,d] of saved){if(d)Object.defineProperty(globalThis,n,d);else delete globalThis[n];}});
  const canvas=Object.assign(new Events(),{getContext:()=>context(),getBoundingClientRect:()=>({left:0,top:0,width:768,height:512}),focus(){}}),doc=Object.assign(new Events(),{hidden:false,createElement:()=>({getContext:()=>context()})}),win=Object.assign(new Events(),{matchMedia:()=>({matches:reduce})}),frames=new Map();let seq=0;
  Object.assign(globalThis,{document:doc,window:win,Image:class{},IntersectionObserver:undefined,requestAnimationFrame:fn=>{frames.set(++seq,fn);return seq;},cancelAnimationFrame:id=>frames.delete(id)});
  const pump=time=>{const pending=[...frames];frames.clear();for(const [,f]of pending)f(time);};return {canvas,doc,win,frames,pump};
}
test('Canvas controller keeps input scoped, honors reduced motion and cleans up background activity',t=>{
  const f=runtime(t,{reduce:true}),selections=[];const game=mountManorGame(f.canvas,{now:()=>now,onSelect:t=>selections.push(t)});assert.ok(game);f.pump(100);assert.equal(f.frames.size,0);
  assert.equal(f.win.listeners.has('keydown'),false);let prevented=0;f.canvas.fire('keydown',{key:'Tab',preventDefault:()=>prevented++});assert.equal(prevented,0);
  f.canvas.fire('keydown',{key:'ArrowUp',preventDefault:()=>prevented++});assert.equal(prevented,1);f.pump(116);f.canvas.fire('keyup',{key:'ArrowUp'});
  game.select(manorTarget('trees',3));assert.equal(selections[0].slot,3);assert.ok(f.frames.size);f.doc.hidden=true;f.doc.fire('visibilitychange');assert.equal(f.frames.size,0);
  f.doc.hidden=false;f.doc.fire('visibilitychange');assert.ok(f.frames.size);f.win.fire('pagehide');assert.equal(f.frames.size,0);f.win.fire('pageshow');assert.ok(f.frames.size);
  game.update(worldView(createDemoWorld(now),now),manorTarget('plots',0));game.dispose();assert.equal(f.frames.size,0);assert.ok([...f.canvas.listeners.values()].every(s=>s.size===0));assert.ok([...f.win.listeners.values()].every(s=>s.size===0));
});
test('presentation modules have no API, credentials, wall-clock mutations or browser-save writes',()=>{
  for(const file of ['manor-map.js','manor-render.js','manor-game.js']){const text=readFileSync(new URL('../assets/farm/'+file,import.meta.url),'utf8');assert.doesNotMatch(text,/fetch\(|localStorage|GITHUB_TOKEN|RATE_LIMIT_SALT|applyFarmAction|\.coins\s*=/);}
  const html=readFileSync(new URL('../farm/index.html',import.meta.url),'utf8');assert.match(html,/id="manor-canvas"/);assert.match(html,/列表操作 \/ 无障碍模式/);assert.match(html,/本机角色/);assert.doesNotMatch(html,/src="\/assets\/farm/);
});
let homeRun=0;
test('homepage lazily creates a single game iframe and safely unmounts it without touching shared state',async t=>{
  const names=['document','window'],saved=new Map(names.map(n=>[n,Object.getOwnPropertyDescriptor(globalThis,n)]));t.after(()=>{for(const[n,d]of saved){if(d)Object.defineProperty(globalThis,n,d);else delete globalThis[n];}});
  const nodes=new Map();const node=id=>{if(!nodes.has(id))nodes.set(id,Object.assign(new Events(),{hidden:false,children:[],append(child){this.children.push(child);child.parent=this;},focus(){this.focused=true;}}));return nodes.get(id);};
  Object.assign(globalThis,{document:{getElementById:node,createElement:()=>({remove(){this.parent.children=this.parent.children.filter(c=>c!==this);}})},window:{location:{search:'?manor-demo=1'}}});
  await import(`../assets/farm/home.js?test-${++homeRun}`);assert.equal(node('home-manor-host').children.length,0);
  node('home-manor-open').fire('click');node('home-manor-open').fire('click');assert.equal(node('home-manor-host').children.length,1);const frame=node('home-manor-host').children[0];assert.match(frame.src,/farm\/\?embed=1&demo=1$/);assert.equal(frame.title,'三月兔的小庄园 · 共享农牧场游戏');
  node('home-manor-close').fire('click');assert.equal(node('home-manor-host').children.length,0);assert.equal(node('home-manor-cover').hidden,false);assert.equal(node('home-manor-open').focused,true);
});
