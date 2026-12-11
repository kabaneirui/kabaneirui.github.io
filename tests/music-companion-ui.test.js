import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initCompanion} from '../assets/arcade/pet-companion.js';
import {store} from '../assets/arcade/store.js';
import {MAIL_DELIVERY_EVENT} from '../assets/mailbox/feedback.js';
const config=JSON.parse(readFileSync(new URL('../assets/arcade/music/embeds.json',import.meta.url),'utf8'));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(t){
  const warmed=[];
  const keys=['document','window','Image','performance','setTimeout','clearTimeout','requestAnimationFrame','cancelAnimationFrame'];
  const original=new Map(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  t.after(()=>{for(const [key,descriptor] of original){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}});
  let time=0,timerId=0;const timers=new Map();const setTimer=(fn,delay=0)=>{const key=++timerId;timers.set(key,{fn,at:time+delay});return key;},clearTimer=key=>timers.delete(key);
  function advance(ms){const end=time+ms;let count=0;while(true){const entry=[...timers.entries()].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!entry)break;assert.ok(++count<10000);const [key,v]=entry;time=v.at;timers.delete(key);v.fn();}time=end;}
  class Events {
    listeners=new Map();
    addEventListener(name,fn){if(!this.listeners.has(name))this.listeners.set(name,new Set());this.listeners.get(name).add(fn);}
    removeEventListener(name,fn){this.listeners.get(name)?.delete(fn);}
    dispatchEvent(event){for(const fn of [...this.listeners.get(event.type)??[]])fn(event);return true;}
    fire(name,detail={}){this.dispatchEvent({type:name,target:this,...detail});}
  }
  const nodes=new Map();let doc;
  class Element extends Events {
    constructor(tag='div'){super();this.tag=tag;this.children=[];this.hidden=false;this.disabled=false;this.style={};this.dataset={};this.attributes={};this.value='';this.textContent='';this.offsetWidth=156;this.offsetHeight=185;const classes=new Set();this.classList={add:(...s)=>s.forEach(x=>classes.add(x)),remove:(...s)=>s.forEach(x=>classes.delete(x)),contains:s=>classes.has(s),toggle:(s,value)=>{if(value??!classes.has(s))classes.add(s);else classes.delete(s);return classes.has(s);}};}
    setAttribute(k,v){this.attributes[k]=v;}
    getAttribute(k){return this.attributes[k]??null;}
    removeAttribute(k){delete this.attributes[k];}
    replaceChildren(...children){this.children=children;for(const c of children)c.parent=this;}
    append(...children){this.replaceChildren(...this.children,...children);}
    querySelector(tag){return this.children.find(c=>c.tag===tag)??this.children.map(c=>c.querySelector(tag)).find(Boolean)??null;}
    querySelectorAll(){return [];}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);}
    contains(other){return this===other||this.children.some(c=>c.contains(other));}
    matches(selector){return selector!==':focus-visible' && selector.split(',').some(s=>s.trim()===this.tag);}
    focus(){doc.activeElement=this;doc.dispatchEvent({type:'focusin',target:this});}
    getClientRects(){return [];}
    getBoundingClientRect(){return {left:Number.parseFloat(this.style.left)||1032,top:Number.parseFloat(this.style.top)||603,width:this.offsetWidth,height:this.offsetHeight};}
    hasPointerCapture(){return false;}
    setPointerCapture(){}
    releasePointerCapture(){}
  }
  const node=id=>{if(!nodes.has(id))nodes.set(id,new Element(id.includes('track')?'select':'div'));return nodes.get(id);};
  class Audio extends Element {
    constructor(){super('audio');this.currentTime=0;this.duration=0;this.paused=true;}
    pause(){this.paused=true;this.fire('pause');}
    load(){}
    play(){this.paused=false;this.fire('play');return Promise.resolve();}
    getAttribute(k){return k==='src'?this.src??null:super.getAttribute(k);}
    removeAttribute(k){if(k==='src')this.src=null;super.removeAttribute(k);}
  }
  nodes.set('music-audio',new Audio());
  for(const id of ['desktop-pet','pet-speech','desktop-pet-menu','pet-music-notes','pet-play-sparkles','music-panel','arcade-player'])node(id).hidden=true;
  node('pet-theater-auto').checked=true;node('pet-theater-play').value='current';node('pet-theater-scene').hidden=true;
  node('desktop-pet').replaceChildren(node('pet-touch'),node('desktop-pet-name'));
  const media=new Events();media.matches=false;
  const win=new Events();win.innerHeight=800;win.innerWidth=1200;win.matchMedia=()=>media;
  doc=new Events();doc.getElementById=node;doc.createElement=tag=>new Element(tag);doc.documentElement={clientWidth:1200};doc.body=new Element('body');doc.activeElement=doc.body;doc.hasFocus=()=>true;doc.querySelector=()=>null;doc.querySelectorAll=()=>[];doc.hidden=false;
  const scEvents=new Map(),calls={play:0,pause:0};const api=()=>({bind:(name,fn)=>scEvents.set(name,fn),unbind:name=>scEvents.delete(name),play:()=>calls.play++,pause:()=>calls.pause++,isPaused:fn=>fn(true)});
  api.Events={READY:'ready',PLAY:'play',PAUSE:'pause',FINISH:'finish',ERROR:'error'};win.SC={Widget:api};
  for(const [key,value] of Object.entries({document:doc,window:win,Image:class{set src(value){warmed.push(value);}},performance:{now:()=>time},setTimeout:setTimer,clearTimeout:clearTimer,requestAnimationFrame:fn=>setTimer(()=>fn(time),16),cancelAnimationFrame:clearTimer}))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  const oldFetch=globalThis.fetch;t.after(()=>globalThis.fetch=oldFetch);
  globalThis.fetch=async url=>({ok:true,json:async()=>url.includes('embeds.json')?structuredClone(config):{version:1,tracks:[]}});
  return {node,doc,win,media,scEvents,calls,advance,timers,warmed};
}
test('real music UI and companion share confirmed transport, preserve collapse, yield safely and never write a save',async t=>{
  const s=fixture(t);const oldRandom=Math.random;t.after(()=>Math.random=oldRandom);Math.random=()=>.9;const before=store.exportText();await import('../assets/arcade/music-ui.js?ui-test');await tick();await tick();
  const frame=s.node('music-embed-host').querySelector('iframe');assert.ok(frame);assert.match(frame.src,/angrysausage/);assert.equal(s.node('music-strip-icon').dataset.playing,'false');assert.match(s.node('music-strip-state').textContent,/加载中/);
  s.scEvents.get('ready')();assert.match(s.node('music-strip-state').textContent,/尝试播放/);s.scEvents.get('pause')();assert.match(s.node('music-strip-state').textContent,/点一下播放/);
  // Playback can arrive before companion initialization; the DOM bootstrap snapshot must not lose it.
  s.scEvents.get('play')();assert.equal(s.node('music-strip-icon').dataset.playing,'true');const companion=initCompanion({onCare:()=>{},onManage:()=>{}});
  assert.equal(s.node('desktop-pet').dataset.listening,'true');assert.equal(s.node('pet-music-notes').hidden,false);assert.match(s.node('pet-speech').textContent,/好好听|耳朵|听歌/);
  s.scEvents.get('pause')();assert.equal(s.node('desktop-pet').dataset.listening,'false');assert.equal(s.node('pet-music-notes').hidden,true);assert.match(s.node('music-strip-state').textContent,/已暂停/);
  s.node('music-mini-play').fire('click');assert.match(s.node('music-strip-state').textContent,/尝试播放/);assert.equal(s.node('desktop-pet').dataset.listening,'false');s.scEvents.get('play')();
  const pauseCount=s.calls.pause;s.node('music-toggle').fire('click');s.node('music-close').fire('click');assert.equal(s.node('music-embed-host').querySelector('iframe'),frame);assert.equal(s.calls.pause,pauseCount);assert.match(s.node('music-strip-state').textContent,/播放中/);
  // Delivery interrupts listening visuals, never the actual player or its confirmed state.
  s.doc.fire(MAIL_DELIVERY_EVENT);assert.equal(s.node('desktop-pet').dataset.mailDelivery,'true');assert.equal(s.node('pet-mail-envelope').hidden,false);assert.equal(s.node('pet-music-notes').hidden,true);assert.equal(s.node('music-strip-icon').dataset.playing,'true');assert.equal(s.calls.pause,pauseCount);s.advance(3000);assert.equal(s.node('desktop-pet').dataset.mailDelivery,undefined);assert.equal(s.node('pet-mail-envelope').hidden,true);assert.equal(s.node('music-strip-icon').dataset.playing,'true');assert.equal(s.calls.pause,pauseCount);
  // Background time does not catch up animations, and returning can resume a single gesture.
  s.doc.hidden=true;s.doc.fire('visibilitychange');s.advance(30000);assert.equal(s.node('pet-music-notes').hidden,true);s.doc.hidden=false;s.doc.fire('visibilitychange');assert.equal(s.node('desktop-pet').dataset.listening,'true');
  s.node('pet-touch').fire('pointerdown',{isPrimary:true,button:0,pointerId:1,clientX:1100,clientY:650,preventDefault(){}});assert.equal(s.node('pet-music-notes').hidden,true);
  s.node('pet-touch').fire('pointerup',{pointerId:1});assert.equal(s.node('desktop-pet').classList.contains('is-dragging'),false);
  const quiet=store.get();quiet.settings.companion.chatter=false;companion.render(quiet);assert.equal(s.node('pet-music-notes').hidden,true);assert.equal(s.node('pet-speech').hidden,true);companion.render(store.get());
  s.media.matches=true;s.media.fire('change');assert.equal(s.node('pet-music-notes').hidden,true);s.media.matches=false;s.media.fire('change');
  s.node('arcade-player').hidden=false;s.doc.fire('arcade:game-change',{detail:{game:'maze',view:'game'}});assert.equal(s.node('pet-music-notes').hidden,true);assert.equal(s.node('music-embed-host').querySelector('iframe'),frame);
  const latePlay=s.scEvents.get('play');s.doc.fire('arcade:game-change',{detail:{game:'rhythm',view:'game'}});assert.equal(s.node('music-embed-host').children.length,0);assert.equal(s.node('music-strip-icon').dataset.playing,'false');assert.match(s.node('music-strip-state').textContent,/为游戏停止/);
  latePlay();s.win.fire('pagehide');s.advance(60000);assert.equal(s.node('pet-music-notes').hidden,true);assert.equal(s.node('music-strip-icon').dataset.playing,'false');assert.equal(store.exportText(),before);
});

test('real companion cycles new sprite gestures, cancels them for controls/visibility and leaves saves unchanged',t=>{
  const s=fixture(t),before=store.exportText();initCompanion({onCare:()=>{},onManage:()=>{}});
  const root=s.node('desktop-pet'),preview=s.node('pet-preview-daily'),sparkles=s.node('pet-play-sparkles');
  preview.fire('click');assert.equal(root.dataset.behavior,'look');assert.equal(root.dataset.pose,'head-left');assert.equal(sparkles.hidden,true);
  s.advance(550);assert.equal(root.dataset.pose,'head-blink');s.advance(300);assert.equal(root.dataset.pose,'head-right');
  preview.fire('click');assert.equal(root.dataset.behavior,'yawn');assert.equal(root.dataset.pose,'blink');s.advance(350);assert.equal(root.dataset.pose,'yawn-open');
  preview.fire('click');assert.equal(root.dataset.behavior,'roll');assert.equal(root.dataset.pose,'blink');
  s.doc.hidden=true;s.doc.fire('visibilitychange');assert.equal(root.dataset.behavior,'idle');assert.equal(sparkles.hidden,true);
  const count=s.timers.size;s.advance(120000);assert.ok(s.timers.size<=count);assert.equal(root.dataset.behavior,'idle');
  s.doc.hidden=false;s.doc.fire('visibilitychange');preview.fire('click');assert.equal(root.dataset.behavior,'grimace');
  s.win.fire('pagehide');s.advance(120000);assert.equal(root.dataset.behavior,'idle');assert.equal(root.dataset.pose,'idle');assert.equal(store.exportText(),before);
});

test('ordinary lobby hovering permits ambient play while actual lobby controls still interrupt it',t=>{
  const s=fixture(t),before=store.exportText();initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet'),blank=s.node('lobby-title');blank.closest=()=>null;s.node('arcade').append(blank);
  s.doc.fire('pointermove',{target:blank});s.node('pet-preview-daily').fire('click');assert.equal(root.dataset.behavior,'look');
  const control=s.node('lobby-open-maze');control.closest=()=>control;s.node('arcade').append(control);s.doc.fire('pointermove',{target:control});assert.equal(root.dataset.behavior,'idle');assert.equal(s.node('pet-play-sparkles').hidden,true);s.node('pet-preview-daily').fire('click');assert.equal(root.dataset.behavior,'idle');
  s.win.fire('pagehide');s.advance(60000);assert.equal(store.exportText(),before);
  const source=readFileSync(new URL('../assets/arcade/pet-companion.js',import.meta.url),'utf8');assert.match(source,/#music-embed-host iframe, \.site-footer a/);
});

test('companion yields to overlapping paint canvas on layout, scrolling and narrow-screen resizing without saving position',t=>{
 const s=fixture(t),before=store.exportText(),canvas=s.node('doodle-canvas'),paint=s.node('pixel-doodle');paint.append(canvas);
 let visible=false;canvas.getClientRects=()=>visible?[{}]:[];canvas.getBoundingClientRect=()=>s.node('desktop-pet').getBoundingClientRect();
 s.doc.querySelectorAll=selector=>selector.includes('#pixel-doodle canvas')?[canvas]:[];initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet');assert.equal(root.classList.contains('is-yielding'),false);
 visible=true;s.doc.fire('arcade:doodle-layout');assert.equal(root.classList.contains('is-yielding'),true);
 s.node('pet-preview-daily').fire('click');assert.notEqual(root.dataset.behavior,'hop');
 visible=false;s.doc.fire('arcade:doodle-layout');assert.equal(root.classList.contains('is-yielding'),false);
 visible=true;s.doc.fire('scroll');assert.equal(root.classList.contains('is-yielding'),true);
 s.win.innerWidth=390;s.doc.documentElement.clientWidth=390;s.win.fire('resize');s.advance(16);assert.equal(root.classList.contains('is-yielding'),true);
 visible=false;s.doc.fire('arcade:doodle-layout');assert.equal(root.classList.contains('is-yielding'),false);assert.equal(store.exportText(),before);s.win.fire('pagehide');
});

test('open paint workspace protects help and PNG previews even when the canvas itself is elsewhere',t=>{
 const s=fixture(t),before=store.exportText(),panel=s.node('doodle-panel');let visible=true;panel.getClientRects=()=>visible?[{}]:[];panel.getBoundingClientRect=()=>s.node('desktop-pet').getBoundingClientRect();
 s.doc.querySelectorAll=selector=>selector.includes('#pixel-doodle #doodle-panel')?[panel]:[];initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet');assert.equal(root.classList.contains('is-yielding'),true);
 visible=false;s.doc.fire('arcade:doodle-layout');assert.equal(root.classList.contains('is-yielding'),false);assert.equal(store.exportText(),before);s.win.fire('pagehide');
});

test('companion yields to arrangement stickers and dock, but locked stickers do not claim pet space',t=>{
 const s=fixture(t),before=store.exportText(),sticker=s.node('sticker-test');let editing=true;sticker.getClientRects=()=>[{}];sticker.getBoundingClientRect=()=>s.node('desktop-pet').getBoundingClientRect();
 s.doc.querySelectorAll=selector=>editing&&selector.includes('#sticker-layer[data-editing="true"] .pixel-sticker')?[sticker]:[];initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet');assert.equal(root.classList.contains('is-yielding'),true);
 editing=false;s.doc.fire('arcade:doodle-layout');assert.equal(root.classList.contains('is-yielding'),false);assert.equal(store.exportText(),before);s.win.fire('pagehide');
});

test('open mailbox protects letters and private input from overlapping pet without touching saves',t=>{
 const s=fixture(t),before=store.exportText(),panel=s.node('mail-panel');let visible=true;panel.getClientRects=()=>visible?[{}]:[];panel.getBoundingClientRect=()=>s.node('desktop-pet').getBoundingClientRect();
 s.doc.querySelectorAll=selector=>selector.includes('#rabbit-mailbox #mail-panel')?[panel]:[];initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet');assert.equal(root.classList.contains('is-yielding'),true);
 visible=false;s.doc.fire('arcade:doodle-layout');assert.equal(root.classList.contains('is-yielding'),false);assert.equal(store.exportText(),before);s.win.fire('pagehide');
});


test('town navigation yields overlapping companion without hiding remote pet or writing saved position',t=>{
 const s=fixture(t),before=store.exportText(),map=s.node('site-map');let visible=true;
 map.getClientRects=()=>visible?[{}]:[];map.getBoundingClientRect=()=>s.node('desktop-pet').getBoundingClientRect();
 s.doc.querySelectorAll=selector=>selector.includes('#site-map')?[map]:[];initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet');
 assert.equal(root.classList.contains('is-yielding'),true);
 visible=false;s.doc.fire('scroll');assert.equal(root.classList.contains('is-yielding'),false);
 visible=true;map.getBoundingClientRect=()=>({left:0,top:0,width:100,height:100});s.doc.fire('scroll');assert.equal(root.classList.contains('is-yielding'),false);
 map.getBoundingClientRect=()=>root.getBoundingClientRect();s.win.innerWidth=320;s.doc.documentElement.clientWidth=320;s.win.fire('resize');s.advance(16);assert.equal(root.classList.contains('is-yielding'),true);
 assert.equal(store.exportText(),before);s.win.fire('pagehide');
});


test('automatic idle gestures start without preview despite frequent unrelated layout notifications',t=>{
 const s=fixture(t),before=store.exportText();initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet');let gestures=new Set();
 for(let i=0;i<120;i++){for(const type of ['arcade:doodle-layout','arcade:music-layout','arcade:journal-change'])s.doc.fire(type);s.advance(500);if(root.dataset.behavior&&root.dataset.behavior!=='idle')gestures.add(root.dataset.behavior);}
 assert.ok(gestures.size>=2,'autonomous routines must cycle without user preview');assert.equal(store.exportText(),before);s.win.fire('pagehide');s.advance(120000);assert.equal(root.dataset.behavior,'idle');
});
test('an actual new overlapping control stops an automatic gesture, then idle resumes after it disappears',t=>{
 const s=fixture(t);initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet');let started=false;for(let i=0;i<100;i++){s.advance(100);if(root.dataset.behavior!=='idle'&&root.dataset.behavior){started=true;break;}}assert.ok(started);
 const panel=s.node('mail-panel');panel.getClientRects=()=>[{}];panel.getBoundingClientRect=()=>root.getBoundingClientRect();s.doc.querySelectorAll=selector=>selector.includes('#rabbit-mailbox #mail-panel')?[panel]:[];s.doc.fire('arcade:doodle-layout');assert.equal(root.dataset.behavior,'idle');assert.equal(root.classList.contains('is-yielding'),true);
 s.advance(20000);assert.equal(root.dataset.behavior,'idle');s.doc.querySelectorAll=()=>[];s.doc.fire('arcade:doodle-layout');let resumed=false;for(let i=0;i<100;i++){s.advance(100);if(root.dataset.behavior!=='idle'){resumed=true;break;}}assert.ok(resumed);s.win.fire('pagehide');
});


test('real companion performs one in-place courier sequence without modifying position, care or saved data',t=>{const s=fixture(t),before=store.exportText();initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet'),envelope=s.node('pet-mail-envelope'),point=[root.style.left,root.style.top];s.doc.fire(MAIL_DELIVERY_EVENT);assert.equal(root.dataset.mailDelivery,'true');assert.equal(envelope.hidden,false);assert.equal(root.dataset.pose,'look');assert.equal(s.node('pet-play-sparkles').hidden,true);s.advance(850);assert.equal(root.dataset.pose,'happy');s.doc.fire('arcade:music-layout');assert.equal(root.dataset.mailDelivery,'true','courier care does not cancel itself');s.advance(1050);assert.equal(root.dataset.pose,'blink');s.doc.fire(MAIL_DELIVERY_EVENT);s.advance(1100);assert.equal(root.dataset.mailDelivery,undefined);assert.equal(envelope.hidden,true);assert.equal(root.dataset.pose,'idle');assert.deepEqual([root.style.left,root.style.top],point);assert.equal(store.exportText(),before);s.win.fire('pagehide');});
test('typing and genuine care delay delivery until safe without interrupting either',t=>{const s=fixture(t);const c=initCompanion({onCare:()=>{},onManage:()=>{}}),root=s.node('desktop-pet'),input=s.node('mail-guest-text');input.tag='textarea';s.doc.activeElement=input;s.doc.fire(MAIL_DELIVERY_EVENT);s.advance(2000);assert.equal(root.dataset.mailDelivery,undefined);s.doc.activeElement=s.doc.body;s.advance(400);assert.equal(root.dataset.mailDelivery,'true');c.say('先照顾小兔','feed');assert.equal(root.dataset.mailDelivery,undefined);assert.equal(root.dataset.pose,'feed');s.doc.fire(MAIL_DELIVERY_EVENT);s.advance(3200);assert.equal(root.dataset.mailDelivery,undefined);assert.equal(root.dataset.pose,'feed');s.advance(400);assert.equal(root.dataset.mailDelivery,'true');s.advance(3000);assert.equal(root.dataset.pose,'idle');s.win.fire('pagehide');});
test('pending courier expires after 45 seconds and is not resurrected when typing ends',t=>{const s=fixture(t);initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet'),input=s.node('mail-guest-text');input.tag='textarea';s.doc.activeElement=input;s.doc.fire(MAIL_DELIVERY_EVENT);s.advance(44000);s.doc.fire(MAIL_DELIVERY_EVENT);s.advance(1000);s.doc.activeElement=s.doc.body;s.doc.fire('arcade:doodle-layout');s.advance(5000);assert.equal(root.dataset.mailDelivery,undefined);assert.equal(s.node('pet-mail-envelope').hidden,true);s.win.fire('pagehide');});
for(const reason of ['menu','drag','hover','typing','yield','sleep','minimized','reduced','game','blur','pagehide'])test(`active companion courier yields immediately to ${reason} without delayed sprite or replay`,t=>{const s=fixture(t),before=store.exportText(),c=initCompanion({onCare:()=>{},onManage:()=>{}}),root=s.node('desktop-pet');s.doc.fire(MAIL_DELIVERY_EVENT);assert.equal(root.dataset.mailDelivery,'true');switch(reason){case 'menu':s.node('desktop-pet-name').fire('click');break;case 'drag':s.node('pet-touch').fire('pointerdown',{isPrimary:true,button:0,pointerId:1,clientX:1100,clientY:650,preventDefault(){}});break;case 'hover':root.fire('pointerenter');break;case 'typing':{const input=s.node('mail-guest-text');input.tag='textarea';s.doc.activeElement=input;s.doc.fire('focusin',{target:input});break;}case 'yield':{const panel=s.node('mail-panel');panel.getClientRects=()=>[{}];panel.getBoundingClientRect=()=>root.getBoundingClientRect();s.doc.querySelectorAll=()=>[panel];s.doc.fire('arcade:doodle-layout');break;}case 'sleep':{const save=store.get();save.pet.sleeping=true;c.render(save);break;}case 'minimized':{const save=store.get();save.settings.companion.minimized=true;c.render(save);break;}case 'reduced':s.media.matches=true;s.media.fire('change');break;case 'game':s.node('arcade-player').hidden=false;s.doc.fire('arcade:game-change');break;case 'blur':s.win.fire('blur');break;case 'pagehide':s.win.fire('pagehide');break;}assert.equal(root.dataset.mailDelivery,undefined);assert.equal(s.node('pet-mail-envelope').hidden,true);s.advance(4000);assert.equal(root.dataset.mailDelivery,undefined);assert.equal(store.exportText(),before);s.win.fire('pagehide');s.advance(60000);assert.equal(root.dataset.mailDelivery,undefined);});
for(const reason of ['sleep','minimized','reduced','game','hidden','blur','pagehide'])test(`delivery arriving while ${reason} is discarded rather than waking or recalling the pet`,t=>{const s=fixture(t),before=store.exportText(),c=initCompanion({onCare:()=>{},onManage:()=>{}}),root=s.node('desktop-pet');switch(reason){case 'sleep':{const save=store.get();save.pet.sleeping=true;c.render(save);break;}case 'minimized':{const save=store.get();save.settings.companion.minimized=true;c.render(save);break;}case 'reduced':s.media.matches=true;s.media.fire('change');break;case 'game':s.node('arcade-player').hidden=false;s.doc.fire('arcade:game-change');break;case 'hidden':s.doc.hidden=true;s.doc.fire('visibilitychange');break;case 'blur':s.win.fire('blur');break;case 'pagehide':s.win.fire('pagehide');break;}s.doc.fire(MAIL_DELIVERY_EVENT);s.advance(5000);assert.equal(root.dataset.mailDelivery,undefined);c.render(store.get());s.doc.hidden=false;s.node('arcade-player').hidden=true;s.media.matches=false;s.win.fire('pageshow');s.win.fire('focus');s.doc.fire('arcade:doodle-layout');s.advance(5000);assert.equal(root.dataset.mailDelivery,undefined);assert.equal(store.exportText(),before);s.win.fire('pagehide');});
test('canceling a queued courier on an actual click or page departure prevents later surprise gestures',t=>{const s=fixture(t);initCompanion({onCare:()=>{},onManage:()=>{}});const input=s.node('mail-guest-text');input.tag='textarea';s.doc.activeElement=input;s.doc.fire(MAIL_DELIVERY_EVENT);s.doc.fire('pointerdown',{target:s.doc.body});s.doc.activeElement=s.doc.body;s.advance(1200);assert.equal(s.node('desktop-pet').dataset.mailDelivery,undefined);s.doc.activeElement=input;s.doc.fire(MAIL_DELIVERY_EVENT);s.win.fire('pagehide');s.doc.activeElement=s.doc.body;s.win.fire('pageshow');s.advance(1200);assert.equal(s.node('desktop-pet').dataset.mailDelivery,undefined);s.win.fire('pagehide');});

test('real preview selector can request all thirteen gestures with sprite frames and no save writes',t=>{const s=fixture(t),before=store.exportText();initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet');for(const kind of ['look','yawn','roll','grimace','nuzzle','walk','shake','sit','hop','scratch','doze','tail','peek']){s.node('pet-preview-action').value=kind;s.node('pet-preview-daily').fire('click');assert.equal(root.dataset.behavior,kind,kind);assert.equal(root.dataset.gesture,kind);s.advance(4500);assert.equal(root.dataset.behavior,'idle');assert.equal(root.dataset.pose,'idle');assert.equal(s.node('pet-play-sparkles').hidden,true);}assert.equal(store.exportText(),before);s.win.fire('pagehide');s.advance(10000);});
test('real confirmed playback may choose a daily sprite gesture, not only notes, and pausing cancels its frames',t=>{const s=fixture(t),before=store.exportText(),previous=Math.random;Math.random=()=>.1;t.after(()=>Math.random=previous);initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet');s.doc.fire('arcade:music-state',{detail:{source:'embed',status:'playing',playing:true}});assert.equal(root.dataset.musicGesture,'look');assert.equal(root.dataset.gesture,'look');assert.equal(root.dataset.pose,'head-left');assert.equal(root.dataset.listening,'false');assert.equal(s.node('pet-music-notes').hidden,true);s.advance(550);assert.equal(root.dataset.pose,'head-blink');s.doc.fire('arcade:music-state',{detail:{source:'embed',status:'paused',playing:false}});assert.equal(root.dataset.behavior,'idle');assert.equal(root.dataset.pose,'idle');s.advance(200);assert.equal(root.dataset.pose,'idle');assert.equal(store.exportText(),before);s.win.fire('pagehide');});

test('real companion reads updated care stats on its next idle draw without altering saves or manual previews',t=>{
 const s=fixture(t),before=store.exportText(),previous=Math.random;Math.random=()=>.3;t.after(()=>Math.random=previous);
 const companion=initCompanion({onCare:()=>{},onManage:()=>{}}),root=s.node('desktop-pet'),save=store.get();Object.assign(save.pet,{fullness:50,mood:50,energy:50,cleanliness:50});companion.render(save);
 s.advance(6000);assert.equal(root.dataset.behavior,'roll');save.pet.energy=0;companion.render(save);assert.equal(root.dataset.behavior,'roll','new stats do not restart current animation');
 s.advance(8850);assert.equal(root.dataset.behavior,'yawn');s.node('pet-preview-action').value='roll';s.node('pet-preview-daily').fire('click');assert.equal(root.dataset.behavior,'roll','manual preview overrides weighted preference');
 assert.equal(store.exportText(),before);s.win.fire('pagehide');s.advance(60000);assert.equal(root.dataset.behavior,'idle');
});
for(const energy of [50,0])test(`real confirmed music uses current energy ${energy} for weighted mixed gestures`,t=>{
 const s=fixture(t),before=store.exportText(),previous=Math.random;Math.random=()=>.23;t.after(()=>Math.random=previous);
 const companion=initCompanion({onCare:()=>{},onManage:()=>{}}),save=store.get();Object.assign(save.pet,{fullness:50,mood:50,energy,cleanliness:50});companion.render(save);
 s.doc.fire('arcade:music-state',{detail:{source:'embed',status:'playing',playing:true}});const root=s.node('desktop-pet');assert.equal(root.dataset.musicGesture,energy===0?'yawn':'grimace');assert.equal(root.dataset.gesture,energy===0?'yawn':'grimace');
 s.doc.fire('arcade:music-state',{detail:{source:'embed',status:'paused',playing:false}});assert.equal(root.dataset.behavior,'idle');assert.equal(store.exportText(),before);s.win.fire('pagehide');
});


test('companion warms only idle at startup, then the chosen action frames once without altering save',t=>{
  const s=fixture(t),before=store.exportText();initCompanion({onCare:()=>{},onManage:()=>{}});
  assert.equal(s.warmed.length,1);assert.match(s.warmed[0],/idle\.webp/);
  const preview=s.node('pet-preview-daily');preview.fire('click');
  assert.equal(s.node('desktop-pet').dataset.behavior,'look');assert.equal(new Set(s.warmed).size,s.warmed.length);assert.ok(s.warmed.length<10);assert.ok(s.warmed.some(src=>src.includes('head-left')));assert.ok(s.warmed.some(src=>src.includes('head-right')));
  const count=s.warmed.length;s.advance(2000);assert.equal(s.warmed.length,count);
  for(const kind of ['yawn','roll','grimace','nuzzle','walk','shake','sit','hop','scratch','doze','tail','peek'])preview.fire('click');
  assert.equal(new Set(s.warmed).size,s.warmed.length);assert.ok(s.warmed.length<=33);s.win.fire('pagehide');s.advance(60000);assert.equal(store.exportText(),before);
});

function theaterClock(t, initial='2026-12-11T08:00:00') {
  let stamp=Date.parse(`${initial}+08:00`);
  const original=Object.getOwnPropertyDescriptor(Date,'now'), random=Math.random;
  Object.defineProperty(Date,'now',{configurable:true,writable:true,value:()=>stamp});Math.random=()=>0;
  t.after(()=>{Object.defineProperty(Date,'now',original);Math.random=random;});
  return value=>stamp=Date.parse(`${value}+08:00`);
}
const theaterDurations={'theater-morning':4500,'theater-afternoon':4800,'theater-evening':4600,'theater-night':5000};
for(const [kind,duration] of Object.entries(theaterDurations))test(`real ${kind} preview shows finite scenery, retains equipment and position, and cleans up`,t=>{
  const s=fixture(t);theaterClock(t);const before=store.exportText();initCompanion({onCare:()=>{},onManage:()=>{}});
  const root=s.node('desktop-pet'),scene=s.node('pet-theater-scene'),point=[root.style.left,root.style.top],toy=s.node('pet-gift-toy'),gift=[toy.hidden,toy.src,toy.dataset.gift];
  assert.equal(s.warmed.length,1);s.node('pet-theater-play').value=kind;s.node('pet-preview-theater').fire('click');
  assert.equal(root.dataset.theater,kind);assert.equal(root.dataset.behavior,kind);assert.equal(root.dataset.gesture,undefined);assert.equal(scene.hidden,false);assert.ok(s.warmed.length<12);assert.equal(new Set(s.warmed).size,s.warmed.length);
  s.advance(duration-300);assert.equal(root.dataset.theater,kind);s.advance(300);assert.equal(root.dataset.theater,undefined);assert.equal(scene.hidden,true);assert.equal(root.dataset.behavior,'idle');assert.equal(root.dataset.pose,'idle');assert.deepEqual([root.style.left,root.style.top],point);assert.deepEqual([toy.hidden,toy.src,toy.dataset.gift],gift);assert.equal(store.exportText(),before);s.win.fire('pagehide');s.advance(120000);assert.equal(scene.hidden,true);
});
test('manual theater works out of period with automatic setting off and does not consume the current automatic play',t=>{
  const s=fixture(t);theaterClock(t);initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet');s.node('pet-theater-auto').checked=false;s.node('pet-theater-auto').fire('change');
  s.node('pet-theater-play').value='theater-night';s.node('pet-preview-theater').fire('click');assert.equal(root.dataset.theater,'theater-night');s.advance(5000);assert.equal(root.dataset.theater,undefined);
  for(let i=0;i<300;i++){s.advance(100);assert.equal(root.dataset.theater,undefined);}
  s.node('pet-theater-auto').checked=true;s.node('pet-theater-auto').fire('change');let saw=false;
  for(let i=0;i<120;i++){s.advance(100);if(root.dataset.theater==='theater-morning')saw=true;}assert.ok(saw);
  assert.match(s.node('pet-theater-status').textContent,/北京时间 · 早晨/);s.win.fire('pagehide');
});
test('automatic theater starts after 20 idle seconds only, once per page/day, sharing original timer opportunities',t=>{
  const s=fixture(t);theaterClock(t);const before=store.exportText();initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet');
  s.advance(19999);assert.equal(root.dataset.theater,undefined);let starts=0,last=null;
  for(let i=0;i<1000;i++){s.advance(100);const current=root.dataset.theater??null;if(current&&!last){starts++;assert.equal(current,'theater-morning');}last=current;}
  assert.equal(starts,1);assert.equal(store.exportText(),before);s.win.fire('pagehide');s.advance(120000);assert.equal(root.dataset.theater,undefined);assert.equal(s.node('pet-theater-scene').hidden,true);
});
test('manually previewing current theater does not consume its automatic opportunity',t=>{
  const s=fixture(t);theaterClock(t);initCompanion({onCare:()=>{},onManage:()=>{}});s.node('pet-preview-theater').fire('click');assert.equal(s.node('desktop-pet').dataset.theater,'theater-morning');s.advance(4500);
  let saw=false;for(let i=0;i<400;i++){s.advance(100);if(s.node('desktop-pet').dataset.theater==='theater-morning')saw=true;}assert.equal(saw,true);s.win.fire('pagehide');
});
test('disabling auto theater stops scenery immediately, but original random idle actions continue',t=>{
  const s=fixture(t);theaterClock(t);const before=store.exportText();initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet');s.advance(26000);assert.equal(root.dataset.theater,'theater-morning');
  s.node('pet-theater-auto').checked=false;s.node('pet-theater-auto').fire('change');assert.equal(root.dataset.theater,undefined);assert.equal(s.node('pet-theater-scene').hidden,true);assert.match(s.node('pet-theater-status').textContent,/已关闭/);
  let ordinary=false;for(let i=0;i<400;i++){s.advance(100);assert.equal(root.dataset.theater,undefined);if(root.dataset.gesture)ordinary=true;}assert.ok(ordinary);assert.equal(store.exportText(),before);s.win.fire('pagehide');
});
test('confirmed music can play the current theater without controlling audio, and pause cancels every frame',t=>{
  const s=fixture(t);theaterClock(t);const before=store.exportText();initCompanion({onCare:()=>{},onManage:()=>{}});const root=s.node('desktop-pet');s.advance(23000);
  s.doc.fire('arcade:music-state',{detail:{source:'embed',playing:true,status:'loading'}});assert.equal(root.dataset.theater,undefined);
  s.doc.fire('arcade:music-state',{detail:{source:'embed',playing:true,status:'playing'}});assert.equal(root.dataset.theater,'theater-morning');assert.equal(root.dataset.musicGesture,'theater-morning');assert.equal(root.dataset.listening,'false');assert.equal(s.node('pet-music-notes').hidden,true);assert.match(s.node('pet-speech').textContent,/第一缕阳光/);assert.equal(s.calls.pause,0);
  s.advance(650);assert.equal(root.dataset.pose,'scratch-up');s.doc.fire('arcade:music-state',{detail:{source:'embed',playing:false,status:'paused'}});assert.equal(root.dataset.theater,undefined);assert.equal(s.node('pet-theater-scene').hidden,true);assert.equal(root.dataset.pose,'idle');s.advance(1000);assert.equal(root.dataset.pose,'idle');assert.equal(s.calls.pause,0);assert.equal(store.exportText(),before);s.win.fire('pagehide');
});
test('theater period refreshes on navigation/foreground without creating a separate clock or catch-up queue',t=>{
  const s=fixture(t),setWall=theaterClock(t);initCompanion({onCare:()=>{},onManage:()=>{}});const before=s.timers.size;
  assert.match(s.node('pet-theater-status').textContent,/早晨/);setWall('2026-12-11T18:00:00');s.doc.fire('site:section-change',{detail:{view:'profile'}});assert.match(s.node('pet-theater-status').textContent,/傍晚/);assert.equal(s.timers.size,before);
  s.doc.hidden=true;s.doc.fire('visibilitychange');setWall('2026-12-12T01:00:00');s.advance(86400000);assert.equal(s.node('desktop-pet').dataset.theater,undefined);s.doc.hidden=false;s.doc.fire('visibilitychange');assert.match(s.node('pet-theater-status').textContent,/夜间/);assert.equal(s.node('desktop-pet').dataset.theater,undefined);s.win.fire('pagehide');
});
for(const reason of ['menu','drag','hover','typing','yield','care','sleep','minimized','reduced','game','hidden','blur','pagehide'])test(`active theater cancels immediately for ${reason}, with no delayed scenery or save writes`,t=>{
  const s=fixture(t);theaterClock(t);const before=store.exportText(),c=initCompanion({onCare:()=>{},onManage:()=>{}}),root=s.node('desktop-pet');s.node('pet-theater-play').value='theater-night';s.node('pet-preview-theater').fire('click');assert.equal(root.dataset.theater,'theater-night');
  switch(reason){case 'menu':s.node('desktop-pet-name').fire('click');break;case 'drag':s.node('pet-touch').fire('pointerdown',{isPrimary:true,button:0,pointerId:1,clientX:1100,clientY:650,preventDefault(){}});break;case 'hover':root.fire('pointerenter');break;case 'typing':{const input=s.node('mail-guest-text');input.tag='textarea';s.doc.activeElement=input;s.doc.fire('focusin',{target:input});break;}case 'yield':{const panel=s.node('mail-panel');panel.getClientRects=()=>[{}];panel.getBoundingClientRect=()=>root.getBoundingClientRect();s.doc.querySelectorAll=()=>[panel];s.doc.fire('arcade:doodle-layout');break;}case 'care':c.say('吃点胡萝卜','feed');break;case 'sleep':{const save=store.get();save.pet.sleeping=true;c.render(save);break;}case 'minimized':{const save=store.get();save.settings.companion.minimized=true;c.render(save);break;}case 'reduced':s.media.matches=true;s.media.fire('change');break;case 'game':s.node('arcade-player').hidden=false;s.doc.fire('arcade:game-change');break;case 'hidden':s.doc.hidden=true;s.doc.fire('visibilitychange');break;case 'blur':s.win.fire('blur');break;case 'pagehide':s.win.fire('pagehide');break;}
  assert.equal(root.dataset.theater,undefined);assert.equal(s.node('pet-theater-scene').hidden,true);s.advance(5200);assert.equal(root.dataset.theater,undefined);assert.equal(s.node('pet-theater-scene').hidden,true);assert.equal(store.exportText(),before);s.win.fire('pagehide');s.advance(120000);
});
test('theater previews never wake sleeping pets or override reduced-motion settings',t=>{const s=fixture(t);theaterClock(t);const c=initCompanion({onCare:()=>{},onManage:()=>{}}),save=store.get();save.pet.sleeping=true;c.render(save);s.node('pet-preview-theater').fire('click');assert.equal(s.node('desktop-pet').dataset.theater,undefined);assert.equal(s.node('desktop-pet').dataset.pose,'sleep');c.render(store.get());s.media.matches=true;s.media.fire('change');s.node('pet-preview-theater').fire('click');assert.equal(s.node('desktop-pet').dataset.theater,undefined);s.win.fire('pagehide');});
