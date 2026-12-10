import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSoundCloudSession} from '../assets/arcade/soundcloud-player.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const Events={READY:'ready',PLAY:'play',PAUSE:'pause',FINISH:'finish',ERROR:'error'};
function gestures(){const listeners=new Map();return {listeners,addEventListener:(k,fn)=>listeners.set(k,fn),removeEventListener:(k,fn)=>{if(listeners.get(k)===fn)listeners.delete(k);},fire(type,extra={}){listeners.get(type)?.({type,isTrusted:true,target:{closest:()=>null},...extra});}};}
function setup(t,{autoplay=true,loadApi,play,isPaused,activationTarget,bind}={}){
  const events=new Map(),states=[],jobs=new Map(),calls={create:0,play:0,pause:0,unbind:0};let seq=0;
  const frame={},widget={bind(name,fn){if(bind)bind(name);events.set(name,fn);},unbind(name){calls.unbind++;events.delete(name);},play(){calls.play++;return play?.();},pause(){calls.pause++;},isPaused:fn=>isPaused?isPaused(fn):fn(true)};
  const api=f=>{assert.equal(f,frame);calls.create++;return widget;};api.Events=Events;
  const session=createSoundCloudSession({loadApi:loadApi??(()=>Promise.resolve(api)),frame,autoplay,notify:s=>states.push(s),activationTarget,schedule:(fn,ms)=>{const id=++seq;jobs.set(id,{fn,ms});return id;},cancel:id=>jobs.delete(id)});
  t.after(()=>session.dispose());return {session,events,states,jobs,calls,api,fire:name=>events.get(name)?.(),run(ms){for(const [id,job]of jobs)if(job.ms===ms){jobs.delete(id);job.fn();}}};
}
test('SoundCloud waits for ready and tries once; readiness or play command is not actual playback',async t=>{
  const s=setup(t);await tick();assert.equal(s.calls.create,1);assert.equal(s.calls.play,0);assert.deepEqual([...s.events.keys()],['ready']);s.fire('ready');s.fire('ready');assert.equal(s.calls.play,1);assert.equal(s.states.at(-1).status,'trying');assert.equal(s.states.some(x=>x.status==='playing'),false);
});
test('only PLAY or a boolean real-state query confirms playback',async t=>{
  const s=setup(t);await tick();s.fire('ready');s.fire('play');assert.equal(s.states.at(-1).status,'playing');assert.equal(s.states.at(-1).canPlay,false);s.run(6000);assert.equal(s.states.at(-1).status,'playing');
  const queried=setup(t,{isPaused:fn=>fn(false)});await tick();queried.fire('ready');assert.equal(queried.states.at(-1).status,'playing');
});
test('invalid isPaused values do not fabricate playback',async t=>{
  const s=setup(t,{isPaused:fn=>fn('false')});await tick();s.fire('ready');assert.equal(s.states.at(-1).status,'trying');s.run(6000);assert.equal(s.states.at(-1).status,'manual');
});
test('explicitly disabled autoplay sends no play and attaches no gesture listeners',async t=>{
  const target=gestures(),s=setup(t,{autoplay:false,activationTarget:target});await tick();s.fire('ready');target.fire('click');assert.equal(s.calls.play,0);assert.equal(target.listeners.size,0);assert.equal(s.states.at(-1).status,'ready');
});
test('trusted first page interaction retries once; synthetic and unsafe actions do not consume it',async t=>{
  const target=gestures(),s=setup(t,{activationTarget:target});await tick();s.fire('ready');target.fire('click',{isTrusted:false});target.fire('keydown',{key:'Shift'});target.fire('keydown',{key:' ',repeat:true});target.fire('keydown',{key:'Enter',metaKey:true});target.fire('click',{target:{closest:()=>({})}});assert.equal(s.calls.play,1);target.fire('keydown',{key:'Enter'});target.fire('click');assert.equal(s.calls.play,2);assert.equal(target.listeners.size,0);
});
test('clicks before ready are not queued or turned into delayed synthetic activation',async t=>{
  const target=gestures(),s=setup(t,{activationTarget:target});target.fire('click');await tick();target.fire('click');s.fire('ready');assert.equal(s.calls.play,1);target.fire('click');assert.equal(s.calls.play,2);
});
test('unconfirmed playback falls back after bounded timeout without a retry loop',async t=>{
  const s=setup(t);await tick();s.fire('ready');s.run(6000);assert.equal(s.states.at(-1).status,'manual');assert.equal(s.calls.play,1);assert.equal(s.jobs.size,0);
});
test('manual play retries the same widget, handles synchronous and asynchronous rejections',async t=>{
  for(const play of [()=>{throw Error('blocked');},()=>Promise.reject(Error('blocked'))]){const s=setup(t,{play});await tick();s.fire('ready');await tick();assert.equal(s.states.at(-1).status,'manual');assert.equal(s.session.play(),true);await tick();assert.equal(s.calls.play,2);assert.equal(s.calls.create,1);}
});
test('late errors from the first request cannot overwrite a newer gesture attempt',async t=>{
  let reject,calls=0;const target=gestures(),s=setup(t,{activationTarget:target,play:()=>++calls===1?new Promise((_,r)=>reject=r):undefined});await tick();s.fire('ready');target.fire('click');reject(Error('old'));await tick();assert.equal(s.states.at(-1).status,'trying');assert.equal(s.calls.play,2);
});
test('paused or finished playback never restarts from a later page click',async t=>{
  const target=gestures(),s=setup(t,{activationTarget:target});await tick();s.fire('ready');s.fire('play');s.fire('pause');target.fire('click');assert.equal(s.states.at(-1).status,'paused');s.fire('finish');target.fire('click');assert.equal(s.states.at(-1).status,'ended');assert.equal(s.calls.play,1);
});
test('stale state queries cannot turn a pause into a false playing claim',async t=>{
  let callback;const s=setup(t,{isPaused:fn=>callback=fn});await tick();s.fire('ready');s.fire('pause');callback(false);assert.equal(s.states.at(-1).status,'manual');
});
test('stop before SDK resolves prevents late widget construction and playback',async t=>{
  let resolve;const s=setup(t,{loadApi:()=>new Promise(r=>resolve=r)});await tick();s.session.dispose();resolve(s.api);await tick();assert.equal(s.calls.create,0);assert.equal(s.calls.play,0);assert.equal(s.jobs.size,0);
});
test('stop before ready unbinds, pauses once and cannot be revived by saved callbacks',async t=>{
  const target=gestures(),s=setup(t,{activationTarget:target});await tick();const ready=s.events.get('ready'),count=s.states.length;s.session.dispose();s.session.dispose();ready();target.fire('click');assert.equal(s.calls.pause,1);assert.equal(s.calls.unbind,1);assert.equal(s.calls.play,0);assert.equal(s.events.size,0);assert.equal(s.states.length,count);assert.equal(target.listeners.size,0);
});
test('stop after ready cancels late PLAY, timer, query and manual play',async t=>{
  let query;const s=setup(t,{isPaused:fn=>query=fn});await tick();s.fire('ready');const play=s.events.get('play'),count=s.states.length;s.session.dispose();play();query(false);s.run(6000);assert.equal(s.session.play(),false);assert.equal(s.states.length,count);assert.equal(s.calls.unbind,5);assert.equal(s.calls.pause,1);
});
test('SDK failure or readiness timeout retains native frame without reloading or retrying',async t=>{
  const s=setup(t,{loadApi:()=>Promise.reject(Error('offline'))});await tick();assert.equal(s.states.at(-1).status,'manual');assert.equal(s.calls.play,0);assert.equal(s.jobs.size,0);
  const timeout=setup(t);await tick();const ready=timeout.events.get('ready');timeout.run(18000);ready();assert.equal(timeout.states.at(-1).status,'manual');assert.equal(timeout.calls.play,0);
});
test('a broken event binding and widget ERROR have bounded cleanup',async t=>{
  const broken=setup(t,{bind:name=>{if(name==='play')throw Error('binding');}});await tick();broken.fire('ready');assert.equal(broken.states.at(-1).status,'manual');assert.equal(broken.calls.play,0);
  const s=setup(t);await tick();s.fire('ready');s.fire('error');assert.equal(s.states.at(-1).status,'manual');assert.equal(s.session.play(),false);assert.equal(s.events.size,0);
});
test('SoundCloud loader uses only the official widget API and never downloads audio or proxies playback',()=>{
  const src=readFileSync(new URL('../assets/arcade/soundcloud-player.js',import.meta.url),'utf8');assert.match(src,/https:\/\/w\.soundcloud\.com\/player\/api\.js/);assert.match(src,/script\.remove\(\)/);assert.match(src,/12000/);assert.doesNotMatch(src,/fetch\(|postMessage\(|access_token|\.load\(|frame\.src\s*=/);
});

let loaderId=0;
async function loaderSetup(t){
  const originalWindow=globalThis.window,originalDocument=globalThis.document,scripts=[];
  globalThis.window={};globalThis.document={createElement:()=>({removed:false,remove(){this.removed=true;}}),body:{append:script=>scripts.push(script)}};
  t.after(()=>{globalThis.window=originalWindow;globalThis.document=originalDocument;});
  const {loadSoundCloudWidgetApi}=await import(`../assets/arcade/soundcloud-player.js?loader-${++loaderId}`);return {load:loadSoundCloudWidgetApi,scripts};
}
test('widget loader shares a pending request and caches the real ready API',async t=>{
  const s=await loaderSetup(t),one=s.load(),two=s.load();assert.equal(one,two);assert.equal(s.scripts.length,1);assert.equal(s.scripts[0].src,'https://w.soundcloud.com/player/api.js');const api=()=>{};window.SC={Widget:api};s.scripts[0].onload();assert.equal(await one,api);assert.equal(await s.load(),api);assert.equal(s.scripts.length,1);assert.equal(s.scripts[0].onerror,null);
});
test('widget loader rejects missing API and network failures, cleans the script, and allows an explicit retry',async t=>{
  const s=await loaderSetup(t),one=s.load();s.scripts[0].onload();await assert.rejects(one);assert.equal(s.scripts[0].removed,true);const two=s.load();assert.equal(s.scripts.length,2);s.scripts[1].onerror();await assert.rejects(two);assert.equal(s.scripts[1].removed,true);
});
test('already available official widget is reused without another remote script',async t=>{
  const s=await loaderSetup(t),api=()=>{};window.SC={Widget:api};assert.equal(await s.load(),api);assert.equal(s.scripts.length,0);
});
test('an explicit manual request can resume paused playback without enabling automatic restart',async t=>{
  const target=gestures(),s=setup(t,{activationTarget:target});await tick();s.fire('ready');s.fire('play');s.fire('pause');assert.equal(s.states.at(-1).canPlay,true);target.fire('click');assert.equal(s.calls.play,1);assert.equal(s.session.play(),true);assert.equal(s.calls.play,2);assert.equal(s.states.at(-1).status,'trying');s.run(6000);assert.equal(s.states.at(-1).status,'manual');s.fire('play');assert.equal(s.states.at(-1).status,'playing');
});
