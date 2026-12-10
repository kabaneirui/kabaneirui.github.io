import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createDemoWorld,createWorld,applyFarmAction,worldView,CROPS,TREES,ANIMALS,HOUR} from '../assets/farm/world.js';
import {FARM_DEMO_KEY} from '../assets/farm/client.js';
const start=Date.UTC(2026,11,10),tick=()=>new Promise(r=>setImmediate(r));
let run=0;
function fixture(t,{base=null,api}={}) {
  const originals=new Map(['document','window','fetch','setTimeout','clearTimeout'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  const oldNow=Date.now;Date.now=()=>start;
  t.after(()=>{Date.now=oldNow;for(const [k,v] of originals){if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k];}});
  class Events {
    listeners=new Map();addEventListener(n,f){if(!this.listeners.has(n))this.listeners.set(n,[]);this.listeners.get(n).push(f);}
    fire(n,detail={}){for(const f of this.listeners.get(n)||[])f({target:this,...detail});}
  }
  class Element extends Events {
    constructor(tag='div'){super();this.tag=tag;this.children=[];this.dataset={};this.hidden=false;this.disabled=false;this.value='';this.attributes={};}
    append(...a){for(const e of a){e.parent=this;this.children.push(e);}}
    replaceChildren(...a){this.children=[];this.append(...a);}setAttribute(k,v){this.attributes[k]=v;}
    closest(){return this.tag==='button'?this:null;}
  }
  const nodes=new Map(),node=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};
  node('farm-name').value='小兔';node('farm-crop').value='carrot';node('farm-tree').value='apple';node('farm-animal').value='rabbit';
  const doc=new Events();Object.assign(doc,{hasFocus:()=>true,hidden:false,getElementById:node,createElement:tag=>new Element(tag),body:new Element()});
  const win=new Events(),saved=new Map();win.localStorage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)};
  const timers=new Map();let timer=0;const calls=[];
  Object.assign(globalThis,{document:doc,window:win,fetch:async(url,init)=>{
    calls.push({url,init});if(url.includes('config.json'))return new Response(JSON.stringify({version:1,apiBase:base}));return api(url,init);
  },setTimeout:(fn,delay)=>{const id=++timer;timers.set(id,{fn,delay});return id;},clearTimeout:id=>timers.delete(id)});
  const click=(group,slot,type)=>{const tile=node('farm-'+group).children[slot],b=tile.children[5].children.find(b=>b.dataset.type===type);assert.ok(b);node('farm-map').fire('click',{target:b});return b;};
  const load=()=>import(`../assets/farm/ui.js?fixture-${++run}`);
  return {doc,win,node,saved,timers,calls,click,load};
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
