import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountRuntimeLoader} from '../assets/arcade/runtime-loader.js';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const games=['maze','huarong','breakout','mining','linkup','coop','bubble','brawl','rhythm','minesweeper'];
const groups={studio:['pixel-doodle'],mail:['rabbit-mailbox'],aquarium:['pixel-aquarium'],sharing:['sharing-corner'],journal:['travel-journal']};
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function fixture({view='home',overrides={},loading=false}={}){
  class Events{
    listeners=[];
    addEventListener(type,fn,options){this.listeners.push({type,fn,options});}
    removeEventListener(type,fn){this.listeners=this.listeners.filter(l=>l.type!==type||l.fn!==fn);}
    dispatchEvent(e){for(const l of [...this.listeners.filter(l=>l.type===e.type)])l.fn(e);return true;}
    fire(type,detail){this.dispatchEvent({type,detail});}
  }
  class Node extends Events{
    constructor(tag='div'){super();this.tag=tag;this.dataset={};this.hidden=false;this.inert=false;this.attrs={};this.children=[];this.parentNode=null;this.textContent='';}
    setAttribute(k,v){this.attrs[k]=String(v);}getAttribute(k){return this.attrs[k]??null;}removeAttribute(k){delete this.attrs[k];}
    focus(){doc.activeElement=this;}
    querySelector(tag){return this.children.find(n=>n.tag===tag)??null;}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.parentNode=null;}
    append(...nodes){for(const n of nodes){n.remove();n.parentNode=this;this.children.push(n);}}
    insertBefore(node,next){node.remove();node.parentNode=this;this.children.splice(this.children.indexOf(next),0,node);}
  }
  const doc=new Events(),win=new Events(),nodes=new Map(),parent=new Node(),calls=new Map();doc.hidden=false;doc.readyState=loading?'loading':'complete';doc.documentElement={dataset:{siteView:view}};
  doc.createElement=tag=>new Node(tag);doc.getElementById=id=>nodes.get(id)??null;
  win.CustomEvent=class{constructor(type,{detail}={}){this.type=type;this.detail=detail;}};
  const n=id=>{const node=new Node();node.id=id;nodes.set(id,node);parent.append(node);return node;};n('arcade-player').hidden=true;
  const loaders={};for(const [key,ids]of [...Object.entries(groups),...games.map(id=>['game:'+id,[id+'-game']])]){for(const id of ids){n(id).hidden=key.startsWith('game:');}loaders[key]=()=>{calls.set(key,(calls.get(key)??0)+1);return overrides[key]?.();};}
  const ui=mountRuntimeLoader({loaders,document:doc,window:win});
  const section=v=>{doc.documentElement.dataset.siteView=v;doc.fire('site:section-change',{view:v});};
  const game=id=>{nodes.get('arcade-player').hidden=!id;for(const g of games)nodes.get(g+'-game').hidden=g!==id;section('arcade');doc.fire('arcade:game-change',{game:id,view:id?'game':'lobby'});};
  const box=key=>parent.children.find(n=>n.dataset.runtimeFor===key);
  return {doc,win,parent,nodes,ui,calls,section,game,box,node:id=>nodes.get(id)};
}
test('home and arcade shelf initialize no game UI or other feature groups',async()=>{const f=fixture();await flush();assert.equal(f.calls.size,0);f.section('arcade');await flush();assert.equal(f.calls.size,0);assert.equal(f.parent.children.filter(n=>n.dataset.runtimeFor).length,0);f.ui.dispose();});
for(const id of games)test(`first opening ${id} initializes only that cartridge and subsequent visits reuse it`,async()=>{const f=fixture();f.game(id);assert.equal(f.node(id+'-game').inert,true);assert.equal(f.box('game:'+id).hidden,false);await flush();assert.deepEqual([...f.calls],[[`game:${id}`,1]]);assert.equal(f.node(id+'-game').inert,false);assert.equal(f.box('game:'+id).hidden,true);f.game(null);f.game(id);await flush();assert.equal(f.calls.get('game:'+id),1);f.ui.dispose();});
for(const [view,key]of [['studio','studio'],['mail','mail'],['aquarium','aquarium'],['sharing','sharing'],['profile','journal']])test(`${view} loads its own group once and preserves the original nodes/drafts`,async()=>{const f=fixture({view});const id=groups[key][0],original=f.node(id);original.draft='unsent';await flush();f.section('home');f.section(view);await flush();assert.deepEqual([...f.calls],[[key,1]]);assert.equal(f.node(id),original);assert.equal(original.draft,'unsent');f.ui.dispose();});
test('the studio load guards the editor root but inserts only one status sibling',async()=>{const d=deferred(),f=fixture({overrides:{studio:()=>d.promise}});f.section('studio');for(const id of groups.studio){assert.equal(f.node(id).inert,true);assert.equal(f.node(id).getAttribute('aria-busy'),'true');}assert.equal(f.parent.children.filter(n=>n.dataset.runtimeFor==='studio').length,1);d.resolve();await flush();for(const id of groups.studio)assert.equal(f.node(id).inert,false);f.ui.dispose();});
test('failure is contained, no navigation loop retries, explicit retry restores interaction',async()=>{let attempt=0;const f=fixture({overrides:{mail:()=>{if(++attempt===1)throw Error('offline');}}});f.section('mail');await flush();assert.equal(f.ui.state('mail'),'error');assert.equal(f.node('rabbit-mailbox').inert,true);assert.equal(f.box('mail').children[1].hidden,false);assert.match(f.box('mail').children[0].textContent,/重试|存档/);f.doc.fire('site:section-change');await flush();assert.equal(attempt,1);f.box('mail').children[1].fire('click');await flush();assert.equal(attempt,2);assert.equal(f.ui.state('mail'),'ready');assert.equal(f.node('rabbit-mailbox').inert,false);f.ui.dispose();});
test('fast section changes hide stale status and late completion never navigates back',async()=>{const d=deferred(),f=fixture({overrides:{sharing:()=>d.promise}});f.section('sharing');await flush();f.section('studio');assert.equal(f.box('sharing').hidden,true);d.resolve();await flush();assert.equal(f.doc.documentElement.dataset.siteView,'studio');assert.equal(f.box('sharing').hidden,true);assert.equal(f.ui.state('sharing'),'ready');f.section('sharing');await flush();assert.equal(f.calls.get('sharing'),1);f.ui.dispose();});
test('late game import notifies the current cabinet only and never emits another game-open/reward',async()=>{const d=deferred(),f=fixture({overrides:{'game:maze':()=>d.promise}});let opened=0;const changes=[];f.doc.addEventListener('arcade:game-open',()=>opened++);f.doc.addEventListener('arcade:game-change',e=>changes.push(e.detail));f.game('maze');await flush();f.game('huarong');await flush();d.resolve();await flush();assert.equal(changes.at(-1).game,'huarong');assert.equal(f.node('maze-game').hidden,true);assert.equal(f.box('game:maze').hidden,true);assert.equal(opened,0);assert.equal(f.calls.get('game:maze'),1);assert.equal(f.calls.get('game:huarong'),1);f.ui.dispose();});
test('visibility and pagehide suppress new imports and feedback, pageshow resumes selected group',async()=>{const f=fixture();f.doc.hidden=true;f.section('mail');await flush();assert.equal(f.calls.size,0);f.doc.hidden=false;f.win.fire('pagehide');f.section('studio');await flush();assert.equal(f.calls.size,0);f.win.fire('pageshow');await flush();assert.deepEqual([...f.calls],[['studio',1]]);f.ui.dispose();});
test('DOMContentLoaded boot reads the actual final route instead of loading the pre-navigation home',async()=>{const f=fixture({loading:true});f.doc.documentElement.dataset.siteView='sharing';f.doc.fire('DOMContentLoaded');await flush();assert.deepEqual([...f.calls],[['sharing',1]]);f.ui.dispose();});
test('journal remembers the latest requested entry and replays only after mounting in profile',async()=>{const d=deferred(),f=fixture({overrides:{journal:()=>d.promise}}),seen=[];f.section('profile');f.doc.fire('arcade:journal-open',{id:'win:maze'});f.doc.fire('arcade:journal-open',{id:'win:huarong'});f.doc.addEventListener('arcade:journal-open',e=>seen.push(e.detail.id));await flush();d.resolve();await flush();assert.deepEqual(seen,['win:huarong']);assert.equal(f.calls.get('journal'),1);f.ui.dispose();});
test('journal completion during background replays on returning, not while hidden',async()=>{const d=deferred(),f=fixture({overrides:{journal:()=>d.promise}}),seen=[];f.section('profile');f.doc.fire('arcade:journal-open',{id:'win:maze'});f.doc.addEventListener('arcade:journal-open',e=>seen.push(e.detail.id));await flush();f.doc.hidden=true;f.doc.fire('visibilitychange');d.resolve();await flush();assert.deepEqual(seen,[]);f.doc.hidden=false;f.doc.fire('visibilitychange');assert.deepEqual(seen,['win:maze']);f.ui.dispose();});
test('departing profile discards an old requested location without changing new navigation',async()=>{const d=deferred(),f=fixture({overrides:{journal:()=>d.promise}}),seen=[];f.section('profile');f.doc.fire('arcade:journal-open',{id:'win:maze'});f.doc.addEventListener('arcade:journal-open',e=>seen.push(e.detail.id));f.section('home');d.resolve();await flush();f.section('profile');assert.deepEqual(seen,[]);f.ui.dispose();});
test('dispose restores inert/busy attributes and removes status/listeners even with late imports',async()=>{const d=deferred(),f=fixture({overrides:{mail:()=>d.promise}}),root=f.node('rabbit-mailbox');root.inert=true;root.setAttribute('aria-busy','false');f.section('mail');await flush();f.ui.dispose();f.ui.dispose();assert.equal(root.inert,true);assert.equal(root.getAttribute('aria-busy'),'false');assert.equal(f.doc.listeners.length,0);assert.equal(f.win.listeners.length,0);assert.equal(f.parent.children.filter(n=>n.dataset.runtimeFor).length,0);d.resolve();await flush();assert.equal(root.getAttribute('aria-busy'),'false');});
test('entry wiring is lazy, ordered, singleton-pinned and leaves music and mobile CSS alone',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8'),html=read('index.html'),app=read('assets/arcade/app.js'),runtime=read('assets/arcade/runtime-loader.js');
  assert.match(html,/app.js\?runtime-v1/);assert.match(html,/runtime.css\?runtime-v1/);assert.doesNotMatch(html,/<script[^>]+src="\/assets\/(?:arcade\/(?:pixel-doodle|journal)-ui|mailbox\/ui|aquarium\/ui|sharing\/(?:ui|community-ui|community-detail))\.js/);
  for(const id of games)assert.match(app,new RegExp(`'game:${id}':\\(\\)=>import\\('\\./${id}-ui\\.js`));
  assert.match(app,/sharing:async\(\)=>\{await import\('\.\.\/sharing\/ui.js\?sharing-community-v1'\);await import\('\.\.\/sharing\/community-ui.js\?noticeboard-v1'\);await import\('\.\.\/sharing\/community-detail.js\?noticeboard-v1'\)/);
  assert.match(app,/import '\.\/music-ui.js\?music-friend-v1'/);assert.match(app,/import '\.\/pet-ui.js\?runtime-v1'/);assert.match(app,/import '\.\/games.js'/);assert.match(app,/import '\.\/lobby-ui.js\?shelf-v1'/);
  assert.match(app,/sticker-desktop-ui.js\?runtime-v1/);assert.match(app,/initStickerDesktop\(\)/);assert.match(read('assets/arcade/pixel-doodle-ui.js'),/initStickerDesktop\(document\)/);assert.match(read('assets/arcade/pixel-doodle-ui.js'),/sticker-desktop-ui.js\?runtime-v1/);
  assert.doesNotMatch(runtime,/fetch\(|setInterval|setTimeout|localStorage|store\.|\.play\(|\.pause\(|cloneNode|innerHTML/);assert.doesNotMatch(read('assets/arcade/runtime.css'),/@media/);
  for(const id of ['maze','huarong']){const source=read('assets/arcade/'+id+'-ui.js');assert.doesNotMatch(source,/setInterval/);assert.match(source,/createActiveClock/);assert.match(source,/pagehide/);assert.match(source,/pageshow/);assert.match(source,/interval: 5000/);}
  const imports=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]).imports;for(const name of ['store','save-data','journal'])assert.equal(imports['/assets/arcade/'+name+'.js'],'/assets/arcade/'+name+'.js?minesweeper-v1');assert.equal(imports['/assets/arcade/games.js'],'/assets/arcade/games.js?shelf-v1');assert.equal(imports['/assets/arcade/music.js'],'/assets/arcade/music.js?soundcloud-v1');
  const covers=[...html.matchAll(/<img[^>]*src="\/assets\/arcade\/(?:retro-art\/covers|game-covers)\/[^>]+>/g)];assert.ok(covers.length>=10);for(const [tag]of covers){assert.match(tag,/loading="lazy"/);assert.match(tag,/decoding="async"/);}
});


test('first game load restores its heading focus after the inert loading panel, without starting play',async()=>{
 const d=deferred(),f=fixture({overrides:{'game:maze':()=>d.promise}}),trigger=f.node('arcade-player'),heading=f.doc.createElement('h2');
 f.node('maze-game').append(heading);trigger.closest=()=>trigger;f.doc.activeElement=trigger;f.game('maze');await flush();d.resolve();await flush();assert.equal(f.doc.activeElement,heading);assert.equal(heading.tabIndex,-1);f.ui.dispose();
});
test('loading never steals focus from music controls or reopens an abandoned game',async()=>{
 for(const leave of [false,true]){const d=deferred(),f=fixture({overrides:{'game:maze':()=>d.promise}}),trigger=f.node('arcade-player'),heading=f.doc.createElement('h2'),other=f.doc.createElement('button');f.node('maze-game').append(heading);trigger.closest=()=>trigger;f.doc.activeElement=trigger;f.game('maze');await flush();if(leave)f.section('home');f.doc.activeElement=other;d.resolve();await flush();assert.equal(f.doc.activeElement,other);assert.equal(f.doc.documentElement.dataset.siteView,leave?'home':'arcade');f.ui.dispose();}
});
