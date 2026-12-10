import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{SharedFarm} from '../server/farm/worker.js';
import {GitHubArchive} from '../server/farm/github.js';
import {createWorld,createDemoWorld,validateWorld,applyFarmAction,FarmError,HOUR} from '../assets/farm/world.js';
const start=Date.UTC(2026,11,10),key='a'.repeat(64),sha='b'.repeat(40),origin='https://kabaneirui.github.io';
const action=(slot=1,id='server-action-00000001')=>({id,type:'plant',slot,kind:'carrot',by:'小兔'});
const internal=(path='/world',body)=>new Request('https://internal'+path,{method:body?'POST':'GET',headers:{'X-Farm-Client':key,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
function storageFixture(record) {
  const data=new Map(record?[['farm',structuredClone(record)]]:[]);let alarm=null,fail=null;const writes=[];
  return {data,writes,get:async k=>structuredClone(data.get(k)),put:async(k,v)=>{
    if(fail===k){fail=null;throw Error('disk');}data.set(k,structuredClone(v));writes.push(k);
  },getAlarm:async()=>alarm,setAlarm:async at=>{alarm=at;},failNext:k=>fail=k,fire:()=>alarm=null};
}
function archiveFixture() {
  const api={remote:{state:null,sha:null},reads:0,writes:[],failRead:false,failWrite:false,hold:null,lost:false};
  api.read=async()=>{api.reads++;if(api.failRead)throw new FarmError('offline',503);return structuredClone(api.remote);};
  api.write=async(state,old)=>{if(api.hold)await api.hold;if(api.failWrite)throw new FarmError('offline',503);api.writes.push({state:structuredClone(state),sha:old});api.remote={state:structuredClone(state),sha};if(api.lost){api.lost=false;throw Error('response lost');}return sha;};
  return api;
}
async function fixture({state,backup,archive=archiveFixture(),storage,env={}}={}) {
  storage ||= storageFixture(state?{state,backup:backup||{sha:null,revision:-1,lastAt:null,failures:0,error:null}}:null);
  let time=start;const ctx={storage,blockConcurrencyWhile:fn=>fn()};
  const farm=new SharedFarm(ctx,env,{archive,clock:()=>time});await farm.ready;
  return {farm,storage,archive,setTime:t=>time=t,get:()=>farm.fetch(internal()),post:a=>farm.fetch(internal('/action',a))};
}
test('one initial world is durably persisted and honestly awaits its first GitHub archive',async()=>{
  const f=await fixture(),r=await f.get(),data=await r.json();assert.equal(r.status,200);assert.equal(data.state.coins,120);assert.equal(data.backup.status,'pending');
  assert.equal(f.storage.data.get('farm').state.revision,0);assert.equal(await f.storage.getAlarm(),start+60000);assert.equal(data.state.receipts.length,0);
});
test('concurrent visitors serialize same-slot planting: one charge, one conflict',async()=>{
  const f=await fixture(),responses=await Promise.all([f.post(action()),f.post(action(1,'server-action-00000002'))]);assert.deepEqual(responses.map(r=>r.status),[200,409]);
  const data=await (await f.get()).json();assert.equal(data.state.coins,118);assert.equal(data.state.revision,1);assert.equal(f.storage.data.get('farm').state.revision,1);
});
test('concurrent duplicate request IDs give two acknowledgements but one durable mutation',async()=>{
  const f=await fixture(),rs=await Promise.all([f.post(action()),f.post(action())]);const data=await Promise.all(rs.map(r=>r.json()));
  assert.equal(data[0].replay,false);assert.equal(data[1].replay,true);assert.equal(data[1].state.revision,1);assert.equal(data[1].state.coins,118);
});
test('concurrent harvests pay exactly once and all money enters the shared world',async()=>{
  const f=await fixture({state:createDemoWorld(start)}),a={id:'harvest-action-00000001',type:'harvest',slot:0,by:'兔'};
  const rs=await Promise.all([f.post(a),f.post({...a,id:'harvest-action-00000002'})]);assert.deepEqual(rs.map(r=>r.status),[200,409]);
  const s=(await (await f.get()).json()).state;assert.equal(s.harvests,1);assert.equal(s.coins,130);
});
test('storage failures never announce success or replace the in-memory confirmed state',async()=>{
  const f=await fixture();f.storage.failNext('farm');const r=await f.post(action());assert.equal(r.status,503);
  assert.equal(f.storage.data.get('farm').state.revision,0);assert.equal((await (await f.get()).json()).state.revision,0);
  assert.equal((await f.post(action())).status,200);assert.equal((await (await f.get()).json()).state.revision,1);
});
test('restarting the Durable Object restores receipts and pending alarms instead of a new world',async()=>{
  const f=await fixture();await f.post(action());const again=await fixture({storage:f.storage,archive:f.archive});const r=await again.post(action());
  const data=await r.json();assert.equal(data.replay,true);assert.equal(data.state.coins,118);assert.equal(data.state.revision,1);
});
test('a healthy GitHub archive restores the same world if no durable record exists',async()=>{
  const archive=archiveFixture();archive.remote={state:createDemoWorld(start),sha};const f=await fixture({archive});const data=await (await f.get()).json();
  assert.ok(data.state.plots[0]);assert.equal(data.backup.status,'synced');assert.equal(await f.storage.getAlarm(),null);
});
test('unreadable GitHub or malformed durable saves fail closed, never resetting live state',async()=>{
  const archive=archiveFixture();archive.failRead=true;const storage=storageFixture();await assert.rejects(fixture({archive,storage}));assert.equal(storage.data.has('farm'),false);
  const bad=storageFixture({state:{schema:9},backup:{}});await assert.rejects(fixture({storage:bad}));assert.deepEqual(bad.data.get('farm').state,{schema:9});
});
test('backups batch multiple actions, contain canonical state, and repeated alarms do not duplicate commits',async()=>{
  const f=await fixture();await f.post(action(1));await f.post(action(2,'server-action-00000002'));f.storage.fire();await Promise.all([f.farm.alarm(),f.farm.alarm()]);
  assert.equal(f.archive.writes.length,1);assert.equal(f.archive.writes[0].state.revision,2);assert.ok(f.archive.writes[0].state.receipts.length);
  assert.equal(f.archive.writes[0].state.weather,undefined);assert.equal((await (await f.get()).json()).backup.status,'synced');await f.farm.alarm();assert.equal(f.archive.writes.length,1);
});
test('a lost GitHub PUT acknowledgement is reconciled without committing the same snapshot twice',async()=>{
  const f=await fixture();await f.post(action());f.archive.lost=true;f.storage.fire();await f.farm.alarm();assert.equal(f.archive.writes.length,1);
  assert.equal((await (await f.get()).json()).backup.status,'error');f.storage.fire();await f.farm.alarm();assert.equal(f.archive.writes.length,1);assert.equal((await (await f.get()).json()).backup.status,'synced');
});
test('external GitHub edits conflict instead of being overwritten; failure retains durable world and backoff',async()=>{
  const f=await fixture();await f.post(action());f.archive.remote={state:createWorld(start),sha};f.storage.fire();await f.farm.alarm();
  assert.equal(f.archive.writes.length,0);assert.equal(f.storage.data.get('farm').state.revision,1);assert.equal((await (await f.get()).json()).backup.status,'error');
  assert.equal(await f.storage.getAlarm(),start+120000);assert.equal(f.storage.data.get('farm').backup.revision,-1);
});
test('accepted actions following an in-flight archive remain pending, not falsely marked synced',async()=>{
  const f=await fixture();await f.post(action());let release;f.archive.hold=new Promise(r=>release=r);f.storage.fire();const archive=f.farm.alarm();
  await new Promise(r=>setImmediate(r));const later=await f.post(action(2,'server-action-00000002'));const acknowledged=await later.json();assert.equal(acknowledged.state.revision,2);assert.equal(acknowledged.backup.status,'pending');release();await archive;const data=await (await f.get()).json();
  assert.equal(data.state.revision,2);assert.equal(data.backup.revision,1);assert.equal(data.backup.status,'pending');assert.equal(f.archive.remote.state.revision,1);assert.equal(await f.storage.getAlarm(),start+60000);
});
test('public payload contains no token, IP fingerprints or private archive SHA',async()=>{
  const f=await fixture();await f.post(action());const text=await (await f.get()).text();assert.ok(!text.includes(key));assert.ok(!text.includes('sha'));assert.ok(!text.includes('TOKEN'));assert.ok(!text.includes('clients'));
});
test('per-client limits survive object restart and reset at the next minute',async()=>{
  const f=await fixture();for(let i=0;i<24;i++)assert.equal((await f.post(action())).status,200);assert.equal((await f.post(action())).status,429);
  const again=await fixture({storage:f.storage,archive:f.archive});assert.equal((await again.post(action())).status,429);again.setTime(start+60000);assert.equal((await again.post(action())).status,200);
});
test('server ignores whole-save writes and supplied clocks; blocked requests leave state unchanged',async()=>{
  const f=await fixture();assert.equal((await f.post({...action(),now:start+10*HOUR})).status,400);assert.equal((await f.post({state:createDemoWorld(start)})).status,400);
  assert.equal((await (await f.get()).json()).state.revision,0);
});
const env={ALLOWED_ORIGINS:origin,RATE_LIMIT_SALT:'private-salt-longer-than-thirty-two-chars',FARM:{idFromName:n=>n,get:()=>({fetch:async req=>new Response(JSON.stringify({path:new URL(req.url).pathname,key:req.headers.get('X-Farm-Client'),body:req.method==='POST'?await req.json():null}))})}};
const outer=(path,method='GET',body,headers={})=>new Request('https://farm.example'+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1',...(body?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:typeof body==='string'?body:JSON.stringify(body)}:{})});
test('outer Worker routes one shared object and only gives CORS to configured exact origins',async()=>{
  const r=await worker.fetch(outer('/world'),env),data=await r.json();assert.equal(r.status,200);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);assert.match(data.key,/^[a-f0-9]{64}$/);assert.ok(!data.key.includes('192.0.2'));
  const bad=await worker.fetch(outer('/world','GET',null,{Origin:'https://evil.example'}),env);assert.equal(bad.status,403);assert.equal(bad.headers.get('Access-Control-Allow-Origin'),null);
  const pre=await worker.fetch(outer('/action','OPTIONS'),env);assert.equal(pre.status,204);assert.match(pre.headers.get('Access-Control-Allow-Methods'),/POST/);
});
for(const [path,method,body,headers,status] of [
  ['/upload','POST',action(),{},404],['/world','POST',action(),{},405],['/action','GET',null,{},405],
  ['/action','POST',action(),{Origin:''},403],['/action','POST','a'.repeat(3000),{},413],
  ['/action','POST',action(),{'Content-Type':'text/plain'},415],['/action','POST','not json',{},400],
  ['/action','POST',{...action(),timestamp:start},{},400],
])test(`outer Worker rejects ${path} ${method} / ${status}`,async()=>assert.equal((await worker.fetch(outer(path,method,body,headers),env)).status,status));
test('missing backend rate secret fails closed and never includes configuration values in errors',async()=>{
  const r=await worker.fetch(outer('/world'),{...env,RATE_LIMIT_SALT:null});assert.equal(r.status,503);assert.ok(!(await r.text()).includes('private-salt'));
});
const ghEnv={GITHUB_OWNER:'kabaneirui',GITHUB_REPO:'kabaneirui.github.io',GITHUB_BRANCH:'farm-save',GITHUB_PATH:'world.json',GITHUB_TOKEN:'backend-only-secret'};
const fileReply=s=>new Response(JSON.stringify({type:'file',encoding:'base64',sha,size:10000,content:Buffer.from(JSON.stringify(s)).toString('base64')}));
test('GitHub adapter reads UTF-8, fixed branch and validated canonical state',async()=>{
  const calls=[];const g=new GitHubArchive(ghEnv,async(url,init)=>{calls.push({url,init});return fileReply(createDemoWorld(start));});const remote=await g.read();assert.equal(remote.state.animals[0].by,'示例小兔');assert.equal(remote.sha,sha);assert.match(calls[0].url,/ref=farm-save$/);assert.equal(calls[0].init.headers.Authorization,'Bearer backend-only-secret');
});
test('GitHub fetch is called without an archive receiver, as required by native Worker fetch',async()=>{
  let calls=0;
  const g=new GitHubArchive(ghEnv,async function(url,init){
    assert.equal(this,undefined,'native fetch must not receive GitHubArchive as its this value');
    calls++;
    return init.method==='PUT'?new Response(JSON.stringify({content:{sha}})):fileReply(createWorld(start));
  });
  assert.equal((await g.read()).state.revision,0);
  assert.equal(await g.write(createWorld(start),sha),sha);
  assert.equal(calls,2);
});
test('GitHub missing file is new only after verifying the existing branch',async()=>{
  const calls=[];const g=new GitHubArchive(ghEnv,async url=>{calls.push(url);return new Response('{}',{status:url.includes('/branches/')?200:404});});assert.deepEqual(await g.read(),{state:null,sha:null});assert.equal(calls.length,2);
  const bad=new GitHubArchive(ghEnv,async()=>new Response('{}',{status:404}));await assert.rejects(bad.read());
});
test('GitHub malformed or oversized save fails closed without writes',async()=>{
  for(const payload of [{metadata:'x'.repeat(300000)},{type:'dir'},{type:'file',encoding:'base64',sha,size:999999,content:'a'}, {type:'file',encoding:'base64',sha,size:10,content:btoa('bad')}]){
    const g=new GitHubArchive(ghEnv,async()=>new Response(JSON.stringify(payload)));await assert.rejects(g.read());
  }
});
test('GitHub PUT supplies SHA, branch, bounded UTF-8 content and never accepts caller-chosen repo',async()=>{
  let request;const g=new GitHubArchive(ghEnv,async(url,init)=>{request={url,...JSON.parse(init.body)};return new Response(JSON.stringify({content:{sha}}));});
  assert.equal(await g.write(createDemoWorld(start),sha),sha);assert.equal(request.sha,sha);assert.equal(request.branch,'farm-save');assert.equal(request.url,'https://api.github.com/repos/kabaneirui/kabaneirui.github.io/contents/world.json');assert.deepEqual(validateWorld(JSON.parse(Buffer.from(request.content,'base64').toString())),createDemoWorld(start));
});
test('GitHub write conflicts and ambiguous replies do not claim successful archival',async()=>{
  for(const status of [409,422,403,429,500]){const g=new GitHubArchive(ghEnv,async()=>new Response('{}',{status}));await assert.rejects(g.write(createWorld(start),null));}
  const g=new GitHubArchive(ghEnv,async()=>new Response('{}'));await assert.rejects(g.write(createWorld(start),null));assert.throws(()=>new GitHubArchive({...ghEnv,GITHUB_TOKEN:null}));
});
test('layout upgrades survive durable restart and GitHub archive without changing existing entities',async()=>{
 const original=createDemoWorld(start),f=await fixture({state:original}),a={id:'server-layout-00000001',type:'move',group:'trees',slot:3,x:512,y:144,by:'兔',expectedRevision:0};
 const response=await f.post(a),data=await response.json();assert.equal(response.status,200);assert.equal(data.capabilities.layout,1);assert.equal(data.realWeather.status,'unconfigured');assert.equal(data.state.layout.trees[3].x,512);assert.deepEqual(f.storage.data.get('farm').state.trees,original.trees);
 const again=await fixture({storage:f.storage,archive:f.archive});const replay=await (await again.post(a)).json();assert.equal(replay.replay,true);assert.equal(replay.state.revision,1);assert.equal(replay.state.coins,original.coins);await again.farm.alarm();assert.equal(f.archive.writes[0].state.layout.trees[3].x,512);
});
test('simultaneous layout editors conflict rather than overwrite the same world version',async()=>{
 const f=await fixture(),a={id:'server-layout-00000002',type:'move',group:'trees',slot:3,x:512,y:144,by:'兔',expectedRevision:0};
 const rs=await Promise.all([f.post(a),f.post({...a,id:'server-layout-00000003',slot:2,x:400,y:152})]);assert.deepEqual(rs.map(r=>r.status),[200,409]);assert.equal(f.storage.data.get('farm').state.layout.trees[3].x,512);assert.equal(f.storage.data.get('farm').state.layout.trees[2].x,384);
});

test('shared decorations serialize simultaneous edits and retain receipts through durable restart and GitHub archive',async()=>{
 const original=createDemoWorld(start),f=await fixture({state:original}),a={id:'server-decorate-000001',type:'decorate',slot:0,kind:'bench',x:32,y:416,rotation:1,by:'兔',expectedRevision:0};
 const rs=await Promise.all([f.post(a),f.post({...a,id:'server-decorate-000002',slot:1,kind:'lamp'})]);assert.deepEqual(rs.map(r=>r.status),[200,409]);const first=await rs[0].json();assert.equal(first.capabilities.decorations,1);assert.equal(first.state.coins,original.coins);
 const again=await fixture({storage:f.storage,archive:f.archive});const replay=await (await again.post(a)).json();assert.equal(replay.replay,true);assert.equal(replay.state.revision,1);assert.equal(replay.state.decorations.items[0].id,a.id);
 f.storage.fire();await again.farm.alarm();const archived=f.archive.writes[0].state;assert.equal(archived.decorations.items[0].rotation,1);assert.equal(archived.decorations.items.length,24);for(const field of ['plots','trees','animals','coins'])assert.deepEqual(archived[field],original[field]);assert.equal(archived.weather,undefined);
 const restoredArchive=archiveFixture();restoredArchive.remote={state:archived,sha};const restored=await fixture({archive:restoredArchive});assert.equal((await (await restored.get()).json()).state.decorations.items[0].id,a.id);
});
test('decorated worlds reject conflicting moves and failed storage writes without losing existing decoration',async()=>{
 const f=await fixture(),a={id:'server-decorate-000003',type:'decorate',slot:0,kind:'pot',x:32,y:416,rotation:0,by:'兔',expectedRevision:0};assert.equal((await f.post(a)).status,200);const before=structuredClone(f.storage.data.get('farm').state);
 const move={id:'server-decorate-move-00001',type:'redecorate',slot:0,x:240,y:32,rotation:1,by:'兔',expectedRevision:1};f.storage.failNext('farm');assert.equal((await f.post(move)).status,503);assert.deepEqual(f.storage.data.get('farm').state,before);assert.equal((await f.post(move)).status,200);
 assert.equal((await f.post({id:'server-decorate-remove-0001',type:'undecorate',slot:0,by:'兔',expectedRevision:2})).status,200);assert.equal(f.storage.data.get('farm').state.decorations.items[0],null);assert.equal(f.storage.data.get('farm').state.coins,120);
});

test('shared indoor furniture persists through restart, receipts, GitHub archive and archive recovery',async()=>{
 const original=createDemoWorld(start),f=await fixture({state:original}),a={id:'server-furnish-00000001',type:'furnish',slot:0,x:128,y:128,by:'兔',expectedRevision:0};const response=await f.post(a),data=await response.json();assert.equal(response.status,200);assert.equal(data.capabilities.cottageLayout,1);assert.equal(data.state.cottageLayout.positions.length,6);
 const again=await fixture({storage:f.storage,archive:f.archive}),replay=await (await again.post(a)).json();assert.equal(replay.replay,true);assert.equal(replay.state.revision,1);f.storage.fire();await again.farm.alarm();const archived=f.archive.writes[0].state;assert.equal(archived.cottageLayout.positions[0].x,128);for(const field of ['plots','trees','animals','coins','schema'])assert.deepEqual(archived[field],original[field]);assert.equal(archived.weather,undefined);
 const archive=archiveFixture();archive.remote={state:archived,sha};const restored=await fixture({archive});assert.equal((await (await restored.get()).json()).state.cottageLayout.positions[0].x,128);assert.equal((await (await restored.post(a)).json()).replay,true);
});
test('simultaneous indoor editors conflict; failed storage and invalid positions never change confirmed state',async()=>{
 const f=await fixture(),a={id:'server-furnish-00000002',type:'furnish',slot:0,x:128,y:128,by:'兔',expectedRevision:0};const rs=await Promise.all([f.post(a),f.post({...a,id:'server-furnish-00000003',slot:3,x:240,y:304})]);assert.deepEqual(rs.map(r=>r.status),[200,409]);const before=structuredClone(f.storage.data.get('farm').state),next={...a,id:'server-furnish-00000004',slot:3,x:240,y:304,expectedRevision:1};
 f.storage.failNext('farm');assert.equal((await f.post(next)).status,503);assert.deepEqual((await (await f.get()).json()).state.cottageLayout,before.cottageLayout);assert.deepEqual(f.storage.data.get('farm').state,before);assert.equal((await f.post({...next,id:'server-furnish-00000005',x:432,y:128})).status,409);assert.deepEqual(f.storage.data.get('farm').state,before);assert.equal((await f.post(next)).status,200);assert.equal(f.storage.data.get('farm').state.revision,2);
});
test('ordinary shared care preserves room furniture and old archives remain field-free until an indoor edit',async()=>{
 const f=await fixture({state:createDemoWorld(start)});await f.post(action());assert.equal(f.storage.data.get('farm').state.cottageLayout,undefined);assert.equal((await f.post({id:'server-furnish-00000006',type:'furnish',slot:3,x:240,y:304,by:'兔',expectedRevision:1})).status,200);const layout=structuredClone(f.storage.data.get('farm').state.cottageLayout);await f.post(action(5,'server-room-care-00001'));assert.deepEqual(f.storage.data.get('farm').state.cottageLayout,layout);assert.equal(f.storage.data.get('farm').state.plots[5].kind,'carrot');
});
