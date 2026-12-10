import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MUSIC_DEFAULTS, MUSIC_LIMITS, validateMusicOptions, validateMusicPlaylist, validateMusicFiles, musicTitle, matchMusicTrack, musicTime, createMusicController } from '../assets/arcade/music.js';
import { createMusicLibrary } from '../assets/arcade/music-library.js';
import { createSave, validateSave, parseBackup } from '../assets/arcade/save-data.js';
import { createStore } from '../assets/arcade/store.js';
const read=p=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const presets=validateMusicPlaylist(JSON.parse(read('assets/arcade/music/playlist.json')));
const playable=presets.map((p,i)=>({...p,src:i<2?`/assets/arcade/music/check-${i}.wav`:null}));
function fakeAudio(){const listeners=new Map();let src=null;return {volume:1,currentTime:0,duration:120,paused:true,plays:0,pauses:0,loads:0,preload:'auto',get src(){return src;},set src(value){src=value;},getAttribute:()=>src,removeAttribute:()=>{src=null;},load(){this.loads++;this.currentTime=0;},addEventListener(e,fn){if(!listeners.has(e))listeners.set(e,new Set());listeners.get(e).add(fn);},removeEventListener(e,fn){listeners.get(e)?.delete(fn);},emit(e){for(const fn of listeners.get(e)??[])fn();},pause(){this.pauses++;const playing=!this.paused;this.paused=true;if(playing)this.emit('pause');},async play(){this.plays++;this.paused=false;this.emit('play');},get listenerCount(){return [...listeners.values()].reduce((n,set)=>n+set.size,0);}};}
function setup(t,options=MUSIC_DEFAULTS){const audio=fakeAudio(),states=[],preferences=[],c=createMusicController(audio,options,s=>states.push(s),s=>preferences.push(s));c.setTracks(playable);t.after(()=>c.dispose());return {audio,c,states,preferences};}
function file(name='Home.mp3',bytes=12,type='audio/mpeg'){const value=new Blob([new Uint8Array(bytes)],{type});Object.defineProperty(value,'name',{value:name});return value;}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('preset shelf contains four titles but does not distribute copyrighted audio or start any requests for it',()=>{assert.equal(presets.length,4);assert.ok(presets.every(p=>p.src===null));assert.deepEqual(presets.map(p=>p.title),['Once Upon a Time','Home','Snowdin Town','Undertale']);assert.equal(MUSIC_DEFAULTS.volume,25);assert.equal(MUSIC_DEFAULTS.loop,'all');});
test('music preferences whitelist values and copy defaults',()=>{assert.deepEqual(validateMusicOptions(),MUSIC_DEFAULTS);assert.notEqual(validateMusicOptions(),MUSIC_DEFAULTS);assert.deepEqual(validateMusicOptions({...MUSIC_DEFAULTS,injected:'ignored'}),MUSIC_DEFAULTS);});
for(const patch of [{volume:-1},{volume:101},{volume:2.5},{volume:NaN},{loop:'random'},{trackId:'constructor'},{trackId:'<img>'},{trackId:''}])test(`invalid preferences ${JSON.stringify(patch)} are rejected atomically`,()=>{assert.throws(()=>validateMusicOptions({...MUSIC_DEFAULTS,...patch}),/背景音乐/);const save=createSave(1000);save.settings.music={...MUSIC_DEFAULTS,...patch};assert.throws(()=>validateSave(save));});
test('only simple local audio paths can appear in the public playlist',()=>{for(const src of ['https://example.com/song.mp3','javascript:alert(1)','/assets/arcade/music/../song.mp3','/assets/arcade/music/%2e%2e.mp3','/assets/arcade/music/x.svg','//example.com/x.mp3','/assets/arcade/music/x.mp3?token=secret'])assert.throws(()=>validateMusicPlaylist({version:1,tracks:[{...presets[0],src}]}));assert.equal(validateMusicPlaylist({version:1,tracks:[{...presets[0],src:'/assets/arcade/music/home.ogg'}]})[0].src,'/assets/arcade/music/home.ogg');});
test('invalid playlists reject duplicate and prototype identifiers, bad titles, versions and excessive entries',()=>{for(const raw of [{version:2,tracks:[]},{version:1,tracks:[presets[0],presets[0]]},{version:1,tracks:[{...presets[0],id:'__proto__'}]},{version:1,tracks:[{...presets[0],title:'<x>\u0000'}]},{version:1,tracks:Array(21).fill(presets[0])}])assert.throws(()=>validateMusicPlaylist(raw));});
test('filename matching supports soundtrack number prefixes; other titles render as plain text',()=>{assert.equal(matchMusicTrack('001 - Once Upon a Time.mp3',presets),'once-upon-a-time');assert.equal(matchMusicTrack('Snowdin_Town.ogg',presets),'snowdin-town');assert.equal(matchMusicTrack('My tune.mp3',presets),null);assert.equal(musicTitle('<img src=x>.mp3'),'<img src=x>');assert.equal(musicTitle('x\u0000.mp3'),'x');assert.equal(musicTitle(''), '本地音乐');});
test('music file validation rejects nonaudio, fake objects, empty and oversized files before changing a library',()=>{assert.equal(validateMusicFiles([file()]).length,1);for(const files of [[],[file('x.html')],[{name:'fake.mp3',size:8}],[file('x.mp3',0)],[file('x.mp3',8,'text/html')],Array(21).fill(file())])assert.throws(()=>validateMusicFiles(files));const huge=file();Object.defineProperty(huge,'size',{value:MUSIC_LIMITS.fileBytes+1});assert.throws(()=>validateMusicFiles([huge]));assert.throws(()=>validateMusicFiles([file()],Array(20).fill({file:file()})));});
test('formatting tolerates unknown, negative and streaming durations',()=>{assert.equal(musicTime(123.7),'2:03');assert.equal(musicTime(NaN),'0:00');assert.equal(musicTime(Infinity),'0:00');assert.equal(musicTime(-1),'0:00');});
test('construction, track loading and preference edits never autoplay',t=>{const {audio,c}=setup(t);assert.equal(audio.plays,0);assert.equal(audio.getAttribute('src'),null);c.setOptions({...MUSIC_DEFAULTS,volume:0,loop:'one'});assert.equal(audio.plays,0);assert.equal(audio.volume,0);assert.equal(audio.preload,'none');});
test('play, pause and resume are driven by user intent and retain current time',async t=>{const {audio,c}=setup(t);assert.equal(await c.play(),true);assert.equal(c.get().status,'playing');assert.equal(audio.volume,.25);audio.currentTime=44;c.pause();assert.equal(c.get().status,'paused');await c.play();assert.equal(audio.currentTime,44);assert.equal(audio.plays,2);});
test('selecting a missing preset never causes a 404 or starts hidden playback',async t=>{const {audio,c}=setup(t);c.select('undertale');assert.equal(await c.play(),false);assert.equal(audio.getAttribute('src'),null);assert.match(c.get().message,/没有音频/);assert.equal(audio.plays,0);});
test('next and previous skip missing tracks, wrap, and only continue an already playing list',async t=>{const {c,audio}=setup(t);c.next();assert.equal(c.get().options.trackId,'home');assert.equal(audio.plays,0);c.next(-1);assert.equal(c.get().options.trackId,'once-upon-a-time');await c.play();c.next();await tick();assert.equal(c.get().options.trackId,'home');assert.equal(c.get().status,'playing');c.next();await tick();assert.equal(c.get().options.trackId,'once-upon-a-time');});
for(const loop of ['all','one','off'])test(`${loop} end-of-track mode follows the declared policy`,async t=>{const {c,audio}=setup(t,{...MUSIC_DEFAULTS,loop,trackId:'home'});await c.play();audio.currentTime=120;audio.emit('ended');await tick();if(loop==='off'){assert.equal(c.get().status,'paused');assert.equal(c.get().options.trackId,'home');}else{assert.equal(c.get().status,'playing');assert.equal(c.get().options.trackId,loop==='one'?'home':'once-upon-a-time');assert.equal(audio.currentTime,0);}});
test('multiple independent blocks pause music and unblocking never restarts it',async t=>{const {c,audio}=setup(t);await c.play();c.block('rhythm','音游暂停');c.block('hidden','后台暂停');assert.equal(c.get().status,'blocked');assert.equal(audio.paused,true);const plays=audio.plays;assert.equal(await c.play(),false);c.unblock('rhythm');assert.equal(c.get().blocked,true);c.unblock('hidden');assert.equal(c.get().blocked,false);assert.equal(c.get().status,'paused');assert.equal(audio.plays,plays);await c.play();assert.equal(c.get().status,'playing');});
test('pause or a game block cancels a pending play promise without a late surprise',async t=>{const {c,audio}=setup(t);let resolve;audio.play=function(){this.plays++;return new Promise(r=>resolve=()=>{this.paused=false;this.emit('play');r();});};const pending=c.play();c.block('rhythm','音游暂停');resolve();assert.equal(await pending,false);assert.equal(audio.paused,true);assert.equal(c.get().status,'blocked');});
test('an older play resolution does not pause a newer valid play request',async t=>{const {c,audio}=setup(t);const resolves=[];audio.play=function(){return new Promise(r=>resolves.push(()=>{this.paused=false;this.emit('play');r();}));};const old=c.play();c.pause();const current=c.play();resolves[1]();assert.equal(await current,true);resolves[0]();assert.equal(await old,false);assert.equal(audio.paused,false);assert.equal(c.get().status,'playing');});
test('rejected media playback is recoverable and does not claim to be playing',async t=>{const {c,audio}=setup(t);const play=audio.play;audio.play=async()=>{throw Error('NotAllowedError');};assert.equal(await c.play(),false);assert.equal(c.get().status,'error');assert.equal(audio.paused,true);audio.play=play;assert.equal(await c.play(),true);});
test('seeking clamps real duration and does not invent progress for missing files',async t=>{const {c,audio}=setup(t);await c.play();c.seek(999);assert.equal(audio.currentTime,120);c.seek(-30);assert.equal(audio.currentTime,0);audio.duration=Infinity;c.seek(30);assert.equal(audio.currentTime,0);});
test('restore is silent and does not overwrite imported preferences or write an extra save',async t=>{const {c,audio,preferences}=setup(t);await c.play();const count=preferences.length;c.restore({...MUSIC_DEFAULTS,volume:12,loop:'off',trackId:'home'});assert.equal(audio.paused,true);assert.equal(audio.getAttribute('src'),null);assert.equal(c.get().options.volume,12);assert.equal(preferences.length,count);assert.equal(audio.plays,1);});
test('changing the loaded source stops the old blob; cleanup detaches media events',async t=>{const {c,audio}=setup(t);await c.play();c.setTracks(playable.map(t=>({...t,src:t.src?'blob:replacement':null})));assert.equal(c.get().status,'paused');assert.equal(audio.paused,true);assert.equal(audio.getAttribute('src'),null);c.dispose();c.dispose();assert.equal(audio.listenerCount,0);});
test('old nine-game JSON adds only small music defaults, without a file blob, reward or game change',()=>{const save=createSave(1000),original=structuredClone(save);save.pet.name='糯米';save.pet.coins=29;save.games.rhythm=null;delete save.settings.music;const clean=parseBackup(JSON.stringify(save));assert.deepEqual(clean.settings.music,MUSIC_DEFAULTS);delete clean.settings.music;assert.deepEqual(clean,save);assert.equal(original.version,1);});
test('music preference changes preserve all games, pet and journal, including backup roundtrip',()=>{const store=createStore(null,1000),before=store.get();store.update(s=>{s.settings.music={volume:15,loop:'one',trackId:'home'};},'music-options');const after=store.get();assert.deepEqual(after.games,before.games);assert.deepEqual(after.pet,before.pet);assert.deepEqual(after.journal,before.journal);assert.deepEqual(after.stats,before.stats);assert.deepEqual(parseBackup(store.exportText()),after);store.dispose();});
test('private mode stores imported audio only in this session and auto-matches presets',async()=>{const library=createMusicLibrary();const added=await library.add([file('Home.mp3')],presets);assert.equal(added.persistent,false);assert.equal(added.added[0],'home');assert.equal((await library.list()).entries.length,1);assert.equal(added.entries[0].title,'Home');await library.close();});
test('replacing a local preset is atomic, invalid imports leave prior music intact',async()=>{const library=createMusicLibrary();await library.add([file('Home.mp3')],presets);await assert.rejects(()=>library.add([file('bad.html')],presets,'home'));assert.equal((await library.list()).entries[0].file.size,12);await library.add([file('new.mp3',24)],presets,'home');assert.equal((await library.list()).entries.length,1);assert.equal((await library.list()).entries[0].file.size,24);await assert.rejects(()=>library.add([file(),file()],presets,'home'));});
test('unknown filename is a local track, not forged soundtrack metadata',async()=>{const library=createMusicLibrary(),added=await library.add([file('My own tune.wav',8,'audio/wav')],presets);assert.match(added.added[0],/^local:/);assert.equal(added.entries[0].artist,'本地音频');assert.equal(added.entries[0].title,'My own tune');});
test('UI is in-flow, keyboard-native, defaults silent and separates music files from game JSON',()=>{const html=read('index.html'),ui=read('assets/arcade/music-ui.js'),css=read('assets/arcade/music.css');for(const id of ['music-toggle','music-panel','music-audio','music-play','music-track','music-volume','music-loop','music-attach','music-import','music-seek','music-status'])assert.ok(html.includes(`id="${id}"`));assert.match(html,/id="music-audio" preload="none" hidden/);assert.doesNotMatch(html.match(/<audio[^>]*>/)[0],/autoplay/);assert.match(css,/min-height:44px/);assert.doesNotMatch(css,/position:fixed/);assert.match(css,/prefers-reduced-motion:reduce/);assert.match(ui,/view.game==='rhythm'/);assert.doesNotMatch(ui,/visibilitychange|blockMusic\('hidden'/);assert.match(ui,/pagehide/);assert.match(ui,/event.reason==='restore'/);assert.doesNotMatch(ui,/innerHTML|fetch\(.+https:|localStorage|\.games\.[a-z]+\s*=/);assert.match(ui,/URL.revokeObjectURL/);});

test('native browsers fire pause before ended; this does not cancel playlist continuation',async t=>{const {c,audio}=setup(t);await c.play();audio.ended=true;audio.paused=true;audio.emit('pause');audio.emit('ended');audio.ended=false;await tick();assert.equal(c.get().options.trackId,'home');assert.equal(c.get().status,'playing');});

/** Minimal transaction fixture: writes commit only on complete, not on put. */
function fakeIndexedDB(initial=[]) {
  const disk=new Map(initial.map(e=>[e.id,e]));
  const state={failWrite:false,abortRead:false,closes:0,opens:0};
  return {state,disk,open(){
    state.opens++;
    const request={};
    setImmediate(()=>{
      request.result={createObjectStore(){},close(){state.closes++;},transaction(name,mode){
        assert.equal(name,'tracks');
        const pending=[],tx={error:null};
        tx.objectStore=()=>({getAll(){
          const req={result:[...disk.values()]};
          setImmediate(()=>{
            if(state.abortRead){tx.error=Error('Read aborted');tx.onabort?.();}
            else {req.onsuccess?.();tx.oncomplete?.();}
          });
          return req;
        },put(entry){pending.push(entry);}});
        if(mode==='readwrite')setImmediate(()=>{
          if(state.failWrite){tx.error=Error('Quota exceeded');tx.onabort?.();}
          else {for(const entry of pending)disk.set(entry.id,entry);tx.oncomplete?.();}
        });
        return tx;
      }};
      request.onupgradeneeded?.();request.onsuccess?.();
    });
    return request;
  }};
}
test('IndexedDB commits audio and a fresh library can read it without autoplay',async()=>{
  const db=fakeIndexedDB(),first=createMusicLibrary(db);
  const result=await first.add([file('Home.mp3',24)],presets);
  assert.equal(result.persistent,true);assert.equal(db.disk.size,1);
  await first.close();
  const second=createMusicLibrary(db),loaded=await second.list();
  assert.equal(loaded.persistent,true);assert.equal(loaded.entries[0].id,'home');
  assert.equal(loaded.entries[0].file.size,24);
  await second.close();assert.equal(db.state.closes,2);
});
test('a quota-aborted audio transaction preserves disk while the current session keeps the new file',async()=>{
  const db=fakeIndexedDB(),library=createMusicLibrary(db);
  await library.add([file('Home.mp3',12)],presets);
  db.state.failWrite=true;
  const result=await library.add([file('replacement.mp3',24)],presets,'home');
  assert.equal(result.persistent,false);assert.equal(db.disk.get('home').file.size,12);
  db.state.failWrite=false;
  assert.equal((await library.list()).entries[0].file.size,24);
  assert.equal((await library.list()).persistent,false);
  const fresh=createMusicLibrary(db);assert.equal((await fresh.list()).entries[0].file.size,12);
  await fresh.close();await library.close();
});
test('a read transaction abort settles promptly and retains the cached audio',async()=>{
  const db=fakeIndexedDB(),library=createMusicLibrary(db);
  await library.add([file()],presets);db.state.abortRead=true;
  const result=await library.list();assert.equal(result.persistent,false);
  assert.equal(result.entries[0].id,'home');await library.close();
});
test('audio imported during a read failure stays in the fallback session even after disk reads recover',async()=>{
  const db=fakeIndexedDB(),library=createMusicLibrary(db);
  await library.add([file()],presets);db.state.abortRead=true;
  const result=await library.add([file('replacement.mp3',36)],presets,'home');
  assert.equal(result.persistent,false);db.state.abortRead=false;
  assert.equal((await library.list()).entries[0].file.size,36);
  assert.equal(db.disk.get('home').file.size,12);await library.close();
});
test('persisted audio metadata is sanitized and bounded before constructing playback URLs',async()=>{
  const valid={id:'home',title:'Home',artist:'Local',file:file()},db=fakeIndexedDB([
    valid,{...valid,id:'constructor'},{...valid,id:'long',title:'x'.repeat(101)},
    {...valid,id:'empty',artist:''},{...valid,id:'control',title:'x\u0000'},
    {...valid,id:'object',file:{size:12}},{...valid,id:'good',secret:'ignored'}
  ]),library=createMusicLibrary(db);
  const result=await library.list();assert.deepEqual(result.entries.map(e=>e.id),['home','good']);
  assert.equal(Object.hasOwn(result.entries[1],'secret'),false);await library.close();
});
