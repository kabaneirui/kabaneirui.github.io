import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { THEME_LABELS, THEME_COLORS, validateTheme } from '../assets/arcade/theme.js';
import { createSave, validateSave } from '../assets/arcade/save-data.js';
const read=file=>readFileSync(new URL(`../${file}`,import.meta.url),'utf8');
const html=read('index.html'),css=read('assets/arcade/retro.css');

test('retro skin loads after existing themes and all game/storage imports remain shared',()=>{
  assert.ok(html.indexOf('theme.css')<html.indexOf('retro.css'));
  assert.ok(html.indexOf('retro.css')<html.indexOf('theme-boot.js'));
  const map=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]);
  for(const module of ['store','save-data'])assert.equal(map.imports[`/assets/arcade/${module}.js`],`/assets/arcade/${module}.js?minesweeper-v1`);
  assert.equal(map.imports['/assets/arcade/games.js'],'/assets/arcade/games.js?shelf-v1');
  assert.equal(map.imports['/assets/arcade/theme.js'],'/assets/arcade/theme.js?retro-v1');
  assert.match(html,/app.js\?sharing-community-v1/);
});
test('new hero uses original local art, accessible game shelf and real navigation',()=>{
  assert.match(html,/id="game-shelf"/);assert.match(html,/class="retro-start" href="#game-shelf"/);
  assert.match(html,/rabbit-arcade-v1.webp"[^>]+alt="[^"]+"/);
  assert.match(css,/\.lobby-postcard \.retro-art-screen img[^}]*image-rendering:pixelated/);
  assert.match(html,/little_friend.exe/);assert.match(html,/retro-webring/);
  assert.ok(statSync(new URL('../assets/arcade/retro-art/rabbit-arcade-v1.webp',import.meta.url)).size<350000);
});
test('ten distinct crisp pixel covers leave original cover files available',()=>{
  const seen=new Set();
  for(const name of ['maze','huarong','breakout','mining','linkup','coop','bubble','brawl','rhythm','minesweeper']){
    assert.match(html,new RegExp(`/retro-art/covers/${name}.svg`));
    const svg=read(`assets/arcade/retro-art/covers/${name}.svg`);seen.add(svg);
    assert.match(svg,/shape-rendering="crispEdges"/);assert.doesNotMatch(svg,/<script|https:|foreignObject/);
    assert.ok(statSync(new URL(`../assets/arcade/game-covers/${name}.svg`,import.meta.url)).isFile());
  }
  assert.equal(seen.size,10);
});
test('pixel type is local with its font license, and ordinary body copy remains readable sans',()=>{
  assert.match(css,/@font-face[^}]*font-display:swap/);
  assert.match(css,/fusion-pixel-12px-zh-hans.woff2/);
  assert.doesNotMatch(css,/https?:\/\//);
  assert.match(read('assets/arcade/fonts/OFL.txt'),/SIL Open Font License, Version 1.1/);
  assert.doesNotMatch(css,/body\s*\{[^}]*font-family:[^}]*pixel/);
});
test('CRT is static, ignores pointer input, supports reduced motion and can be disabled',()=>{
  assert.match(html,/id="crt-toggle"[^>]*aria-pressed="true"/);
  assert.match(css,/\.crt-overlay\s*\{[^}]*pointer-events:none/);
  assert.match(css,/data-crt="off"[^}]*display:none/);
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.doesNotMatch(css,/\.crt-overlay\s*\{[^}]*animation:/);
  assert.doesNotMatch(css,/filter:.*(?:invert|hue-rotate)/);
});
test('CRT button changes only decorative DOM state and toggles correctly twice',()=>{
  const listeners={},button={value:'true',getAttribute(){return this.value;},setAttribute(k,v){assert.equal(k,'aria-pressed');this.value=v;},addEventListener(e,fn){listeners[e]=fn;}},label={textContent:'ON'},root={dataset:{crt:'on'}};
  const document={documentElement:root,getElementById:id=>id==='crt-toggle'?button:label};
  const js=read('assets/arcade/retro-ui.js');assert.doesNotMatch(js,/store|localStorage|fetch|setInterval/);
  runInNewContext(js,{document});listeners.click();assert.equal(root.dataset.crt,'off');assert.equal(label.textContent,'OFF');
  listeners.click();assert.equal(root.dataset.crt,'on');assert.equal(label.textContent,'ON');
});
test('redesigned theme labels keep legacy enum and version-1 saves exactly intact',()=>{
  assert.deepEqual(THEME_LABELS,{day:'霓虹',night:'深夜',system:'跟随系统'});
  assert.deepEqual(THEME_COLORS,{day:'#111020',night:'#090712'});
  for(const theme of ['day','night','system']){
    assert.equal(validateTheme(theme),theme);const save=createSave(1000);save.settings.theme=theme;
    assert.deepEqual(validateSave(save),save);
  }
});
function contrast(a,b){
  const lum=hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
test('neon surfaces, secondary copy, accents and primary actions meet contrast targets',()=>{
  for(const bg of ['#111020','#19152a','#241d39','#090712','#13101f','#20182e']){
    for(const fg of ['#eee8ff','#b7abc9','#74e5eb','#be9bff','#ff86c8'])assert.ok(contrast(fg,bg)>=4.5,`${fg}/${bg}`);
  }
  for(const bg of ['#c0a5ff','#ee8bc6','#b396ee'])assert.ok(contrast('#171026',bg)>=4.5);
});
