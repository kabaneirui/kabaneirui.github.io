import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPetMusic, petMusicAllowed, PET_MUSIC_TIMING} from '../assets/arcade/pet-music.js';
import {createStore} from '../assets/arcade/store.js';
const confirmed={source:'embed',status:'playing',playing:true};
function harness(patch={}, random=()=>0){
  let time=0,id=0,stops=0;const context={chatter:true,...patch},timers=new Map(),actions=[],stale=[];
  const music=createPetMusic({getContext:()=>context,now:()=>time,random,setTimer:(fn,delay)=>{const key=++id;timers.set(key,{fn,at:time+delay});stale.push(fn);return key;},clearTimer:key=>timers.delete(key),onStart:detail=>actions.push({...detail,at:time}),onStop:()=>stops++});
  function advance(ms){const end=time+ms;let count=0;while(true){const entry=[...timers.entries()].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!entry)break;assert.ok(++count<10000);const [key,v]=entry;time=v.at;timers.delete(key);v.fn();}time=end;}
  return {music,context,timers,actions,stale,advance,stops:()=>stops};
}
test('without playback the pet has no listening animation, polling or speech',()=>{
  const h=harness();h.music.sync();h.advance(3600000);assert.equal(h.actions.length,0);assert.equal(h.timers.size,0);
});
for(const status of ['loading','ready','trying','buffering','manual','paused','ended','error','idle','loaded'])test(`${status} cannot start listening even with a stale playing flag`,()=>{
  const h=harness();h.music.setPlayback({...confirmed,status});assert.equal(h.music.active(),false);assert.equal(h.actions.length,0);assert.equal(h.timers.size,0);
});
test('strict confirmed transport only: strings, missing source and arbitrary providers remain silent',()=>{
  const h=harness();for(const state of [null,{...confirmed,playing:'true'},{...confirmed,source:'soundcloud'},{status:'playing',playing:true},{...confirmed,playing:false}])h.music.setPlayback(state);assert.equal(h.actions.length,0);
});
test('local and external confirmed playback each trigger a short, bounded listening gesture',()=>{
  for(const source of ['local','embed']){const h=harness();h.music.setPlayback({...confirmed,source});assert.equal(h.actions.length,1);assert.equal(h.music.active(),true);h.advance(PET_MUSIC_TIMING.duration);assert.equal(h.music.active(),false);assert.equal(h.stops(),1);h.advance(PET_MUSIC_TIMING.interval-PET_MUSIC_TIMING.duration);assert.equal(h.actions.length,2);assert.equal(h.timers.size,1);h.music.dispose();}
});
for(const key of ['hidden','minimized','sleeping','reducedMotion','dragging','menuOpen','gameBusy','typing','hovered','focused','pointerDown','careActive','gameView','yielding','dailyActive','speechActive'])test(`listening yields immediately to ${key} without changing playback`,()=>{
  const h=harness();h.music.setPlayback(confirmed);h.context[key]=true;h.music.sync();assert.equal(h.music.active(),false);assert.equal(h.stops(),1);assert.equal(petMusicAllowed(h.context),false);
  h.advance(40000);assert.equal(h.actions.length,1);h.context[key]=false;h.music.sync();assert.equal(h.actions.length,2);assert.equal(h.music.active(),true);h.music.dispose();
});
test('chatter-off keeps quiet listening gestures without automatic bubbles',()=>{
  const h=harness({chatter:false});h.music.setPlayback(confirmed);assert.equal(h.actions.length,1);assert.equal(h.actions[0].speak,false);assert.equal(h.timers.size,1);h.advance(40000);assert.ok(h.actions.length>3);assert.ok(h.actions.every(a=>!a.speak));h.music.dispose();assert.equal(h.timers.size,0);
});
test('hidden, sleeping, minimized and reduced-motion modes suspend all listening timers',()=>{
  for(const key of ['hidden','sleeping','minimized','reducedMotion','gameView']){const h=harness({[key]:true});h.music.setPlayback(confirmed);assert.equal(h.timers.size,0,key);h.advance(3600000);assert.equal(h.actions.length,0);}
});
test('pause, unload or failure cancels active notes and stale scheduled callbacks',()=>{
  for(const status of ['paused','idle','error']){const h=harness();h.music.setPlayback(confirmed);const old=[...h.stale];h.music.setPlayback({...confirmed,status,playing:false});assert.equal(h.music.active(),false);assert.equal(h.timers.size,0);for(const fn of old)fn();h.advance(60000);assert.equal(h.actions.length,1);assert.equal(h.stops(),1);}
});
test('repeated confirmed events do not restart animations, multiply timers or repeat announcements',()=>{
  const h=harness();h.music.setPlayback(confirmed);for(let i=0;i<500;i++){h.music.setPlayback(confirmed);h.music.sync();}assert.equal(h.actions.length,1);assert.equal(h.timers.size,1);h.advance(500000);assert.ok(h.actions.length<=64);const spoken=h.actions.filter(a=>a.speak);for(let i=1;i<spoken.length;i++)assert.ok(spoken[i].at-spoken[i-1].at>=PET_MUSIC_TIMING.speech);h.music.dispose();
});
test('pointer interaction stops the gesture and leaves a cooldown rather than restarting on every move',()=>{
  const h=harness();h.music.setPlayback(confirmed);h.music.interrupt();assert.equal(h.music.active(),false);h.advance(4000);assert.equal(h.actions.length,1);h.advance(4000);assert.equal(h.actions.length,2);assert.equal(h.timers.size,1);h.music.dispose();
});
test('disposed sessions cannot restart from late timers, events, sync or interruption',()=>{
  const h=harness();h.music.setPlayback(confirmed);const old=[...h.stale];h.music.dispose();h.music.dispose();for(const fn of old)fn();h.music.setPlayback(confirmed);h.music.sync();h.music.interrupt();h.advance(120000);assert.equal(h.actions.length,1);assert.equal(h.stops(),1);assert.equal(h.timers.size,0);
});
test('an hour of listening does not change any saved pet, game, currency, reward, journal or preference',t=>{
  const store=createStore(null,1000);t.after(()=>store.dispose());const before=store.exportText();const h=harness();h.music.setPlayback(confirmed);h.advance(3600000);h.music.dispose();assert.equal(store.exportText(),before);assert.ok(h.actions.length<=451);
  const source=readFileSync(new URL('../assets/arcade/pet-music.js',import.meta.url),'utf8');assert.doesNotMatch(source,/store\.|localStorage|fetch\(|AudioContext|setInterval|\.play\(/);
});
test('notes are decorative, stay inside the pet and respect the reduced-motion stylesheet',()=>{
  const read=p=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8'),html=read('index.html'),css=read('assets/arcade/pet-music.css'),ui=read('assets/arcade/pet-companion.js');
  assert.match(html,/id="pet-music-notes"[^>]*aria-hidden="true" hidden/);assert.match(html,/id="music-strip-state"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(css,/pointer-events:none/);assert.match(css,/pet-listen-sway 1.2s steps\(3,end\) 3/);assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/animation:none!important/);
  assert.match(ui,/document.addEventListener\(MUSIC_STATE_EVENT/);assert.match(ui,/initialMusic\.playing === 'true'/);assert.match(ui,/gameView: !game.hidden/);assert.match(ui,/pageAway = true; deliveryCue.cancel\(\); musicCompanion.setPlayback\(null\)/);
});

test('listening randomly varies between three gentle gestures every 8–14 seconds, never on each progress event',()=>{
  for(const value of [0,.5,.999999,1,-1,NaN]){const h=harness({},()=>value);h.music.setPlayback(confirmed);h.advance(120000);assert.ok(h.actions.length>=9 && h.actions.length<=16);for(let i=1;i<h.actions.length;i++){const gap=h.actions[i].at-h.actions[i-1].at;assert.ok(gap>=8000 && gap<=14000);}assert.ok(h.actions.every(a=>['sway','bounce','nod'].includes(a.variant)));h.music.dispose();}
  const variants=new Set();for(const n of [0,.5,.99]){const h=harness({},()=>n);h.music.setPlayback(confirmed);variants.add(h.actions[0].variant);h.music.dispose();}assert.equal(variants.size,3);
});
