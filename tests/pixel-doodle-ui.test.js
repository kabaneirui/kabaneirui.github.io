import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountPixelDoodle} from '../assets/arcade/pixel-doodle-ui.js';
import {blankDoodle,doodleTemplate} from '../assets/arcade/pixel-doodle.js';
import {DOODLE_SAVE_KEY} from '../assets/arcade/doodle-save.js';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8'),flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({raw=null,unavailable=false,noCanvas=false,renderPNG,onSticker=null}={}){
 class Events{listeners=new Map();addEventListener(n,f){if(!this.listeners.has(n))this.listeners.set(n,new Set());this.listeners.get(n).add(f);}removeEventListener(n,f){this.listeners.get(n)?.delete(f);}dispatchEvent(e){for(const f of this.listeners.get(e.type)??[])f(e);if(e.type==='keydown'&&this.parent&&!e.stopped)this.parent.dispatchEvent(e);return !e.defaultPrevented;}fire(n,args={}){const e={type:n,target:this,button:0,pointerType:'mouse',pointerId:1,defaultPrevented:false,preventDefault(){this.prevented=true;this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},...args};this.dispatchEvent(e);return e;}}
 const document=new Events();document.hidden=false;document.activeElement=null;
 class Node extends Events{parent=null;tag='button';editable=false;children=[];dataset={};attrs={};hidden=false;disabled=false;value='';checked=false;textContent='';style={setProperty(){}};ownerDocument=document;
  replaceChildren(...children){this.children=[];this.append(...children);}append(...children){for(const child of children)child.parent=this;this.children.push(...children);}contains(other){return this===other||!!other?.parent&&this.contains(other.parent);}closest(selector){if(selector==='[data-album-action]'&&this.dataset.albumAction)return this;return selector.includes(this.tag)&&['input','select','textarea'].includes(this.tag)||selector.includes('[contenteditable]')&&this.editable?this:this.parent?.closest(selector)??null;}setAttribute(k,v){this.attrs[k]=v;}getAttribute(k){return this.attrs[k]??null;}removeAttribute(k){delete this.attrs[k];delete this[k];}
  focus(){const old=document.activeElement;document.activeElement=this;if(old&&old!==this)old.fire('blur');this.fire('focus');}
  querySelector(selector){return selector.startsWith('#')?node(selector.slice(1)):tools.find(n=>n.dataset.doodleTool==='pencil');}
  getBoundingClientRect(){return {left:0,top:0,width:320,height:320};}capture=null;setPointerCapture(id){this.capture=id;}hasPointerCapture(id){return id===this.capture;}releasePointerCapture(id){this.capture=null;this.fire('lostpointercapture',{pointerId:id});}
 }
 let root;const nodes=new Map(),node=id=>{if(!nodes.has(id)){const n=new Node();n.parent=root;n.tag=id==='doodle-canvas'?'canvas':id==='doodle-color'||id==='doodle-transparent'?'input':id==='doodle-brush'?'select':'button';nodes.set(id,n);}return nodes.get(id);};
 const tools=['pencil','eraser','fill','picker'].map(kind=>{const n=new Node();n.dataset.doodleTool=kind;return n;});
 const templates=['rabbit','carrot'].map(kind=>{const n=new Node();n.dataset.doodleTemplate=kind;return n;});
 root=new Node();root.tag='section';for(const n of [...tools,...templates])n.parent=root;root.querySelectorAll=s=>s==='[data-doodle-tool]'?tools:templates;document.createElement=()=>new Node();
 const ctx={clearRect(){},fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},strokeRect(){}};
 for(const id of ['doodle-canvas','doodle-preview'])node(id).getContext=()=>noCanvas?null:ctx;
 const timers=new Map();let timer=0;const win=new Events();win.CustomEvent=class{constructor(type){this.type=type;}};win.setTimeout=fn=>{timers.set(++timer,fn);return timer;};
 const saved=new Map([['arcade-save','existing-game-pet-records'],['march-rabbit:farm-demo:v1','existing-farm']]);if(raw!==null)saved.set(DOODLE_SAVE_KEY,raw);
 const accesses=[],writes=[];let failRead=unavailable,failWrite=unavailable;
 const storage={getItem(k){accesses.push(k);if(failRead)throw Error('blocked');return saved.get(k)??null;},setItem(k,v){if(failWrite)throw Error('quota');writes.push([k,v]);saved.set(k,v);}};
 const urls=[],revoked=[],urlAPI={createObjectURL:blob=>{const url='blob:test-'+urls.length;urls.push({url,blob});return url;},revokeObjectURL:url=>revoked.push(url)};
 const controller=mountPixelDoodle(root,{getStorage:()=>storage,hostWindow:win,onSticker,renderPNG:renderPNG??(async()=>new Blob(['png'],{type:'image/png'})),urlAPI});
 const click=id=>node(id).fire('click'),tool=kind=>tools.find(n=>n.dataset.doodleTool===kind).fire('click'),template=kind=>templates.find(n=>n.dataset.doodleTemplate===kind).fire('click');
 const down=(x=15,y=15,args={})=>node('doodle-canvas').fire('pointerdown',{clientX:x,clientY:y,...args});
 const move=(x,y,args={})=>node('doodle-canvas').fire('pointermove',{clientX:x,clientY:y,...args});
 const up=(args={})=>node('doodle-canvas').fire('pointerup',args);
 return {root,node,controller,win,document,saved,writes,accesses,storage,urls,revoked,timers,click,tool,template,down,move,up,block(read,write=read){failRead=read;failWrite=write;}};
}
const pixels=f=>f.controller.get().pixels.filter(c=>c!==null).length;
test('paint window opens on demand, without writing storage or adding global keyboard input',()=>{
 const f=fixture();assert.equal(f.controller.get(),null);assert.equal(f.node('doodle-open').disabled,false);assert.equal(f.accesses.length,0);f.click('doodle-open');assert.equal(pixels(f),0);assert.equal(f.node('doodle-panel').hidden,false);assert.equal(f.node('doodle-cover').hidden,true);assert.equal(f.writes.length,0);assert.equal(f.win.listeners.has('keydown'),false);assert.equal(f.document.listeners.has('keydown'),false);assert.equal(f.node('doodle-palette').children.length,16);f.controller.dispose();
});
test('pointer interpolation creates one undo item and one save per drag, with isolated keys',()=>{
 const f=fixture();f.controller.open();f.down(5,5);f.move(315,5);assert.equal(pixels(f),32);assert.equal(f.writes.length,0);f.up();assert.equal(f.writes.length,1);assert.deepEqual(f.accesses.every(k=>k===DOODLE_SAVE_KEY),true);assert.equal(f.saved.get('arcade-save'),'existing-game-pet-records');assert.equal(f.saved.get('march-rabbit:farm-demo:v1'),'existing-farm');f.click('doodle-undo');assert.equal(pixels(f),0);f.click('doodle-redo');assert.equal(pixels(f),32);f.controller.dispose();
});
test('right click and concurrent pointers cannot draw or finish the primary stroke',()=>{
 const f=fixture();f.controller.open();f.down(5,5,{button:2});assert.equal(pixels(f),0);f.down(5,5);f.down(15,15,{pointerId:2,pointerType:'touch'});f.move(315,315,{pointerId:2});f.up({pointerId:2});assert.equal(pixels(f),1);assert.equal(f.writes.length,0);f.up();assert.equal(f.writes.length,1);f.controller.dispose();
});
test('leaving and reentering the canvas does not draw an unexpected bridging line',()=>{
 const f=fixture();f.controller.open();f.down(5,5);f.move(-10,-10);f.move(315,315);f.up();assert.equal(pixels(f),2);assert.equal(f.controller.get().pixels[33],null);f.controller.dispose();
});
test('touch cancellation, capture loss and window pointerup keep partial work undoable',()=>{
 for(const finish of ['pointercancel','lostpointercapture','window']){const f=fixture();f.controller.open();f.down(5,5,{pointerType:'touch'});f.move(35,5,{pointerType:'touch'});if(finish==='window')f.win.fire('pointerup');else f.node('doodle-canvas').fire(finish);assert.equal(f.writes.length,1);assert.equal(pixels(f),4);f.click('doodle-undo');assert.equal(pixels(f),0);f.controller.dispose();}
});
test('tool selection, custom color, brush and palette update drawing without saving preferences',()=>{
 const f=fixture();f.controller.open();const red=f.node('doodle-palette').children[3];red.fire('click');f.node('doodle-brush').value='3';f.node('doodle-brush').fire('change');assert.equal(f.writes.length,0);f.down(155,155);f.up();assert.equal(pixels(f),9);assert.equal(f.controller.get().pixels[15*32+15],'#ff86c8');f.node('doodle-color').value='#ABCDEF';f.node('doodle-color').fire('input');assert.equal(f.node('doodle-color-value').textContent,'#ABCDEF');f.down(205,205);f.up();assert.equal(f.controller.get().pixels[20*32+20],'#abcdef');f.controller.dispose();
});
test('fill is a single history item, erase is transparent and picker returns to pencil',()=>{
 const f=fixture();f.controller.open();f.tool('fill');f.down(5,5);assert.equal(pixels(f),1024);assert.equal(f.writes.length,1);f.tool('eraser');f.down(5,5);f.up();assert.equal(f.controller.get().pixels[0],null);f.tool('picker');f.down(5,5);assert.match(f.node('doodle-status').textContent,/透明/);f.down(15,5);assert.match(f.node('doodle-status').textContent,/已取色/);assert.equal(f.node('doodle-color-value').textContent,'#BE9BFF');f.click('doodle-undo');assert.equal(pixels(f),1024);f.click('doodle-undo');assert.equal(pixels(f),0);f.controller.dispose();
});
test('templates and clear require confirmation, cancel is a no-op and confirm is undoable',()=>{
 const f=fixture();f.controller.open();f.template('rabbit');assert.equal(pixels(f),0);assert.equal(f.writes.length,0);assert.equal(f.node('doodle-confirm').hidden,false);f.click('doodle-confirm-no');assert.equal(pixels(f),0);f.template('rabbit');f.click('doodle-confirm-yes');assert.deepEqual(f.controller.get(),doodleTemplate('rabbit'));f.click('doodle-clear');assert.ok(pixels(f)>0);f.click('doodle-confirm-yes');assert.equal(pixels(f),0);f.click('doodle-undo');assert.deepEqual(f.controller.get(),doodleTemplate('rabbit'));f.controller.dispose();
});
test('canvas-only movement and tools coexist with a single bubbled undo/redo handler',()=>{
 const f=fixture();f.controller.open();const canvas=f.node('doodle-canvas');canvas.focus();assert.equal(canvas.fire('keydown',{key:'ArrowLeft'}).prevented,true);canvas.fire('keydown',{key:' '});assert.equal(pixels(f),1);canvas.fire('keydown',{key:' ',repeat:true});assert.equal(f.writes.length,1);assert.equal(canvas.fire('keydown',{key:'z',metaKey:true}).prevented,true);assert.equal(pixels(f),0);canvas.fire('keydown',{key:'Z',ctrlKey:true,shiftKey:true});assert.equal(pixels(f),1);canvas.fire('keydown',{key:'e'});canvas.fire('keydown',{key:'Enter'});assert.equal(pixels(f),0);const alt=canvas.fire('keydown',{key:' ',altKey:true});assert.equal(alt.prevented,undefined);canvas.fire('keydown',{key:'Escape'});assert.equal(f.node('doodle-panel').hidden,true);assert.equal(f.document.activeElement,f.node('doodle-open'));f.controller.dispose();
});
test('closing completes an active stroke and reopening keeps history and the current document',()=>{
 const f=fixture();f.controller.open();f.down(5,5);f.move(35,5);f.click('doodle-close');assert.equal(f.writes.length,1);assert.equal(pixels(f),4);f.controller.open();assert.equal(pixels(f),4);assert.equal(f.writes.length,1);f.click('doodle-undo');assert.equal(pixels(f),0);f.controller.dispose();
});
test('refresh-style remount restores the separate local document but not undo history',()=>{
 const raw=JSON.stringify(doodleTemplate('rabbit')),f=fixture({raw});f.controller.open();assert.deepEqual(f.controller.get(),doodleTemplate('rabbit'));assert.equal(f.node('doodle-undo').disabled,true);assert.match(f.node('doodle-save-state').textContent,/已保存/);assert.equal(f.writes.length,0);f.controller.dispose();
});
test('damaged raw save remains untouched during drawing, close, export and retry until explicit overwrite',async()=>{
 const f=fixture({raw:'damaged-original'});f.controller.open();f.down();f.up();assert.equal(f.saved.get(DOODLE_SAVE_KEY),'damaged-original');f.click('doodle-export');await flush();assert.equal(f.writes.length,0);f.click('doodle-close');assert.equal(f.saved.get(DOODLE_SAVE_KEY),'damaged-original');f.controller.open();f.click('doodle-storage-force');assert.equal(f.writes.length,1);assert.equal(JSON.parse(f.saved.get(DOODLE_SAVE_KEY)).pixels.filter(Boolean).length,1);f.controller.dispose();
});
test('private mode and quota failures retain drawing, undo and PNG with honest save state',async()=>{
 const f=fixture({unavailable:true});f.controller.open();f.down();f.up();assert.match(f.node('doodle-save-state').textContent,/不可用/);f.click('doodle-export');await flush();assert.equal(f.urls.length,1);assert.equal(pixels(f),1);f.block(false);f.click('doodle-storage-retry');assert.equal(f.writes.length,1);assert.match(f.node('doodle-save-state').textContent,/已保存/);f.block(false,true);f.down(25,25);f.up();assert.match(f.node('doodle-save-state').textContent,/不可用/);f.click('doodle-undo');assert.equal(pixels(f),1);f.controller.dispose();
});
test('a concurrent write is detected even before a storage event and requires a deliberate choice',()=>{
 const f=fixture();f.controller.open();const other=JSON.stringify(doodleTemplate('carrot'));f.saved.set(DOODLE_SAVE_KEY,other);f.down();f.up();assert.equal(f.writes.length,0);assert.equal(f.saved.get(DOODLE_SAVE_KEY),other);assert.match(f.node('doodle-storage-text').textContent,/另一个页面/);f.click('doodle-storage-load');assert.deepEqual(f.controller.get(),doodleTemplate('carrot'));assert.equal(f.writes.length,0);assert.equal(f.node('doodle-undo').disabled,true);f.controller.dispose();
});
test('storage events protect changes, ignore unrelated keys and allow explicitly keeping this page',()=>{
 const f=fixture();f.controller.open();f.down();f.up();f.win.fire('storage',{key:'unrelated'});assert.equal(f.node('doodle-storage-notice').hidden,true);const other=JSON.stringify(doodleTemplate('rabbit'));f.saved.set(DOODLE_SAVE_KEY,other);f.win.fire('storage',{key:DOODLE_SAVE_KEY,storageArea:f.storage});assert.equal(f.node('doodle-storage-notice').hidden,false);assert.equal(pixels(f),1);f.down(25,25);f.up();assert.equal(f.saved.get(DOODLE_SAVE_KEY),other);f.click('doodle-storage-force');assert.equal(JSON.parse(f.saved.get(DOODLE_SAVE_KEY)).pixels.filter(Boolean).length,2);f.controller.dispose();
});
test('PNG generation is explicit and never saves, uploads or automatically triggers download',async()=>{
 const snapshots=[],f=fixture({renderPNG:async(value,options)=>{snapshots.push({value,options});return new Blob(['png'],{type:'image/png'});}});f.controller.open();f.click('doodle-export');await flush();assert.equal(snapshots.length,1);assert.equal(f.writes.length,0);assert.equal(f.urls.length,1);assert.equal(f.node('doodle-download').hidden,false);assert.equal(f.node('doodle-download').download,'三月兔-像素涂鸦.png');assert.match(f.node('doodle-download').href,/^blob:/);f.node('doodle-transparent').checked=true;f.node('doodle-transparent').fire('change');assert.equal(f.node('doodle-download').hidden,true);f.click('doodle-export');await flush();assert.equal(snapshots[1].options.transparent,true);f.controller.dispose();for(const fn of f.timers.values())fn();assert.equal(f.revoked.length,2);
});
test('edits invalidate a generated or in-flight PNG so a stale image never replaces current work',async()=>{
 let release;const f=fixture({renderPNG:()=>new Promise(r=>release=r)});f.controller.open();f.click('doodle-export');f.down();f.up();release(new Blob(['png'],{type:'image/png'}));await flush();assert.equal(f.urls.length,0);assert.equal(f.node('doodle-download').hidden,true);assert.equal(f.node('doodle-export').disabled,false);f.controller.dispose();
});
test('closing or disposing during export prevents late URLs and releases existing previews',async()=>{
 let release;const f=fixture({renderPNG:()=>new Promise(r=>release=r)});f.controller.open();f.click('doodle-export');f.controller.close();release(new Blob(['png'],{type:'image/png'}));await flush();assert.equal(f.urls.length,0);f.controller.dispose();
});
test('export errors can be retried without altering the painting',async()=>{
 let fail=true;const f=fixture({renderPNG:async()=>{if(fail)throw Error('测试编码失败');return new Blob(['png'],{type:'image/png'});}});f.controller.open();f.down();f.up();const before=f.controller.get();f.click('doodle-export');await flush();assert.match(f.node('doodle-status').textContent,/编码失败/);assert.equal(f.node('doodle-export').disabled,false);assert.deepEqual(f.controller.get(),before);fail=false;f.click('doodle-export');await flush();assert.equal(f.node('doodle-download').hidden,false);f.controller.dispose();
});
test('hidden pages and unload finish strokes, disposal cleans listeners and no animation loop is added',()=>{
 const f=fixture();f.controller.open();f.down();f.document.hidden=true;f.document.fire('visibilitychange');assert.equal(f.writes.length,1);f.down(25,25);f.win.fire('pagehide');assert.equal(f.writes.length,2);f.controller.dispose();assert.ok([...f.win.listeners.values()].every(set=>set.size===0));const count=f.writes.length;f.down(35,35);f.up();assert.equal(f.writes.length,count);
});
test('missing Canvas degrades to templates and export rather than breaking the homepage',async()=>{
 const f=fixture({noCanvas:true});f.controller.open();assert.equal(f.node('doodle-canvas').hidden,true);assert.match(f.node('doodle-status').textContent,/无法显示/);f.template('carrot');f.click('doodle-confirm-yes');assert.ok(pixels(f)>0);f.click('doodle-export');await flush();assert.equal(f.node('doodle-download').hidden,false);f.controller.dispose();
});
test('homepage integration uses a separate section and module, native controls, accessible instructions and scoped styles',()=>{
 assert.match(html,/href="#pixel-doodle"/);assert.match(readFileSync(new URL('../assets/arcade/app.js',import.meta.url),'utf8'),/pixel-doodle-ui\.js\?runtime-v1/);assert.match(html,/pixel-doodle\.css\?album-v1/);assert.match(html,/id="doodle-canvas"[^>]*tabindex="0"[^>]*aria-describedby="doodle-help doodle-position"/);assert.match(html,/id="doodle-download" download hidden/);assert.match(html,/不包含在现有游戏 JSON 备份/);
 const ui=readFileSync(new URL('../assets/arcade/pixel-doodle-ui.js',import.meta.url),'utf8');assert.doesNotMatch(ui,/fetch\(|store\.(?:get|update|replace)\(|innerHTML|navigator\.share|requestAnimationFrame|setInterval/);assert.doesNotMatch(ui,/listen\((?:doc|hostWindow),'keydown'/);assert.match(ui,/token!==exportToken/);
 const css=readFileSync(new URL('../assets/arcade/pixel-doodle.css',import.meta.url),'utf8');assert.match(css,/\.pixel-doodle \[hidden\]/);assert.match(css,/touch-action:none/);assert.match(css,/@media\(max-width:600px\)/);assert.doesNotMatch(css,/filter:invert|animation:/);
});

// Regressions reproduced with real browser focus on the toolbar, not only the canvas.
test('undo and redo work from toolbar focus exactly once, and stay inside an open paint window',()=>{
 const f=fixture();f.controller.open();f.down(5,5);f.up();f.down(25,25);f.up();const grid=f.node('doodle-grid');grid.focus();grid.fire('click');
 assert.equal(grid.fire('keydown',{key:'z',metaKey:true}).defaultPrevented,true);assert.equal(pixels(f),1);
 grid.fire('keydown',{key:'z',ctrlKey:true,shiftKey:true});assert.equal(pixels(f),2);
 const canvas=f.node('doodle-canvas');canvas.focus();canvas.fire('keydown',{key:'z',ctrlKey:true});assert.equal(pixels(f),1);
 grid.focus();grid.fire('keydown',{key:'y',ctrlKey:true});assert.equal(pixels(f),2);
 assert.equal(grid.fire('keydown',{key:'ArrowLeft'}).defaultPrevented,false);
 assert.equal(f.root.fire('keydown',{target:{},key:'z',ctrlKey:true}).defaultPrevented,false);assert.equal(pixels(f),2);
 f.controller.close();assert.equal(grid.fire('keydown',{key:'z',ctrlKey:true}).defaultPrevented,false);assert.equal(pixels(f),2);f.controller.dispose();
});
test('native field undo, editable text, consumed shortcuts and modified keys never change the painting',()=>{
 const f=fixture();f.controller.open();f.down();f.up();
 for(const id of ['doodle-color','doodle-transparent','doodle-brush'])assert.equal(f.node(id).fire('keydown',{key:'z',ctrlKey:true}).defaultPrevented,false);
 const edit=f.node('editable');edit.tag='div';edit.editable=true;assert.equal(edit.fire('keydown',{key:'z',metaKey:true}).defaultPrevented,false);
 const grid=f.node('doodle-grid');grid.fire('keydown',{key:'z',metaKey:true,defaultPrevented:true});grid.fire('keydown',{key:'z',ctrlKey:true,altKey:true});assert.equal(pixels(f),1);f.controller.dispose();
});
test('pending template confirmation blocks history shortcuts, Escape cancels without changing the artwork',()=>{
 const f=fixture();f.controller.open();f.down();f.up();const before=f.controller.get();f.template('rabbit');
 f.node('doodle-confirm-yes').fire('keydown',{key:'z',metaKey:true});assert.deepEqual(f.controller.get(),before);assert.equal(f.node('doodle-confirm').hidden,false);
 assert.equal(f.node('doodle-confirm-no').fire('keydown',{key:'Escape'}).defaultPrevented,true);assert.equal(f.node('doodle-confirm').hidden,true);assert.equal(f.node('doodle-panel').hidden,false);assert.equal(f.document.activeElement,f.node('doodle-canvas'));assert.deepEqual(f.controller.get(),before);
 f.node('doodle-grid').fire('keydown',{key:'z',ctrlKey:true});assert.equal(pixels(f),0);f.controller.dispose();
});
test('changing PNG background removes both old download and old success message, then permits regeneration',async()=>{
 const f=fixture();f.controller.open();f.click('doodle-export');await flush();assert.match(f.node('doodle-status').textContent,/PNG 已生成/);
 f.node('doodle-transparent').checked=true;f.node('doodle-transparent').fire('change');assert.equal(f.node('doodle-png-preview').hidden,true);assert.equal(f.node('doodle-download').hidden,true);assert.match(f.node('doodle-status').textContent,/背景.*重新生成/);assert.doesNotMatch(f.node('doodle-status').textContent,/PNG 已生成/);
 f.click('doodle-export');await flush();assert.equal(f.node('doodle-download').hidden,false);assert.match(f.node('doodle-status').textContent,/PNG 已生成/);f.controller.dispose();
});
test('background change invalidates an in-flight export and cannot resurrect a mismatched PNG',async()=>{
 const pending=[],f=fixture({renderPNG:()=>new Promise(resolve=>pending.push(resolve))});f.controller.open();f.click('doodle-export');
 f.node('doodle-transparent').checked=true;f.node('doodle-transparent').fire('change');assert.match(f.node('doodle-status').textContent,/背景.*重新生成/);assert.equal(f.node('doodle-export').disabled,false);
 f.click('doodle-export');pending[0](new Blob(['old'],{type:'image/png'}));await flush();assert.equal(f.urls.length,0);assert.equal(f.node('doodle-export').disabled,true);
 pending[1](new Blob(['new'],{type:'image/png'}));await flush();assert.equal(f.urls.length,1);assert.equal(f.node('doodle-export').disabled,false);assert.equal(f.node('doodle-download').hidden,false);f.controller.dispose();
});
test('opening, confirmation, export and collapse announce geometry changes without changing any saves',async()=>{
 const f=fixture();let layouts=0;f.document.addEventListener('arcade:doodle-layout',()=>layouts++);f.controller.open();assert.ok(layouts>0);let before=layouts;f.template('rabbit');assert.ok(layouts>before);before=layouts;f.click('doodle-confirm-no');assert.ok(layouts>before);
 before=layouts;f.click('doodle-export');await flush();assert.ok(layouts>before);before=layouts;f.node('doodle-transparent').fire('change');assert.ok(layouts>before);before=layouts;f.controller.close();assert.ok(layouts>before);assert.equal(f.writes.length,0);f.controller.dispose();
});

test('integrated album loading is one undoable canvas edit; collecting alone never replaces the drawing',()=>{
 const f=fixture();f.controller.open();f.down(5,5);f.up();const before=f.controller.get();f.click('album-toggle');f.node('album-name').value='我的第一张';f.click('album-collect');assert.deepEqual(f.controller.get(),before);assert.equal(f.node('album-list').children.length,1);
 f.down(25,25);f.up();const edited=f.controller.get(),card=f.node('album-list').children[0],button=card.children.at(-1).children[0];f.node('album-list').fire('click',{target:button});assert.equal(f.node('album-confirm').hidden,false);
 f.node('doodle-grid').fire('keydown',{key:'z',metaKey:true});assert.deepEqual(f.controller.get(),edited);f.node('doodle-canvas').fire('keydown',{key:' '});assert.deepEqual(f.controller.get(),edited);
 f.click('album-confirm-yes');assert.deepEqual(f.controller.get(),before);f.node('doodle-grid').fire('keydown',{key:'z',metaKey:true});assert.deepEqual(f.controller.get(),edited);f.node('doodle-grid').fire('keydown',{key:'z',metaKey:true,shiftKey:true});assert.deepEqual(f.controller.get(),before);assert.equal(f.saved.get('arcade-save'),'existing-game-pet-records');f.controller.dispose();
});
test('Escape from album name input cancels only the pending album action, not the paint window',()=>{
 const f=fixture();f.controller.open();f.click('album-toggle');f.node('album-name').value='我的画';f.click('album-collect');const card=f.node('album-list').children[0],rename=card.children.at(-1).children.find(b=>b.dataset.albumAction==='rename');f.node('album-list').fire('click',{target:rename});const count=f.writes.length;
 f.node('album-confirm-name').fire('keydown',{key:'Escape'});assert.equal(f.node('album-confirm').hidden,true);assert.equal(f.node('doodle-panel').hidden,false);assert.equal(f.writes.length,count);f.controller.dispose();
});
test('existing template confirmation blocks album collection and cancels before any shared-store mutation',()=>{
 const f=fixture();f.controller.open();f.click('album-toggle');f.template('rabbit');f.node('album-name').value='不会保存';const count=f.writes.length;f.click('album-collect');assert.equal(f.writes.length,count);assert.equal(f.node('album-list').children.length,0);f.click('doodle-confirm-no');f.controller.dispose();
});

test('integrated copy-to-sticker callback leaves canvas history and album raw untouched',()=>{let calls=0;const f=fixture({onSticker:entry=>{calls++;assert.equal(entry.title,'我的贴纸');return {ok:true,message:'已做成主页贴纸。'};}});f.controller.open();f.down(5,5);f.up();f.click('album-toggle');f.node('album-name').value='我的贴纸';f.click('album-collect');const before=f.controller.get(),count=f.writes.length,card=f.node('album-list').children[0],button=card.children.at(-1).children.find(b=>b.dataset.albumAction==='sticker');f.node('album-list').fire('click',{target:button});assert.equal(calls,1);assert.equal(f.writes.length,count);assert.deepEqual(f.controller.get(),before);assert.match(f.node('album-status').textContent,/已做成/);f.click('doodle-undo');assert.equal(pixels(f),0);f.controller.dispose();});
