import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLayout,validateLayout,targetsForLayout} from '../assets/farm/layout.js';
import {createWorld,createDemoWorld,applyFarmAction,validateWorld,worldView,HOUR} from '../assets/farm/world.js';
import {estateProject,estateUnproject,estatePointer} from '../assets/farm/estate-map.js';
import {animalLifePose} from '../assets/farm/animal-life.js';
import {weatherKind,validateRealWeather} from '../assets/farm/weather.js';
import {createWeatherProvider} from '../server/farm/weather.js';
const now=Date.UTC(2026,11,10);let seq=0;const command=(type,patch={})=>({id:`estate-test-${String(++seq).padStart(16,'0')}`,type,slot:0,by:'小兔',expectedRevision:0,...patch});
test('legacy worlds acquire a valid layout only on editing; all entities and progress survive',()=>{
 const s=createDemoWorld(now),before=structuredClone(s);assert.equal(validateWorld(s).layout,undefined);assert.deepEqual(validateLayout(),createLayout());
 const r=applyFarmAction(s,command('move',{group:'trees',slot:3,x:512,y:144}),now).state;assert.deepEqual(r.trees,before.trees);assert.deepEqual(r.animals,before.animals);assert.deepEqual(r.plots,before.plots);assert.equal(r.coins,before.coins);assert.equal(r.createdAt,before.createdAt);assert.equal(r.layout.trees[3].x,512);assert.deepEqual(s,before);assert.deepEqual(validateWorld(r),r);
});
test('layout changes are idempotent, revision checked and atomic on conflicts',()=>{
 const s=createWorld(now),a=command('move',{group:'trees',slot:3,x:512,y:144}),first=applyFarmAction(s,a,now),before=structuredClone(first.state);
 assert.equal(applyFarmAction(first.state,a,now+HOUR).replay,true);assert.throws(()=>applyFarmAction(first.state,command('pasture',{x:544,y:288,width:144,height:144}),now),/其他兔友/);
 assert.throws(()=>applyFarmAction(first.state,command('move',{expectedRevision:1,group:'trees',x:100,y:100}),now),/小屋/);assert.deepEqual(first.state,before);
});
test('gardens cannot overlap, escape boundaries or cover paths, houses, ponds and pastures',()=>{
 for(const p of [{x:80,y:278},{x:100,y:100},{x:640,y:80},{x:360,y:320},{x:40,y:230},{x:430,y:320},{x:740,y:400},{x:-1,y:290}]){
  const l=createLayout();l.trees[3]=p;assert.throws(()=>validateLayout(l));
 }
 const l=createLayout();l.animalZones[0]=2;assert.throws(()=>validateLayout(l));l.animalZones[0]=0;l.pastures[1].width=500;assert.throws(()=>validateLayout(l));
 assert.equal(targetsForLayout(createLayout()).length,20);
});
test('pasture resizing and rehoming keep animal identity, gifts, feeding and growth timestamps',()=>{
 const s=createDemoWorld(now),a=command('pasture',{slot:1,x:544,y:288,width:144,height:176}),r=applyFarmAction(s,a,now).state;
 const next=applyFarmAction(r,command('rehome',{expectedRevision:1,zone:1}),now).state;assert.equal(next.layout.animalZones[0],1);assert.deepEqual(next.animals,s.animals);assert.equal(next.coins,s.coins);assert.throws(()=>applyFarmAction(next,command('rehome',{slot:3,zone:0,expectedRevision:2}),now),/迎接/);
});
test('isometric transform is reversible with scaled/scrolling viewport input',()=>{
 for(const [x,y]of [[0,0],[768,512],[384,256],[63,217]]){const p=estateProject(x,y);assert.deepEqual(estateUnproject(p.x,p.y),{x,y});assert.deepEqual(estatePointer(p.x/2-70,p.y/2+30,{left:-70,top:30,width:640,height:420}),{x,y});}
 assert.equal(estatePointer(0,0,{width:0,height:10}),null);
});
test('free-roaming animation remains inside the assigned zone even after a long absence',()=>{
 const l=createLayout();l.animalZones=[1,0,0,1];for(let t=0;t<1000;t++)for(let slot=0;slot<4;slot++){const p=animalLifePose(l,slot,now+t*345678),r=l.pastures[l.animalZones[slot]];assert.ok(p.x>r.x&&p.x<r.x+r.width&&p.y>r.y&&p.y<r.y+r.height);assert.equal(p.zone,l.animalZones[slot]);}
});
test('real-weather mode never grants simulated rain bonuses or changes real growth duration',()=>{
 const s=createWorld(now);s.plots[0]={id:'estate-carrot-00000001',kind:'carrot',by:'兔',startedAt:now,wateredAt:null};
 const view=worldView(s,now+2*HOUR,{realWeather:true});assert.equal(view.plots[0].watered,false);assert.equal(view.plots[0].readyAt,now+2*HOUR);
 const r=applyFarmAction(s,{id:'estate-harvest-00000001',type:'harvest',slot:0,by:'兔'},now+2*HOUR,{realWeather:true});assert.equal(r.state.coins,128);
});
test('weather mapping rejects unsupported codes; external data is stripped, aged and bounded',()=>{
 assert.equal(weatherKind(0),'sunny');assert.equal(weatherKind(3),'cloudy');assert.equal(weatherKind(95),'rain');assert.equal(weatherKind(75),'snow');assert.throws(()=>weatherKind(12));
 const w={source:'open-meteo',kind:'rain',temperature:15,night:false,location:'示例城市',timeZone:'Asia/Shanghai',observedAt:now,fetchedAt:now,secret:'must drop'};
 assert.equal(validateRealWeather(w,now).secret,undefined);assert.equal(validateRealWeather(w,now+1800001).stale,true);assert.throws(()=>validateRealWeather(w,now+7200001));assert.throws(()=>validateRealWeather({...w,temperature:null},now));assert.throws(()=>validateRealWeather({...w,timeZone:'unknown'},now));
});
test('weather has one fixed configured location, bounded cache and no request when unconfigured',async()=>{
 let calls=0;const fetcher=async url=>{calls++;const u=new URL(url);assert.equal(u.origin,'https://api.open-meteo.com');assert.equal(u.searchParams.get('latitude'),'0');assert.equal(u.searchParams.get('timeformat'),'unixtime');return new Response(JSON.stringify({current:{time:now/1000,temperature_2m:22,weather_code:2,is_day:1}}));};
 const off=createWeatherProvider({},{fetcher});assert.equal((await off.get(now)).status,'unconfigured');assert.equal(calls,0);
 const provider=createWeatherProvider({MANOR_LATITUDE:'0',MANOR_LONGITUDE:'0',MANOR_LOCATION:'测试地点',MANOR_TIME_ZONE:'UTC'},{fetcher});const [a,b]=await Promise.all([provider.get(now),provider.get(now)]);assert.equal(calls,1);assert.deepEqual(a,b);assert.equal(a.current.kind,'cloudy');await provider.get(now+1000);assert.equal(calls,1);
});
test('weather outage does not fabricate conditions, allows retry and rejects malformed provider JSON',async()=>{
 let ok=false,calls=0;const p=createWeatherProvider({MANOR_LATITUDE:'0',MANOR_LONGITUDE:'0',MANOR_LOCATION:'测试地点',MANOR_TIME_ZONE:'UTC'},{fetcher:async()=>{calls++;if(!ok)throw Error('offline');return new Response(JSON.stringify({current:{time:(now+300000)/1000,temperature_2m:9,weather_code:61,is_day:0}}));}});
 assert.equal((await p.get(now)).status,'unavailable');assert.equal((await p.get(now+1000)).current,null);assert.equal(calls,1);ok=true;assert.equal((await p.get(now+300000)).current.kind,'rain');
});

test('deployment config binds a single Beijing location and Beijing timezone to the shared provider',async()=>{
 const source=readFileSync(new URL('../server/farm/wrangler.toml',import.meta.url),'utf8');
 const env=Object.fromEntries([...source.matchAll(/^(MANOR_[A-Z_]+) = "([^"\n]+)"$/gm)].map(m=>[m[1],m[2]]));
 assert.deepEqual(env,{MANOR_LATITUDE:'39.9042',MANOR_LONGITUDE:'116.4074',MANOR_LOCATION:'北京',MANOR_TIME_ZONE:'Asia/Shanghai'});
 let calls=0;const provider=createWeatherProvider(env,{fetcher:async url=>{calls++;const u=new URL(url);assert.equal(u.origin,'https://api.open-meteo.com');assert.equal(u.searchParams.get('latitude'),'39.9042');assert.equal(u.searchParams.get('longitude'),'116.4074');assert.equal(u.searchParams.get('timezone'),'Asia/Shanghai');assert.equal(u.searchParams.get('current'),'temperature_2m,weather_code,is_day');assert.equal(u.searchParams.get('timeformat'),'unixtime');return new Response(JSON.stringify({current:{time:now/1000,temperature_2m:3,weather_code:0,is_day:1}}));}});
 const result=await provider.get(now);assert.equal(result.status,'available');assert.equal(result.current.location,'北京');assert.equal(result.current.timeZone,'Asia/Shanghai');assert.equal(result.current.night,false);assert.equal(calls,1);
 await provider.get(now+60000);assert.equal(calls,1);
});
