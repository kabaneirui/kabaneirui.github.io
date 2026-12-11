import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createPixelTrail, PIXEL_TRAIL, PIXEL_COLORS, POINTER_EFFECTS_KEY, pointerPreference } from '../assets/arcade/pointer-effects.js';
const read = file => readFileSync(new URL(`../${file}`, import.meta.url),'utf8');
test('mosaic trail uses integer pixel grid, neon palette and finite fade without changing snapshots', () => {
  const trail=createPixelTrail(); assert.equal(trail.move(100.2,80.5,0),true); const first=trail.frame(0);
  assert.equal(first.length,1); assert.ok(PIXEL_COLORS.includes(first[0].color)); assert.equal(first[0].x%4,0); assert.equal(first[0].y%4,0); assert.notEqual(first[0].x,100.2);
  assert.ok(trail.frame(200)[0].alpha<first[0].alpha); first[0].color='bad'; assert.notEqual(trail.frame(200)[0].color,'bad'); assert.deepEqual(trail.frame(480),[]);
});
test('movement sampling rejects invalid coordinates, jitter, excess frequency and backwards timestamps', () => {
  const trail=createPixelTrail(); for(const n of [NaN,Infinity,'1']) { assert.equal(trail.move(n,1,0),false); assert.equal(trail.move(1,n,0),false); assert.equal(trail.move(1,1,n),false); }
  assert.equal(trail.move(0,0,-1),false); assert.equal(trail.move(0,0,100),true); assert.equal(trail.move(2,1,120),false); assert.equal(trail.move(100,0,101),false); assert.equal(trail.move(100,0,99),false);
  assert.equal(trail.move(100,0,120),true); assert.equal(trail.frame(120).length,4);
});
test('large pointer jumps do not draw long lines; particle budget stays bounded under 10000 movements', () => {
  const trail=createPixelTrail(); trail.move(0,0,0); trail.move(10000,10000,20); assert.equal(trail.frame(20).length,2);
  for(let i=1;i<=10000;i++)trail.move(i*40,i*10,20+i*20);
  const particles=trail.frame(200020); assert.ok(particles.length<=PIXEL_TRAIL.max); assert.ok(particles.every(p=>p.alpha<=.55&&p.alpha>=0));
});
test('click burst is six pixels with cooldown and a finite life; reset allows a clean first movement', () => {
  const trail=createPixelTrail(); assert.equal(trail.burst(100,100,0),true); assert.equal(trail.frame(0).length,6); assert.equal(trail.burst(100,100,100),false); assert.equal(trail.burst(100,100,180),true); assert.equal(trail.frame(660).length,0);
  trail.reset(); assert.equal(trail.move(100,100,0),true); trail.reset(); assert.deepEqual(trail.frame(0),[]);
  assert.equal(pointerPreference('off'),false); for(const v of [null,undefined,'on','corrupt','<script>'])assert.equal(pointerPreference(v),true);
});
function fixture({ reduced=false, fine=true, preference=null, failRead=false, failWrite=false, supported=true }={}) {
  let time=0,id=0,focused=true,dialog=false;
  const frames=new Map(), draws=[], writes=[], nodes=new Map();
  class Events {
    listeners=new Map();
    addEventListener(name,fn){if(!this.listeners.has(name))this.listeners.set(name,new Set());this.listeners.get(name).add(fn);}
    removeEventListener(name,fn){this.listeners.get(name)?.delete(fn);}
    fire(type,extra={}){const event={type,target:this,...extra};for(const fn of this.listeners.get(type)??[])fn(event);}
  }
  class Element extends Events {
    hidden=false;disabled=false;attributes={};textContent='';blocked=false;
    setAttribute(key,value){this.attributes[key]=String(value);}
    getAttribute(key){return this.attributes[key]??null;}
    closest(){return this.blocked?this:null;}
  }
  const node=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};
  const context={clearRect(){draws.length=0;},setTransform(...args){this.transform=args;},fillRect(...args){draws.push({...this,args});}};
  node('pointer-pixels').getContext=()=>supported?context:null;node('pointer-pixels').hidden=true;node('arcade-player').hidden=true;
  const motion=new Events();motion.matches=reduced;const mouse=new Events();mouse.matches=fine;
  const storage={getItem(){if(failRead)throw Error('private');return preference;},setItem(key,value){if(failWrite)throw Error('quota');writes.push([key,value]);}};
  const win=new Events();Object.assign(win,{localStorage:storage,matchMedia:q=>q.includes('reduced-motion')?motion:mouse,performance:{now:()=>time},innerWidth:1200,innerHeight:800,devicePixelRatio:3,requestAnimationFrame(fn){const key=++id;frames.set(key,fn);return key;},cancelAnimationFrame(key){frames.delete(key);}});
  const doc=new Events();Object.assign(doc,{getElementById:node,hidden:false,hasFocus:()=>focused,querySelector:()=>dialog?{}:null,documentElement:{clientWidth:1200}});
  const code=read('assets/arcade/pointer-effects-ui.js').replace(/^import .*;\n/gm,'').replace('export function initPointerEffects','function initPointerEffects');
  // Export the auto-booted controller without initializing a second set of listeners.
  const sandbox={createPixelTrail,pointerPreference,POINTER_EFFECTS_KEY,document:doc,window:win};
  runInNewContext(code.replace("if (typeof document !== 'undefined' && typeof window !== 'undefined') initPointerEffects();",'this.effect=initPointerEffects();'),sandbox);
  const target=new Element();
  function pointer(extra={}){doc.fire('pointermove',{target,pointerType:'mouse',isPrimary:true,buttons:0,clientX:100,clientY:100,...extra});}
  function advance(ms){time+=ms;const pending=[...frames.values()];frames.clear();for(const fn of pending)fn(time);}
  return {doc,win,node,motion,mouse,frames,draws,writes,context,target,pointer,advance,focused:v=>focused=v,dialog:v=>dialog=v,effect:sandbox.effect};
}
test('real UI has no idle render loop; one bounded frame draws only finite squares then stops',()=>{
  const f=fixture(); assert.equal(f.frames.size,0);assert.equal(f.writes.length,0);assert.equal(f.node('pointer-pixels').hidden,true);
  f.pointer();assert.equal(f.frames.size,1);f.advance(16);assert.ok(f.draws.length>0);assert.equal(f.frames.size,1);assert.equal(f.node('pointer-pixels').width,2400);assert.deepEqual(f.context.transform,[2,0,0,2,0,0]);
  f.pointer({clientX:130});assert.equal(f.frames.size,1);f.advance(500);assert.equal(f.frames.size,0);assert.equal(f.node('pointer-pixels').hidden,true);
});
test('toggle persists only the cosmetic key, cancels active particles and restores without changing a game save',()=>{
  const f=fixture();f.pointer();f.node('pointer-effects-toggle').fire('click');assert.equal(f.frames.size,0);assert.deepEqual(f.writes,[[POINTER_EFFECTS_KEY,'off']]);assert.equal(f.node('pointer-effects-toggle').getAttribute('aria-pressed'),'false');
  f.pointer();assert.equal(f.frames.size,0);f.node('pointer-effects-toggle').fire('click');assert.deepEqual(f.writes.at(-1),[POINTER_EFFECTS_KEY,'on']);f.pointer();assert.equal(f.frames.size,1);
  const off=fixture({preference:'off'});off.pointer();assert.equal(off.frames.size,0);assert.equal(off.node('pointer-effects-state').textContent,'OFF');
  assert.doesNotMatch(read('assets/arcade/pointer-effects-ui.js'),/from ['"]\.\/store|from ['"]\.\/save-data|\.update\(|fetch|setInterval|preventDefault|stopPropagation/);
});
test('mouse-only input ignores touch, pen, secondary clicks, dragging and every blocked control',()=>{
  const f=fixture();for(const extra of [{pointerType:'touch'},{pointerType:'pen'},{isPrimary:false},{buttons:1}]){f.pointer(extra);assert.equal(f.frames.size,0);}
  f.target.blocked=true;f.pointer();assert.equal(f.frames.size,0);f.target.blocked=false;
  f.doc.fire('pointerdown',{target:f.target,pointerType:'mouse',isPrimary:true,button:2,clientX:100,clientY:100});assert.equal(f.frames.size,0);
  f.doc.fire('pointerdown',{target:f.target,pointerType:'mouse',isPrimary:true,button:0,clientX:100,clientY:100});f.advance(16);assert.equal(f.draws.length,6);
  f.target.blocked=true;f.pointer();assert.equal(f.frames.size,0);assert.equal(f.node('pointer-pixels').hidden,true);
});
test('reduced motion, touch-only media, hidden tabs, focus loss and active games prevent rendering',()=>{
  for(const options of [{reduced:true},{fine:false}]){const f=fixture(options);f.pointer();assert.equal(f.frames.size,0);assert.equal(f.writes.length,0);assert.equal(f.node('pointer-effects-toggle').getAttribute('aria-pressed'),'true');}
  const f=fixture();f.doc.hidden=true;f.pointer();assert.equal(f.frames.size,0);f.doc.hidden=false;f.focused(false);f.pointer();assert.equal(f.frames.size,0);f.focused(true);f.dialog(true);f.pointer();assert.equal(f.frames.size,0);f.dialog(false);
  f.node('arcade-player').hidden=false;f.pointer();assert.equal(f.frames.size,0);f.node('arcade-player').hidden=true;f.pointer();assert.equal(f.frames.size,1);
  f.motion.matches=true;f.motion.fire('change');assert.equal(f.frames.size,0);assert.equal(f.node('pointer-effects-state').textContent,'静态');assert.equal(f.writes.length,0);
});
test('scroll, resizing, leaving the page, opening games and storage preference changes cancel immediately',()=>{
  const f=fixture();for(const [target,event] of [[f.doc,'scroll'],[f.win,'resize'],[f.win,'blur'],[f.win,'pagehide'],[f.doc,'arcade:game-change'],[f.doc,'visibilitychange']]){f.pointer();assert.equal(f.frames.size,1);target.fire(event);assert.equal(f.frames.size,0);assert.equal(f.node('pointer-pixels').hidden,true);}
  f.pointer();f.doc.fire('pointerout',{relatedTarget:null});assert.equal(f.frames.size,0);
  f.win.fire('storage',{key:POINTER_EFFECTS_KEY,newValue:'off'});f.pointer();assert.equal(f.frames.size,0);f.win.fire('storage',{key:'march-rabbit:save:v1',newValue:'on'});assert.equal(f.node('pointer-effects-state').textContent,'OFF');
  f.win.fire('storage',{key:POINTER_EFFECTS_KEY,newValue:'on'});f.pointer();assert.equal(f.frames.size,1);assert.equal(f.writes.length,0);
});
test('storage failure and missing canvas support never block the page or claim a saved preference',()=>{
  const f=fixture({failRead:true,failWrite:true});f.pointer();assert.equal(f.frames.size,1);f.node('pointer-effects-toggle').fire('click');assert.match(f.node('pointer-effects-status').textContent,/仅本次有效/);
  const old=fixture({supported:false});old.pointer();assert.equal(old.frames.size,0);assert.equal(old.node('pointer-effects-toggle').disabled,true);assert.equal(old.node('pointer-effects-state').textContent,'不可用');
});
test('disposing the controller removes every listener, cancels its frame and cannot restart rendering',()=>{
  const f=fixture();f.pointer();f.advance(16);assert.ok(f.draws.length>0);
  f.effect.dispose();assert.equal(f.frames.size,0);assert.equal(f.draws.length,0);assert.equal(f.node('pointer-pixels').hidden,true);
  for(const source of [f.doc,f.win,f.motion,f.mouse,f.node('pointer-effects-toggle')])for(const group of source.listeners.values())assert.equal(group.size,0);
  f.pointer();f.node('pointer-effects-toggle').fire('click');f.motion.fire('change');assert.equal(f.frames.size,0);assert.equal(f.writes.length,0);
  assert.doesNotThrow(()=>f.effect.dispose());
});
test('input focus and media changes clear active frames; hybrid devices may still use a real mouse',()=>{
  const f=fixture();f.pointer();f.target.blocked=true;f.doc.fire('focusin',{target:f.target});assert.equal(f.frames.size,0);
  f.target.blocked=false;f.pointer();f.mouse.matches=false;f.mouse.fire('change');assert.equal(f.frames.size,0);assert.equal(f.node('pointer-effects-state').textContent,'触屏');
  f.mouse.matches=true;f.mouse.fire('change');f.pointer();assert.equal(f.frames.size,1);f.doc.hidden=true;f.advance(16);assert.equal(f.frames.size,0);assert.equal(f.draws.length,0);
  assert.equal(f.writes.length,0);assert.doesNotMatch(read('assets/arcade/pointer-effects.css'),/pointer:coarse/);
});
test('markup is decorative, toggle is accessible and mobile toolbar has no cursor replacement or external assets',()=>{
  const html=read('index.html'),css=read('assets/arcade/pointer-effects.css'),app=read('assets/arcade/app.js');
  assert.match(html,/<canvas id="pointer-pixels"[^>]*aria-hidden="true" hidden/);assert.match(html,/id="pointer-effects-toggle"[^>]*aria-pressed="true"[^>]*aria-label=/);assert.match(html,/id="pointer-effects-status"[^>]*aria-live="polite"/);assert.match(app,/pointer-effects-ui.js\?doodle-fix-v1/);
  assert.match(css,/pointer-events:none/);assert.match(css,/position:fixed/);assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/\.retro-toolbar\{flex-wrap:wrap/);assert.doesNotMatch(css,/cursor:none|cursor:url|https?:|animation:/);
});

test('drawing canvas and its preview never receive decorative mouse trails or bursts',()=>{
 const f=fixture();f.pointer();assert.equal(f.frames.size,1);
 f.target.closest=selector=>selector.includes('#pixel-doodle')?f.target:null;f.pointer();assert.equal(f.frames.size,0);assert.equal(f.node('pointer-pixels').hidden,true);
 f.doc.fire('pointerdown',{target:f.target,pointerType:'mouse',isPrimary:true,button:0,clientX:100,clientY:100});assert.equal(f.frames.size,0);assert.equal(f.draws.length,0);assert.equal(f.writes.length,0);
});
