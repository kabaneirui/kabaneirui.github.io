import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initMusicEmbedUI} from '../assets/arcade/music-embed-ui.js';
import {MUSIC_DEFAULTS} from '../assets/arcade/music.js';
const config=JSON.parse(readFileSync(new URL('../assets/arcade/music/embeds.json',import.meta.url),'utf8'));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
class Element {
  constructor(tag='div'){this.tag=tag;this.children=[];this.listeners=new Map();this.hidden=false;this.disabled=false;this.checked=false;this.attributes={};this.value='';}
  replaceChildren(...nodes){this.children=nodes;for(const n of nodes)n.parent=this;}
  setAttribute(k,v){this.attributes[k]=v;}
  removeAttribute(k){delete this.attributes[k];}
  addEventListener(k,fn){this.listeners.set(k,fn);}
  querySelector(tag){return this.children.find(n=>n.tag===tag)??this.children.flatMap(n=>n.querySelector(tag)??[])[0]??null;}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
}
function setup(t,{options=MUSIC_DEFAULTS,site=config,deferred=false}={}){
  const originalDocument=globalThis.document,originalFetch=globalThis.fetch;
  const nodes=new Map();const node=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};
  globalThis.document={getElementById:node,createElement:tag=>new Element(tag),dispatchEvent:()=>{}};
  let resolveConfig;const response={ok:true,json:async()=>structuredClone(site)};
  globalThis.fetch=()=>deferred?new Promise(resolve=>resolveConfig=resolve):Promise.resolve(response);
  let stored=structuredClone(options);const writes=[],calls={create:0,play:0,pause:0,destroy:0},events=new Map();
  const api={createController(element,opts,callback){calls.create++;element.replaceChildren(new Element('iframe'));callback({addListener:(k,fn)=>events.set(k,fn),play:()=>calls.play++,pause:()=>calls.pause++,destroy:()=>calls.destroy++});}};
  const ui=initMusicEmbedUI({getOptions:()=>structuredClone(stored),setOptions:v=>{stored=structuredClone(v);writes.push(v);},pauseLocal:()=>{},onChange:()=>{},spotifyApiLoader:()=>Promise.resolve(api)});
  t.after(()=>{ui.unload();globalThis.document=originalDocument;globalThis.fetch=originalFetch;});
  return {ui,node,writes,calls,events,getOptions:()=>stored,configReady:()=>resolveConfig(response),click:id=>node(id).listeners.get('click')(),change:id=>node(id).listeners.get('change')()};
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
test('closing while config is pending prevents a late automatic mount',async t=>{
  const s=setup(t,{deferred:true});s.ui.setLocalAvailability(false);s.ui.unload();s.configReady();await tick();assert.equal(s.calls.create,0);assert.equal(s.ui.get().mounted,false);
});
test('background/game block cancels pending startup and unblock does not restart it',async t=>{
  const s=setup(t,{deferred:true});s.ui.block('hidden','后台');s.ui.setLocalAvailability(false);s.configReady();await tick();s.ui.unblock('hidden');await tick();assert.equal(s.calls.create,0);assert.equal(s.ui.get().mounted,false);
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
