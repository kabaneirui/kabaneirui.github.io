import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createDemoWorld,createWorld,applyFarmAction,worldView,CROPS,TREES,ANIMALS,HOUR} from '../assets/farm/world.js';
import {FARM_DEMO_KEY} from '../assets/farm/client.js';
const start=Date.UTC(2026,11,10),tick=()=>new Promise(r=>setImmediate(r));
let run=0;
function fixture(t,{base=null,api,search='',canvas=false,reduced}={}) {
  const originals=new Map(['document','window','fetch','setTimeout','clearTimeout','Image','requestAnimationFrame','cancelAnimationFrame','IntersectionObserver'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  const oldNow=Date.now;Date.now=()=>start;
  t.after(()=>{Date.now=oldNow;for(const [k,v] of originals){if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k];}});
  class Events {
    listeners=new Map();addEventListener(n,f){if(!this.listeners.has(n))this.listeners.set(n,[]);this.listeners.get(n).push(f);}
    removeEventListener(n,f){const list=this.listeners.get(n)||[];this.listeners.set(n,list.filter(i=>i!==f));}
    fire(n,detail={}){for(const f of this.listeners.get(n)||[])f({target:this,...detail});}
  }
  class Element extends Events {
    constructor(tag='div'){super();this.tag=tag;this.children=[];this.dataset={};this.hidden=false;this.disabled=false;this.value='';this.attributes={};}
    append(...a){for(const e of a){e.parent=this;this.children.push(e);}}
    replaceChildren(...a){this.children=[];this.append(...a);}setAttribute(k,v){this.attributes[k]=v;}getAttribute(k){return this.attributes[k]??null;}
    closest(){return this.tag==='button'?this:null;}
  }
  const nodes=new Map(),node=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};
  node('farm-name').value='小兔';node('farm-crop').value='carrot';node('farm-tree').value='apple';node('farm-animal').value='rabbit';
  const frames=new Map();let frameId=0;
  const context=()=>({createLinearGradient:()=>({addColorStop(){}}),beginPath(){},closePath(){},moveTo(){},lineTo(){},fill(){},stroke(){},ellipse(){},fillText(){},measureText:t=>({width:t.length*10}),fillRect(){},drawImage(){},save(){},restore(){},translate(){},scale(){}});
  if(canvas)Object.assign(node('manor-canvas'),{getContext:()=>context(),getBoundingClientRect:()=>({left:0,top:0,width:1280,height:840}),focus(){}});
  const doc=new Events();Object.assign(doc,{hasFocus:()=>true,hidden:false,getElementById:node,createElement:tag=>{const e=new Element(tag);if(canvas&&tag==='canvas')e.getContext=()=>context();return e;},body:new Element()});
  const win=new Events(),saved=new Map();if(reduced!==undefined)win.matchMedia=()=>Object.assign(new Events(),{matches:reduced});win.location={search};win.localStorage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)};
  const timers=new Map();let timer=0;const calls=[];
  Object.assign(globalThis,{document:doc,window:win,fetch:async(url,init)=>{
    calls.push({url,init});if(url.includes('config.json'))return new Response(JSON.stringify({version:1,apiBase:base}));return api(url,init);
  },setTimeout:(fn,delay)=>{const id=++timer;timers.set(id,{fn,delay});return id;},clearTimeout:id=>timers.delete(id)});
  if(canvas)Object.assign(globalThis,{Image:class{},requestAnimationFrame:fn=>{frames.set(++frameId,fn);return frameId;},cancelAnimationFrame:id=>frames.delete(id),IntersectionObserver:undefined});
  let frameTime=100;const pump=(count=600)=>{for(let n=0;n<count;n++){const batch=[...frames.values()];frames.clear();for(const fn of batch)fn(frameTime);frameTime+=16;}};
  const click=(group,slot,type)=>{const tile=node('farm-'+group).children[slot],b=tile.children[5].children.find(b=>b.dataset.type===type);assert.ok(b);node('farm-map').fire('click',{target:b});return b;};
  const select=(group,slot)=>{const b=node('manor-targets').children.find(b=>b.dataset.group===group&&Number(b.dataset.slot)===slot);assert.ok(b);b.fire('click');return b;};
  const selectedAction=type=>{const b=node('manor-selected-actions').children.find(b=>b.dataset.type===type);assert.ok(b);node('manor-selected-actions').fire('click',{target:b});return b;};
  const load=()=>import(`../assets/farm/ui.js?fixture-${++run}`);
  return {doc,win,node,saved,timers,calls,click,select,selectedAction,load,pump,frames};
}
test('actual farm UI starts disconnected with disabled actions and requires explicit demo opt-in',async t=>{
  const f=fixture(t);await f.load();assert.match(f.node('farm-mode').textContent,/尚未连接/);assert.equal(f.node('farm-coins').textContent,'—');
  assert.equal(f.node('farm-plots').children.length,12);assert.equal(f.node('farm-trees').children.length,4);assert.equal(f.node('farm-animals').children.length,4);
  assert.equal(f.timers.size,0);assert.equal(f.click('plots',1,'plant').disabled,true);
  f.node('farm-demo').fire('click');assert.match(f.node('farm-mode').textContent,/本机试种/);assert.equal(f.node('farm-demo').hidden,true);assert.equal(f.saved.size,1);assert.ok(f.saved.has(FARM_DEMO_KEY));
  f.click('plots',0,'harvest');await tick();assert.equal(JSON.parse(f.saved.get(FARM_DEMO_KEY)).plots[0],null);assert.equal(f.node('farm-coins').textContent,'130');
  f.click('plots',1,'plant');await tick();assert.equal(JSON.parse(f.saved.get(FARM_DEMO_KEY)).plots[1].kind,'carrot');assert.match(f.node('farm-plots').children[1].children[3].textContent,/2 小时/);
  assert.match(f.node('farm-sync').textContent,/不上传 GitHub/);f.win.fire('pagehide');assert.equal(f.timers.size,0);
});
test('actual shared UI loads the public archive and never imports a local demo save',async t=>{
  const f=fixture(t,{base:'https://farm.example',api:async()=>new Response(JSON.stringify({state:worldView(createWorld(start),start),serverTime:start,backup:{status:'synced',revision:0,lastAt:start}}))});
  const local=JSON.stringify(createDemoWorld(start));f.saved.set(FARM_DEMO_KEY,local);
  await f.load();assert.equal(f.node('farm-mode').textContent,'兔友共享农牧场');assert.equal(f.node('farm-coins').textContent,'120');
  assert.match(f.node('farm-sync').textContent,/已归档到 GitHub · 版本 0/);assert.equal(f.node('farm-demo').hidden,true);
  assert.equal(f.saved.get(FARM_DEMO_KEY),local);assert.equal(f.node('farm-plots').children[0].children[1].textContent,'空地，等一颗种子');
  assert.equal(f.calls.filter(c=>c.url.endsWith('/world')).length,1);f.win.fire('pagehide');
});
test('actual shared UI retries initial outage, preserves truthful status and resumes polling after recovery',async t=>{
  let failed=true;const f=fixture(t,{base:'https://farm.example',api:async()=>{if(failed)throw Error('断线');return new Response(JSON.stringify({state:worldView(createWorld(start),start),serverTime:start,backup:{status:'pending',revision:-1}}));}});
  await f.load();assert.match(f.node('farm-sync').textContent,/断线/);assert.equal(f.node('farm-demo').hidden,true);assert.equal(f.timers.size,1);
  failed=false;f.node('farm-refresh').fire('click');await tick();assert.equal(f.node('farm-coins').textContent,'120');assert.match(f.node('farm-sync').textContent,/待同步/);assert.equal(f.timers.size,1);
  f.doc.hidden=true;f.doc.fire('visibilitychange');assert.equal(f.timers.size,0);f.win.fire('pagehide');
});
test('actual UI retries exactly the failed command ID, blocks double clicks and never optimistically charges',async t=>{
  let fail=true,release,state=createDemoWorld(start);const submitted=[];
  const f=fixture(t,{base:'https://farm.example',api:async(url,init)=>{
    if(url.endsWith('/action')){const command=JSON.parse(init.body);submitted.push(command);if(fail)throw Error('断线');await new Promise(r=>release=r);state=applyFarmAction(state,command,start).state;}
    return new Response(JSON.stringify({state:worldView(state,start),serverTime:start,backup:{status:'pending',revision:-1},message:'种好了。'}));
  }});await f.load();f.click('plots',1,'plant');await tick();assert.equal(f.node('farm-retry').hidden,false);assert.equal(f.node('farm-coins').textContent,'120');
  fail=false;f.node('farm-retry').fire('click');await tick();assert.equal(f.node('farm-retry').disabled,true);f.node('farm-retry').fire('click');await tick();assert.equal(submitted.length,2);
  assert.deepEqual(submitted[0],submitted[1]);assert.equal(f.node('farm-coins').textContent,'120');release();await tick();assert.equal(f.node('farm-coins').textContent,'118');assert.equal(f.node('farm-retry').hidden,true);f.win.fire('pagehide');
});
test('farm integration is self-contained with local original art, font and no GitHub frontend credentials',()=>{
  const root=new URL('../',import.meta.url),html=readFileSync(new URL('farm/index.html',root),'utf8'),home=readFileSync(new URL('index.html',root),'utf8');
  assert.match(home,/href="\/farm\/"/);assert.match(html,/本机试种（不共享）/);assert.match(html,/真实时间/);assert.match(html,/UTC\+8/);
  assert.deepEqual(JSON.parse(readFileSync(new URL('assets/farm/config.json',root),'utf8')),{version:1,apiBase:'https://march-rabbit-shared-farm.march-rabbit-shared-farm-server.workers.dev'});
  assert.match(html,/正在读取公共农场/);assert.doesNotMatch(html,/等待站长开启|共享服务需要部署后端/);
  for(const kind of [...Object.keys(CROPS),...Object.keys(TREES),...Object.keys(ANIMALS)]){
    const svg=readFileSync(new URL(`assets/farm/art/${kind}.svg`,root),'utf8');assert.match(svg,/viewBox="0 0 32 32"/);assert.doesNotMatch(svg,/https?:\/\/[^" ]+\.(png|jpg)|<script|onload=/);
  }
  const css=readFileSync(new URL('assets/farm/farm.css',root),'utf8');assert.ok(existsSync(new URL('assets/arcade/fonts/fusion-pixel-12px-zh-hans.woff2',root)));assert.match(css,/min-height:44px/);assert.match(css,/max-width:370px/);
  for(const file of ['world.js','client.js','ui.js']){const source=readFileSync(new URL('assets/farm/'+file,root),'utf8');assert.doesNotMatch(source,/GITHUB_TOKEN|Authorization|api\.github\.com|arcade\/store|innerHTML/);}
  const config=readFileSync(new URL('server/farm/wrangler.toml',root),'utf8');assert.match(config,/new_sqlite_classes/);assert.match(config,/farm-save/);assert.doesNotMatch(config,/GITHUB_TOKEN|RATE_LIMIT_SALT/);
});

test('manor selection mirrors the correct authoritative slot and native action buttons',async t=>{
  let state=createWorld(start);const submitted=[];
  const f=fixture(t,{base:'https://farm.example',api:async(url,init)=>{
    if(url.endsWith('/action')){const action=JSON.parse(init.body);submitted.push(action);state=applyFarmAction(state,action,start).state;}
    return new Response(JSON.stringify({state:worldView(state,start),serverTime:start,backup:{status:'pending',revision:-1}}));
  }});await f.load();
  for(const [group,slot,type,other,label] of [['plots',11,'plant','adopt','菜园 · 12 号'],['trees',3,'tree','plant','果园 · 4 号'],['animals',2,'adopt','tree','牧场 · 3 号']]){
    const target=f.select(group,slot);assert.equal(target.getAttribute('aria-pressed'),'true');assert.equal(f.node('manor-selected-label').textContent,label);
    assert.equal(f.node('manor-targets').children.filter(b=>b.getAttribute('aria-pressed')==='true').length,1);
    const actions=f.node('manor-selected-actions').children;const button=actions.find(b=>b.dataset.type===type);assert.equal(button.hidden,false);assert.equal(button.disabled,false);assert.equal(Number(button.dataset.slot),slot);assert.equal(button.dataset.group,group);
    assert.equal(actions.find(b=>b.dataset.type===other).hidden,true);f.selectedAction(type);await tick();assert.equal(submitted.at(-1).type,type);assert.equal(submitted.at(-1).slot,slot);assert.equal(button.hidden,true);
  }
  assert.equal(submitted.length,3);assert.equal(state.revision,3);assert.equal(f.saved.size,0);f.win.fire('pagehide');
});
test('manor panel preserves a failed command when selection changes and retries only its original ID',async t=>{
  let fail=true,state=createWorld(start);const submitted=[];
  const f=fixture(t,{base:'https://farm.example',api:async(url,init)=>{
    if(url.endsWith('/action')){const action=JSON.parse(init.body);submitted.push(action);if(fail)throw Error('断线');state=applyFarmAction(state,action,start).state;}
    return new Response(JSON.stringify({state:worldView(state,start),serverTime:start,backup:{status:'pending',revision:-1}}));
  }});await f.load();f.select('plots',7);f.selectedAction('plant');await tick();assert.equal(f.node('farm-retry').hidden,false);assert.equal(f.node('farm-coins').textContent,'120');
  f.select('trees',3);fail=false;f.node('farm-retry').fire('click');await tick();assert.deepEqual(submitted[0],submitted[1]);assert.equal(state.plots[7].kind,'carrot');assert.equal(state.trees[3],null);assert.equal(f.node('manor-selected-label').textContent,'果园 · 4 号');assert.equal(state.revision,1);assert.equal(f.node('farm-coins').textContent,'118');f.win.fire('pagehide');
});
test('only explicit demo=1 opts out of a configured public API, including embedded games',async t=>{
  const f=fixture(t,{base:'https://farm.example',search:'?embed=1&demo=1',api:async()=>{throw Error('must not call the public API');}});await f.load();
  assert.equal(f.doc.body.dataset.embed,'true');assert.match(f.node('farm-mode').textContent,/本机试种/);assert.equal(f.calls.length,1);assert.ok(f.saved.has(FARM_DEMO_KEY));f.win.fire('pagehide');
});
test('shared planning stays disabled on an older backend and never silently writes a local layout',async t=>{
 const f=fixture(t,{base:'https://farm.example',api:async()=>new Response(JSON.stringify({state:worldView(createWorld(start),start),serverTime:start,backup:{status:'pending',revision:-1}}))});await f.load();f.node('manor-plan').fire('click');assert.equal(f.node('manor-build-apply').disabled,true);assert.match(f.node('manor-build-note').textContent,/尚未升级/);f.node('manor-build-apply').fire('click');await tick();assert.equal(f.calls.filter(c=>c.url.endsWith('/action')).length,0);assert.equal(f.saved.size,0);f.win.fire('pagehide');
});
test('shared planning sends one bounded command with version and retries unchanged after an outage',async t=>{
 let state=createWorld(start),fail=true;const submitted=[];
 const f=fixture(t,{base:'https://farm.example',api:async(url,init)=>{if(url.endsWith('/action')){const a=JSON.parse(init.body);submitted.push(a);if(fail)throw Error('断线');state=applyFarmAction(state,a,start).state;}return new Response(JSON.stringify({state:worldView(state,start),serverTime:start,capabilities:{layout:1},realWeather:{status:'unconfigured',current:null},backup:{status:'pending',revision:-1}}));}});await f.load();f.select('trees',3);f.node('manor-plan').fire('click');f.node('manor-build-x').value='32';f.node('manor-build-y').value='9';f.node('manor-build-apply').fire('click');await tick();assert.equal(submitted[0].x,512);assert.equal(submitted[0].y,144);assert.equal(submitted[0].expectedRevision,0);assert.equal(submitted[0].state,undefined);assert.equal(f.node('farm-coins').textContent,'120');fail=false;f.node('farm-retry').fire('click');await tick();assert.deepEqual(submitted[0],submitted[1]);assert.equal(state.layout.trees[3].x,512);assert.equal(state.coins,120);f.win.fire('pagehide');
});

test('shared animal list and selection use the same new storybook portraits for every species',async t=>{
  const world=createDemoWorld(start);for(const[i,kind]of ['rabbit','sheep','chicken'].entries())world.animals[i]={...world.animals[0],id:`portrait-test-${i}-00000`,kind};
  const before=structuredClone(world),f=fixture(t,{base:'https://farm.example',api:async()=>new Response(JSON.stringify({state:worldView(world,start),serverTime:start,capabilities:{layout:1},backup:{status:'synced',revision:0}}))});await f.load();
  for(const[i,kind]of ['rabbit','sheep','chicken'].entries()){
    const image=f.node('farm-animals').children[i].children[2].children[0];assert.ok(image.src.endsWith(`/art/estate/${kind}-front-v3.png`));assert.equal(image.dataset.storybook,'true');
    f.select('animals',i);assert.equal(f.node('manor-selected-art').src,image.src);assert.equal(f.node('manor-selected-art').dataset.storybook,'true');
  }
  assert.deepEqual(world,before);assert.equal(f.saved.size,0);assert.equal(f.calls.filter(c=>c.url.endsWith('/action')).length,0);f.win.fire('pagehide');
});

test('demo-only night preview changes visuals and animal descriptions without saving or sending an action',async t=>{
  const f=fixture(t,{search:'?demo=1'});await f.load();const before=f.saved.get(FARM_DEMO_KEY),calls=f.calls.length;
  const button=f.node('manor-demo-night');assert.equal(button.hidden,false);assert.equal(f.doc.body.dataset.night,false);
  button.fire('click');assert.equal(button.getAttribute('aria-pressed'),'true');assert.equal(button.textContent,'回到白天示例');assert.equal(f.doc.body.dataset.night,true);assert.match(f.node('farm-weather').textContent,/本机夜色预览（非真实天气）/);
  f.select('animals',0);assert.match(f.node('manor-selected-by').textContent,/正安静休息；成长和礼物照常计时/);
  assert.equal(f.saved.get(FARM_DEMO_KEY),before);assert.equal(f.calls.length,calls);
  button.fire('click');assert.equal(button.getAttribute('aria-pressed'),'false');assert.equal(f.doc.body.dataset.night,false);assert.match(f.node('manor-selected-by').textContent,/坐下理毛/);assert.equal(f.saved.get(FARM_DEMO_KEY),before);f.win.fire('pagehide');
});
test('shared mode never exposes a night-preview override or substitutes local visual weather',async t=>{
  const raw=createDemoWorld(start),current={source:'open-meteo',kind:'sunny',temperature:3,night:true,location:'北京',timeZone:'Asia/Shanghai',observedAt:start,fetchedAt:start};
  const f=fixture(t,{base:'https://farm.example',api:async()=>new Response(JSON.stringify({state:raw,serverTime:start,realWeather:{status:'available',current}}))});await f.load();
  assert.equal(f.node('manor-demo-night').hidden,true);assert.equal(f.doc.body.dataset.night,true);f.select('animals',0);assert.match(f.node('manor-selected-by').textContent,/安静休息/);
  const calls=f.calls.length;f.node('manor-demo-night').fire('click');assert.equal(f.doc.body.dataset.night,true);assert.match(f.node('farm-weather').textContent,/北京/);assert.doesNotMatch(f.node('farm-weather').textContent,/预览/);assert.equal(f.calls.length,calls);assert.equal(f.saved.size,0);f.win.fire('pagehide');
});

test('decoration preview is read-only, confirmation persists a free item and cancelling never saves a draft',async t=>{
 const f=fixture(t,{search:'?demo=1'});await f.load();const raw=f.saved.get(FARM_DEMO_KEY),calls=f.calls.length;
 f.node('manor-decorate').fire('click');assert.equal(f.node('manor-decoration-panel').hidden,false);assert.equal(f.node('manor-builder').hidden,true);assert.equal(f.node('decor-apply').disabled,false);assert.equal(f.saved.get(FARM_DEMO_KEY),raw);assert.equal(f.calls.length,calls);
 f.node('decor-x').value='2';f.node('decor-y').value='26';f.node('decor-x').fire('input');assert.equal(f.saved.get(FARM_DEMO_KEY),raw);
 f.node('decor-apply').fire('click');await tick();const saved=JSON.parse(f.saved.get(FARM_DEMO_KEY));assert.equal(saved.decorations.items[0].kind,'flowerbed');assert.equal(saved.coins,JSON.parse(raw).coins);assert.equal(saved.revision,1);assert.equal(f.node('decor-kind').disabled,true);assert.equal(f.node('decor-apply').disabled,false);assert.match(f.node('decor-title').textContent,/调整/);
 f.node('decor-kind').value='lamp';f.node('decor-x').value='3';f.node('decor-x').fire('input');assert.equal(f.node('decor-kind').value,'flowerbed');f.node('decor-cancel').fire('click');assert.equal(f.node('manor-decoration-panel').hidden,true);assert.equal(JSON.parse(f.saved.get(FARM_DEMO_KEY)).decorations.items[0].x,32);f.win.fire('pagehide');
});
test('editor supports rotation, existing-item movement, new slots and removal without changing crops or animals',async t=>{
 const f=fixture(t,{search:'?demo=1'});await f.load();f.node('manor-decorate').fire('click');f.node('decor-kind').value='bench';f.node('decor-kind').fire('change');f.node('decor-rotate').fire('click');assert.equal(f.node('decor-rotation').value,'1');assert.equal(f.node('decor-apply').disabled,false);
 f.node('decor-apply').fire('click');await tick();let s=JSON.parse(f.saved.get(FARM_DEMO_KEY));assert.equal(s.decorations.items[0].rotation,1);const before=structuredClone(s);
 f.node('decor-x').value='15';f.node('decor-y').value='2';f.node('decor-y').fire('input');f.node('decor-apply').fire('click');await tick();s=JSON.parse(f.saved.get(FARM_DEMO_KEY));assert.equal(s.decorations.items[0].id,before.decorations.items[0].id);assert.equal(s.decorations.items[0].x,240);
 f.node('decor-new').fire('click');f.node('decor-kind').value='lamp';f.node('decor-kind').fire('change');f.node('decor-apply').fire('click');await tick();assert.equal(JSON.parse(f.saved.get(FARM_DEMO_KEY)).decorations.items[1].kind,'lamp');
 f.node('decor-remove').fire('click');await tick();s=JSON.parse(f.saved.get(FARM_DEMO_KEY));assert.equal(s.decorations.items[1],null);assert.ok(s.decorations.items[0]);assert.equal(f.node('manor-decoration-panel').hidden,true);for(const field of ['plots','trees','animals','coins'])assert.deepEqual(s[field],before[field]);f.win.fire('pagehide');
});
test('conflicting layout and decoration tools are exclusive and invalid road previews cannot be confirmed',async t=>{
 const f=fixture(t,{search:'?demo=1'});await f.load();f.node('manor-plan').fire('click');assert.equal(f.node('manor-builder').hidden,false);f.node('manor-decorate').fire('click');assert.equal(f.node('manor-builder').hidden,true);assert.equal(f.node('manor-plan').getAttribute('aria-pressed'),'false');
 f.node('decor-x').value='22';f.node('decor-y').value='15';f.node('decor-y').fire('input');assert.equal(f.node('decor-apply').disabled,true);assert.match(f.node('decor-note').textContent,/主路/);
 f.node('manor-plan').fire('click');assert.equal(f.node('manor-decoration-panel').hidden,true);assert.equal(f.node('manor-builder').hidden,false);f.win.fire('pagehide');
});
test('old shared backend disables decoration controls rather than sending unsupported commands',async t=>{
 const f=fixture(t,{base:'https://farm.example',api:async()=>new Response(JSON.stringify({state:createWorld(start),serverTime:start,capabilities:{layout:1}}))});await f.load();assert.equal(f.node('manor-decorate').disabled,true);f.node('manor-decorate').fire('click');assert.equal(f.node('manor-decoration-panel').hidden,true);assert.equal(f.calls.filter(c=>c.url.endsWith('/action')).length,0);f.win.fire('pagehide');
});
test('automatic shared refresh invalidates a draft; explicit re-preview rebases it, failed submits retry the same ID',async t=>{
 let state=createWorld(start),fail=true;const submitted=[];
 const f=fixture(t,{base:'https://farm.example',api:async(url,init)=>{if(url.endsWith('/action')){const a=JSON.parse(init.body);submitted.push(a);if(fail)throw Error('断线');state=applyFarmAction(state,a,start).state;}return new Response(JSON.stringify({state,serverTime:start,capabilities:{layout:1,decorations:1}}));}});await f.load();f.node('manor-decorate').fire('click');assert.equal(f.node('decor-apply').disabled,false);
 state=applyFarmAction(state,{id:'decor-other-player-000001',type:'plant',slot:3,kind:'carrot',by:'兔'},start).state;f.node('farm-refresh').fire('click');await tick();assert.equal(f.node('decor-apply').disabled,true);assert.match(f.node('decor-note').textContent,/其他兔友更新/);assert.equal(f.node('decor-repreview').hidden,false);
 f.node('decor-repreview').fire('click');assert.equal(f.node('decor-apply').disabled,false);f.node('decor-apply').fire('click');await tick();assert.equal(submitted[0].expectedRevision,1);assert.equal(state.decorations,undefined);assert.equal(f.node('farm-retry').hidden,false);
 f.node('decor-cancel').fire('click');fail=false;f.node('farm-retry').fire('click');await tick();assert.deepEqual(submitted[0],submitted[1]);assert.equal(state.decorations.items[0].kind,'flowerbed');assert.equal(state.coins,118);assert.equal(f.saved.size,0);f.win.fire('pagehide');
});
test('Escape closes a decoration preview, clears selection and restores focus without saving',async t=>{
 const f=fixture(t,{search:'?demo=1'});await f.load();f.node('manor-decorate').fire('click');f.node('decor-apply').fire('click');await tick();
 const before=f.saved.get(FARM_DEMO_KEY);assert.equal(f.node('decor-list').children[0].getAttribute('aria-pressed'),'true');let focus=false,prevented=false;
 f.node('manor-decorate').focus=()=>{focus=true;};f.node('manor-decoration-panel').fire('keydown',{key:'Escape',preventDefault(){prevented=true;}});
 assert.equal(prevented,true);assert.equal(focus,true);assert.equal(f.node('manor-decoration-panel').hidden,true);assert.equal(f.node('manor-decorate').getAttribute('aria-pressed'),'false');assert.equal(f.node('decor-list').children[0].getAttribute('aria-pressed'),'false');assert.equal(f.saved.get(FARM_DEMO_KEY),before);f.win.fire('pagehide');
});
test('layout preview rejects existing decorations using the same rules as the authority',async t=>{
 const state=applyFarmAction(createWorld(start),{id:'decor-ui-layout-preview-001',type:'decorate',slot:0,kind:'pot',x:32,y:416,rotation:0,by:'兔',expectedRevision:0},start).state;
 const f=fixture(t,{base:'https://farm.example',api:async()=>new Response(JSON.stringify({state,serverTime:start,capabilities:{layout:1,decorations:1}}))});await f.load();f.select('plots',0);f.node('manor-plan').fire('click');
 f.node('manor-build-x').value='2';f.node('manor-build-y').value='26';f.node('manor-build-y').fire('input');assert.equal(f.node('manor-build-apply').disabled,true);assert.match(f.node('farm-feedback').textContent,/覆盖/);
 f.node('manor-build-apply').fire('click');await tick();assert.equal(f.calls.filter(c=>c.url.endsWith('/action')).length,0);assert.equal(f.saved.size,0);
 f.node('manor-build-y').value='22';f.node('manor-build-y').fire('input');assert.equal(f.node('manor-build-apply').disabled,false);assert.match(f.node('farm-feedback').textContent,/预览/);f.win.fire('pagehide');
});
test('a full decoration inventory still opens an existing item while new placement is disabled',async t=>{
 let state=createWorld(start);for(let slot=0;slot<24;slot++)state=applyFarmAction(state,{id:`decor-full-ui-${String(slot).padStart(16,'0')}`,type:'decorate',slot,kind:'pot',x:240+slot%8*16,y:32+Math.floor(slot/8)*16,rotation:0,by:'兔',expectedRevision:state.revision},start).state;
 const f=fixture(t,{base:'https://farm.example',api:async()=>new Response(JSON.stringify({state,serverTime:start,capabilities:{layout:1,decorations:1}}))});await f.load();f.node('manor-decorate').fire('click');assert.equal(f.node('manor-decoration-panel').hidden,false);assert.equal(f.node('decor-list').children.length,24);assert.equal(f.node('decor-new').disabled,true);assert.match(f.node('decor-title').textContent,/调整 · 1 号/);
 f.node('decor-list').children[23].fire('click');assert.equal(f.node('decor-list').children[23].getAttribute('aria-pressed'),'true');assert.equal(f.node('decor-list').children[0].getAttribute('aria-pressed'),'false');assert.match(f.node('decor-title').textContent,/24 号/);assert.equal(f.calls.filter(c=>c.url.endsWith('/action')).length,0);assert.equal(f.saved.size,0);f.win.fire('pagehide');
});

test('native house controls enter and exit the local room without changing demo saves or issuing actions',async t=>{
 const f=fixture(t,{canvas:true,search:'?demo=1'});await f.load();const before=f.saved.get(FARM_DEMO_KEY),calls=f.calls.length;assert.equal(f.node('manor-home').disabled,false);
 f.node('manor-home').fire('click');assert.equal(f.node('manor-room-panel').hidden,false);assert.equal(f.node('manor-outdoor-inspect').hidden,true);assert.equal(f.node('manor-targets').hidden,true);assert.equal(f.node('manor-plan').disabled,true);assert.equal(f.node('manor-decorate').disabled,true);assert.equal(f.node('manor-home').textContent,'回到庄园');assert.equal(f.node('manor-room-actions').children.length,6);
 f.node('manor-room-actions').children.find(b=>b.dataset.furniture==='desk').fire('click');f.pump();assert.match(f.node('manor-room-note').textContent,/翻开今天的童话/);
 f.node('manor-room-exit').fire('click');assert.equal(f.node('manor-room-panel').hidden,true);assert.equal(f.node('manor-outdoor-inspect').hidden,false);assert.equal(f.node('manor-targets').hidden,false);assert.equal(f.node('manor-decorate').disabled,false);assert.equal(f.node('manor-home').textContent,'进入小兔之家');assert.equal(f.saved.get(FARM_DEMO_KEY),before);assert.equal(f.calls.length,calls);f.win.fire('pagehide');
});
test('house entry cancels both outdoor editing tools rather than saving an unconfirmed preview',async t=>{
 const f=fixture(t,{canvas:true,search:'?demo=1'});await f.load();const before=f.saved.get(FARM_DEMO_KEY);
 for(const tool of ['manor-plan','manor-decorate']){f.node(tool).fire('click');f.node('manor-home').fire('click');assert.equal(f.node('manor-builder').hidden,true);assert.equal(f.node('manor-decoration-panel').hidden,true);assert.equal(f.node('manor-room-panel').hidden,false);assert.equal(f.node('manor-plan').getAttribute('aria-pressed'),'false');f.node('manor-room-exit').fire('click');}
 assert.equal(f.saved.get(FARM_DEMO_KEY),before);assert.equal(f.calls.filter(c=>c.url.endsWith('/action')).length,0);f.win.fire('pagehide');
});
test('shared refresh updates the indoor window and preserves the current room and authoritative progress',async t=>{
 let state=createDemoWorld(start),weather={source:'open-meteo',kind:'sunny',temperature:3,night:false,location:'北京',timeZone:'Asia/Shanghai',observedAt:start,fetchedAt:start};
 const f=fixture(t,{canvas:true,base:'https://farm.example',api:async()=>new Response(JSON.stringify({state,serverTime:start,capabilities:{layout:1,decorations:1},realWeather:{status:'available',current:weather}}))});await f.load();f.node('manor-home').fire('click');assert.match(f.node('manor-room-weather').textContent,/北京.*晴朗/);
 state=applyFarmAction(state,{id:'cottage-ui-refresh-00001',type:'plant',slot:4,kind:'carrot',by:'兔'},start).state;weather={...weather,kind:'rain',night:true};f.node('farm-refresh').fire('click');await tick();assert.equal(f.node('manor-room-panel').hidden,false);assert.match(f.node('manor-room-weather').textContent,/北京.*降雨/);assert.equal(f.doc.body.dataset.night,true);assert.equal(f.node('farm-revision').textContent,'1');assert.equal(f.calls.filter(c=>c.url.endsWith('/action')).length,0);assert.equal(f.saved.size,0);f.win.fire('pagehide');
});
test('house is unavailable without a canvas or connected world, while existing list care still works',async t=>{
 const f=fixture(t,{search:'?demo=1'});await f.load();assert.equal(f.node('manor-home').disabled,true);f.node('manor-home').fire('click');assert.equal(f.node('manor-room-panel').hidden,true);f.click('plots',0,'harvest');await tick();assert.equal(f.node('farm-coins').textContent,'130');f.win.fire('pagehide');
});

test('Escape in native furniture controls returns outside and restores focus without a save change',async t=>{
 const f=fixture(t,{canvas:true,search:'?demo=1'});await f.load();const before=f.saved.get(FARM_DEMO_KEY);f.node('manor-home').fire('click');assert.match(f.node('manor-canvas').getAttribute('aria-label'),/小兔之家/);let focused=false,prevented=false;f.node('manor-home').focus=()=>{focused=true;};f.node('manor-room-panel').fire('keydown',{key:'Escape',preventDefault(){prevented=true;}});assert.equal(focused,true);assert.equal(prevented,true);assert.equal(f.node('manor-room-panel').hidden,true);assert.match(f.node('manor-canvas').getAttribute('aria-label'),/庄园地图/);assert.equal(f.saved.get(FARM_DEMO_KEY),before);f.win.fire('pagehide');
});

test('native indoor editor only previews until confirmation, persists demo furniture and supports cancel/default',async t=>{
 const f=fixture(t,{canvas:true,search:'?demo=1'});await f.load();f.node('manor-home').fire('click');const before=f.saved.get(FARM_DEMO_KEY),calls=f.calls.length;f.node('manor-room-build').fire('click');assert.equal(f.node('manor-room-builder').hidden,false);assert.equal(f.node('room-build-item').children.length,6);assert.equal(f.node('room-build-apply').disabled,true);assert.ok(f.node('manor-room-actions').children.every(b=>b.disabled));
 f.node('room-build-x').value='8';f.node('room-build-x').fire('input');f.node('room-build-y').value='8';f.node('room-build-y').fire('input');assert.equal(f.node('room-build-apply').disabled,false);assert.equal(f.saved.get(FARM_DEMO_KEY),before);f.node('room-build-cancel').fire('click');assert.equal(f.node('manor-room-builder').hidden,true);assert.equal(f.saved.get(FARM_DEMO_KEY),before);
 f.node('manor-room-build').fire('click');f.node('room-build-x').value='8';f.node('room-build-y').value='8';f.node('room-build-y').fire('input');f.node('room-build-apply').fire('click');await tick();const saved=JSON.parse(f.saved.get(FARM_DEMO_KEY));assert.deepEqual(saved.cottageLayout.positions[0],{x:128,y:128});assert.equal(saved.coins,120);assert.equal(saved.revision,1);assert.equal(f.node('room-build-apply').disabled,true);assert.equal(f.calls.length,calls);
 f.node('room-build-default').fire('click');assert.equal(f.node('room-build-x').value,'9');assert.equal(f.node('room-build-y').value,'7');assert.equal(f.node('room-build-apply').disabled,false);assert.equal(JSON.parse(f.saved.get(FARM_DEMO_KEY)).cottageLayout.positions[0].x,128);f.node('manor-room-exit').fire('click');assert.equal(f.node('manor-room-builder').hidden,true);assert.equal(JSON.parse(f.saved.get(FARM_DEMO_KEY)).revision,1);f.win.fire('pagehide');
});
test('indoor invalid placements block confirmation; wall items lock vertical movement',async t=>{
 const f=fixture(t,{canvas:true,search:'?demo=1'});await f.load();f.node('manor-home').fire('click');f.node('manor-room-build').fire('click');const before=f.saved.get(FARM_DEMO_KEY);
 f.node('room-build-x').value='27';f.node('room-build-y').value='8';f.node('room-build-y').fire('input');assert.equal(f.node('room-build-apply').disabled,true);assert.match(f.node('room-build-note').textContent,/重叠/);f.node('room-build-apply').fire('click');await tick();assert.equal(f.saved.get(FARM_DEMO_KEY),before);
 for(const slot of ['2','4']){f.node('room-build-item').value=slot;f.node('room-build-item').fire('change');assert.equal(f.node('room-build-y').disabled,true);assert.match(f.node('room-build-rule').textContent,/左右移动/);}f.node('room-build-item').value='5';f.node('room-build-item').fire('change');assert.equal(f.node('room-build-y').disabled,false);assert.match(f.node('room-build-rule').textContent,/不阻挡/);f.win.fire('pagehide');
});
test('indoor Escape cancels preview first, never exits or saves until the next Escape',async t=>{
 const f=fixture(t,{canvas:true,search:'?demo=1'});await f.load();f.node('manor-home').fire('click');f.node('manor-room-build').fire('click');const before=f.saved.get(FARM_DEMO_KEY);f.node('room-build-x').value='8';f.node('room-build-x').fire('input');let stopped=false;
 f.node('manor-room-builder').fire('keydown',{key:'Escape',preventDefault(){},stopPropagation(){stopped=true;}});assert.equal(stopped,true);assert.equal(f.node('manor-room-builder').hidden,true);assert.equal(f.node('manor-room-panel').hidden,false);assert.ok(f.node('manor-room-actions').children.every(b=>!b.disabled));assert.equal(f.saved.get(FARM_DEMO_KEY),before);
 f.node('manor-room-build').fire('click');f.node('manor-canvas').fire('keydown',{key:'Escape',preventDefault(){}});assert.equal(f.node('manor-room-builder').hidden,true);assert.equal(f.node('manor-room-panel').hidden,false);f.node('manor-room-panel').fire('keydown',{key:'Escape',preventDefault(){}});assert.equal(f.node('manor-room-panel').hidden,true);assert.equal(f.saved.get(FARM_DEMO_KEY),before);f.win.fire('pagehide');
});
test('older shared backends disable indoor editing without falling back to a local save',async t=>{
 const f=fixture(t,{canvas:true,base:'https://farm.example',api:async()=>new Response(JSON.stringify({state:worldView(createWorld(start),start),serverTime:start,capabilities:{layout:1,decorations:1}}))});await f.load();f.node('manor-home').fire('click');assert.equal(f.node('manor-room-build').disabled,true);assert.match(f.node('manor-room-build').title,/尚未升级/);f.node('manor-room-build').fire('click');assert.equal(f.node('manor-room-builder').hidden,true);assert.equal(f.saved.size,0);assert.equal(f.calls.filter(c=>c.url.endsWith('/action')).length,0);f.win.fire('pagehide');
});
test('indoor automatic refresh invalidates a draft; re-preview and same-ID retry preserve authoritative furniture',async t=>{
 let state=createDemoWorld(start),fail=true;const submitted=[];const f=fixture(t,{canvas:true,base:'https://farm.example',api:async(url,init)=>{if(url.endsWith('/action')){const a=JSON.parse(init.body);submitted.push(a);if(fail)throw Error('断线');state=applyFarmAction(state,a,start).state;}return new Response(JSON.stringify({state:worldView(state,start),serverTime:start,capabilities:{layout:1,decorations:1,cottageLayout:1},message:'家具位置已保存'}));}});await f.load();f.node('manor-home').fire('click');f.node('manor-room-build').fire('click');f.node('room-build-x').value='8';f.node('room-build-y').value='8';f.node('room-build-y').fire('input');
 state=applyFarmAction(state,{id:'room-ui-other-plant-0001',type:'plant',slot:5,kind:'carrot',by:'兔'},start).state;f.node('farm-refresh').fire('click');await tick();assert.equal(f.node('room-build-apply').disabled,true);assert.equal(f.node('room-build-repreview').hidden,false);assert.equal(f.node('room-build-x').value,'8');assert.match(f.node('room-build-note').textContent,/重新预览/);
 f.node('room-build-repreview').fire('click');assert.equal(f.node('room-build-apply').disabled,false);f.node('room-build-apply').fire('click');await tick();assert.equal(f.node('farm-retry').hidden,false);assert.equal(state.cottageLayout,undefined);assert.equal(submitted[0].expectedRevision,1);fail=false;f.node('farm-retry').fire('click');await tick();assert.deepEqual(submitted[0],submitted[1]);assert.equal(state.cottageLayout.positions[0].x,128);assert.equal(state.revision,2);assert.equal(f.saved.size,0);assert.equal(f.node('manor-room-panel').hidden,false);f.win.fire('pagehide');
});
test('an in-flight indoor save cannot replace a newer unconfirmed draft or enable another command',async t=>{
 let state=createDemoWorld(start),release;const f=fixture(t,{canvas:true,base:'https://farm.example',api:async(url,init)=>{if(url.endsWith('/action')){await new Promise(r=>release=r);state=applyFarmAction(state,JSON.parse(init.body),start).state;}return new Response(JSON.stringify({state:worldView(state,start),serverTime:start,capabilities:{layout:1,decorations:1,cottageLayout:1}}));}});await f.load();f.node('manor-home').fire('click');f.node('manor-room-build').fire('click');f.node('room-build-x').value='8';f.node('room-build-y').value='8';f.node('room-build-y').fire('input');f.node('room-build-apply').fire('click');await tick();assert.equal(f.node('room-build-apply').disabled,true);f.node('room-build-x').value='9';f.node('room-build-x').fire('input');release();await tick();assert.equal(f.node('room-build-x').value,'9');assert.equal(f.node('room-build-repreview').hidden,false);assert.equal(state.cottageLayout.positions[0].x,128);f.win.fire('pagehide');
});

test('native home life switch and automatic reading never write a demo save or send farm commands',async t=>{
 const f=fixture(t,{canvas:true,search:'?demo=1'});await f.load();const before=f.saved.get(FARM_DEMO_KEY),calls=f.calls.length;f.node('manor-home').fire('click');assert.equal(f.node('manor-room-life').getAttribute('aria-pressed'),'true');f.pump(1000);assert.match(f.node('manor-room-life-note').textContent,/读一本童话/);assert.match(f.node('manor-room-note').textContent,/翻开今天的童话/);assert.equal(f.saved.get(FARM_DEMO_KEY),before);assert.equal(f.calls.length,calls);
 f.node('manor-room-life').fire('click');assert.equal(f.node('manor-room-life').getAttribute('aria-pressed'),'false');assert.match(f.node('manor-room-life-note').textContent,/已关闭/);f.pump(4000);f.node('manor-room-actions').children.find(b=>b.dataset.furniture==='bed').fire('click');f.pump(900);assert.match(f.node('manor-room-note').textContent,/被窝/);assert.equal(f.saved.get(FARM_DEMO_KEY),before);f.win.fire('pagehide');
});
test('night preview switches home life to sleep, then effects and furnishings pause autonomy without changing saves',async t=>{
 const f=fixture(t,{canvas:true,search:'?demo=1'});await f.load();f.node('manor-home').fire('click');const before=f.saved.get(FARM_DEMO_KEY);f.node('manor-demo-night').fire('click');f.pump(1100);assert.match(f.node('manor-room-life-note').textContent,/安静休息/);assert.match(f.node('manor-room-note').textContent,/被窝/);f.node('manor-effects').setAttribute('aria-pressed','true');f.node('manor-effects').fire('click');assert.match(f.node('manor-room-life-note').textContent,/动画已关闭/);f.pump(2000);f.node('manor-room-build').fire('click');assert.equal(f.node('manor-room-builder').hidden,false);f.node('room-build-x').value='8';f.node('room-build-y').value='8';f.node('room-build-y').fire('input');f.node('manor-room-life').fire('click');assert.equal(f.node('manor-room-builder').hidden,false);assert.equal(f.saved.get(FARM_DEMO_KEY),before);f.node('room-build-cancel').fire('click');f.win.fire('pagehide');
});
test('shared weather drives home life while refresh preserves manual reading and does not submit an action',async t=>{
 const state=createDemoWorld(start);let weather={source:'open-meteo',kind:'rain',temperature:3,night:false,location:'北京',timeZone:'Asia/Shanghai',observedAt:start,fetchedAt:start};const f=fixture(t,{canvas:true,base:'https://farm.example',api:async()=>new Response(JSON.stringify({state,serverTime:start,capabilities:{layout:1,decorations:1,cottageLayout:1},realWeather:{status:'available',current:weather}}))});await f.load();f.node('manor-home').fire('click');f.pump(1000);assert.match(f.node('manor-room-life-note').textContent,/窗外/);
 f.node('manor-room-actions').children.find(b=>b.dataset.furniture==='desk').fire('click');f.pump(900);const note=f.node('manor-room-note').textContent;weather={...weather,night:true};f.node('farm-refresh').fire('click');await tick();f.pump(4000);assert.equal(f.node('manor-room-note').textContent,note);assert.match(f.node('manor-room-life-note').textContent,/动作会保持到主动移动/);assert.equal(f.calls.filter(c=>c.url.endsWith('/action')).length,0);assert.equal(f.saved.size,0);assert.equal(f.node('manor-demo-night').hidden,true);f.win.fire('pagehide');
});
test('reduced motion starts with home autonomy paused and native furniture remains available',async t=>{
 const f=fixture(t,{canvas:true,search:'?demo=1',reduced:true});await f.load();f.node('manor-home').fire('click');assert.match(f.node('manor-room-life-note').textContent,/动画已关闭/);f.pump(3000);f.node('manor-room-actions').children.find(b=>b.dataset.furniture==='desk').fire('click');f.pump(900);assert.match(f.node('manor-room-note').textContent,/童话/);assert.equal(f.frames.size,0);f.win.fire('pagehide');
});
