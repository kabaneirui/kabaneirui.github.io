import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createMusicPanelController} from '../assets/arcade/music-panel.js';
class Element {
  constructor(){this.hidden=true;this.attrs={};this.listeners={};this.focused=0;this.children=[];}
  setAttribute(k,v){this.attrs[k]=v;}
  addEventListener(k,fn){this.listeners[k]=fn;}
  focus(){this.focused++;}
}
function setup(){const panel=new Element(),toggle=new Element(),close=new Element();let focus=0,layout=0;
  const ui=createMusicPanelController({panel,toggle,close,focus:()=>focus++,onLayout:()=>layout++});
  return {panel,toggle,ui,click:()=>toggle.listeners.click(),close:()=>close.listeners.click(),counts:()=>({focus,layout})};}
test('unloaded collapsed settings are hidden, with native expandable semantics',()=>{
  const s=setup();assert.equal(s.panel.hidden,true);assert.equal(s.toggle.attrs['aria-expanded'],'false');assert.equal(s.panel.attrs['data-collapsed'],'true');s.click();assert.equal(s.panel.hidden,false);assert.equal(s.toggle.attrs['aria-expanded'],'true');assert.equal(s.counts().focus,1);
});
test('mounted external player stays rendered and is never recreated across repeated collapse',()=>{
  const s=setup(),iframe={src:'same',currentTime:123};s.panel.children=[iframe];s.ui.sync({mode:'embed',mounted:true});
  for(let i=0;i<5;i++){s.click();s.close();assert.equal(s.panel.hidden,false);assert.equal(s.panel.children[0],iframe);assert.equal(s.panel.attrs['data-collapsed'],'true');assert.equal(s.toggle.attrs['aria-expanded'],'false');}
  assert.equal(s.toggle.focused,5);assert.equal(iframe.currentTime,123);
});
test('collapse before late mount does not cancel the player or expand its settings',()=>{
  const s=setup();s.click();s.close();s.ui.sync({mode:'embed',mounted:true});assert.deepEqual(s.ui.get(),{expanded:false,mounted:true});assert.equal(s.panel.hidden,false);
});
test('stopping a collapsed player hides an empty panel, stopping expanded leaves settings accessible',()=>{
  const s=setup();s.ui.sync({mode:'embed',mounted:true});s.ui.sync({mode:'embed',mounted:false});assert.equal(s.panel.hidden,true);s.click();s.ui.sync({mode:'embed',mounted:false});assert.equal(s.panel.hidden,false);
});
test('local audio settings can hide without calling any pause, unload or restore',()=>{
  const s=setup();s.ui.sync({mode:'local',mounted:false});s.click();s.close();assert.equal(s.panel.hidden,true);const src=readFileSync(new URL('../assets/arcade/music-panel.js',import.meta.url),'utf8');assert.doesNotMatch(src,/\.pause\(|\.unload\(|replaceChildren|appendChild|\.remove\(/);
});
test('music lives after every section and outside all individual game panels',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');assert.ok(html.indexOf('id="music-corner"')>html.indexOf('id="rhythm-result"'));assert.match(html,/<\/section>\s*<div id="music-corner"/);assert.ok(html.indexOf('id="music-corner"')>html.indexOf('id="about"'));assert.ok(html.indexOf('id="music-corner"')<html.indexOf('</main>')); assert.equal((html.match(/id="music-embed-host"/g)||[]).length,1);
});
test('collapsed CSS keeps the real iframe visible and shrinks Spotify rather than hiding it',()=>{
  const css=readFileSync(new URL('../assets/arcade/music-embed.css',import.meta.url),'utf8');assert.match(css,/data-collapsed="true".*:not\(#music-embed-panel\)/);assert.match(css,/:not\(\.music-embed-screen\)/);assert.match(css,/data-collapsed="true".*music-provider-spotify\{height:152px/);assert.doesNotMatch(css,/music-embed-host[^}]*display:none|music-provider[^}]*display:none|position:fixed/);
});
