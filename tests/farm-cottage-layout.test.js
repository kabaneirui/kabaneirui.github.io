import test from 'node:test';
import assert from 'node:assert/strict';
import {createCottageLayout,validateCottageLayout,cottageFurniture,COTTAGE_FURNITURE} from '../assets/farm/cottage-layout.js';
import {createWorld,createDemoWorld,validateWorld,worldView,applyFarmAction,validateCommand} from '../assets/farm/world.js';
import {cottagePath,cottageWalkable,cottageReachable,createCottageWalker,cottageFurnitureHit} from '../assets/farm/cottage.js';
const now=Date.UTC(2026,11,11,8);
const command=(extra={})=>({id:'room-layout-action-000001',type:'furnish',slot:0,x:128,y:128,by:'兔',expectedRevision:0,...extra});

test('legacy worlds keep their schema and do not persist an implicit default room',()=>{
 const world=createDemoWorld(now),before=structuredClone(world);assert.deepEqual(validateWorld(world),before);assert.equal(worldView(world,now).cottageLayout,undefined);assert.deepEqual(validateCottageLayout(),createCottageLayout());
 const layout=createCottageLayout();layout.positions[0].x=128;assert.equal(createCottageLayout().positions[0].x,144);assert.ok(COTTAGE_FURNITURE.every(Object.isFrozen));
});
test('confirmed furniture is free and retains all growth, outdoor layouts, decorations and entity IDs',()=>{
 let original=createDemoWorld(now);original=applyFarmAction(original,{id:'room-test-decorate-00001',type:'decorate',slot:0,kind:'lamp',x:32,y:416,rotation:0,by:'兔',expectedRevision:0},now).state;
 const before=structuredClone(original),result=applyFarmAction(original,command({expectedRevision:1}),now+1000),saved=result.state;
 assert.deepEqual(original,before);assert.deepEqual(saved.cottageLayout.positions[0],{x:128,y:128});assert.equal(saved.revision,2);assert.match(saved.journal.at(-1).text,/薄荷小床/);
 for(const field of ['schema','createdAt','coins','harvests','plots','trees','animals','layout','decorations','weatherSeed'])assert.deepEqual(saved[field],original[field],field);
 const ordinary=applyFarmAction(saved,{id:'room-test-planting-00001',type:'plant',slot:5,kind:'carrot',by:'兔'},now+2000).state;assert.deepEqual(ordinary.cottageLayout,saved.cottageLayout);
 assert.deepEqual(validateWorld(worldView(ordinary,now+2000)),{...ordinary,receipts:[]});
});
for(const [label,patch] of [['wrong version',{version:2}],['extra metadata',{rotation:1}],['wrong count',{positions:[]}],['null position',{positions:[null]}]])test(`room layout rejects ${label}`,()=>{
 const raw={...createCottageLayout(),...patch};assert.throws(()=>validateCottageLayout(raw));
});
for(const [label,slot,p] of [['fraction',0,{x:144.5,y:128}],['unaligned',0,{x:145,y:128}],['infinite',0,{x:Infinity,y:128}],['outside',0,{x:0,y:128}],['overlap',0,{x:432,y:128}],['door',1,{x:320,y:336}],['window wall',4,{x:464,y:96}],['fire wall',2,{x:304,y:112}],['wall overlap',4,{x:320,y:80}],['extra field',0,{x:144,y:112,kind:'bed'}]])test(`room layout rejects ${label} without changing the source`,()=>{
 const raw=createCottageLayout();raw.positions[slot]=p;const before=structuredClone(raw);assert.throws(()=>validateCottageLayout(raw));assert.deepEqual(raw,before);
});
test('rug can underlay furniture and the wall pieces may move sideways without rotation',()=>{
 const raw=createCottageLayout();raw.positions[5]={x:144,y:112};raw.positions[4]={x:512,y:80};raw.positions[2]={x:320,y:96};assert.deepEqual(validateCottageLayout(raw),raw);
});
for(const patch of [{slot:6},{expectedRevision:undefined},{rotation:1},{kind:'bed'},{cottageLayout:createCottageLayout()},{x:129},{y:-16},{by:'<兔>'}])test(`strict furnish command rejects ${JSON.stringify(patch)}`,()=>assert.throws(()=>validateCommand(command(patch))));
test('invalid placement and stale edits are atomic; receipts precede stale checks',()=>{
 const original=createDemoWorld(now),before=structuredClone(original);assert.throws(()=>applyFarmAction(original,command({x:432,y:128}),now),e=>e.status===409);assert.deepEqual(original,before);
 const first=applyFarmAction(original,command(),now).state;assert.equal(applyFarmAction(first,command(),now).replay,true);assert.throws(()=>applyFarmAction(first,command({id:'room-layout-action-000002'}),now),e=>e.status===409);assert.throws(()=>applyFarmAction(first,command({x:144}),now),e=>e.status===409);assert.equal(first.revision,1);
});
test('moved furniture has dynamic hit tests, walkable old positions and paths to its new location',()=>{
 const raw=createCottageLayout();raw.positions[0]={x:320,y:224};const layout=validateCottageLayout(raw),bed=cottageFurniture(layout)[0],goal={x:bed.x+bed.width/2,y:bed.y+bed.height/2};assert.equal(cottageWalkable(208,184,layout),true);assert.equal(cottageWalkable(goal.x,goal.y,layout),false);
 const path=cottagePath(createCottageWalker(),goal,layout);assert.ok(path.length);assert.ok(path.every(p=>cottageWalkable(p.x,p.y,layout)));assert.ok(Math.hypot(path.at(-1).x-goal.x,path.at(-1).y-goal.y)<=88);assert.equal(cottageFurnitureHit({x:goal.x-bed.size*.1,y:goal.y-bed.size*.1},layout)?.id,'bed');
});
test('shared changes may create a free but isolated pocket; entrance reachability prevents trapped players',()=>{
 const raw=createCottageLayout();raw.positions[0]={x:176,y:112};raw.positions[1]={x:304,y:192};raw.positions[3]={x:400,y:144};raw.positions[2]={x:304,y:96};const layout=validateCottageLayout(raw);
 assert.equal(cottageWalkable(360,168,layout),true);assert.equal(cottageReachable({x:360,y:168},layout),false);assert.equal(cottageReachable(createCottageWalker(),layout),true);assert.equal(cottageReachable({x:NaN,y:0},layout),false);
});
