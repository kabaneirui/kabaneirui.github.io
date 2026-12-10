import test from 'node:test';
import assert from 'node:assert/strict';
import {createFarmClient,FARM_DEMO_KEY} from '../assets/farm/client.js';
import {createWorld,createDemoWorld,applyFarmAction,worldView,HOUR} from '../assets/farm/world.js';
const start=Date.UTC(2026,11,10),action={id:'client-action-00000001',type:'plant',slot:1,kind:'carrot',by:'小兔'};
const reply=(state,time=start)=>new Response(JSON.stringify({state:worldView(state,time),serverTime:time,backup:{status:'pending',revision:-1}}));
const memory=()=>{const data=new Map();return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};};
test('default is disconnected, never reads a personal arcade save or silently creates shared state',async()=>{
  let calls=0;const c=createFarmClient({fetcher:()=>calls++,clock:()=>start});assert.equal(c.get().mode,'disconnected');assert.equal(c.get().state,null);
  assert.equal(await c.refresh(),null);await assert.rejects(c.act(action));assert.equal(calls,0);
});
test('demo requires opt-in, persists samples and actions and survives reload separately',async()=>{
  const storage=memory();storage.setItem('march-rabbit:arcade:v1','unrelated');const c=createFarmClient({storage,clock:()=>start});
  c.demo();assert.equal(c.get().mode,'demo');assert.ok(storage.data.has(FARM_DEMO_KEY));await c.act(action);assert.equal(c.get().state.plots[1].kind,'carrot');
  const next=createFarmClient({storage,clock:()=>start});next.demo();assert.equal(next.get().state.revision,1);assert.equal(storage.getItem('march-rabbit:arcade:v1'),'unrelated');
});
test('corrupt demo and forbidden storage are never auto-overwritten',()=>{
  const storage=memory();storage.setItem(FARM_DEMO_KEY,'broken');const c=createFarmClient({storage,clock:()=>start});assert.throws(()=>c.demo());assert.equal(c.get().state,null);assert.equal(storage.getItem(FARM_DEMO_KEY),'broken');
  const fail={getItem:()=>null,setItem:()=>{throw Error('quota');}},d=createFarmClient({storage:fail,clock:()=>start});assert.throws(()=>d.demo());assert.equal(d.get().mode,'disconnected');
});
test('demo persistence failure after successful initialization leaves state atomic',async()=>{
  const storage=memory(),c=createFarmClient({storage,clock:()=>start});c.demo();const before=c.get().state;storage.setItem=()=>{throw Error('quota');};
  await assert.rejects(c.act(action));assert.deepEqual(c.get().state,before);assert.equal(c.get().busy,false);
});
test('demo without storage is honestly session-only; rolled-back clocks reject actions',async()=>{
  let time=start;const c=createFarmClient({clock:()=>time});c.demo();assert.equal(c.get().persistent,false);time-=1;await assert.rejects(c.act(action));
});
for(const base of ['http://example.com','https://token@example.com','https://example.com/?secret=x','https://example.com/#key','ftp://localhost'])
  test('unsafe API URL rejected: '+base,()=>assert.throws(()=>createFarmClient({base})));
test('shared mode uses server time + monotonic elapsed, not a visitor-adjustable wall clock',async()=>{
  let elapsed=0,wall=start+100*HOUR;const c=createFarmClient({base:'https://farm.example',clock:()=>wall,mono:()=>elapsed,fetcher:async()=>reply(createWorld(start))});
  await c.refresh();assert.equal(c.get().now,start);elapsed=30000;wall-=1000*HOUR;assert.equal(c.get().now,start+30000);
  await c.refresh();assert.equal(c.get().now,start+30000);assert.throws(()=>c.demo());
});
test('shared failure never enables demo or mutates prior confirmed state; retry keeps request ID',async()=>{
  let fail=false;const bodies=[];let s=createDemoWorld(start);const c=createFarmClient({base:'https://farm.example',mono:()=>0,fetcher:async(url,init)=>{
    if(url.endsWith('/world'))return reply(s);bodies.push(JSON.parse(init.body));if(fail)throw Error('offline');s=applyFarmAction(s,JSON.parse(init.body),start).state;return reply(s);
  }});await c.refresh();const before=c.get().state;fail=true;await assert.rejects(c.act(action));assert.deepEqual(c.get().state,before);assert.equal(c.get().mode,'shared');
  fail=false;await c.act(action);assert.equal(c.get().state.revision,1);assert.equal(bodies[0].id,bodies[1].id);
});
test('a stale poll arriving after an action does not roll back the shared revision',async()=>{
  let complete,polls=0;const s=createDemoWorld(start),newer=applyFarmAction(s,action,start).state;
  const c=createFarmClient({base:'https://farm.example',mono:()=>0,fetcher:async url=>{
    if(url.endsWith('/action'))return reply(newer);if(++polls===1)return reply(s);return new Promise(resolve=>complete=resolve);
  }});await c.refresh();const pending=c.refresh();await c.act(action);complete(reply(s));await pending;assert.equal(c.get().state.revision,1);
});
test('busy prevents simultaneous actions and polling; successful acknowledgements are not optimistic',async()=>{
  let complete;const s=createDemoWorld(start);const c=createFarmClient({base:'https://farm.example',mono:()=>0,fetcher:async url=>url.endsWith('/world')?reply(s):new Promise(resolve=>complete=resolve)});
  await c.refresh();const pending=c.act(action);assert.equal(c.get().busy,true);assert.equal(c.get().state.revision,0);
  await assert.rejects(c.act(action));assert.equal(await c.refresh(),null);complete(reply(applyFarmAction(s,action,start).state));await pending;assert.equal(c.get().busy,false);
});
test('malformed state or server time never replaces confirmed snapshot',async()=>{
  const c=createFarmClient({base:'https://farm.example',fetcher:async()=>new Response(JSON.stringify({state:createWorld(start),serverTime:start-1}))});
  await assert.rejects(c.refresh());assert.equal(c.get().state,null);
});
