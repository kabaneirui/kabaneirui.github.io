import test from 'node:test';
import assert from 'node:assert/strict';
import {mountManorGame} from '../assets/farm/manor-game.js';
import {createDemoWorld,worldView,applyFarmAction} from '../assets/farm/world.js';
import {estateProject} from '../assets/farm/estate-map.js';
import {decorationRect,DECORATIONS} from '../assets/farm/decorations.js';
const now=Date.UTC(2026,11,11,8);
class Events{listeners=new Map();addEventListener(k,f){if(!this.listeners.has(k))this.listeners.set(k,new Set());this.listeners.get(k).add(f);}removeEventListener(k,f){this.listeners.get(k)?.delete(f);}fire(k,e={}){for(const f of this.listeners.get(k)||[])f(e);}}
function context(){const calls=[];return {calls,createLinearGradient:()=>({addColorStop(){}}),beginPath(){},closePath(){},moveTo(){},lineTo(){},fill(){},stroke(){},ellipse(){},fillText(){},measureText:t=>({width:t.length*10}),fillRect(){},drawImage(){},save(){},restore(){},translate(x,y){calls.push({x,y});},scale(){}};}
function runtime(t){
 const names=['document','window','Image','requestAnimationFrame','cancelAnimationFrame','IntersectionObserver'],saved=new Map(names.map(n=>[n,Object.getOwnPropertyDescriptor(globalThis,n)]));t.after(()=>{for(const[n,d]of saved){if(d)Object.defineProperty(globalThis,n,d);else delete globalThis[n];}});
 const c=context(),frames=new Map(),loaded=[],canvas=Object.assign(new Events(),{getContext:()=>c,getBoundingClientRect:()=>({left:0,top:0,width:1280,height:840}),focus(){}});let seq=0;
 Object.assign(globalThis,{document:Object.assign(new Events(),{hidden:false,createElement:()=>({getContext:()=>context()})}),window:Object.assign(new Events(),{matchMedia:()=>({matches:true})}),Image:class{constructor(){loaded.push(this);}},requestAnimationFrame:fn=>{frames.set(++seq,fn);return seq;},cancelAnimationFrame:id=>frames.delete(id),IntersectionObserver:undefined});
 const pump=time=>{const all=[...frames.values()];frames.clear();for(const fn of all)fn(time);};return {canvas,c,frames,loaded,pump};
}
function decorated(kind='bench'){return applyFarmAction(createDemoWorld(now),{id:'decor-controller-0000001',type:'decorate',slot:0,kind,x:32,y:416,rotation:1,by:'兔',expectedRevision:0},now).state;}
test('every decoration sprite, including its visible upper body, can be selected without triggering farm care',t=>{
 const f=runtime(t),selected=[],resources=[],game=mountManorGame(f.canvas,{now:()=>now,onDecorationSelect:n=>selected.push(n),onSelect:r=>resources.push(r)});
 for(const kind of ['flowerbed','bench','pot','lamp']){const world=worldView(decorated(kind),now),r=decorationRect(world.decorations.items[0]),p=estateProject(r.x+r.width/2,r.y+r.height/2);game.update(world,null);f.canvas.fire('pointerdown',{button:0,clientX:p.x,clientY:p.y-DECORATIONS[kind].size*.4});assert.equal(selected.at(-1),0);}
 assert.equal(resources.length,0);assert.equal(selected.length,4);game.dispose();
});
test('planning intercepts pointer placement and never saves, while switching layout clears stale movement paths',t=>{
 const f=runtime(t),placed=[],selected=[],game=mountManorGame(f.canvas,{now:()=>now,onPlace:p=>placed.push(p),onDecorationSelect:n=>selected.push(n)}),state=decorated(),before=structuredClone(state);
 game.update(worldView(state,now),null);game.setPlanning(true);const p=estateProject(240,32);f.canvas.fire('pointerdown',{button:0,clientX:p.x,clientY:p.y});assert.deepEqual(placed,[{x:240,y:32}]);assert.equal(selected.length,0);game.move('up');f.pump(100);assert.equal(f.frames.size,0);assert.deepEqual(state,before);game.dispose();
});
test('a newly placed solid decoration cannot trap the local player and pending image callbacks are cleaned up',t=>{
 const f=runtime(t),hints=[],game=mountManorGame(f.canvas,{now:()=>now,onHint:s=>hints.push(s)}),state=createDemoWorld(now);game.update(worldView(state,now),null);for(const img of f.loaded)img.onload();
 // Go from the gate into the clear grass just west of the main road.
 const goal=estateProject(328,440);f.canvas.fire('pointerdown',{button:0,clientX:goal.x,clientY:goal.y});for(let i=0;i<300;i++)f.pump(100+i*16);
 const next=applyFarmAction(state,{id:'decor-controller-trap-0001',type:'decorate',slot:0,kind:'pot',x:320,y:432,rotation:0,by:'兔',expectedRevision:0},now).state;game.update(worldView(next,now),null);
 assert.match(hints.at(-1),/回到入口/);const projected=estateProject(376,472);assert.ok(f.c.calls.some(p=>p.x===projected.x&&p.y===projected.y));const count=f.c.calls.length,callback=f.loaded[0].onload;game.dispose();callback();assert.equal(f.c.calls.length,count);assert.ok(f.loaded.every(i=>i.onload===null));assert.equal(f.frames.size,0);
});
