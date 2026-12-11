import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolveTownSeason,createTownSeasons,TOWN_SEASONS,TOWN_SEASON_MODES,TOWN_SEASON_LABELS} from '../assets/town/town-season.js';
import {createTownLighting} from '../assets/town/town-time.js';
import {mountTown,TOWN_ROUTES} from '../assets/town/town.js';
import {store} from '../assets/arcade/store.js';
import {domFixture} from './helpers/mailbox-dom.js';
import {deliveryClock} from './helpers/mail-delivery-clock.js';
import {MAIL_DELIVERY_EVENT} from '../assets/mailbox/feedback.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const instant=day=>Date.parse(day+'+08:00');
function fixture(time='2026-12-11T15:00:00'){
  const f=domFixture(),clock=deliveryClock(instant(time)),media=f.node('media'),observers=[];
  let visible=true;
  f.node('town-scene').getBoundingClientRect=()=>({width:900,height:430,top:visible?30:900,bottom:visible?460:1330});
  f.document.hasFocus=()=>true;f.document.getElementById=id=>id==='arcade-player'?f.node(id):null;f.node('arcade-player').hidden=true;
  f.win.innerHeight=800;media.matches=false;f.win.matchMedia=()=>media;f.win.setTimeout=clock.setTimer;f.win.clearTimeout=clock.clearTimer;
  f.win.IntersectionObserver=class{constructor(callback){this.callback=callback;observers.push(this);}observe(target){this.target=target;}disconnect(){this.disconnected=true;}};
  const ui=mountTown(f.root,{hostWindow:f.win,now:clock.now});
  return {...f,clock,ui,media,select:f.node('town-season'),label:f.node('town-season-status'),choose(mode){f.node('town-season').value=mode;f.node('town-season').fire('change');},offscreen(value){visible=!value;observers[0].callback([{target:f.node('town-scene'),isIntersecting:visible}]);}};
}
const monthly=['winter','winter','spring','spring','spring','summer','summer','summer','autumn','autumn','autumn','winter'];
for(let month=1;month<=12;month++)test(`artistic Beijing month ${month} maps to ${monthly[month-1]}`,()=>{assert.equal(resolveTownSeason(instant(`2026-${String(month).padStart(2,'0')}-15T12:00:00`)),monthly[month-1]);});
for(const [before,after,season] of [
 ['2026-02-28T23:59:59.999','2026-03-01T00:00:00','spring'],
 ['2026-05-31T23:59:59.999','2026-06-01T00:00:00','summer'],
 ['2026-08-31T23:59:59.999','2026-09-01T00:00:00','autumn'],
 ['2026-11-30T23:59:59.999','2026-12-01T00:00:00','winter'],
])test(`season boundary is exactly Beijing midnight on ${after}`,()=>{assert.notEqual(resolveTownSeason(instant(before)),season);assert.equal(resolveTownSeason(instant(after)),season);});
test('calendar handles leap days and a new year without astronomical or weather assumptions',()=>{assert.equal(resolveTownSeason(instant('2028-02-29T23:59:59')), 'winter');assert.equal(resolveTownSeason(instant('2027-01-01T00:00:00')), 'winter');assert.ok(Object.isFrozen(TOWN_SEASONS));assert.ok(Object.isFrozen(TOWN_SEASON_MODES));assert.ok(Object.isFrozen(TOWN_SEASON_LABELS));});
test('calendar is independent of the visitor timezone',()=>{const mod=new URL('../assets/town/town-season.js',import.meta.url).href;const code=`import {resolveTownSeason} from ${JSON.stringify(mod)}; console.log(resolveTownSeason(${instant('2026-03-01T00:00:00')}));`;for(const TZ of ['UTC','Asia/Shanghai','America/New_York','Pacific/Honolulu']){const run=spawnSync(process.execPath,['--input-type=module','-e',code],{env:{...process.env,TZ},encoding:'utf8'});assert.equal(run.status,0);assert.equal(run.stdout.trim(),'spring');}});
test('malformed and out-of-range clocks are rejected rather than interpreted in visitor time',()=>{for(const bad of [NaN,Infinity,-Infinity,'2026-03-01',null,undefined,{},new Date(),8.64e15]){if(bad===undefined)continue;assert.throws(()=>resolveTownSeason(bad),RangeError);}});
test('season controller owns no timer and keeps an honest static fallback before the minute clock arrives',()=>{const f=domFixture(),ui=createTownSeasons(f.root);assert.equal(ui.mode,'auto');assert.equal(f.root.dataset.season,'winter');assert.match(f.node('town-season-status').textContent,/时钟暂不可用.*静态/);ui.refresh(NaN);assert.equal(f.root.dataset.season,'winter');ui.refresh(instant('2026-04-02T12:00:00'));assert.equal(f.root.dataset.season,'spring');assert.equal(f.node('town-season-status').textContent,'北京月份 · 春日新绿');ui.dispose();const source=read('assets/town/town-season.js');assert.doesNotMatch(source,/setTimeout|setInterval|requestAnimationFrame|localStorage|sessionStorage|fetch\(|store\.|Audio|innerHTML/);});
test('manual four-season choices are page-local, preserve day/night and never alter saved progression',()=>{const before=store.exportText(),f=fixture();f.node('town-lighting').value='night';f.node('town-lighting').fire('change');for(const season of TOWN_SEASONS){f.choose(season);assert.equal(f.root.dataset.season,season);assert.match(f.label.textContent,/本页选择/);assert.equal(f.root.dataset.period,'night');assert.equal(f.clock.timers.size,1);f.clock.advance(60000);assert.equal(f.root.dataset.season,season);}f.choose('auto');assert.equal(f.root.dataset.season,'winter');assert.equal(f.root.dataset.period,'night');f.ui.dispose();const fresh=fixture('2026-04-01T12:00:00');assert.equal(fresh.select.value,'auto');assert.equal(fresh.root.dataset.season,'spring');fresh.ui.dispose();assert.equal(store.exportText(),before);});
test('reserved, inherited, missing and modified values cannot inject a season or overwrite the last valid choice',()=>{const f=fixture();f.choose('autumn');for(const value of ['__proto__','constructor','toString','snow','<script>','WINTER','',null,undefined]){f.choose(value);assert.equal(f.select.value,'autumn');assert.equal(f.root.dataset.season,'autumn');}f.ui.dispose();});
test('existing minute clock changes the auto season at midnight with exactly one timer',()=>{const f=fixture('2026-11-30T23:59:30');assert.equal(f.root.dataset.season,'autumn');assert.equal(f.clock.timers.size,1);assert.equal([...f.clock.timers.values()][0].delay,30000);f.clock.advance(30000);assert.equal(f.root.dataset.season,'winter');assert.equal(f.label.textContent,'北京月份 · 冬日来信');assert.equal(f.clock.timers.size,1);f.ui.dispose();assert.equal(f.clock.timers.size,0);});
test('fixed season persists across midnight while automatic mode recomputes from current Beijing month',()=>{const f=fixture('2026-05-31T23:59:30');f.choose('winter');f.clock.advance(30000);assert.equal(f.root.dataset.season,'winter');f.choose('auto');assert.equal(f.root.dataset.season,'summer');f.ui.dispose();});
for(const reason of ['offscreen','hidden','blur','pagehide','game'])test(`snow lifecycle stops on ${reason}, resumes from present time and adds no offline work`,()=>{const f=fixture('2026-11-30T23:59:30');let resume;switch(reason){case 'offscreen':f.offscreen(true);resume=()=>f.offscreen(false);break;case 'hidden':f.document.hidden=true;f.document.fire('visibilitychange');resume=()=>{f.document.hidden=false;f.document.fire('visibilitychange');};break;case 'blur':f.win.fire('blur');resume=()=>f.win.fire('focus');break;case 'pagehide':f.win.fire('pagehide');resume=()=>f.win.fire('pageshow');break;case 'game':f.node('arcade-player').hidden=false;f.document.fire('arcade:game-change');resume=()=>{f.node('arcade-player').hidden=true;f.document.fire('arcade:game-change');};break;}assert.equal(f.ui.running,false);assert.equal(f.clock.timers.size,0);const count=f.clock.history.length;f.clock.advance(90*60000);assert.equal(f.clock.history.length,count);resume();assert.equal(f.root.dataset.season,'winter');assert.equal(f.clock.history.length,count+1);assert.equal(f.ui.running,true);f.ui.dispose();});
test('animation OFF and reduced-motion still permit static winter and seasonal controls',()=>{for(const reduced of [false,true]){const f=fixture();if(reduced){f.media.matches=true;f.media.fire('change');}else f.node('town-motion').fire('click');assert.equal(f.ui.running,false);f.choose('summer');assert.equal(f.root.dataset.season,'summer');f.choose('winter');assert.equal(f.root.dataset.season,'winter');assert.equal(f.ui.running,false);assert.equal(f.select.disabled,false);assert.equal(f.clock.timers.size,1);f.ui.dispose();}});
test('season switching preserves native destinations, hint, mail timer and the day/night selection',()=>{const f=fixture(),hint=f.node('town-hint').textContent;f.document.fire(MAIL_DELIVERY_EVENT);assert.equal(f.root.dataset.mailDelivery,'true');assert.equal(f.clock.timers.size,2);for(const mode of ['summer','winter','auto']){f.choose(mode);assert.equal(f.root.dataset.mailDelivery,'true');assert.equal(f.clock.timers.size,2);assert.equal(f.node('town-hint').textContent,hint);}f.clock.advance(3000);assert.equal(f.root.dataset.mailDelivery,undefined);assert.equal(f.node('town-mail-envelope').hidden,true);assert.equal(f.root.dataset.season,'winter');f.ui.dispose();});
test('one hundred seasonal choices never multiply timers; disposal rejects queued clock callbacks and selector changes',()=>{const f=fixture(),late=f.clock.history.at(-1).fn;for(let i=0;i<100;i++){f.choose(TOWN_SEASONS[i%4]);assert.equal(f.clock.timers.size,1);}const signature=[f.root.dataset.season,f.label.textContent];f.ui.dispose();f.ui.dispose();f.choose('spring');late();f.clock.advance(600000);assert.deepEqual([f.root.dataset.season,f.label.textContent],signature);assert.equal(f.select.disabled,true);assert.equal(f.select.listeners.get('change').size,0);assert.equal(f.clock.timers.size,0);});
test('new minute notification never receives invalid clock values or fires from disposed/stale jobs',()=>{const f=domFixture(),clock=deliveryClock(instant('2026-12-11T12:00:00')),seen=[];f.win.setTimeout=clock.setTimer;f.win.clearTimeout=clock.clearTimer;let valid=true;const ui=createTownLighting(f.root,{hostWindow:f.win,now:()=>valid?clock.now():NaN,onTime:t=>seen.push(t)});assert.equal(seen.at(-1),clock.now());ui.setActive(true);const stale=clock.history.at(-1).fn;ui.setActive(false);const count=seen.length;stale();assert.equal(seen.length,count);valid=false;ui.setActive(true);assert.equal(seen.at(-1),null);assert.equal(clock.timers.size,0);ui.dispose();ui.setActive(true);assert.equal(seen.at(-1),null);});
test('a minute notification may dispose its controller without stray DOM edits or timers',()=>{const f=domFixture(),clock=deliveryClock(instant('2026-12-11T12:00:00'));f.win.setTimeout=clock.setTimer;f.win.clearTimeout=clock.clearTimer;let ui,stop=false;ui=createTownLighting(f.root,{hostWindow:f.win,now:clock.now,onTime:()=>{if(stop)ui.dispose();}});const before=f.node('town-time').textContent;stop=true;ui.setActive(true);assert.equal(clock.timers.size,0);assert.equal(f.node('town-time').textContent,before);assert.equal(f.node('town-lighting').disabled,true);});
test('missing seasonal controls leave older markup and day/night service untouched',()=>{assert.equal(createTownSeasons(null),null);const f=domFixture();f.root.querySelector=()=>null;assert.equal(createTownSeasons(f.root),null);});
test('season selector is labeled and transparent about calendar seasons, no-JS or reduced-motion winter stays usable',()=>{const html=read('index.html'),map=html.split('<section id="site-map"')[1].split('</section>')[0].split('<section id="town-noticeboard"')[0];assert.match(map,/data-season="winter"/);assert.match(map,/<label for="town-season" class="town-season-label">季节氛围<\/label>/);assert.match(map,/<select id="town-season" aria-describedby="town-season-status town-season-note" disabled>/);for(const mode of TOWN_SEASON_MODES)assert.match(map,new RegExp('option value="'+mode+'"'));assert.match(map,/春日花瓣、秋日落叶与冬日飘雪都是艺术装饰，不代表北京实时天气/);assert.match(map,/3–5 月春、6–8 月夏、9–11 月秋、12–2 月冬/);assert.match(map,/冬日明信片/);assert.doesNotMatch(map,/aria-live|role="status"|role="alert"/);assert.equal((map.match(/class="town-roof-snow"/g)||[]).length,7);assert.equal((map.match(/data-town-route=/g)||[]).length,7);const snow=map.match(/class="town-snowfall" aria-hidden="true">([^<]*(?:<i><\/i>)*)<\/span>/);assert.ok(snow);assert.equal((snow[1].match(/<i>/g)||[]).length,12);assert.match(map,/class="town-snowman"[^>]*alt="" aria-hidden="true"/);for(const route of TOWN_ROUTES)assert.match(map,new RegExp('href="'+route.href+'" data-town-route="'+route.id+'"'));});
test('snow is bounded to twelve CSS particles (six on mobile), offscreen snowfall is removed and decorations never intercept input',()=>{const css=read('assets/town/town.css');assert.match(css,/data-season="winter"\]\[data-motion="on"\] \.town-snowfall\{display:block/);assert.match(css,/\.town-snowfall\{[^}]*display:none;pointer-events:none/);assert.match(css,/\.town-roof-snow\{[^}]*pointer-events:none/);assert.match(css,/\.town-snowman\{[^}]*pointer-events:none/);assert.match(css,/town-snowfall i:nth-child\(even\)\{display:none/);assert.match(css,/prefers-reduced-motion:reduce\)\{\.pixel-town \.town-snowfall\{display:none!important/);assert.match(css,/\.town-snowfall i\{animation:none!important/);assert.doesNotMatch(css,/will-change|position:fixed|cursor:none|url\(['"]?https?:/);});
test('winter vectors keep roads and lamp coordinates, remain local originals and do not replace rabbit equipment',()=>{const original=read('assets/town/art/village.svg'),winter=read('assets/town/art/village-winter.svg');for(const group of ['tree','lamp','stone'])assert.match(winter,new RegExp('id="'+group+'"'));for(const use of original.matchAll(/<use href="#(?:tree|lamp)"[^>]*\/>/g))assert.ok(winter.includes(use[0]));for(const asset of ['village-winter','snow-rabbit']){const path='assets/town/art/'+asset+'.svg',svg=read(path);assert.match(svg,/shape-rendering="crispEdges"/);assert.doesNotMatch(svg,/<script|<foreignObject|<image|<text|onload=|https?:\/\/(?!www.w3.org\/2000\/svg)/);assert.ok(statSync(new URL('../'+path,import.meta.url)).size<10000);}const petCSS=read('assets/arcade/pet-life.css');assert.match(petCSS,/body:has\(#site-map\[data-season="winter"\]\).*data-mail-delivery="true"/);assert.match(petCSS,/desktop-pet-touch::after\{[^}]*pointer-events:none/);assert.doesNotMatch(read('assets/town/town-season.js'),/equipped|accessory|\.src\s*=/);});
test('season resource cache chain is refreshed without changing shared game imports or the courier module',()=>{const html=read('index.html'),js=read('assets/town/town.js');assert.match(html,/town\/town.css\?town-sharing-v1/);assert.match(html,/town\/town.js\?town-sharing-v1/);assert.match(js,/town-season.js\?town-season-v1/);assert.match(js,/town-time.js\?town-season-v1/);assert.match(read('assets/town/town.css'),/village-winter.svg\?town-seasons-v2/);assert.match(html,/pet-life.css\?town-season-v1/);assert.match(read('assets/arcade/pet-ui.js'),/pet-companion.js\?pet-state-v1/);const map=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]);assert.equal(map.imports['/assets/arcade/store.js'],'/assets/arcade/store.js?minesweeper-v1');});

for(const [season,detail,color] of [
  ['spring','spring-petals','#ffe2e7'],
  ['summer','summer-water-garden','#1b4e3b'],
  ['autumn','autumn-leaves','#e8b95f'],
])test(`${season} has its own original pixel scenery with stable roads, pool, lamps and tree placements`,()=>{
  const original=read('assets/town/art/village.svg'),path=`assets/town/art/village-${season}.svg`,svg=read(path);
  assert.match(svg,/<svg[^>]*viewBox="0 0 960 460"[^>]*shape-rendering="crispEdges"/);
  assert.match(svg,new RegExp(`id="${detail}"`));
  const tree=svg.match(/<g id="tree">.*?<\/g>/)[0];
  assert.notEqual(tree,original.match(/<g id="tree">.*?<\/g>/)[0]);
  assert.ok(tree.includes(color));
  assert.equal(svg.match(/<pattern id="stone".*?<\/pattern>/)[0],original.match(/<pattern id="stone".*?<\/pattern>/)[0]);
  assert.equal(svg.match(/<g id="lamp">.*?<\/g>/)[0],original.match(/<g id="lamp">.*?<\/g>/)[0]);
  const placements=/<use href="#(?:tree|lamp)"[^>]*\/>/g;
  const originalLayout=svg.replace(/<g id="town-inner-grove">.*?<\/g>/,'');
  assert.deepEqual([...originalLayout.matchAll(placements)].map(m=>m[0]),[...original.matchAll(placements)].map(m=>m[0]));
  // The crossroads, curb and pool retain their exact original path geometry/colors.
  for(const fill of ['#273745','url(#stone)','#a8a0b5','#2b4053','#547688','#83c3c4','#5ca3b6','#aedfdb','#d2bca7']){
    const path=original.match(new RegExp('<path fill="'+fill.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'"[^>]*\/>'))[0];
    assert.ok(svg.includes(path),`${season} moved ${fill}`);
  }
  assert.doesNotMatch(svg,/<script|<foreignObject|<image|<text|on\w+=|https?:\/\/(?!www.w3.org\/2000\/svg)/);
  assert.ok(statSync(new URL('../'+path,import.meta.url)).size<10000);
});
test('all four postcards are distinct artwork and retain independent day/night lighting without seasonal tint filters',()=>{
  const css=read('assets/town/town.css'),scenes=TOWN_SEASONS.map(s=>read(`assets/town/art/village-${s}.svg`));
  assert.equal(new Set(scenes).size,4);
  for(const season of ['spring','summer','autumn'])assert.ok(css.includes(`.pixel-town[data-season="${season}"] .town-terrain{background-image:url('/assets/town/art/village-${season}.svg?town-seasons-v2')}`));
  assert.doesNotMatch(css,/town-season-filter|hue-rotate/);
  assert.match(css,/\.town-terrain\{[^}]*filter:var\(--town-ground-filter\)/);
  assert.match(css,/data-period="night"[^}]*--town-ground-filter:brightness\(\.53\)/);
  assert.match(css,/data-period="dawn"/);assert.match(css,/data-period="dusk"/);
});
test('spring petals and autumn leaves share exactly eight decorative elements, four on mobile, and never add controls',()=>{
  const map=read('index.html').split('<section id="site-map"')[1].split('</section>')[0].split('<section id="town-noticeboard"')[0];
  const layer=map.match(/<span class="town-season-drift" aria-hidden="true">((?:<i><\/i>)*)<\/span>/);
  assert.ok(layer);assert.equal((layer[1].match(/<i>/g)||[]).length,8);
  assert.equal((map.match(/class="town-season-drift"/g)||[]).length,1);
  assert.doesNotMatch(layer[0],/tabindex|role=|title=|aria-label/);
  const css=read('assets/town/town.css');
  assert.match(css,/\.town-season-drift\{[^}]*overflow:hidden;display:none;pointer-events:none/);
  assert.match(css,/\.town-season-drift i\{[^}]*animation:town-leaf-drift 19s steps\(32,end\) infinite;pointer-events:none/);
  assert.match(css,/@media\(max-width:600px\)\{\.town-season-drift i:nth-child\(even\)\{display:none\}\}/);
  assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\.pixel-town \.town-season-drift\{display:none!important\}\.town-season-drift i\{animation:none!important\}\}/);
  assert.doesNotMatch(css,/will-change|position:fixed|url\(['"]?https?:/);
});
test('particle layers are mutually exclusive and require the existing foreground motion gate; summer has no falling layer',()=>{
  const css=read('assets/town/town.css');
  const gates=css.match(/[^{}]+\.town-season-drift\{display:block\}/g);
  assert.equal(gates.length,1);
  assert.equal(gates[0].trim(),'.pixel-town[data-season="spring"][data-motion="on"] .town-season-drift,\n.pixel-town[data-season="autumn"][data-motion="on"] .town-season-drift{display:block}');
  assert.equal((css.match(/\.town-snowfall\{display:block\}/g)||[]).length,1);
  assert.match(css,/data-season="winter"\]\[data-motion="on"\] \.town-snowfall\{display:block\}/);
  assert.match(read('assets/town/town.js'),/春日花瓣、秋日落叶、冬日飘雪/);
});
for(const season of ['spring','autumn'])for(const reason of ['offscreen','hidden','blur','pagehide','game','off','reduced'])test(`${season} drift stops on ${reason} without resetting its postcard, adding clocks or replaying offline motion`,()=>{
  const f=fixture();f.choose(season);const originalTimers=f.clock.history.length;let resume;
  switch(reason){
    case 'offscreen':f.offscreen(true);resume=()=>f.offscreen(false);break;
    case 'hidden':f.document.hidden=true;f.document.fire('visibilitychange');resume=()=>{f.document.hidden=false;f.document.fire('visibilitychange');};break;
    case 'blur':f.win.fire('blur');resume=()=>f.win.fire('focus');break;
    case 'pagehide':f.win.fire('pagehide');resume=()=>f.win.fire('pageshow');break;
    case 'game':f.node('arcade-player').hidden=false;f.document.fire('arcade:game-change');resume=()=>{f.node('arcade-player').hidden=true;f.document.fire('arcade:game-change');};break;
    case 'off':f.node('town-motion').fire('click');resume=()=>f.node('town-motion').fire('click');break;
    case 'reduced':f.media.matches=true;f.media.fire('change');resume=()=>{f.media.matches=false;f.media.fire('change');};break;
  }
  assert.equal(f.root.dataset.motion,'off');assert.equal(f.root.dataset.season,season);
  const clockStillActive=reason==='off'||reason==='reduced';
  // The existing foreground clock replans once on a toggle/media event, not a new clock.
  assert.equal(f.clock.history.length,originalTimers+(clockStillActive?1:0));
  const pausedTimers=f.clock.history.length;
  assert.equal(f.clock.timers.size,clockStillActive?1:0);
  // Only the existing minute clock may advance. There is no particle timer/frame work.
  f.clock.advance(60000);
  assert.equal(f.clock.history.length,pausedTimers+(clockStillActive?1:0));
  for(const timer of f.clock.timers.values())assert.equal(timer.delay,60000);
  resume();assert.equal(f.root.dataset.motion,'on');assert.equal(f.root.dataset.season,season);
  assert.equal(f.clock.timers.size,1);f.ui.dispose();assert.equal(f.clock.timers.size,0);
});
test('rapid four-season switches and clock refreshes never mutate route markup, public mail duration, save data or module pins',()=>{
  const f=fixture(),saved=store.exportText(),html=read('index.html');
  f.document.fire(MAIL_DELIVERY_EVENT);
  for(let i=0;i<64;i++){f.choose(TOWN_SEASONS[i%4]);assert.equal(f.root.dataset.mailDelivery,'true');assert.equal(f.clock.timers.size,2);}
  f.clock.advance(3000);assert.equal(f.root.dataset.mailDelivery,undefined);assert.equal(f.clock.timers.size,1);
  assert.equal(store.exportText(),saved);assert.equal((html.match(/data-town-route=/g)||[]).length,7);
  const map=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]);
  assert.equal(map.imports['/assets/arcade/store.js'],'/assets/arcade/store.js?minesweeper-v1');
  assert.match(html,/pet-life.css\?town-season-v1/);
  assert.doesNotMatch(read('assets/town/town-season.js'),/setTimeout|setInterval|requestAnimationFrame|fetch\(|localStorage|sessionStorage|store\./);
  f.ui.dispose();
});
test('mobile terrain has an explicit 960/460 center crop aligned with lamps, not a squashed SVG background',()=>{
  const css=read('assets/town/town.css');
  const mobile=css.split('@media(max-width:600px){')[1].split('@media(prefers-reduced-motion:reduce)')[0];
  for(const name of ['terrain','lamps']){
    const rule=mobile.match(new RegExp('\\.town-'+name+'\\{([^}]+)\\}'))[1];
    for(const property of ['inset:0 auto 0 50%','width:auto','height:100%','aspect-ratio:960/460','max-width:none','transform:translateX(-50%)'])assert.ok(rule.includes(property),`${name} missing ${property}`);
  }
  assert.match(mobile,/\.town-terrain\{[^}]*background-size:100% 100%/);
  assert.match(read('index.html'),/id="town-scene"[^>]*class="town-scene"/);
  assert.match(css,/\.town-scene\{[^}]*overflow:hidden/);
});
test('all seasons include four inner grove trees for narrow screens without moving the original twelve',()=>{
  const original=read('assets/town/art/village.svg');
  for(const season of TOWN_SEASONS){
    const svg=read(`assets/town/art/village-${season}.svg`),grove=svg.match(/<g id="town-inner-grove">.*?<\/g>/)[0];
    assert.equal((grove.match(/<use href="#tree"/g)||[]).length,4);
    for(const [x,y] of [[358,37],[560,38],[358,346],[560,351]])assert.ok(grove.includes(`x="${x}" y="${y}"`));
    for(const use of original.matchAll(/<use href="#tree"[^>]*\/>/g))assert.ok(svg.includes(use[0]));
    assert.equal((svg.match(/<use href="#tree"/g)||[]).length,16);
    assert.equal((svg.match(/<use href="#lamp"/g)||[]).length,6);
  }
});
