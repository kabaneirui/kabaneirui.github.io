import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initMusicEmbedUI} from '../assets/arcade/music-embed-ui.js';
import {createMusicPanelController} from '../assets/arcade/music-panel.js';
import {MUSIC_DEFAULTS} from '../assets/arcade/music.js';
const publicConfig=JSON.parse(readFileSync(new URL('../assets/arcade/music/embeds.json',import.meta.url),'utf8'));
// Keep the Spotify-specific lifecycle fixtures explicit while testing production defaults separately.
const config={version:1,defaultTrackId:'public:undertale-spotify',autoplay:true,tracks:[{id:'public:undertale-spotify',title:'Spotify 测试',url:'https://open.spotify.com/playlist/5NcNd8TO8fzQ3mReYiOjVn'}]};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
class Element {
  constructor(tag='div'){this.tag=tag;this.children=[];this.listeners=new Map();this.hidden=false;this.disabled=false;this.checked=false;this.attributes={};this.value='';}
  replaceChildren(...nodes){this.children=nodes;for(const n of nodes)n.parent=this;}
  setAttribute(k,v){this.attributes[k]=v;}
  removeAttribute(k){delete this.attributes[k];}
  addEventListener(k,fn){this.listeners.set(k,fn);}
  querySelector(tag){return this.children.find(n=>n.tag===tag)??this.children.flatMap(n=>n.querySelector(tag)??[])[0]??null;}
  focus(){}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
}
function setup(t,{options=MUSIC_DEFAULTS,site=config,deferred=false}={}){
  const originalDocument=globalThis.document,originalFetch=globalThis.fetch;
  const nodes=new Map();const node=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};
  globalThis.document={getElementById:node,createElement:tag=>new Element(tag),dispatchEvent:()=>{}};
  let resolveConfig;const response={ok:true,json:async()=>structuredClone(site)};
  globalThis.fetch=()=>deferred?new Promise(resolve=>resolveConfig=resolve):Promise.resolve(response);
  let stored=structuredClone(options);const writes=[],calls={create:0,play:0,pause:0,destroy:0},events=new Map();
  const scCalls={create:0,play:0,pause:0,unbind:0},scEvents=new Map();
  const scApi=frame=>{scCalls.create++;return {bind:(name,fn)=>scEvents.set(name,fn),unbind:name=>{scCalls.unbind++;scEvents.delete(name);},play:()=>scCalls.play++,pause:()=>scCalls.pause++,isPaused:fn=>fn(true)};};
  scApi.Events={READY:'sc-ready',PLAY:'sc-play',PAUSE:'sc-pause',FINISH:'sc-finish',ERROR:'sc-error'};
  const api={createController(element,opts,callback){calls.create++;element.replaceChildren(new Element('iframe'));callback({addListener:(k,fn)=>events.set(k,fn),play:()=>calls.play++,pause:()=>calls.pause++,destroy:()=>calls.destroy++});}};
  node('music-panel').hidden=true;
  const shelf=createMusicPanelController({panel:node('music-panel'),toggle:node('music-toggle'),close:node('music-close')});
  const ui=initMusicEmbedUI({getOptions:()=>structuredClone(stored),setOptions:v=>{stored=structuredClone(v);writes.push(v);},pauseLocal:()=>{},expandPanel:()=>shelf.setExpanded(true),onChange:state=>shelf.sync(state),spotifyApiLoader:()=>Promise.resolve(api),soundcloudApiLoader:()=>Promise.resolve(scApi)});
  t.after(()=>{ui.unload();globalThis.document=originalDocument;globalThis.fetch=originalFetch;});
  return {ui,shelf,node,writes,calls,events,scCalls,scEvents,getOptions:()=>stored,configReady:()=>resolveConfig(response),click:id=>node(id).listeners.get('click')(),change:id=>node(id).listeners.get('change')()};
}
test('UI waits for both config and local library, then automatically selects once without saving',async t=>{
  const s=setup(t,{deferred:true});s.ui.setLocalAvailability(false);await tick();assert.equal(s.calls.create,0);s.configReady();await tick();assert.equal(s.calls.create,1);assert.equal(s.ui.get().selectedId,config.defaultTrackId);assert.equal(s.node('music-panel').hidden,false);assert.equal(s.writes.length,0);s.ui.setLocalAvailability(false);await tick();assert.equal(s.calls.create,1);
});
test('saved custom local volume stays local and never loads Spotify automatically',async t=>{
  const s=setup(t,{options:{...MUSIC_DEFAULTS,volume:8}});s.ui.setLocalAvailability(false);await tick();assert.equal(s.ui.get().mode,'local');assert.equal(s.calls.create,0);assert.equal(s.writes.length,0);assert.equal(s.node('music-open-default').hidden,false);
});
test('existing local music prevents automatic Spotify regardless of default volume',async t=>{
  const s=setup(t);s.ui.setLocalAvailability(true);await tick();assert.equal(s.calls.create,0);assert.equal(s.ui.get().mode,'local');
});
test('explicit stop while config is pending prevents a late automatic mount',async t=>{
  const s=setup(t,{deferred:true});s.ui.setLocalAvailability(false);s.ui.unload();s.configReady();await tick();assert.equal(s.calls.create,0);assert.equal(s.ui.get().mounted,false);
});
test('game block cancels pending startup and unblock does not restart it',async t=>{
  const s=setup(t,{deferred:true});s.ui.block('rhythm','音游');s.ui.setLocalAvailability(false);s.configReady();await tick();s.ui.unblock('rhythm');await tick();assert.equal(s.calls.create,0);assert.equal(s.ui.get().mounted,false);
});
test('restoring before initialization preserves silence even with an enabled imported autoplay setting',async t=>{
  const options={...MUSIC_DEFAULTS,external:{mode:'embed',selectedId:config.defaultTrackId,tracks:[],autoplay:true}};
  const s=setup(t,{deferred:true});s.ui.restore(options);s.ui.setLocalAvailability(false);s.configReady();await tick();assert.equal(s.calls.create,0);assert.equal(s.ui.get().mounted,false);
});
test('explicit local click before config arrival wins over site automatic defaults',async t=>{
  const s=setup(t,{deferred:true});s.click('music-source-local');s.ui.setLocalAvailability(false);s.configReady();await tick();assert.equal(s.getOptions().external.mode,'local');assert.equal(s.calls.create,0);
});
test('quiet external preference remains off when the site shortcut opens the playlist',async t=>{
  const s=setup(t,{options:{...MUSIC_DEFAULTS,external:{mode:'embed',selectedId:config.defaultTrackId,tracks:[],autoplay:false}}});s.ui.setLocalAvailability(false);await tick();s.click('music-open-default');await tick();assert.equal(s.getOptions().external.autoplay,false);assert.equal(s.calls.create,0);assert.equal(s.ui.get().mounted,true);assert.equal(s.node('music-embed-host').children[0].tag,'iframe');
});
test('unrecognized or non-Spotify saved selected IDs do not autoplay a fallback playlist',async t=>{
  const s=setup(t,{options:{...MUSIC_DEFAULTS,external:{mode:'embed',selectedId:'missing',tracks:[],autoplay:true}}});s.ui.setLocalAvailability(false);await tick();assert.equal(s.calls.create,0);assert.equal(s.ui.get().mounted,false);
});
test('disabling autoplay destroys a pending ready controller and prevents late play',async t=>{
  const s=setup(t);s.ui.setLocalAvailability(false);await tick();assert.equal(s.calls.create,1);s.node('music-embed-autoplay').checked=false;s.change('music-embed-autoplay');s.events.get('ready')();assert.equal(s.calls.play,0);assert.equal(s.calls.destroy,1);assert.equal(s.getOptions().external.autoplay,false);assert.equal(s.ui.get().mounted,false);
});

test('automatic startup uses the visible mini-player without expanding settings',async t=>{
  const s=setup(t);s.ui.setLocalAvailability(false);await tick();assert.equal(s.ui.get().mounted,true);assert.equal(s.shelf.get().expanded,false);assert.equal(s.node('music-panel').hidden,false);assert.equal(s.node('music-panel').attributes['data-collapsed'],'true');
});
test('collapse before or after ready preserves the same iframe controller and pending autoplay',async t=>{
  const s=setup(t);s.ui.setLocalAvailability(false);await tick();const frame=s.node('music-embed-host').querySelector('iframe');s.click('music-toggle');s.click('music-close');assert.equal(s.calls.destroy,0);s.events.get('ready')();assert.equal(s.calls.play,1);s.events.get('playback_started')();s.click('music-toggle');s.click('music-toggle');assert.equal(s.ui.get().playbackStatus,'playing');assert.equal(s.node('music-embed-host').querySelector('iframe'),frame);assert.equal(s.calls.create,1);assert.equal(s.calls.pause,0);
});
test('closing settings while the site config is pending does not cancel startup',async t=>{
  const s=setup(t,{deferred:true});s.click('music-toggle');s.click('music-close');s.ui.setLocalAvailability(false);s.configReady();await tick();assert.equal(s.calls.create,1);assert.equal(s.shelf.get().expanded,false);assert.equal(s.node('music-panel').hidden,false);
});
test('mini retry requests play on the existing controller and only actual events confirm playback',async t=>{
  const s=setup(t);s.ui.setLocalAvailability(false);await tick();s.events.get('ready')();assert.equal(s.node('music-mini-play').hidden,false);s.click('music-mini-play');assert.equal(s.calls.play,2);assert.equal(s.calls.create,1);assert.equal(s.ui.get().playbackStatus,'trying');s.events.get('playback_started')();assert.equal(s.node('music-mini-play').hidden,true);assert.equal(s.ui.get().playbackStatus,'playing');
});
test('mini stop really unloads the collapsed player and ignores late ready',async t=>{
  const s=setup(t);s.ui.setLocalAvailability(false);await tick();s.click('music-mini-stop');s.events.get('ready')();assert.equal(s.calls.play,0);assert.equal(s.calls.destroy,1);assert.equal(s.node('music-embed-host').children.length,0);assert.equal(s.node('music-panel').hidden,true);assert.equal(s.node('music-mini-stop').hidden,true);
});

const scTrack={id:'embed:sc',title:'SoundCloud 测试',url:'https://soundcloud.com/forss/flickermood'};
const scOptions=autoplay=>({...MUSIC_DEFAULTS,external:{mode:'embed',selectedId:scTrack.id,tracks:[scTrack],...(autoplay===undefined?{}:{autoplay})}});
test('saved SoundCloud opt-in loads once on startup with auto_play and only real API states mark playing',async t=>{
  const s=setup(t,{options:scOptions(true)});s.ui.setLocalAvailability(false);await tick();assert.equal(s.calls.create,0);assert.equal(s.scCalls.create,1);assert.equal(s.ui.get().mounted,true);assert.match(s.node('music-embed-host').querySelector('iframe').src,/auto_play=true/);assert.equal(s.node('music-embed-autoplay').disabled,false);assert.equal(s.node('music-embed-autoplay').checked,true);s.scEvents.get('sc-ready')();assert.equal(s.scCalls.play,1);assert.equal(s.ui.get().playbackStatus,'trying');s.scEvents.get('sc-play')();assert.equal(s.ui.get().playbackStatus,'playing');assert.equal(s.writes.length,0);
});
for (const autoplay of [false,undefined]) test(`SoundCloud opt-in ${autoplay} stays silent and manual load does not load SDK`,async t=>{
  const s=setup(t,{options:scOptions(autoplay)});s.ui.setLocalAvailability(false);await tick();assert.equal(s.ui.get().mounted,false);assert.equal(s.scCalls.create,0);s.click('music-embed-load');await tick();assert.equal(s.ui.get().mounted,true);assert.match(s.node('music-embed-host').querySelector('iframe').src,/auto_play=false/);assert.equal(s.scCalls.create,0);
});
test('SoundCloud default site startup and shortcut use the same supported autoplay path',async t=>{
  const scSite={version:1,tracks:[{...scTrack,id:'public:sc'}],defaultTrackId:'public:sc',autoplay:true};const s=setup(t,{site:scSite});s.ui.setLocalAvailability(false);await tick();assert.equal(s.scCalls.create,1);assert.equal(s.ui.get().selectedId,'public:sc');assert.equal(s.shelf.get().expanded,false);assert.equal(s.node('music-panel').hidden,false);
});
test('SoundCloud collapse preserves iframe and pending autoplay; stop disposes and cannot be revived',async t=>{
  const s=setup(t,{options:scOptions(true)});s.ui.setLocalAvailability(false);await tick();const frame=s.node('music-embed-host').querySelector('iframe');s.click('music-toggle');s.click('music-close');assert.equal(s.scCalls.pause,0);s.scEvents.get('sc-ready')();s.scEvents.get('sc-play')();s.click('music-toggle');s.click('music-toggle');assert.equal(s.node('music-embed-host').querySelector('iframe'),frame);assert.equal(s.ui.get().playbackStatus,'playing');const play=s.scEvents.get('sc-play');s.click('music-mini-stop');play();assert.equal(s.ui.get().mounted,false);assert.equal(s.scCalls.pause,1);assert.equal(s.node('music-panel').hidden,true);
});
test('SoundCloud mini retry requests play without rebuilding the widget',async t=>{
  const s=setup(t,{options:scOptions(true)});s.ui.setLocalAvailability(false);await tick();s.scEvents.get('sc-ready')();assert.equal(s.node('music-mini-play').hidden,false);s.click('music-mini-play');assert.equal(s.scCalls.play,2);assert.equal(s.scCalls.create,1);s.scEvents.get('sc-play')();assert.equal(s.node('music-mini-play').hidden,true);
});
test('turning off SoundCloud autoplay cancels pending readiness and preserves saved preference',async t=>{
  const s=setup(t,{options:scOptions(true)});s.ui.setLocalAvailability(false);await tick();const ready=s.scEvents.get('sc-ready');s.node('music-embed-autoplay').checked=false;s.change('music-embed-autoplay');ready();assert.equal(s.scCalls.play,0);assert.equal(s.scCalls.pause,1);assert.equal(s.getOptions().external.autoplay,false);assert.equal(s.ui.get().mounted,false);
});
test('changing between Spotify, SoundCloud and unsupported platforms does not erase explicit autoplay preference',async t=>{
  const options={...scOptions(true),external:{...scOptions(true).external,tracks:[scTrack,{id:'embed:yt',title:'视频',url:'https://www.youtube.com/watch?v=M7lc1UVf-VE'}]}};const s=setup(t,{options});s.ui.setLocalAvailability(false);await tick();s.node('music-embed-track').value='embed:yt';s.change('music-embed-track');assert.equal(s.getOptions().external.autoplay,true);assert.equal(s.node('music-embed-autoplay').disabled,true);assert.equal(s.node('music-embed-autoplay').checked,false);s.node('music-embed-track').value=scTrack.id;s.change('music-embed-track');assert.equal(s.node('music-embed-autoplay').checked,true);assert.equal(s.ui.get().mounted,false);
});
test('restore and active game blocks never automatically reconnect SoundCloud',async t=>{
  const s=setup(t,{options:scOptions(true),deferred:true});s.ui.block('rhythm','音游');s.ui.setLocalAvailability(false);s.configReady();await tick();s.ui.unblock('rhythm');assert.equal(s.scCalls.create,0);s.ui.restore(scOptions(true));await tick();assert.equal(s.scCalls.create,0);
});


test('production SoundCloud default loads the exact approved playlist once without writing preferences',async t=>{
  const s=setup(t,{site:publicConfig,deferred:true});s.ui.setLocalAvailability(false);await tick();assert.equal(s.scCalls.create,0);
  s.configReady();await tick();assert.equal(s.scCalls.create,1);assert.equal(s.calls.create,0);assert.equal(s.ui.get().selectedId,'public:undertale-soundcloud');
  const frame=s.node('music-embed-host').querySelector('iframe'),src=new URL(frame.src);
  assert.equal(src.searchParams.get('url'),'https://soundcloud.com/angrysausage/sets/undertale-toby-fox');assert.equal(src.searchParams.get('auto_play'),'true');
  assert.equal(s.writes.length,0);assert.equal(s.shelf.get().expanded,false);s.ui.setLocalAvailability(false);await tick();assert.equal(s.scCalls.create,1);
  s.scEvents.get('sc-ready')();assert.equal(s.scCalls.play,1);assert.equal(s.ui.get().playbackStatus,'trying');s.scEvents.get('sc-play')();assert.equal(s.ui.get().playbackStatus,'playing');
  s.click('music-toggle');s.click('music-close');assert.equal(s.node('music-embed-host').querySelector('iframe'),frame);assert.equal(s.scCalls.pause,0);
});
test('switching the site default does not replace an existing saved Spotify autoplay selection',async t=>{
  const options={...MUSIC_DEFAULTS,external:{mode:'embed',selectedId:'public:undertale-spotify',tracks:[],autoplay:true}};
  const s=setup(t,{site:publicConfig,options});s.ui.setLocalAvailability(false);await tick();assert.equal(s.calls.create,1);assert.equal(s.scCalls.create,0);
  assert.equal(s.ui.get().selectedId,'public:undertale-spotify');assert.equal(s.writes.length,0);assert.deepEqual(s.getOptions(),options);
});
test('production SoundCloud default respects saved autoplay off, including the default shortcut',async t=>{
  const options={...MUSIC_DEFAULTS,external:{mode:'embed',selectedId:publicConfig.defaultTrackId,tracks:[],autoplay:false}};
  const s=setup(t,{site:publicConfig,options});s.ui.setLocalAvailability(false);await tick();assert.equal(s.ui.get().mounted,false);assert.equal(s.scCalls.create,0);
  s.click('music-open-default');await tick();assert.equal(s.ui.get().selectedId,publicConfig.defaultTrackId);assert.equal(s.getOptions().external.autoplay,false);
  assert.equal(new URL(s.node('music-embed-host').querySelector('iframe').src).searchParams.get('auto_play'),'false');assert.equal(s.scCalls.create,0);
});
for(const local of [false,true]) test(`production SoundCloud default preserves local music preferences (library=${local})`,async t=>{
  const options=local?MUSIC_DEFAULTS:{...MUSIC_DEFAULTS,volume:8};const s=setup(t,{site:publicConfig,options});s.ui.setLocalAvailability(local);await tick();
  assert.equal(s.ui.get().mode,'local');assert.equal(s.ui.get().mounted,false);assert.equal(s.scCalls.create,0);assert.equal(s.calls.create,0);assert.equal(s.writes.length,0);
});
test('default playlist cache revision reaches the configuration alongside the shared tenth-game save module pins',()=>{
  const read=path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
  assert.match(read('index.html'),/app.js\?sharing-community-v1/);assert.match(read('assets/arcade/app.js'),/music-ui.js\?music-friend-v1/);
  assert.match(read('assets/arcade/music-ui.js'),/music-embed-ui.js\?soundcloud-default-v1/);assert.match(read('assets/arcade/music-embed-ui.js'),/embeds.json\?soundcloud-default-v1/);
  const map=JSON.parse(read('index.html').match(/<script type="importmap">([^<]+)<\/script>/)[1]);
  assert.equal(map.imports['/assets/arcade/store.js'],'/assets/arcade/store.js?minesweeper-v1');assert.equal(map.imports['/assets/arcade/music.js'],'/assets/arcade/music.js?soundcloud-v1');
});
