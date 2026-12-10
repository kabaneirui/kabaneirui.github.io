import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DECORATIONS,DECORATION_LIMIT,createDecorations,decorationRect,decorationArtPath,decorationObstacles,validateDecorations} from '../assets/farm/decorations.js';
import {createLayout} from '../assets/farm/layout.js';
import {createWorld,createDemoWorld,validateWorld,validateCommand,applyFarmAction,worldView} from '../assets/farm/world.js';
import {manorPath,MANOR_SPAWN,isManorWalkable} from '../assets/farm/manor-map.js';
import {drawEstate,drawEstateDecoration} from '../assets/farm/estate-render.js';
import {createManorWalker} from '../assets/farm/manor-map.js';
const now=Date.UTC(2026,11,11,8);let seq=0;
const action=(patch={})=>Object.fromEntries(Object.entries({id:`decor-action-${String(++seq).padStart(16,'0')}`,type:'decorate',slot:0,kind:'flowerbed',x:32,y:416,rotation:0,expectedRevision:0,by:'小兔',...patch}).filter(([,v])=>v!==undefined));
const place=(state,patch={})=>applyFarmAction(state,action({expectedRevision:state.revision,...patch}),now).state;
const item=(patch={})=>({id:'decor-item-00000001',kind:'flowerbed',x:32,y:416,rotation:0,by:'小兔',placedAt:now,...patch});

test('legacy world canonical fields and optional layout are unchanged until the first decoration is saved',()=>{
 const raw=createDemoWorld(now),before=structuredClone(raw);assert.equal(raw.decorations,undefined);assert.deepEqual(validateWorld(raw),before);
 const next=place(raw);assert.equal(next.decorations.version,1);assert.equal(next.decorations.items.length,24);assert.equal(next.decorations.items[0].kind,'flowerbed');assert.equal(next.revision,1);assert.equal(next.layout,undefined);
 for(const field of ['plots','trees','animals','coins','harvests','createdAt','weatherSeed'])assert.deepEqual(next[field],before[field]);assert.deepEqual(raw,before);
 assert.equal(worldView(next,now).decorations.items[0].id,next.decorations.items[0].id);
});
test('five original types have matching rotation footprints, bounded stable slots and transparent assets',()=>{
 assert.equal(DECORATION_LIMIT,24);assert.deepEqual(Object.keys(DECORATIONS),['flowerbed','pot','bench','lamp','path']);assert.equal(createDecorations().items.length,24);
 for(const [kind,spec]of Object.entries(DECORATIONS))for(let rotation=0;rotation<4;rotation++){
  assert.deepEqual(decorationRect({kind,x:32,y:416,rotation}),{x:32,y:416,width:rotation%2?spec.height:spec.width,height:rotation%2?spec.width:spec.height});
  const path=decorationArtPath(kind,rotation);if(kind==='path'){assert.equal(path,null);continue;}const png=readFileSync(new URL('../assets/farm/'+path,import.meta.url));assert.equal(png.readUInt32BE(16),256);assert.equal(png.readUInt32BE(20),256);assert.equal(png[25],6);
 }
 assert.equal(decorationArtPath('constructor'),null);assert.equal(decorationArtPath('bench',4),null);assert.equal(decorationRect(null),null);
});
test('rotation, movement and removal preserve item identity and growth; removal never shifts another slot',()=>{
 let state=place(createDemoWorld(now));state=place(state,{slot:5,kind:'lamp',x:176,y:432});const original=structuredClone(state),first=state.decorations.items[0];
 const moved=place(state,{type:'redecorate',kind:undefined,x:240,y:32,rotation:1});assert.equal(moved.decorations.items[0].id,first.id);assert.equal(moved.decorations.items[0].placedAt,first.placedAt);assert.equal(moved.decorations.items[0].by,first.by);assert.equal(moved.decorations.items[0].rotation,1);
 const removed=place(moved,{type:'undecorate',kind:undefined,x:undefined,y:undefined,rotation:undefined});assert.equal(removed.decorations.items[0],null);assert.equal(removed.decorations.items[5].id,state.decorations.items[5].id);assert.equal(removed.decorations.items.length,24);
 for(const field of ['plots','trees','animals','coins','harvests'])assert.deepEqual(removed[field],original[field]);assert.deepEqual(state,original);
});
test('decoration actions are idempotent before stale-version checks and reject reuse for different commands',()=>{
 const raw=createWorld(now),command=action(),first=applyFarmAction(raw,command,now),later=place(first.state,{slot:1,kind:'pot',x:240,y:176});
 const replay=applyFarmAction(later,command,now);assert.equal(replay.replay,true);assert.deepEqual(replay.state,later);assert.throws(()=>applyFarmAction(later,{...command,x:64},now),/编号/);
 assert.throws(()=>applyFarmAction(later,action(),now),/其他兔友/);assert.throws(()=>place(later,{slot:0}),/已.*使用/);
});
test('only fixed decoration commands are accepted, not replacement saves, clocks, kinds on moves or extra fields',()=>{
 for(const patch of [{slot:24},{slot:-1},{expectedRevision:undefined},{rotation:4},{rotation:NaN},{kind:'constructor'},{kind:'bridge'},{x:17},{y:1.5},{x:Infinity},{timestamp:now},{decorations:createDecorations()},{type:'redecorate'},{type:'undecorate'}])assert.throws(()=>validateCommand(action(patch)));
 assert.throws(()=>validateCommand({state:createWorld(now)}));assert.equal(validateCommand(action({type:'undecorate',kind:undefined,x:undefined,y:undefined,rotation:undefined})).type,'undecorate');
});
test('solid decorations cannot cover roads, house, greenhouse, pond, plots, trees, pasture or bounds',()=>{
 const raw=createWorld(now);
 for(const [x,y]of [[352,240],[32,224],[80,288],[384,80],[432,320],[80,80],[288,128],[640,80],[16,32],[736,448]])assert.throws(()=>place(raw,{x,y}),/覆盖|主路|边界|池塘|花房/);
 const state=place(raw);assert.throws(()=>place(state,{slot:1,kind:'pot'}),/重叠/);assert.deepEqual(raw,createWorld(now));
});
test('stone paths can decorate the main road without blocking walking but cannot replace productive resources',()=>{
 const state=place(createWorld(now),{kind:'path',x:352,y:224});assert.equal(decorationObstacles(state.decorations).length,0);
 assert.equal(isManorWalkable(376,248,[]),true);assert.throws(()=>place(state,{slot:1,kind:'path',x:80,y:288}),/覆盖/);
 const solid=place(state,{slot:1,kind:'bench',x:32,y:432});const obstacles=decorationObstacles(solid.decorations);assert.equal(obstacles.length,1);assert.equal(isManorWalkable(40,440,obstacles),false);const path=manorPath(MANOR_SPAWN,{x:32,y:432},obstacles);assert.ok(path.length);assert.ok(path.every(p=>isManorWalkable(p.x,p.y,obstacles)));
});
test('moving resources or resizing pasture cannot silently erase or overlap an existing decoration',()=>{
 const state=place(createDemoWorld(now),{kind:'bench',x:704,y:304,rotation:1}),before=structuredClone(state);
 assert.throws(()=>applyFarmAction(state,{id:'decor-layout-conflict-00001',type:'pasture',slot:1,x:544,y:288,width:192,height:144,by:'兔',expectedRevision:state.revision},now),/覆盖/);assert.deepEqual(state,before);
 const other=place(createDemoWorld(now),{kind:'pot',x:32,y:416});assert.throws(()=>applyFarmAction(other,{id:'decor-move-conflict-00001',type:'move',group:'plots',slot:0,x:32,y:416,by:'兔',expectedRevision:other.revision},now),/覆盖/);
});
test('malformed decorated saves fail closed and cannot inject metadata or derived fields',()=>{
 for(const patch of [{version:2},{items:[]},{extra:true}])assert.throws(()=>validateDecorations({...createDecorations(),...patch}));
 for(const patch of [{id:'short'},{x:33},{rotation:5},{by:'<script>'},{placedAt:-1},{extra:'x'},{kind:'constructor'}]){const raw=createDecorations();raw.items[0]=item(patch);assert.throws(()=>validateDecorations(raw));}
 const raw=createDemoWorld(now);raw.decorations=createDecorations();raw.decorations.items[0]=item({placedAt:now+1});assert.throws(()=>validateWorld(raw),/时间/);
 raw.decorations.items[0]=item();raw.decorations.items[1]=item({x:240,y:176});assert.throws(()=>validateWorld(raw),/编号/);
});
function context(){const calls=[];return {calls,createLinearGradient:()=>({addColorStop(){}}),beginPath(){},closePath(){},moveTo(){},lineTo(){},fill(){},stroke(){},ellipse(...args){calls.push(['oval',...args]);},fillText(){},measureText:t=>({width:t.length*10}),fillRect(){},drawImage(...args){calls.push(['image',...args]);},save(){},restore(){},translate(){},scale(){}};}
test('renderer paints correct rotated art, ground paths and night lamps without mutating the shared world',()=>{
 let state=place(createDemoWorld(now));state=place(state,{slot:1,kind:'lamp',x:176,y:432});state=place(state,{slot:2,kind:'path',x:352,y:224});const world=worldView(state,now),before=structuredClone(world),images={'decor-flowerbed-0':{label:'flowerbed'},'decor-lamp':{label:'lamp'}},c=context();world.weather.night=true;
 drawEstate(c,{world,images,walker:createManorWalker(),terrain:{},now});assert.equal(c.calls.filter(a=>a[0]==='image'&&a[1]?.label).length,2);assert.ok(c.calls.some(a=>a[0]==='oval'&&a[3]===20&&a[4]===22));world.weather.night=before.weather.night;assert.deepEqual(world,before);
 const rotated=context(),image={label:'bench-back'};drawEstateDecoration(rotated,{'decor-bench-3':image},item({kind:'bench',rotation:3}),{preview:true,valid:false});assert.equal(rotated.calls.find(a=>a[0]==='image')[1],image);
});

test('all 24 stable slots may be used without expansion or payment, and ordinary actions preserve them',()=>{
 let state=createWorld(now);for(let slot=0;slot<24;slot++)state=place(state,{slot,kind:'pot',x:240+slot%8*16,y:32+Math.floor(slot/8)*16});assert.equal(state.decorations.items.filter(Boolean).length,24);assert.equal(state.coins,120);
 const before=structuredClone(state.decorations),next=applyFarmAction(state,{id:'decor-preserve-plant-0001',type:'plant',slot:3,kind:'carrot',by:'兔'},now).state;assert.deepEqual(next.decorations,before);assert.throws(()=>place(next,{slot:24}),/装饰位/);assert.equal(next.coins,118);
});
