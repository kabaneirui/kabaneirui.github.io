import test from 'node:test';
import assert from 'node:assert/strict';
import {mountManorGame} from '../assets/farm/manor-game.js';
import {COTTAGE_FURNITURE,COTTAGE_EXIT,COTTAGE_DOOR} from '../assets/farm/cottage.js';
import {createDemoWorld,worldView,applyFarmAction} from '../assets/farm/world.js';
import {estateProject} from '../assets/farm/estate-map.js';
const now=Date.UTC(2026,11,11,8);
class Events{listeners=new Map();addEventListener(k,f){if(!this.listeners.has(k))this.listeners.set(k,new Set());this.listeners.get(k).add(f);}removeEventListener(k,f){this.listeners.get(k)?.delete(f);}fire(k,e={}){for(const f of this.listeners.get(k)||[])f(e);}}
function context(){const calls=[];return {calls,createLinearGradient:()=>({addColorStop(){}}),beginPath(){},closePath(){},moveTo(){},lineTo(){},fill(){},stroke(){},ellipse(){},fillText(...a){calls.push(['text',...a]);},measureText:t=>({width:t.length*10}),fillRect(){},drawImage(...a){calls.push(['image',...a]);},save(){},restore(){},translate(){},scale(){}};}
function runtime(t,{reduced=true,observer=false}={}){
 const names=['document','window','Image','requestAnimationFrame','cancelAnimationFrame','IntersectionObserver'],saved=new Map(names.map(n=>[n,Object.getOwnPropertyDescriptor(globalThis,n)]));t.after(()=>{for(const[n,d]of saved){if(d)Object.defineProperty(globalThis,n,d);else delete globalThis[n];}});
 let intersection=null;const motion=Object.assign(new Events(),{matches:reduced});
 const c=context(),frames=new Map(),loaded=[],canvas=Object.assign(new Events(),{getContext:()=>c,getBoundingClientRect:()=>({left:0,top:0,width:1280,height:840}),focus(){}});let seq=0,time=100;
 Object.assign(globalThis,{document:Object.assign(new Events(),{hidden:false,createElement:()=>({getContext:()=>context()})}),window:Object.assign(new Events(),{matchMedia:()=>motion}),Image:class{constructor(){loaded.push(this);}},requestAnimationFrame:fn=>{frames.set(++seq,fn);return seq;},cancelAnimationFrame:id=>frames.delete(id),IntersectionObserver:observer?class{constructor(fn){intersection=fn;}observe(){}disconnect(){}}:undefined});
 const pump=(count=600)=>{for(let n=0;n<count;n++){const all=[...frames.values()];frames.clear();for(const fn of all)fn(time);time+=16;}};return {canvas,c,frames,loaded,pump,motion,observe:value=>intersection?.([{isIntersecting:value}])};
}
test('house entry, door exit and Escape are local mode changes and preserve all shared records',t=>{
 const f=runtime(t),modes=[],state=createDemoWorld(now),before=structuredClone(state),game=mountManorGame(f.canvas,{now:()=>now,onRoomChange:v=>modes.push(v)});
 assert.equal(game.setRoom(true),false);game.update(worldView(state,now),null);const door=estateProject(COTTAGE_DOOR.x,COTTAGE_DOOR.y);f.canvas.fire('pointerdown',{button:0,clientX:door.x,clientY:door.y-20});assert.equal(game.indoors,true);
 let prevented=false;f.canvas.fire('keydown',{key:'Escape',preventDefault(){prevented=true;}});assert.equal(prevented,true);assert.equal(game.indoors,false);
 game.setRoom(true);const exit=estateProject(COTTAGE_EXIT.x,COTTAGE_EXIT.y);f.canvas.fire('pointerdown',{button:0,clientX:exit.x,clientY:exit.y});assert.equal(game.indoors,false);assert.deepEqual(modes,[true,false,true,false]);assert.deepEqual(state,before);game.dispose();
});
test('all furniture interactions walk to a reachable approach, set distinct actions and movement cancels them',t=>{
 const f=runtime(t),actions=[],hints=[],game=mountManorGame(f.canvas,{now:()=>now,onFurniture:i=>actions.push(i?.id??null),onHint:s=>hints.push(s)}),state=createDemoWorld(now);game.update(worldView(state,now),null);game.setRoom(true);
 for(const item of COTTAGE_FURNITURE){game.interactFurniture(item.id);f.pump();assert.equal(actions.at(-1),item.id);assert.equal(hints.at(-1),item.message);game.move('down');assert.equal(actions.at(-1),null);assert.match(hints.at(-1),/你来控制小兔/);f.pump(20);}
 game.interactFurniture('not-furniture');assert.equal(actions.at(-1),null);assert.equal(state.revision,0);game.dispose();
});
test('room pointer never triggers outdoor care, decoration or planning; refreshed world remains in the room',t=>{
 const f=runtime(t),care=[],decor=[],placements=[],state=createDemoWorld(now),game=mountManorGame(f.canvas,{now:()=>now,onSelect:i=>care.push(i),onDecorationSelect:i=>decor.push(i),onPlace:i=>placements.push(i)});game.update(worldView(state,now),null);game.setRoom(true);game.setPlanning(true);
 const p=estateProject(392,320);f.canvas.fire('pointerdown',{button:0,clientX:p.x,clientY:p.y});f.pump();assert.equal(game.indoors,true);assert.equal(care.length+decor.length+placements.length,0);
 const next=applyFarmAction(state,{id:'cottage-refresh-plant-0001',type:'plant',slot:5,kind:'carrot',by:'兔'},now).state;const view=worldView(next,now);view.weather={kind:'rain',night:true};game.update(view,null);assert.equal(game.indoors,true);assert.equal(next.plots[5].kind,'carrot');assert.equal(state.plots[5],null);game.setRoom(false);assert.equal(game.indoors,false);game.dispose();
});
test('room images load once; hidden rooms pause and disposing clears all frames and image callbacks',t=>{
 const f=runtime(t),game=mountManorGame(f.canvas,{now:()=>now});game.update(worldView(createDemoWorld(now),now),null);game.setRoom(true);assert.equal(f.loaded.length,36);
 for(const item of COTTAGE_FURNITURE)assert.equal(f.loaded.filter(i=>i.src.endsWith(`cottage-${item.id}-v1.png`)).length,1);
 game.interactFurniture('desk');document.hidden=true;document.fire('visibilitychange');assert.equal(f.frames.size,0);document.hidden=false;document.fire('visibilitychange');f.pump();
 const callback=f.loaded[0].onload;game.dispose();assert.equal(f.frames.size,0);assert.ok(f.loaded.every(i=>i.onload===null));const count=f.c.calls.length;callback();assert.equal(f.c.calls.length,count);
});
test('keyboard input is scoped to the focused canvas, with reduced motion preserving voluntary room movement',t=>{
 const f=runtime(t),game=mountManorGame(f.canvas,{now:()=>now});game.update(worldView(createDemoWorld(now),now),null);game.setRoom(true);
 assert.equal(window.listeners.has('keydown'),false);assert.equal(document.listeners.has('keydown'),false);let prevented=false;f.canvas.fire('keydown',{key:'ArrowLeft',preventDefault(){prevented=true;}});f.pump(50);f.canvas.fire('keyup',{key:'ArrowLeft'});f.pump();assert.equal(prevented,true);assert.equal(game.indoors,true);assert.equal(f.frames.size,0);game.dispose();
});

test('room editing intercepts floor, exit, keyboard and dpad without saving or moving the rabbit',t=>{
 const f=runtime(t),placements=[],actions=[],state=createDemoWorld(now);let game,cancelled=0;game=mountManorGame(f.canvas,{now:()=>now,onRoomPlace:p=>placements.push(p),onFurniture:i=>actions.push(i),onFurnishingCancel:()=>{cancelled++;game.setFurnishing(false);}});game.update(worldView(state,now),null);game.setRoom(true);game.setFurnishing(true);
 const p=estateProject(COTTAGE_EXIT.x,COTTAGE_EXIT.y);f.canvas.fire('pointerdown',{button:0,clientX:p.x,clientY:p.y});assert.equal(placements.length,1);assert.equal(game.indoors,true);game.interactFurniture('bed');game.move('down');f.canvas.fire('keydown',{key:'ArrowLeft',preventDefault(){}});f.pump();assert.equal(actions.filter(Boolean).length,0);game.setRoomPreview({slot:0,x:128,y:128,valid:true});
 f.canvas.fire('keydown',{key:'Escape',preventDefault(){}});assert.equal(cancelled,1);assert.equal(game.indoors,true);game.interactFurniture('bed');f.pump();assert.equal(actions.at(-1).id,'bed');assert.equal(state.cottageLayout,undefined);game.dispose();
});
test('new shared furniture locations invalidate paths and old poses, and move interactions with the bed',async t=>{
 const {createCottageLayout}=await import('../assets/farm/cottage-layout.js'),f=runtime(t),actions=[],game=mountManorGame(f.canvas,{now:()=>now,onFurniture:i=>actions.push(i)}),state=createDemoWorld(now);game.update(worldView(state,now),null);game.setRoom(true);game.interactFurniture('bed');f.pump();assert.equal(actions.at(-1).id,'bed');
 const layout=createCottageLayout();layout.positions[0]={x:320,y:224};game.update({...worldView(state,now),cottageLayout:layout},null);assert.equal(actions.at(-1),null);game.interactFurniture('bed');f.pump();assert.equal(actions.at(-1).x,320);assert.equal(actions.at(-1).y,224);game.dispose();
});
test('a shared rearrangement recovers an isolated but free player to the entrance',async t=>{
 const {createCottageLayout}=await import('../assets/farm/cottage-layout.js'),f=runtime(t),hints=[],state=createDemoWorld(now),game=mountManorGame(f.canvas,{now:()=>now,onHint:s=>hints.push(s)});game.update(worldView(state,now),null);game.setRoom(true);
 const p=estateProject(360,168);f.canvas.fire('pointerdown',{button:0,clientX:p.x,clientY:p.y});f.pump();const layout=createCottageLayout();layout.positions[0]={x:176,y:112};layout.positions[1]={x:304,y:192};layout.positions[3]={x:400,y:144};game.update({...worldView(state,now),cottageLayout:layout},null);assert.match(hints.at(-1),/回到屋内门口/);assert.equal(game.indoors,true);game.dispose();
});

test('idle home life walks to a moved desk and starts a local activity with no shared mutation',async t=>{
 const {createCottageLayout}=await import('../assets/farm/cottage-layout.js'),f=runtime(t,{reduced:false}),actions=[],life=[],state=createDemoWorld(now),before=structuredClone(state),view=worldView(state,now);view.weather={kind:'unknown',night:false};view.cottageLayout=createCottageLayout();view.cottageLayout.positions[1]={x:432,y:240};const game=mountManorGame(f.canvas,{onFurniture:i=>actions.push(i),onLife:i=>life.push(i)});game.update(view,null);game.setRoom(true);f.pump(1000);assert.equal(actions.at(-1).id,'desk');assert.equal(actions.at(-1).y,240);assert.equal(actions.at(-1).automatic,true);assert.match(life.at(-1).activity,/童话/);assert.deepEqual(state,before);game.dispose();
});
test('manual movement cancels automatic action immediately; manual furniture holds priority indefinitely',t=>{
 const f=runtime(t,{reduced:false}),actions=[],view=worldView(createDemoWorld(now),now);view.weather={night:false,kind:'unknown'};const game=mountManorGame(f.canvas,{onFurniture:i=>actions.push(i)});game.update(view,null);game.setRoom(true);f.pump(1000);assert.equal(actions.at(-1).automatic,true);game.move('down');assert.equal(actions.at(-1),null);const count=actions.filter(Boolean).length;f.pump(1500);assert.equal(actions.filter(Boolean).length,count);
 game.interactFurniture('bed');f.pump(900);assert.equal(actions.at(-1).id,'bed');assert.equal(actions.at(-1).automatic,undefined);const after=actions.filter(Boolean).length;f.pump(5000);assert.equal(actions.filter(Boolean).length,after);game.dispose();
});
test('night home life sleeps and supplied weather switches an automatic daytime activity, never manual actions',t=>{
 const f=runtime(t,{reduced:false}),actions=[],view=worldView(createDemoWorld(now),now);view.weather={night:false,kind:'unknown'};const game=mountManorGame(f.canvas,{onFurniture:i=>actions.push(i)});game.update(view,null);game.setRoom(true);f.pump(1000);assert.equal(actions.at(-1).id,'desk');game.update({...view,weather:{night:true,kind:'rain'}},null);assert.equal(actions.at(-1),null);f.pump(1000);assert.equal(actions.at(-1).id,'bed');const count=actions.filter(Boolean).length;f.pump(5000);assert.equal(actions.filter(Boolean).length,count);
 game.interactFurniture('desk');f.pump(900);const manual=actions.at(-1);game.update({...view,weather:{night:false,kind:'snow'}},null);assert.equal(actions.at(-1),manual);game.dispose();
});
test('life toggle and effects disable stop automatic actions but preserve manual rest and movement',t=>{
 const f=runtime(t,{reduced:false}),actions=[],status=[],view=worldView(createDemoWorld(now),now);view.weather={night:false,kind:'unknown'};const game=mountManorGame(f.canvas,{onFurniture:i=>actions.push(i),onLife:s=>status.push(s)});game.update(view,null);game.setRoom(true);f.pump(1000);game.setLife(false);assert.equal(actions.at(-1),null);assert.equal(status.at(-1).enabled,false);const count=actions.filter(Boolean).length;f.pump(5000);assert.equal(actions.filter(Boolean).length,count);
 game.interactFurniture('bed');f.pump(900);const manual=actions.at(-1);game.setEffects(false);assert.equal(actions.at(-1),manual);game.move('down');f.pump(60);assert.equal(actions.at(-1),null);game.setLife(true);assert.equal(status.at(-1).paused,true);game.dispose();
});
test('furnishing pauses home life and preserves preview after voluntary toggle; hidden and offscreen frames never catch up',t=>{
 const f=runtime(t,{reduced:false,observer:true}),actions=[],view=worldView(createDemoWorld(now),now);view.weather={night:false,kind:'unknown'};const game=mountManorGame(f.canvas,{onFurniture:i=>actions.push(i)});game.update(view,null);game.setRoom(true);f.pump(200);document.hidden=true;document.fire('visibilitychange');assert.equal(f.frames.size,0);f.pump(5000);document.hidden=false;document.fire('visibilitychange');f.observe(false);assert.equal(f.frames.size,0);f.pump(5000);f.observe(true);f.pump(200);assert.equal(actions.filter(Boolean).length,0);
 game.setFurnishing(true);game.setRoomPreview({slot:0,x:128,y:128,valid:true});f.pump(5000);assert.equal(actions.filter(Boolean).length,0);game.setLife(false);assert.equal(game.indoors,true);game.setLife(true);game.setFurnishing(false);f.pump(1100);assert.equal(actions.at(-1).automatic,true);game.dispose();assert.equal(f.frames.size,0);
});
test('dynamic reduced motion cancels home autonomy and never adds image loads or global keyboard listeners',t=>{
 const f=runtime(t,{reduced:false}),actions=[],game=mountManorGame(f.canvas,{onFurniture:i=>actions.push(i)}),view=worldView(createDemoWorld(now),now);view.weather={night:false,kind:'unknown'};game.update(view,null);game.setRoom(true);f.pump(1000);assert.equal(actions.at(-1).automatic,true);f.motion.fire('change',{matches:true});assert.equal(actions.at(-1),null);f.pump(100);assert.equal(f.frames.size,0);assert.equal(f.loaded.length,36);assert.equal(document.listeners.has('keydown'),false);assert.equal(window.listeners.has('keydown'),false);game.dispose();
});
