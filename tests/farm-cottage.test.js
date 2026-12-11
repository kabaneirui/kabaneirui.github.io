import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {COTTAGE_FLOOR,COTTAGE_EXIT,COTTAGE_FURNITURE,createCottageWalker,cottageWalkable,cottagePath,cottageFurnitureHit,drawCottage} from '../assets/farm/cottage.js';
import {estateProject} from '../assets/farm/estate-map.js';
import {createDemoWorld,worldView} from '../assets/farm/world.js';
import {advanceManorWalker} from '../assets/farm/manor-map.js';
const now=Date.UTC(2026,11,11,8);
function context(){const calls=[];return {calls,createLinearGradient:()=>({addColorStop(){}}),beginPath(){},closePath(){},moveTo(){},lineTo(){},fill(){calls.push(['fill',this.fillStyle]);},stroke(){},ellipse(...a){calls.push(['oval',...a]);},fillText(...a){calls.push(['text',...a]);},measureText:t=>({width:t.length*10}),fillRect(...a){calls.push(['rect',...a]);},drawImage(...a){calls.push(['image',...a]);},save(){},restore(){},translate(){},scale(){}};}
test('room floor, furniture and exit are bounded and original art has transparent safe margins',()=>{
 assert.equal(COTTAGE_FURNITURE.length,6);assert.equal(new Set(COTTAGE_FURNITURE.map(i=>i.id)).size,6);assert.equal(cottageWalkable(COTTAGE_EXIT.x,COTTAGE_EXIT.y),true);
 for(const i of COTTAGE_FURNITURE){assert.ok(i.x>=COTTAGE_FLOOR.x&&i.y>=COTTAGE_FLOOR.y);const png=readFileSync(new URL(`../assets/farm/art/estate/cottage-${i.id}-v1.png`,import.meta.url));assert.equal(png.readUInt32BE(16),256);assert.equal(png.readUInt32BE(20),256);assert.equal(png[25],6);}
});
test('every furniture has a reachable approach and room paths never cross walls or solid furniture',()=>{
 for(const i of COTTAGE_FURNITURE){const walker=createCottageWalker(),goal={x:i.x+i.width/2,y:i.y+i.height/2};walker.path=cottagePath(walker,goal);assert.ok(walker.path.length,i.id);assert.ok(walker.path.every(p=>cottageWalkable(p.x,p.y)));for(let t=0;t<1000&&walker.path.length;t++)advanceManorWalker(walker,.05);assert.ok(Math.hypot(walker.x-goal.x,walker.y-goal.y)<=88,i.id);}
});
test('floor path clamps outside destinations and rejects non-finite inputs without mutating the walker',()=>{
 const walker=createCottageWalker(),before=structuredClone(walker);for(const goal of [{x:-100,y:999},{x:900,y:200}])assert.ok(cottagePath(walker,goal).every(p=>cottageWalkable(p.x,p.y)));
 for(const invalid of [null,{x:NaN,y:100},{x:200,y:Infinity}])assert.deepEqual(cottagePath(walker,invalid),[]);assert.deepEqual(cottagePath({x:0,y:0},{x:200,y:300}),[]);assert.deepEqual(walker,before);
 for(const i of COTTAGE_FURNITURE.filter(i=>i.solid))assert.equal(cottageWalkable(i.x+i.width/2,i.y+i.height/2),false);
});
test('furniture hit tests find upper sprite bodies as well as floor objects and do not use shared resource slots',()=>{
 for(const i of COTTAGE_FURNITURE){const p={x:i.x+i.width/2-i.size*.1,y:i.y+i.height/2-i.size*.1};assert.equal(cottageFurnitureHit(p)?.id,i.id);}
 assert.equal(cottageFurnitureHit({x:-500,y:-500}),null);
});
test('renderer uses fixed original furniture and changes windows with supplied world weather only',()=>{
 const world=worldView(createDemoWorld(now),now),before=structuredClone(world),images=Object.fromEntries(COTTAGE_FURNITURE.map(i=>['cottage-'+i.id,{id:i.id}])),c=context();drawCottage(c,{world,images,walker:createCottageWalker(),effects:false});assert.equal(c.calls.filter(a=>a[0]==='image').length,6);assert.deepEqual(world,before);
 world.weather={kind:'snow',night:true};const night=context();drawCottage(night,{world,images,walker:createCottageWalker(),effects:false});assert.ok(night.calls.some(a=>a[0]==='fill'&&a[1]==='#fff0b9'));assert.equal(night.calls.filter(a=>a[0]==='fill'&&a[1]==='#183653d9').length,4);assert.ok(night.calls.some(a=>a[0]==='text'&&a[1].includes('回到庄园')));assert.equal(world.weather.kind,'snow');
});
test('rest uses independent sleep art and reading uses an illustrated book without any save changes',()=>{
 const world=worldView(createDemoWorld(now),now),before=structuredClone(world),images={'rabbit-sleep':{id:'sleep'},'rabbit-groom':{id:'groom'}},c=context();drawCottage(c,{world,images,walker:createCottageWalker(),action:COTTAGE_FURNITURE[0]});assert.ok(c.calls.some(a=>a[0]==='image'&&a[1]?.id==='sleep'));
 const reading=context();drawCottage(reading,{world,images,walker:createCottageWalker(),action:COTTAGE_FURNITURE.find(i=>i.id==='desk')});assert.ok(reading.calls.some(a=>a[0]==='image'&&a[1]?.id==='groom'));assert.deepEqual(world,before);
});
test('room is network-free and imports no storage, farm actions, credentials or global keyboard handlers',()=>{
 const source=readFileSync(new URL('../assets/farm/cottage.js',import.meta.url),'utf8');assert.doesNotMatch(source,/fetch\(|localStorage|indexedDB|applyFarmAction|GITHUB_TOKEN|document\.|window\./);assert.ok(estateProject(COTTAGE_EXIT.x,COTTAGE_EXIT.y).y>0);
});

test('renderer places moved furniture, preview ghost and sleeping pose at the new bed without mutating saves',async()=>{
 const {createCottageLayout,cottageFurniture}=await import('../assets/farm/cottage-layout.js'),world=worldView(createDemoWorld(now),now);world.cottageLayout=createCottageLayout();world.cottageLayout.positions[0]={x:320,y:224};const bed=cottageFurniture(world.cottageLayout)[0],before=structuredClone(world),c=context(),images={'cottage-bed':{id:'bed'},'rabbit-sleep':{id:'sleep'}};
 drawCottage(c,{world,images,walker:createCottageWalker(),action:bed,preview:{slot:0,x:128,y:128,valid:true},selection:0});const beds=c.calls.filter(a=>a[0]==='image'&&a[1].id==='bed');assert.equal(beds.length,2);assert.notEqual(beds[0][2],beds[1][2]);assert.ok(c.calls.some(a=>a[0]==='fill'&&a[1]==='#fff4af44'));assert.ok(c.calls.some(a=>a[0]==='image'&&a[1].id==='sleep'));assert.deepEqual(world,before);
});

test('home thoughts render briefly above the rabbit, never when effects are disabled and never change a save',()=>{
 const world=worldView(createDemoWorld(now),now),before=structuredClone(world),c=context(),text='今天的童话里也有胡萝卜。';drawCottage(c,{world,walker:createCottageWalker(),thought:text});assert.ok(c.calls.some(a=>a[0]==='text'&&a[1]===text));const quiet=context();drawCottage(quiet,{world,walker:createCottageWalker(),thought:text,effects:false});assert.ok(!quiet.calls.some(a=>a[0]==='text'&&a[1]===text));assert.deepEqual(world,before);
});
