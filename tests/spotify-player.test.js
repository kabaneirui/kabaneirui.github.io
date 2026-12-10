import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSpotifySession} from '../assets/arcade/spotify-player.js';
const url='https://open.spotify.com/playlist/5NcNd8TO8fzQ3mReYiOjVn';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function setup(t, {autoplay=true, loadApi=null, play=null, create=null, activationTarget}={}) {
  const events=new Map(), states=[], jobs=new Map(), calls={play:0,pause:0,destroy:0,create:0,fallback:0}; let seq=0;
  const controller={addListener:(k,fn)=>events.set(k,fn), play(){calls.play++;return play?.();}, pause(){calls.pause++;}, destroy(){calls.destroy++;}};
  const api={createController(element,options,callback){calls.create++; assert.equal(options.url,url); if(create)create(callback);else callback(controller);}};
  const session=createSpotifySession({element:{},url,autoplay,activationTarget,loadApi:loadApi??(()=>Promise.resolve(api)),notify:s=>states.push(s),fallback:()=>calls.fallback++,schedule:(fn,ms)=>{const id=++seq;jobs.set(id,{fn,ms});return id;},cancel:id=>jobs.delete(id)});
  t.after(()=>session.dispose());
  return {session,events,states,jobs,calls,controller,api,fire:(event,data)=>events.get(event)?.({data}),run(ms){for(const [id,j]of jobs)if(j.ms===ms){jobs.delete(id);j.fn();}}};
}
test('Spotify attempts exactly once after ready, never on create or repeated ready',async t=>{
  const s=setup(t);await tick();assert.equal(s.calls.create,1);assert.equal(s.calls.play,0);s.fire('ready');s.fire('ready');assert.equal(s.calls.play,1);assert.equal(s.states.at(-1).status,'trying');
});
test('successful play call alone does not claim playback; only official events confirm it',async t=>{
  const s=setup(t);await tick();s.fire('ready');assert.equal(s.states.some(s=>s.status==='playing'),false);s.fire('playback_started');assert.equal(s.states.at(-1).status,'playing');s.run(6000);assert.equal(s.states.at(-1).status,'playing');
});
test('no event confirmation gives a manual fallback, not a false blocked or playing claim',async t=>{
  const s=setup(t);await tick();s.fire('ready');s.run(6000);assert.equal(s.states.at(-1).status,'manual');assert.equal(s.calls.play,1);assert.match(s.states.at(-1).message,/尚未确认/);
});
test('autoplay off has no play request and remains a ready real player',async t=>{
  const s=setup(t,{autoplay:false});await tick();s.fire('ready');assert.equal(s.calls.play,0);assert.equal(s.states.at(-1).status,'ready');assert.equal([...s.jobs.values()].some(j=>j.ms===6000),false);
});
test('synchronous rejection falls back to platform controls without retry',async t=>{
  const s=setup(t,{play:()=>{throw Error('blocked');}});await tick();s.fire('ready');assert.equal(s.states.at(-1).status,'manual');s.fire('ready');assert.equal(s.calls.play,1);
});
test('asynchronous rejection is handled without unhandled promises or playback claims',async t=>{
  const s=setup(t,{play:()=>Promise.reject(Error('blocked'))});await tick();s.fire('ready');await tick();assert.equal(s.states.at(-1).status,'manual');assert.equal(s.calls.play,1);
});
test('paused and buffering updates are reported honestly; malformed messages cannot mark playing',async t=>{
  const s=setup(t);await tick();s.fire('playback_update',{isPaused:true,isBuffering:false});assert.equal(s.states.at(-1).status,'paused');s.fire('playback_update',{isPaused:false,isBuffering:true});assert.equal(s.states.at(-1).status,'buffering');s.fire('playback_update',{isPaused:false,isBuffering:false,playingURI:'bad'});assert.equal(s.states.at(-1).status,'buffering');s.fire('playback_update',{isPaused:false,isBuffering:false,playingURI:'spotify:track:0123456789ABCDEFGHIJKL'});assert.equal(s.states.at(-1).status,'playing');
});
test('stop before SDK resolves prevents a late iframe controller or autoplay',async t=>{
  let resolve;const pending=new Promise(r=>resolve=r);const s=setup(t,{loadApi:()=>pending});s.session.dispose();resolve(s.api);await tick();assert.equal(s.calls.create,0);assert.equal(s.calls.play,0);assert.equal(s.jobs.size,0);
});
test('stop before controller callback destroys the late controller and never plays it',async t=>{
  let callback;const s=setup(t,{create:fn=>callback=fn});await tick();s.session.dispose();callback(s.controller);assert.equal(s.calls.destroy,1);assert.equal(s.calls.play,0);assert.equal(s.events.size,0);
});
test('stop before ready removes timers, pauses/destroys once, and ignores late events',async t=>{
  const s=setup(t);await tick();const size=s.states.length;s.session.dispose();s.session.dispose();s.fire('ready');s.fire('playback_started');assert.equal(s.calls.destroy,1);assert.equal(s.calls.pause,1);assert.equal(s.calls.play,0);assert.equal(s.states.length,size);assert.equal(s.jobs.size,0);
});
test('SDK or controller initialization failure keeps a standard iframe fallback available',async t=>{
  const s=setup(t,{loadApi:()=>Promise.reject(Error('network'))});await tick();assert.equal(s.calls.fallback,1);assert.equal(s.states.at(-1).status,'manual');assert.equal(s.calls.play,0);
});
test('controller ready timeout has one fallback and destroys a subsequently created controller',async t=>{
  let callback;const s=setup(t,{create:fn=>callback=fn});await tick();s.run(18000);s.run(18000);callback(s.controller);assert.equal(s.calls.fallback,1);assert.equal(s.calls.destroy,1);assert.equal(s.calls.play,0);
});
test('browser loader uses only the official iframe API, with bounded retries and no OAuth/audio proxy',()=>{
  const source=readFileSync(new URL('../assets/arcade/spotify-player.js',import.meta.url),'utf8');assert.match(source,/https:\/\/open\.spotify\.com\/embed\/iframe-api\/v1/);assert.match(source,/onSpotifyIframeApiReady/);assert.match(source,/12000/);assert.match(source,/script.remove\(\)/);assert.doesNotMatch(source,/fetch\(|access_token|WebPlayback|postMessage\(/);
});

function gestures(){const listeners=new Map();return {listeners,addEventListener:(k,fn)=>listeners.set(k,fn),removeEventListener:(k,fn)=>{if(listeners.get(k)===fn)listeners.delete(k);},fire(type,extra={}){listeners.get(type)?.({type,isTrusted:true,target:{closest:()=>null},...extra});}};}
test('first trusted page click retries an unconfirmed autoplay once and cleans gesture listeners',async t=>{
  const target=gestures(),s=setup(t,{activationTarget:target});await tick();s.fire('ready');assert.equal(s.calls.play,1);target.fire('click');assert.equal(s.calls.play,2);target.fire('click');s.fire('ready');assert.equal(s.calls.play,2);assert.equal(target.listeners.size,0);
});
test('untrusted and irrelevant gestures do not consume the retry or start playback',async t=>{
  const target=gestures(),s=setup(t,{activationTarget:target});await tick();s.fire('ready');target.fire('click',{isTrusted:false});target.fire('keydown',{key:'Shift'});target.fire('keydown',{key:' ',repeat:true});target.fire('keydown',{key:'Enter',ctrlKey:true});target.fire('click',{target:{closest:()=>({})}});assert.equal(s.calls.play,1);target.fire('keydown',{key:'Enter'});assert.equal(s.calls.play,2);
});
test('gestures before readiness are ignored, not queued as delayed synthetic activation',async t=>{
  const target=gestures(),s=setup(t,{activationTarget:target});target.fire('click');await tick();target.fire('click');assert.equal(s.calls.play,0);s.fire('ready');assert.equal(s.calls.play,1);target.fire('click');assert.equal(s.calls.play,2);
});
test('confirmed or subsequently paused playback never auto-restarts on another page click',async t=>{
  const target=gestures(),s=setup(t,{activationTarget:target});await tick();s.fire('ready');s.fire('playback_started');s.fire('playback_update',{isPaused:true,isBuffering:false});target.fire('click');assert.equal(s.calls.play,1);assert.equal(s.states.at(-1).canPlay,false);assert.equal(target.listeners.size,0);
});
test('disabled autoplay, stop and fallback cannot be revived by late page gestures',async t=>{
  for(const options of [{autoplay:false},{},{loadApi:()=>Promise.reject(Error('offline'))}]){
    const target=gestures(),s=setup(t,{activationTarget:target,...options});await tick();s.fire('ready');const before=s.calls.play;s.session.dispose();target.fire('click');assert.equal(s.calls.play,before);assert.equal(target.listeners.size,0);
  }
});
test('explicit play can retry without rebuilding the iframe and suppresses an additional gesture retry',async t=>{
  const target=gestures(),s=setup(t,{activationTarget:target});assert.equal(s.session.play(),false);await tick();s.fire('ready');assert.equal(s.session.play(),true);target.fire('click');assert.equal(s.calls.play,2);assert.equal(s.calls.create,1);assert.equal(s.calls.destroy,0);
});
test('a late rejection from the first play cannot overwrite the new gesture attempt',async t=>{
  let reject;let calls=0;const target=gestures(),s=setup(t,{activationTarget:target,play:()=>++calls===1?new Promise((_,r)=>reject=r):undefined});await tick();s.fire('ready');target.fire('click');reject(Error('old request'));await tick();assert.equal(s.states.at(-1).status,'trying');assert.equal(s.calls.play,2);
});
