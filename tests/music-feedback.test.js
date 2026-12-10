import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {musicFeedback, createMusicFeedbackPublisher, MUSIC_STATE_EVENT} from '../assets/arcade/music-feedback.js';
import {createMusicController, MUSIC_DEFAULTS} from '../assets/arcade/music.js';
const local={status:'playing',track:{title:'我的音乐',src:'blob:local'},options:MUSIC_DEFAULTS};
const external=status=>({mode:'embed',mounted:true,playbackStatus:status,track:{provider:'soundcloud'}});
const labels={loading:'加载中',ready:'已就绪',trying:'尝试播放',buffering:'缓冲中',playing:'播放中',paused:'已暂停',ended:'本曲结束',manual:'点一下播放',error:'播放失败'};
for(const [status,label] of Object.entries(labels)) test(`external ${status} has truthful strip text and only confirmed playback may animate`,()=>{
  const state=musicFeedback(local,external(status));assert.match(state.label,new RegExp(`SoundCloud · ${label}`));assert.equal(state.playing,status==='playing');assert.equal(state.source,'embed');assert.equal(state.status,status);
});
test('blocked or unmounted external sessions override stale playing and never borrow local playback',()=>{
  for(const change of [{blocked:true},{mounted:false},{mounted:undefined}]){const s=musicFeedback(local,{...external('playing'),...change});assert.equal(s.playing,false);assert.match(s.label,/停止|未载入/);}
});
test('unknown platform state is explicitly platform-managed, never inferred from a mounted iframe',()=>{
  for(const status of [null,undefined,'garbage','constructor','__proto__']){const s=musicFeedback(local,external(status));assert.equal(s.playing,false);assert.equal(s.status,'loaded');assert.match(s.label,/状态由平台管理/);}
});
test('provider labels follow Spotify, YouTube, podcasts and unknown providers',()=>{
  for(const [provider,name] of [['spotify','Spotify'],['youtube','YouTube'],['apple','Apple Podcasts'],['unknown','外部平台'],['constructor','外部平台'],['__proto__','外部平台']])assert.ok(musicFeedback(null,{...external('paused'),track:{provider}}).label.startsWith(name));
});
for(const status of ['idle','loading','playing','paused','error','blocked']) test(`local ${status} is distinct and does not treat loading as playback`,()=>{
  const state=musicFeedback({...local,status});assert.equal(state.playing,status==='playing');assert.equal(state.status,status);assert.ok(state.label.startsWith('本地 · '));
});
test('local playback requires an actual source and a non-blocked controller',()=>{
  for(const change of [{blocked:true},{track:null},{track:{title:'未配置',src:null}}])assert.equal(musicFeedback({...local,...change}).playing,false);
  assert.equal(musicFeedback(local,{...external('playing'),mode:'local'}).source,'local');
});
test('publisher deduplicates timeupdate and layout events, while real pause/source changes publish immediately',()=>{
  const renders=[],events=[],p=createMusicFeedbackPublisher({render:s=>renders.push(s),dispatch:s=>events.push(s)});
  assert.equal(p.update(local,external('loading')),true);for(let i=0;i<100;i++)assert.equal(p.update({...local,currentTime:i},external('loading')),false);
  p.update(local,external('playing'));p.update(local,external('paused'));p.update(local,null);
  assert.equal(renders.length,4);assert.deepEqual(events.map(s=>s.playing),[false,true,false,true]);assert.equal(events.at(-1).source,'local');assert.equal(MUSIC_STATE_EVENT,'arcade:music-state');
  renders.at(-1).playing=false;assert.equal(p.get().playing,true);const snapshot=p.get();snapshot.status='bad';assert.equal(p.get().status,'playing');
});
test('feedback consumes snapshots without writing options, saved selections or media controls',()=>{
  const input={local:structuredClone(local),external:external('playing')},before=JSON.stringify(input);
  const p=createMusicFeedbackPublisher({render:()=>{},dispatch:()=>{}});for(let i=0;i<1000;i++)p.update(input.local,input.external);assert.equal(JSON.stringify(input),before);
  const source=readFileSync(new URL('../assets/arcade/music-feedback.js',import.meta.url),'utf8');assert.doesNotMatch(source,/store\.|localStorage|\.play\(|\.pause\(|setInterval/);
});
test('pending or rejected local play promises never produce a listening state',async t=>{
  const listeners=new Map();let resolve;
  const audio={currentTime:0,duration:1,volume:0,paused:true,src:null,addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:n=>listeners.delete(n),getAttribute(){return this.src;},removeAttribute(){this.src=null;},pause(){this.paused=true;},load(){},play:()=>new Promise(r=>resolve=r)};
  const c=createMusicController(audio);t.after(()=>c.dispose());c.setTracks([{id:'once-upon-a-time',title:'我的音乐',src:'blob:local'}]);const pending=c.play();assert.equal(musicFeedback(c.get()).playing,false);c.pause();resolve();await pending;assert.equal(musicFeedback(c.get()).playing,false);
  audio.play=async()=>{throw Error('blocked');};assert.equal(await c.play(),false);assert.equal(musicFeedback(c.get()).status,'error');assert.equal(musicFeedback(c.get()).playing,false);
});
