import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {townPostcardModel,townPostcardFilename,drawTownPostcard,renderTownPostcard,loadTownCardImage,TOWN_CARD_SIZE,TOWN_CARD_ASSETS,TOWN_CARD_PLACES} from '../assets/town/town-postcard.js';
import {mountTownPostcard} from '../assets/town/town-postcard-ui.js';
import {TOWN_SEASONS} from '../assets/town/town-season.js';
import {domFixture,flush} from './helpers/mailbox-dom.js';
import {deliveryClock} from './helpers/mail-delivery-clock.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const instant=Date.parse('2026-12-11T15:00:00+08:00');
const model=(season='spring',period='day')=>townPostcardModel({season,period},instant);
const png=()=>new Blob(['synthetic-png'],{type:'image/png'});
const asset={naturalWidth:112,naturalHeight:96};
const assets={terrain:{naturalWidth:960,naturalHeight:460},rabbit:asset,snowRabbit:{naturalWidth:48,naturalHeight:64},...Object.fromEntries(TOWN_CARD_PLACES.map(([id])=>[id,asset]))};
function context(){
  const calls=[],ctx={calls,textAlign:'left',font:'16px monospace'};
  for(const method of ['save','restore','scale','drawImage'])ctx[method]=(...args)=>calls.push({method,args});
  ctx.fillRect=(...args)=>calls.push({method:'fillRect',args,color:ctx.fillStyle});
  ctx.fillText=(text,x,y)=>calls.push({method:'fillText',text,x,y,align:ctx.textAlign,size:Number(ctx.font.match(/(\d+)px/)[1])});
  return ctx;
}
function canvas(ctx=context(),encode=fn=>fn(png())){return {getContext:()=>ctx,toBlob:encode};}
function fixture(render=async()=>png(),random=Math.random){
  const f=domFixture(),clock=deliveryClock(instant),created=[],revoked=[],calls=[];
  f.document.getElementById=f.node;
  for(const id of ['site-map','town-card-open','town-card-close','town-card-season','town-card-period','town-card-generate','town-card-preview','town-card-download','town-card-status','town-card-caption','town-card-dialog','arcade-player']){
    const n=f.node(id);n.isConnected=true;n.removeAttribute=key=>delete n.attrs[key];n.getAttribute=key=>n.attrs[key]??null;
    for(const key of ['src','href','download'])Object.defineProperty(n,key,{get:()=>n.attrs[key],set:value=>n.attrs[key]=value,configurable:true});
  }
  const dialog=f.node('town-card-dialog');dialog.open=false;dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;dialog.fire('close');};
  f.node('site-map').dataset={season:'summer',period:'dusk'};f.node('arcade-player').hidden=true;
  f.win.AbortController=AbortController;f.win.setTimeout=clock.setTimer;f.win.clearTimeout=clock.clearTimer;
  f.win.URL={createObjectURL:blob=>{const url='blob:card-'+(created.length+1);created.push({url,blob});return url;},revokeObjectURL:url=>revoked.push(url)};
  const ui=mountTownPostcard(dialog,{hostWindow:f.win,now:clock.now,random,render:(m,o)=>{calls.push({model:m,signal:o.signal});return render(m,o);}});
  return {...f,ui,dialog,clock,created,revoked,calls,open(){f.click('town-card-open');},generate(){f.click('town-card-generate');},choose(id,value){f.node('town-card-'+id).value=value;f.node('town-card-'+id).fire('change');}};
}
for(const season of TOWN_SEASONS)for(const period of ['dawn','day','dusk','night'])test(`${season}/${period} has an authored immutable postcard and safe filename`,()=>{
  const m=model(season,period);assert.ok(Object.isFrozen(m));assert.equal(m.season,season);assert.equal(m.period,period);assert.equal(m.date,'2026-12-11 · 北京日期');assert.ok(m.quote.length<32);assert.equal(townPostcardFilename(m),`三月兔小镇-${season}-${period}-2026-12-11.png`);
  assert.deepEqual(Object.keys(m).sort(),['season','period','date','dateKey','seasonLabel','periodLabel','quote'].sort());
  const ctx=context();drawTownPostcard(ctx,m,assets);assert.equal(ctx.imageSmoothingEnabled,false);assert.deepEqual(ctx.calls.find(c=>c.method==='scale').args,[2,2]);
  assert.equal(ctx.calls.filter(c=>c.method==='drawImage').length,season==='winter'?11:10);
  assert.equal(ctx.calls.filter(c=>c.method==='fillText'&&TOWN_CARD_PLACES.some(([,label])=>label===c.text)).length,7);
  for(const c of ctx.calls.filter(c=>c.method==='fillText')){const width=Array.from(c.text).length*c.size;const left=c.align==='center'?c.x-width/2:c.align==='right'?c.x-width:c.x;assert.ok(left>=18&&left+width<=1006,`${c.text} exceeds horizontal frame`);assert.ok(c.y+c.size<=750);}
});
test('Beijing date changes at UTC+08 midnight and invalid clocks stay explicitly undated',()=>{
  assert.equal(townPostcardModel({season:'winter',period:'night'},Date.parse('2026-12-10T15:59:59Z')).dateKey,'2026-12-10');
  assert.equal(townPostcardModel({season:'winter',period:'night'},Date.parse('2026-12-10T16:00:00Z')).dateKey,'2026-12-11');
  for(const at of [null,NaN,Infinity,'2026-12-11',8.64e15,-8.64e15])assert.equal(townPostcardModel({season:'winter',period:'day'},at).dateKey,'undated');
});
test('malicious or inherited choices, text injection and non-local paths cannot enter the renderer',async()=>{
  for(const value of ['constructor','__proto__','toString','<script>','',null]){assert.throws(()=>model(value,'day'));assert.throws(()=>model('spring',value));}
  for(const m of [null,{}, {...model(),quote:'visitor private letter'}, {...model(),dateKey:'../secret'}, {...model(),date:'nickname'}]){
    assert.throws(()=>townPostcardFilename(m));await assert.rejects(renderTownPostcard(m,{loadImage:()=>{throw Error('should not load');}}),/选项/);
  }
  assert.ok(Object.isFrozen(TOWN_CARD_ASSETS));assert.ok(Object.isFrozen(TOWN_CARD_PLACES));assert.equal(new Set(TOWN_CARD_ASSETS).size,13);
  for(const url of ['https://evil.example/a.svg','//evil.example/a.svg','data:image/svg+xml,bad','/assets/town/art/../secret','/assets/town/art/rabbit.svg?tracking=1'])await assert.rejects(loadTownCardImage(url,{createImage:()=>{throw Error('should not allocate');}}),/本地原创/);
});
test('PNG is 2048×1536 and asks only for the selected local scene, seven houses and original rabbits',async()=>{
  for(const season of TOWN_SEASONS){const requested=[],c=canvas();const m=model(season);const before=JSON.stringify(m);const blob=await renderTownPostcard(m,{createCanvas:()=>c,loadImage:async src=>{requested.push(src);return asset;}});
    assert.equal(c.width,TOWN_CARD_SIZE.width);assert.equal(c.height,TOWN_CARD_SIZE.height);assert.equal(blob.type,'image/png');assert.ok(blob.size>0);assert.equal(requested.length,season==='winter'?10:9);
    assert.equal(requested[0],`/assets/town/art/village-${season}.svg?town-seasons-v2`);assert.ok(requested.every(p=>TOWN_CARD_ASSETS.includes(p)));assert.equal(JSON.stringify(m),before);
  }
});
test('unavailable canvas, invalid images, failed and wrong PNG encodings never produce a partial card',async()=>{
  await assert.rejects(renderTownPostcard(model(),{createCanvas:()=>({getContext:()=>null}),loadImage:async()=>asset}),/暂时不能/);
  await assert.rejects(renderTownPostcard(model(),{createCanvas:()=>canvas(),loadImage:async()=>({naturalWidth:0,naturalHeight:1})}),/素材不完整/);
  for(const encode of [cb=>cb(null),cb=>cb(new Blob([],{type:'image/png'})),cb=>cb(new Blob(['x'],{type:'image/jpeg'})),()=>{throw Error('tainted');}])await assert.rejects(renderTownPostcard(model(),{createCanvas:()=>canvas(context(),encode),loadImage:async()=>asset}),/没有生成成功/);
});
test('one failed asset cancels all pending sibling image loads instead of leaking their timers',async()=>{
  const signals=[];await assert.rejects(renderTownPostcard(model(),{loadImage:(url,{signal})=>{signals.push(signal);return url.includes('village')?Promise.reject(Error('missing')):new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('cancelled'))));}}),/missing/);
  assert.equal(signals.length,9);assert.ok(signals.every(s=>s.aborted));
});
test('image success, error, timeout and cancellation all remove handlers and their bounded timeout',async()=>{
  for(const outcome of ['success','error','timeout','cancel']){
    const clock=deliveryClock(),abort=new AbortController(),img={naturalWidth:112,naturalHeight:96,removeAttribute(){this.removed=true;}},promise=loadTownCardImage('/assets/town/art/rabbit.svg',{signal:abort.signal,createImage:()=>img,setTimer:clock.setTimer,clearTimer:clock.clearTimer});
    assert.equal(clock.timers.size,1);const stale=img.onload;
    if(outcome==='success')img.onload();else if(outcome==='error')img.onerror();else if(outcome==='timeout')clock.advance(8000);else abort.abort();
    if(outcome==='success')assert.equal(await promise,img);else await assert.rejects(promise);
    assert.equal(clock.timers.size,0);assert.equal(img.onload,null);assert.equal(img.onerror,null);stale();assert.equal(clock.timers.size,0);
  }
});
test('already cancelled requests allocate no images and encoding cancellation rejects late callbacks',async()=>{
  const abort=new AbortController();abort.abort();await assert.rejects(loadTownCardImage(TOWN_CARD_ASSETS[0],{signal:abort.signal,createImage:()=>{throw Error('allocated');}}),{name:'AbortError'});
  const active=new AbortController(),clock=deliveryClock(),c=canvas(),pending={};c.toBlob=fn=>pending.encode=fn;
  const promise=renderTownPostcard(model(),{signal:active.signal,createCanvas:()=>c,loadImage:async()=>asset,setTimer:clock.setTimer,clearTimer:clock.clearTimer});await flush();assert.equal(clock.timers.size,1);active.abort();await assert.rejects(promise,{name:'AbortError'});pending.encode(png());assert.equal(clock.timers.size,0);
});
test('encoding timeout rejects a hung toBlob and ignores a later success',async()=>{
  const clock=deliveryClock();let late;const promise=renderTownPostcard(model(),{createCanvas:()=>canvas(context(),fn=>late=fn),loadImage:async()=>asset,setTimer:clock.setTimer,clearTimer:clock.clearTimer});await flush();clock.advance(8000);await assert.rejects(promise,/有点慢/);late(png());assert.equal(clock.timers.size,0);
});
test('opening the native window is lazy and does not request artwork, save data or generate automatically',()=>{
  const f=fixture();assert.equal(f.node('town-card-open').disabled,false);f.open();assert.equal(f.dialog.open,true);assert.equal(f.document.activeElement,f.node('town-card-close'));assert.equal(f.node('town-card-season').value,'current');assert.equal(f.node('town-card-period').value,'current');assert.equal(f.calls.length,0);assert.equal(f.clock.timers.size,0);f.ui.dispose();
});
test('current scenery snapshots at generation, exposes one PNG, and never alters town or preferences',async()=>{
  const f=fixture(),before=JSON.stringify(f.node('site-map').dataset);f.open();f.generate();await flush();assert.equal(f.calls[0].model.season,'summer');assert.equal(f.calls[0].model.period,'dusk');assert.equal(f.created.length,1);assert.equal(f.node('town-card-preview').hidden,false);assert.equal(f.node('town-card-download').href,f.node('town-card-preview').src);assert.match(f.node('town-card-download').download,/summer-dusk/);assert.equal(f.node('town-card-generate').disabled,false);assert.equal(JSON.stringify(f.node('site-map').dataset),before);f.click('town-card-download');assert.match(f.node('town-card-status').textContent,/已发起.*下载/);f.ui.dispose();
});
test('changing a choice invalidates old PNG immediately without auto-generating or changing the town',async()=>{
  const f=fixture();f.open();f.generate();await flush();const old=f.node('town-card-download').href;f.choose('season','autumn');assert.equal(f.node('town-card-download').hidden,true);assert.equal(f.node('town-card-download').getAttribute('href'),null);assert.equal(f.node('town-card-preview').getAttribute('src'),null);assert.equal(f.calls.length,1);assert.equal(f.node('site-map').dataset.season,'summer');assert.equal(f.clock.timers.size,1);f.clock.advance(1000);assert.deepEqual(f.revoked,[old]);f.generate();await flush();assert.equal(f.calls[1].model.season,'autumn');f.ui.dispose();
});
test('invalid and tampered options fail before rendering and preserve all public world state',async()=>{
  const f=fixture();f.open();f.choose('season','__proto__');f.generate();await flush();assert.equal(f.calls.length,0);assert.match(f.node('town-card-status').textContent,/有效/);assert.equal(f.node('town-card-download').hidden,true);f.choose('season','winter');f.choose('period','night');f.generate();await flush();assert.equal(f.calls[0].model.season,'winter');assert.equal(f.calls[0].model.period,'night');f.ui.dispose();
});
for(const reason of ['choice','close','cancel','hidden','pagehide','game','dispose'])test(`pending generation on ${reason} is cancelled, late PNG cannot reappear and reopening never replays it`,async()=>{
  let resolve;const f=fixture(()=>new Promise(r=>resolve=r));f.open();f.generate();assert.equal(f.ui.working,true);const signal=f.calls[0].signal;
  if(reason==='choice')f.choose('period','night');else if(reason==='close')f.click('town-card-close');else if(reason==='cancel'){f.dialog.fire('cancel');f.dialog.close();}else if(reason==='hidden'){f.document.hidden=true;f.document.fire('visibilitychange');}else if(reason==='pagehide')f.win.fire('pagehide');else if(reason==='game'){f.node('arcade-player').hidden=false;f.document.fire('arcade:game-change');}else f.ui.dispose();
  assert.equal(signal.aborted,true);resolve(png());await flush();assert.equal(f.created.length,0);assert.equal(f.node('town-card-download').hidden,true);assert.equal(f.node('town-card-generate').disabled,reason==='dispose');if(reason!=='dispose'){f.node('arcade-player').hidden=true;f.document.hidden=false;if(!f.dialog.open)f.open();assert.equal(f.calls.length,1);f.ui.dispose();}assert.equal(f.clock.timers.size,0);
});
test('double generate is ignored, failures permit retry, and empty/incorrect result never enables download',async()=>{
  let resolve;const f=fixture(()=>new Promise(r=>resolve=r));f.open();f.generate();f.generate();assert.equal(f.calls.length,1);resolve(new Blob([],{type:'image/png'}));await flush();assert.match(f.node('town-card-status').textContent,/没有生成成功/);assert.equal(f.node('town-card-generate').disabled,false);assert.equal(f.node('town-card-download').hidden,true);f.generate();resolve(png());await flush();assert.equal(f.created.length,1);f.ui.dispose();
});
test('closing releases URLs after a delay, restores opener focus, and all listeners/timers are cleaned on dispose',async()=>{
  const f=fixture();f.open();f.generate();await flush();f.click('town-card-close');assert.equal(f.document.activeElement,f.node('town-card-open'));assert.equal(f.node('town-card-preview').hidden,true);assert.equal(f.revoked.length,0);assert.equal(f.clock.timers.size,1);f.clock.advance(1000);assert.equal(f.revoked.length,1);f.ui.dispose();f.ui.dispose();assert.equal(f.clock.timers.size,0);assert.equal(f.node('town-card-open').disabled,true);
  for(const n of [f.document,f.win,f.dialog,...['town-card-open','town-card-close','town-card-season','town-card-period','town-card-generate','town-card-download'].map(f.node)])assert.ok([...n.listeners.values()].every(s=>s.size===0));
});
test('repeated ready generations share one URL retirement timer and final disposal releases every URL',async()=>{
  const f=fixture();f.open();for(let i=0;i<12;i++){f.generate();await flush();assert.ok(f.clock.timers.size<=1);}f.ui.dispose();assert.equal(f.created.length,12);assert.equal(new Set(f.revoked).size,12);assert.equal(f.clock.timers.size,0);
});
test('unsupported browser or missing markup leaves other map controls alone, and games cannot open the postcard',()=>{
  assert.equal(mountTownPostcard(null),null);const f=fixture();f.node('arcade-player').hidden=false;f.open();assert.equal(f.dialog.open,false);assert.equal(f.calls.length,0);f.ui.dispose();const g=domFixture();g.document.getElementById=()=>null;assert.equal(mountTownPostcard(g.root,{hostWindow:g.win}),null);
});
test('markup is a separate accessible native dialog with transparent privacy, no preloaded scenes and no global shortcuts',()=>{
  const html=read('index.html'),css=read('assets/town/town-postcard.css'),ui=read('assets/town/town-postcard-ui.js'),renderer=read('assets/town/town-postcard.js');
  assert.match(html,/id="town-card-open"[^>]*aria-haspopup="dialog"[^>]*disabled/);assert.match(html,/<dialog id="town-card-dialog"[^>]*aria-labelledby="town-card-title"[^>]*aria-describedby="town-card-privacy"/);
  assert.match(html,/id="town-card-download"[^>]*download hidden/);assert.match(html,/不截取网页、留言、昵称或存档/);assert.match(html,/town-postcard.css\?town-card-v1/);assert.match(html,/town-postcard-ui.js\?town-card-v2/);assert.match(ui,/town-postcard.js\?town-card-v2/);
  assert.doesNotMatch(ui+renderer,/innerHTML|html2canvas|localStorage|sessionStorage|indexedDB|store\.|fetch\(|keydown|requestAnimationFrame|setInterval/);
  assert.doesNotMatch(css,/url\(|position:fixed|animation:|transition:/);assert.match(css,/min-height:44px/);assert.match(css,/@media\(max-width:420px\)/);assert.match(css,/\[hidden\]\{display:none!important/);
  const map=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]);assert.equal(map.imports['/assets/arcade/store.js'],'/assets/arcade/store.js?minesweeper-v1');
});
for(const failure of [false,true])test(`an older ${failure?'failed':'successful'} generation cannot overwrite a newer ready preview`,async()=>{
  const jobs=[];const f=fixture(()=>new Promise((resolve,reject)=>jobs.push({resolve,reject})));f.open();f.generate();f.choose('season','autumn');f.generate();assert.equal(f.calls[0].signal.aborted,true);
  jobs[1].resolve(png());await flush();const ready=f.node('town-card-preview').src,status=f.node('town-card-status').textContent;
  if(failure)jobs[0].reject(Error('late failed asset'));else jobs[0].resolve(png());await flush();assert.equal(f.node('town-card-preview').src,ready);assert.equal(f.node('town-card-status').textContent,status);assert.equal(f.created.length,1);assert.equal(f.node('town-card-download').hidden,false);f.ui.dispose();
});
test('a failed browser Blob URL allocation exposes no broken download and permits a clean retry',async()=>{
  const f=fixture(),allocate=f.win.URL.createObjectURL;f.win.URL.createObjectURL=()=>{throw Error('URL unavailable');};f.open();f.generate();await flush();assert.equal(f.node('town-card-download').hidden,true);assert.equal(f.node('town-card-preview').hidden,true);assert.match(f.node('town-card-status').textContent,/URL unavailable/);assert.equal(f.node('town-card-generate').disabled,false);f.win.URL.createObjectURL=allocate;f.generate();await flush();assert.equal(f.created.length,1);f.ui.dispose();
});
test('modified current-map metadata falls back to the static postcard, never an image path or arbitrary text',async()=>{
  const f=fixture();f.node('site-map').dataset={season:'https://evil.example/track',period:'__proto__',nickname:'DO NOT EXPORT'};f.open();f.generate();await flush();assert.equal(f.calls[0].model.season,'winter');assert.equal(f.calls[0].model.period,'day');assert.doesNotMatch(JSON.stringify(f.calls[0].model),/nickname|DO NOT EXPORT|https/);f.ui.dispose();
});
test('closing for a game, page leave or disposal never steals focus from the active control',()=>{
  for(const reason of ['game','pagehide','dispose']){const f=fixture();f.open();const target=f.node('existing-game-control');target.focus();if(reason==='game'){f.node('arcade-player').hidden=false;f.document.fire('arcade:game-change');}else if(reason==='pagehide')f.win.fire('pagehide');else f.ui.dispose();assert.equal(f.dialog.open,false);assert.equal(f.document.activeElement,target);f.ui.dispose();}
});

test('every season has five bounded original quotes; continuous choices exclude the last successful one',async()=>{
  const {TOWN_CARD_QUOTES,chooseTownCardQuote}=await import('../assets/town/town-postcard.js');
  for(const season of TOWN_SEASONS){const pool=TOWN_CARD_QUOTES[season];assert.equal(pool.length,5);assert.equal(new Set(pool).size,5);assert.ok(Object.isFrozen(pool));let last=null;for(let i=0;i<50;i++){const quote=chooseTownCardQuote(season,last,()=>i%10/10);assert.ok(pool.includes(quote));assert.notEqual(quote,last);assert.ok([...quote].length<32);const m=townPostcardModel({season,period:'day',quote},instant);drawTownPostcard(context(),m,assets);last=quote;}}
  for(const random of [()=>NaN,()=>1,()=>-1,()=>Infinity])assert.throws(()=>chooseTownCardQuote('spring',null,random));assert.throws(()=>chooseTownCardQuote('constructor'));assert.throws(()=>townPostcardModel({season:'spring',period:'day',quote:'unknown'},instant));
});
test('UI regenerates a different phrase on success and caption matches PNG/alt',async()=>{const f=fixture();f.open();f.generate();await flush();f.generate();await flush();assert.notEqual(f.calls[0].model.quote,f.calls[1].model.quote);assert.match(f.node('town-card-caption').textContent,new RegExp(f.calls[1].model.quote));assert.ok(f.node('town-card-preview').alt.includes(f.calls[1].model.quote));f.ui.dispose();});
test('failed or cancelled production does not consume the previous successful quote',async()=>{
  let attempts=0;const f=fixture(async()=>{if(attempts++===1)throw Error('synthetic failure');return png();},()=>0);f.open();f.generate();await flush();const success=f.calls[0].model.quote;f.generate();await flush();f.generate();await flush();assert.notEqual(f.calls[2].model.quote,success);f.ui.dispose();
});
