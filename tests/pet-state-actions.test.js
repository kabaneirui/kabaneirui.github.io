import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PET_IDLE_ACTIONS,PET_LISTEN_ACTIONS,petStateWeightMultiplier,petActionPool,choosePetAction} from '../assets/arcade/companion-actions.js';
import {chooseDailyAction,createDailyLife} from '../assets/arcade/companion-life.js';
import {createPetMusic} from '../assets/arcade/pet-music.js';
const calm={activity:'free',canWalk:true,chatter:false};
const neutral=Object.freeze({fullness:50,mood:50,energy:50,cleanliness:50});
const definitions=[...PET_IDLE_ACTIONS,...PET_LISTEN_ACTIONS];
const pool=(patch={},music=false,extra={})=>petActionPool({...calm,petState:{...neutral,...patch},...extra},{music});
const probability=(items,ids)=>items.filter(a=>ids.includes(a.id)).reduce((sum,a)=>sum+a.weight,0)/items.reduce((sum,a)=>sum+a.weight,0);
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
function clock(){let now=0,id=0;const timers=new Map();const setTimer=(fn,ms)=>{const key=++id;timers.set(key,{fn,due:now+ms});return key;};const advance=ms=>{const end=now+ms;let count=0;while(true){const entry=[...timers].sort((a,b)=>a[1].due-b[1].due)[0];if(!entry||entry[1].due>end)break;assert.ok(++count<2000);now=entry[1].due;timers.delete(entry[0]);entry[1].fn();}now=end;};return {now:()=>now,setTimer,clearTimer:key=>timers.delete(key),advance,timers};}

test('neutral or absent stats preserve every original weight and duration in both action pools',()=>{
 for(const music of [false,true]){const base=petActionPool(calm,{music});for(const petState of [undefined,null,{},neutral]){const actual=petActionPool({...calm,petState},{music});assert.deepEqual(actual,base);for(const action of actual)assert.equal(petStateWeightMultiplier(action.id,petState),1);}}
});
for(const music of [false,true]){
 const mode=music?'music':'silent';
 for(const [label,patch,ids] of [
  ['tired',{energy:0},['yawn','doze','sit']],
  ['energetic',{energy:100},['hop','walk','roll','bounce']],
  ['happy',{mood:100},['hop','roll','grimace','tail','bounce']],
  ['low mood',{mood:0},['look','sit','nuzzle']],
  ['needs washing',{cleanliness:0},['scratch','shake']],
  ['hungry',{fullness:0},['nuzzle','peek']],
  ['full',{fullness:100},['yawn','doze','sit']],
 ])test(`${mode}: ${label} increases the normalized chance of related gestures, not only raw weights`,()=>{
  const baseline=pool({},music),adjusted=pool(patch,music);assert.ok(probability(adjusted,ids)>probability(baseline,ids),label);
  for(const id of ids){const before=baseline.find(a=>a.id===id),after=adjusted.find(a=>a.id===id);if(before)assert.ok(after.weight>before.weight,id);}
 });
 test(`${mode}: low energy or hunger makes vigorous gestures less likely without removing them`,()=>{for(const patch of [{energy:0},{fullness:0}]){const base=pool({},music),next=pool(patch,music);assert.ok(probability(next,['hop','roll','walk','bounce','toy'])<probability(base,['hop','roll','walk','bounce','toy']));assert.equal(next.length,base.length);assert.ok(next.every(a=>a.weight>0));}});
 test(`${mode}: previous-action exclusions, toy equipment and walking restrictions still apply with extreme stats`,()=>{const petState={energy:0,mood:0,fullness:0,cleanliness:0};for(const lastAction of definitions.map(a=>a.id)){const context={...calm,petState,lastAction,activity:'stay',toy:'yarn'};const options={music};assert.ok(!petActionPool(context,options).some(a=>a.id===lastAction||a.id==='walk'));for(const r of [0,.1,.5,.9,1,NaN])assert.notEqual(choosePetAction(context,()=>r,options).id,lastAction);if(lastAction!=='toy')assert.ok(petActionPool(context,options).some(a=>a.id==='toy'));}assert.ok(!pool(petState,music,{toy:null}).some(a=>a.id==='toy'));});
}
test('state influences blend smoothly without a sudden jump at the neutral threshold',()=>{
 for(const [id,key,low] of [['yawn','energy',true],['doze','energy',true],['hop','energy',false],['tail','mood',false],['scratch','cleanliness',true],['peek','fullness',true]]){
  const values=Array.from({length:101},(_,value)=>petStateWeightMultiplier(id,{...neutral,[key]:value}));
  for(let i=1;i<values.length;i++){assert.ok(Math.abs(values[i]-values[i-1])<=.061);assert.ok(low?values[i]<=values[i-1]:values[i]>=values[i-1]);}
  assert.equal(values[50],1);
 }
});
test('all combinations keep bounded finite positive weights and preserve the frozen definitions',()=>{
 const before=JSON.stringify(definitions);let count=0;
 for(const energy of [0,25,50,75,100])for(const mood of [0,50,100])for(const fullness of [0,50,100])for(const cleanliness of [0,50,100]){
  const petState=Object.freeze({energy,mood,fullness,cleanliness});
  for(const action of definitions){const factor=petStateWeightMultiplier(action.id,petState);assert.ok(Number.isFinite(factor)&&factor>=.35&&factor<=4);}
  for(const music of [false,true]){const actions=petActionPool({...calm,petState},{music});for(const action of actions){assert.ok(Number.isFinite(action.weight)&&action.weight>0);assert.equal(action.duration,definitions.find(a=>a.id===action.id).duration);}assert.ok(Number.isFinite(probability(actions,['look'])));}
  count++;
 }
 assert.equal(count,135);assert.equal(JSON.stringify(definitions),before);assert.ok(definitions.every(Object.isFrozen));
});
test('out-of-range state values clamp and invalid or missing individual values are neutral, not coerced',()=>{
 for(const key of ['energy','mood','fullness','cleanliness'])for(const id of definitions.map(a=>a.id)){
  for(const bad of [undefined,null,NaN,Infinity,-Infinity,'0','100',true,{},[]])assert.equal(petStateWeightMultiplier(id,{...neutral,[key]:bad}),1);
  assert.equal(petStateWeightMultiplier(id,{...neutral,[key]:-300}),petStateWeightMultiplier(id,{...neutral,[key]:0}));
  assert.equal(petStateWeightMultiplier(id,{...neutral,[key]:300}),petStateWeightMultiplier(id,{...neutral,[key]:100}));
 }
 assert.equal(petStateWeightMultiplier('scratch',{energy:NaN,cleanliness:0}),3.5);
 for(const id of ['constructor','toString','__proto__','unknown',null])assert.equal(petStateWeightMultiplier(id,neutral),1);
});
test('combined state biases have an upper cap and a nonzero floor rather than canceling or monopolizing actions',()=>{
 assert.equal(petStateWeightMultiplier('doze',{energy:0,fullness:100}),4);
 assert.equal(petStateWeightMultiplier('hop',{energy:0,mood:0,fullness:0}),.35);
 assert.ok(petStateWeightMultiplier('hop',{energy:0,mood:100})<petStateWeightMultiplier('hop',{energy:100,mood:100}));
});
test('every adjusted weighted midpoint can still select its action in both pools',()=>{
 for(const music of [false,true])for(const patch of [{energy:0},{mood:100},{cleanliness:0},{fullness:0},{energy:0,mood:0,fullness:0,cleanliness:0}]){
  const context={...calm,petState:{...neutral,...patch}},items=petActionPool(context,{music}),total=items.reduce((n,a)=>n+a.weight,0);let sum=0;
  for(const a of items){assert.equal(choosePetAction(context,()=>(sum+a.weight/2)/total,{music}).id,a.id);sum+=a.weight;}
 }
});
test('stratified sampling reflects adjusted probabilities, with no statistical flaky test or save mutation',()=>{
 const context=Object.freeze({...calm,petState:Object.freeze({...neutral,energy:0})}),before=JSON.stringify(context);
 for(const music of [false,true]){const items=petActionPool(context,{music}),n=10000,counts=new Map();for(let i=0;i<n;i++){const id=choosePetAction(context,()=>(i+.5)/n,{music}).id;counts.set(id,(counts.get(id)??0)+1);}for(const a of items)assert.ok(Math.abs((counts.get(a.id)??0)/n-probability(items,[a.id]))<=2/n,a.id);}
 assert.equal(JSON.stringify(context),before);
});
for(const flag of ['sleeping','hidden','dragging','menuOpen','typing','gameView','reducedMotion'])test('state bias never bypasses '+flag+' guards',()=>{
 const context={...calm,petState:{energy:0,mood:0,fullness:0,cleanliness:0},[flag]:true};assert.equal(chooseDailyAction(context,()=>.3),null);
 const c=clock();let starts=0;const music=createPetMusic({...c,getContext:()=>context,chooseGesture:ctx=>choosePetAction(ctx,()=>.3,{music:true}),onStart:()=>starts++,onStop:()=>{}});music.setPlayback({source:'embed',status:'playing',playing:true});c.advance(5000);assert.equal(starts,0);music.dispose();assert.equal(c.timers.size,0);
});
test('ordinary routine reads new stats on its next draw but never rerolls an active gesture',()=>{
 const c=clock(),context={...calm,petState:{...neutral}},actions=[];
 const life=createDailyLife({...c,getContext:()=>context,random:()=>.3,onAction:kind=>actions.push(kind),onStop:()=>{}});life.start();c.advance(4550);assert.deepEqual(actions,['roll']);context.petState.energy=0;c.advance(2999);assert.deepEqual(actions,['roll']);c.advance(5851);assert.deepEqual(actions,['roll','yawn']);life.pause();assert.equal(c.timers.size,0);
});
test('mixed music reads current state on later draws and keeps the previous visual exclusion',()=>{
 const c=clock(),context={...calm,petState:{...neutral}},actions=[];let previous;
 const music=createPetMusic({...c,getContext:()=>context,random:()=>.23,chooseGesture:ctx=>choosePetAction(ctx,()=>.23,{music:true,lastAction:previous}),onStart:({variant})=>{actions.push(variant);previous=variant;},onStop:()=>{}});
 music.setPlayback({source:'embed',status:'playing',playing:true});assert.deepEqual(actions,['grimace']);context.petState.energy=0;music.sync();assert.deepEqual(actions,['grimace']);c.advance(9380);assert.deepEqual(actions,['grimace','yawn']);music.dispose();assert.equal(c.timers.size,0);
});
test('state adjustment stays presentation-only and the browser dependency chain is refreshed without reloading audio',()=>{
 const source=read('assets/arcade/companion-actions.js'),ui=read('assets/arcade/pet-companion.js'),html=read('index.html');
 assert.doesNotMatch(source,/store|localStorage|fetch\(|setInterval|Date\.|performance\.|\.update\(/);
 assert.match(ui,/petState: \{ fullness: pet.fullness, mood: pet.mood, energy: pet.energy, cleanliness: pet.cleanliness \}/);
 assert.match(ui,/companion-actions.js\?pet-state-v1/);assert.match(ui,/companion-life.js\?pet-theater-v1/);assert.match(ui,/pet-music.js\?pet-theater-v1/);
 assert.match(read('assets/arcade/companion-life.js'),/companion-actions.js\?pet-state-v1/);assert.match(read('assets/arcade/pet-music.js'),/companion-life.js\?pet-theater-v1/);
 assert.match(html,/app.js\?runtime-v1/);assert.match(read('assets/arcade/app.js'),/pet-ui.js\?runtime-v1/);assert.match(read('assets/arcade/pet-ui.js'),/pet-companion.js\?runtime-v1/);
 assert.match(html,/pet-gestures.css\?pet-gestures-v1/);assert.match(html,/精力低时更容易打哈欠/);
 const imports=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]).imports;
 assert.equal(imports['/assets/arcade/store.js'],'/assets/arcade/store.js?minesweeper-v1');assert.equal(imports['/assets/arcade/music.js'],'/assets/arcade/music.js?soundcloud-v1');
});
