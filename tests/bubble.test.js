import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BUBBLE, BUBBLE_COLORS, BUBBLE_LEVELS, bubbleLevel, validBubbleCell, bubbleCenter, bubbleNeighbors, initialBubbleCells, bubbleGroup, floatingBubbles, createBubble, aimBubble, startBubble, pauseBubble, swapBubble, traceBubble, bubbleShotPoint, settleBubble, fireBubble, stepBubble, undoBubble, validateBubble, resumeBubbleSnapshot } from '../assets/arcade/bubble.js';
import { createSave, validateSave, parseBackup, rewardCompletion } from '../assets/arcade/save-data.js';
import { createStore, STORAGE_KEY } from '../assets/arcade/store.js';
import { GAME_IDS, gameCard, continueGame } from '../assets/arcade/arcade-catalog.js';
import { JOURNAL_LIMIT, JOURNAL_DEFINITIONS } from '../assets/arcade/journal.js';
import { createCoop, pauseCoop, startCoop } from '../assets/arcade/coop.js';
const empty = () => Array(BUBBLE.cols * BUBBLE.rows).fill(0);
const count = cells => cells.filter(Boolean).length;
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
function finishShot(state) {
  let steps = 0;
  while (state.shot) { state = stepBubble(state, 100); assert.ok(++steps < 100); }
  return state;
}
function bestChoice(state) {
  let best = null;
  for (const swapped of [false, true]) for (let angle = -72; angle <= 72; angle++) {
    const trace = traceBubble(state.cells, angle); if (trace.target === null) continue;
    const result = settleBubble(state.cells, trace.target, swapped ? state.next : state.current);
    if (!best || result.points > best.points) best = { angle, swapped, points: result.points };
  }
  assert.ok(best); return best;
}
function solve(level, seed = 123456789, round = `bubble-${level}-${seed}`) {
  let state = startBubble(createBubble(level, round, seed)), shots = 0;
  while (state.phase === 'playing' && shots++ < 150) {
    const choice = bestChoice(state); if (choice.swapped) state = swapBubble(state);
    state = fireBubble(aimBubble(state, choice.angle)); validateBubble(state);
    state = finishShot(state); validateBubble(state);
  }
  assert.equal(state.phase, 'won', `${level}, seed ${seed}, ${shots} shots`);
  return state;
}
function disk(initial = null) {
  let value = initial;
  return { getItem: () => value, setItem(key, text) { assert.equal(key, STORAGE_KEY); value = text; }, get value() { return value; } };
}
function reward(save, state) { return rewardCompletion(save, { game: 'bubble', level: state.level, puzzleKey: `bubble:${state.level}`, score: state.score, roundId: state.roundId }); }

// The hex lattice is checked independently by center distances, not only neighbor output.
test('bubble lattice has 126 usable cells, symmetric distance-30 neighbors and no wraparound', () => {
  const valid = Array.from({ length: 132 }, (_, i) => i).filter(validBubbleCell); assert.equal(valid.length, 126);
  for (const i of valid) {
    const a = bubbleCenter(i), neighbors = bubbleNeighbors(i); assert.ok(neighbors.length <= 6);
    for (const j of valid) {
      const b = bubbleCenter(j), adjacent = Math.abs(Math.hypot(a.x-b.x, a.y-b.y) - 30) < 1e-7;
      assert.equal(neighbors.includes(j), adjacent); if (adjacent) assert.ok(bubbleNeighbors(j).includes(i));
    }
    assert.ok(a.x >= 30 && a.x <= 330 && a.y < 352);
  }
  for (const i of [-1, 132, 1.5, 21, 43, 65, 87, 109, 131, NaN, '1']) { assert.equal(validBubbleCell(i), false); assert.throws(() => bubbleCenter(i)); }
});
test('three independent gardens start connected with distinct patterns, sentinels and supported ammo', () => {
  assert.deepEqual(Object.keys(BUBBLE_LEVELS), ['meadow','cloud','stars']); assert.equal(Object.keys(BUBBLE_COLORS).length, 5);
  for (const [level, total] of [['meadow',42],['cloud',53],['stars',63]]) {
    const s = createBubble(level); assert.equal(count(s.cells), total); assert.deepEqual(floatingBubbles(s.cells), []);
    assert.equal(new Set(s.cells.filter(Boolean)).size, BUBBLE_LEVELS[level].colors); assert.equal(s.phase, 'ready');
    assert.deepEqual(validateBubble(s), s); assert.deepEqual(initialBubbleCells(level), s.cells);
  }
  assert.throws(() => bubbleLevel('constructor')); assert.throws(() => createBubble('meadow','id',0));
});
test('two touching same-color bubbles remain, a third removes the whole connected group', () => {
  const cells = empty(); cells[0] = 1;
  const pair = settleBubble(cells, 1, 1); assert.deepEqual(pair.removed, []); assert.equal(pair.points, 0); assert.equal(count(pair.cells), 2);
  const triple = settleBubble(pair.cells, 2, 1); assert.equal(triple.removed.length, 3); assert.equal(triple.points, 30); assert.equal(count(triple.cells), 0);
  assert.equal(count(cells),1); assert.throws(() => settleBubble(cells, 0, 1)); assert.throws(() => settleBubble(cells, 21, 1));
});
test('only the connected color group clears; distant same colors remain', () => {
  const cells = empty(); cells[0]=cells[1]=cells[10]=1; cells[9]=2;
  assert.deepEqual(bubbleGroup(cells, 0).sort((a,b)=>a-b), [0,1]);
  const result=settleBubble(cells,11,1); assert.equal(result.removed.length,3); assert.equal(result.cells[10],1); assert.equal(result.cells[9],2);
});
test('removing a bridge drops all unanchored colors, but leaves other ceiling-connected clusters', () => {
  const cells = empty(); cells[0]=cells[1]=1; cells[11]=2; cells[22]=3; cells[10]=2; cells[20]=3;
  assert.deepEqual(floatingBubbles(cells), []);
  const r=settleBubble(cells,2,1); assert.deepEqual(r.removed.sort((a,b)=>a-b),[0,1,2]); assert.deepEqual(r.dropped.sort((a,b)=>a-b),[11,22]);
  assert.equal(r.points,70); assert.equal(r.cells[10],2); assert.equal(r.cells[20],3); assert.deepEqual(floatingBubbles(r.cells),[]);
});
test('vertical ray hits the first occupied bubble without passing through the lower row', () => {
  const cells=empty(); cells[5]=cells[27]=1;
  const t=traceBubble(cells,0); assert.equal(t.hit,27); assert.equal(t.bounces,0); assert.equal(t.target,37);
  const end=t.path.at(-1), center=bubbleCenter(t.hit); assert.ok(Math.abs(Math.hypot(end.x-center.x,end.y-center.y)-30)<1e-7);
});
test('empty ceiling and reflected paths are continuous, finite and contained by the center walls', () => {
  for(let angle=-72;angle<=72;angle++) {
    const t=traceBubble(empty(),angle); assert.notEqual(t.target,null);assert.equal(t.hit,null);assert.ok(Math.abs(t.path.at(-1).y-50)<1e-7);
    assert.ok(t.bounces<=4);assert.ok(t.length>=400);
    for(const p of t.path)assert.ok(p.x>=15-1e-6 && p.x<=345+1e-6);
    for(let i=1;i<t.path.length-1;i++) {
      const p=t.path[i],a=t.path[i-1],b=t.path[i+1]; assert.ok(Math.abs(p.x-15)<1e-6||Math.abs(p.x-345)<1e-6);
      const before=Math.atan2(Math.abs(p.x-a.x),a.y-p.y),after=Math.atan2(Math.abs(b.x-p.x),p.y-b.y); assert.ok(Math.abs(before-after)<1e-7);
    }
    assert.deepEqual(bubbleShotPoint(t,0),{x:180,y:450});assert.deepEqual(bubbleShotPoint(t,t.length+100),t.path.at(-1));
  }
  assert.equal(traceBubble(empty(),72).bounces,4);assert.throws(()=>traceBubble(empty(),90));
});
// Small-step collision oracle: independent sampling and reflection, no analytic ray routine.
function sampledImpact(cells, angle) {
  const circles=cells.flatMap((color,i)=>color?[bubbleCenter(i)]:[]), rad=angle*Math.PI/180;
  let x=180,y=450,dx=Math.sin(rad),dy=-Math.cos(rad),travel=0;
  while(travel<1600) {
    for(const c of circles)if(Math.hypot(x-c.x,y-c.y)<=30)return travel;
    if(y<=50)return travel;
    x+=dx*.2;y+=dy*.2;travel+=.2;
    if(x>345){x=690-x;dx=-dx;}else if(x<15){x=30-x;dx=-dx;}
  }
  throw Error('No sampled collision');
}
test('analytic swept collisions agree with independent small-step simulation for 87 direct and bounced rays', () => {
  for(const level of Object.keys(BUBBLE_LEVELS))for(let angle=-72;angle<=72;angle+=5) {
    const cells=initialBubbleCells(level), t=traceBubble(cells,angle), sampled=sampledImpact(cells,angle);
    assert.ok(Math.abs(t.length-sampled)<.25,`${level}/${angle}: ${t.length} vs ${sampled}`);
    assert.ok(validBubbleCell(t.target));assert.equal(cells[t.target],0);assert.ok(bubbleNeighbors(t.hit).includes(t.target));
  }
});
test('aim is clamped, modifier-independent model operations are immutable, and ready cannot fire', () => {
  const s=createBubble(); const before=structuredClone(s);assert.equal(fireBubble(s),s);assert.equal(pauseBubble(s),s);
  assert.equal(aimBubble(s,100).angle,72);assert.equal(aimBubble(s,-100).angle,-72);assert.equal(aimBubble(s,NaN),s);
  assert.deepEqual(s,before);assert.equal(startBubble(s).phase,'playing');assert.equal(pauseBubble(startBubble(s)).phase,'paused');
  const swapped=swapBubble(s);assert.equal(swapped.current,s.next);assert.equal(swapped.next,s.current);assert.deepEqual(swapBubble(swapped),s);
});
test('flight increments the shot count once; paused or invalid time cannot move it; large frame steps are capped', () => {
  const start=startBubble(createBubble()), fired=fireBubble(start), before=structuredClone(start);
  assert.equal(fired.shots,1);assert.equal(fired.shot.distance,0);assert.equal(fireBubble(fired),fired);assert.equal(swapBubble(fired),fired);assert.equal(aimBubble(fired,20),fired);
  const paused=pauseBubble(stepBubble(fired,50));assert.equal(stepBubble(paused,999999),paused);
  assert.deepEqual(stepBubble(fired,999999),stepBubble(fired,100));
  for(const ms of [-1,0,NaN,Infinity])assert.equal(stepBubble(fired,ms),fired);
  assert.deepEqual(start,before);assert.equal(stepBubble(startBubble(paused),50).shot.distance,54);
});
test('free undo cancels a midair shot and recovers exact cells, ammo, RNG, score and counts', () => {
  const start=startBubble(aimBubble(createBubble(),33)), fired=stepBubble(fireBubble(start),100);
  assert.deepEqual(undoBubble(fired),start); assert.deepEqual(undoBubble(pauseBubble(fired)),pauseBubble(start));
  assert.equal(undoBubble(start),start);assert.equal(undoBubble(undoBubble(fired)).undo,null);
});
test('settled shot undo still restores the pre-shot frame after swapping or adjusting aim', () => {
  const start=startBubble(createBubble()), settled=finishShot(fireBubble(start));assert.notEqual(settled.phase,'won');
  validateBubble(settled);const edited=aimBubble(swapBubble(settled),40);validateBubble(edited);
  assert.deepEqual(undoBubble(edited),start);assert.deepEqual(undoBubble(pauseBubble(edited)),pauseBubble(start));
});
test('preview advances to current when present and vanished colors are never served again', () => {
  let s=startBubble(createBubble('cloud')); let checked=0;
  while(s.phase==='playing'&&checked++<80) {
    const choice=bestChoice(s);if(choice.swapped)s=swapBubble(s);const before=s;
    s=finishShot(fireBubble(aimBubble(s,choice.angle)));
    if(s.phase==='won')break;assert.ok(s.cells.includes(s.current)&&s.cells.includes(s.next));
    if(s.cells.includes(before.next))assert.equal(s.current,before.next);
    validateBubble(s);
  }
  assert.equal(s.phase,'won');
});
test('growth to the flower border stops shots, allows free undo and keeps a legal anchored board', () => {
  let s=startBubble(createBubble('stars')), guard=0;
  while(s.phase==='playing'&&guard++<150) {
    let worst=null;
    for(let angle=-72;angle<=72;angle++) {
      const t=traceBubble(s.cells,angle);if(t.target===null)continue;const r=settleBubble(s.cells,t.target,s.current);
      if(!worst||r.points<worst.points||r.points===worst.points&&t.target>worst.target)worst={angle,points:r.points,target:t.target};
    }
    assert.ok(worst);s=finishShot(fireBubble(aimBubble(s,worst.angle)));validateBubble(s);
  }
  assert.equal(s.phase,'stuck');assert.equal(fireBubble(s),s);assert.equal(swapBubble(s),s);
  const retried=undoBubble(s);assert.equal(retried.phase,'playing');assert.equal(retried.shots,s.shots-1);validateBubble(retried);
});
test('defensive 10000-shot limit stops a run without charging or forcing a win', () => {
  let s=startBubble(createBubble());s.shots=9999;s.removed=9999;s.score=99990;validateBubble(s);
  s=finishShot(fireBubble(s));assert.equal(s.phase,'stuck');assert.equal(s.shots,10000);validateBubble(s);validateBubble(undoBubble(s));
});
for(const level of Object.keys(BUBBLE_LEVELS))for(const seed of [1,42,123456789])test(`${level} seed ${seed} clears using real ray targets, color groups and flight steps`, () => {
  const s=solve(level,seed);assert.equal(count(s.cells),0);assert.ok(s.score>0&&s.shots<100);assert.equal(s.undo,null);assert.equal(undoBubble(s),s);
  assert.equal(s.removed+s.dropped,initialBubbleCells(level).filter(Boolean).length+s.shots);assert.deepEqual(parseBackup(JSON.stringify({...createSave(1000),games:{...createSave(1000).games,bubble:s}})).games.bubble,s);
});
test('random real shots preserve conservation, anchoring and serialization over up to 900 shots and free retries', () => {
  let n=0;
  for(const level of Object.keys(BUBBLE_LEVELS))for(let seed=1;seed<=15;seed++) {
    let s=startBubble(createBubble(level,`fuzz-${level}-${seed}`,seed)), rng=seed;
    for(let shot=0;shot<20&&s.phase==='playing';shot++) {
      rng=(Math.imul(rng,1664525)+1013904223)>>>0; if(rng%3===0)s=swapBubble(s);
      const before=structuredClone(s);s=fireBubble(aimBubble(s,rng%145-72));if(!s.shot)continue;n++;
      s=stepBubble(s,33);assert.deepEqual(validateBubble(JSON.parse(JSON.stringify(s))),s);s=finishShot(s);validateBubble(s);assert.deepEqual(floatingBubbles(s.cells),[]);
      if(s.phase!=='won'&&rng%7===0){s=undoBubble(s);assert.deepEqual(s.cells,before.cells);validateBubble(s);}
    }
  }
  assert.ok(n>500);
});
test('midair JSON restore stays paused, preserves route and undo, and never adds offline progress', () => {
  const s=stepBubble(fireBubble(startBubble(aimBubble(createBubble('stars'),72))),100), restored=resumeBubbleSnapshot(JSON.parse(JSON.stringify(s)));
  assert.equal(restored.phase,'paused');assert.deepEqual(restored.shot,s.shot);assert.deepEqual(restored.undo,s.undo);
  assert.equal(stepBubble(restored,100000000),restored);assert.deepEqual(finishShot(startBubble(restored)),finishShot(s));
  assert.equal(resumeBubbleSnapshot(null),null);assert.equal(validateBubble(undefined),null);
});
const corruptions = {
  'invalid level': s=>s.level='__proto__', 'bad phase':s=>s.phase='won','invalid round':s=>s.roundId='<script>',
  'short board':s=>s.cells.pop(), 'sentinel':s=>s.cells[21]=1,'foreign color':s=>s.cells[0]=5,'fraction':s=>s.cells[0]=1.2,
  'negative count':s=>s.shots=-1,'fake score':s=>s.score=999,'missing bubble':s=>s.cells[0]=0,'out of bounds aim':s=>s.angle=73,
  'zero rng':s=>s.rng=0,'missing shot':s=>delete s.shot,'bad undo':s=>s.undo={},
};
for(const [name,mutate]of Object.entries(corruptions))test(`bubble snapshot rejects ${name} without silently replacing it`,()=>{const s=createBubble();mutate(s);assert.throws(()=>validateBubble(s),/泡泡龙/);});
test('rejects floating clusters, colorless win forgery and an over-distance or contradictory flight', () => {
  const s=createBubble();s.cells[110]=s.cells[0];s.cells[0]=0;assert.throws(()=>validateBubble(s),/悬空/);
  const fake=createBubble();fake.cells.fill(0);fake.phase='won';assert.throws(()=>validateBubble(fake),/消除记录/);
  const shot=fireBubble(startBubble(createBubble()));
  for(const mutate of [s=>s.shot.distance=traceBubble(s.cells,s.angle).length,s=>s.shot.distance=-1,s=>s.shot.angle=30,s=>s.undo=null,s=>s.undo.current=s.undo.current%3+1]){const c=structuredClone(shot);mutate(c);assert.throws(()=>validateBubble(c));}
});
test('settled history rejects invented RNG, scores, ammo or a different previous board', () => {
  const s=finishShot(fireBubble(startBubble(createBubble())));
  for(const mutate of [s=>s.rng=s.rng%0xffffffff+1,s=>s.score+=10,s=>s.undo.cells[0]=2,s=>s.undo.shots++,s=>s.next=4]){const c=structuredClone(s);mutate(c);assert.throws(()=>validateBubble(c));}
});
test('whitelists snapshot keys and never imports arbitrary objects into current, flight or undo frames', () => {
  const s=stepBubble(fireBubble(startBubble(createBubble())),50);s.injected='evil';s.undo.injected={html:'evil'};s.shot.injected='evil';
  const clean=validateBubble(s);assert.equal(clean.injected,undefined);assert.equal(clean.undo.injected,undefined);assert.equal(clean.shot.injected,undefined);
});
test('old six-game backups add only empty bubble progress/stats without changing pet, journal, dates or themes', () => {
  const save=createSave(1000);save.pet.name='糯米';save.pet.coins=15;save.pet.growth.xp=40;save.settings.theme='night';save.settings.activeGame='coop';save.games.coop=pauseCoop(startCoop(createCoop('workshop')));
  const original=structuredClone(save);delete save.games.bubble;delete save.stats.bubbleWins;delete save.stats.bubbleBest;
  const clean=validateSave(save);assert.deepEqual(clean,original);assert.equal(clean.version,1);assert.equal(STORAGE_KEY,'march-rabbit:save:v1');
});
test('first garden completions grant 3/4/5 coins and 8 affection; same round and replay never farm rewards', () => {
  const save=createSave(1000);let coins=20;
  for(const level of Object.keys(BUBBLE_LEVELS)) {
    const state=solve(level);assert.equal(reward(save,state),true);coins+=BUBBLE_LEVELS[level].coins;assert.equal(save.pet.coins,coins);
    const before=structuredClone(save);assert.equal(reward(save,state),false);assert.deepEqual(save,before);
  }
  assert.equal(save.pet.growth.xp,24);assert.equal(save.stats.bubbleWins,3);
  const replay=solve('meadow',42,'new-replay');reward(save,replay);assert.equal(save.stats.bubbleWins,4);assert.equal(save.pet.coins,32);assert.equal(save.pet.growth.xp,24);
  assert.ok(save.stats.bubbleBest.meadow>=replay.score);
});
test('invalid completion metadata never mutates the save', () => {
  for(const metadata of [{level:'bogus',score:500,puzzleKey:'bubble:bogus'},{level:'meadow',score:0,puzzleKey:'bubble:meadow'},{level:'meadow',score:500,puzzleKey:'maze:any'},{level:'meadow',score:NaN,puzzleKey:'bubble:meadow'}]) {
    const s=createSave(1000),before=structuredClone(s);assert.throws(()=>rewardCompletion(s,{game:'bubble',roundId:'new',...metadata}));assert.deepEqual(s,before);
  }
});
test('store persists flight and records three finite dated memories once, preserving all other progress', t => {
  const storage=disk(),store=createStore(storage,1000);t.after(()=>store.dispose());const baseline=store.get();
  store.update(s=>s.games.bubble=stepBubble(fireBubble(startBubble(createBubble())),50));store.flush();
  const restore=createStore(storage,2000);t.after(()=>restore.dispose());assert.deepEqual(restore.get(),store.get());
  for(const level of Object.keys(BUBBLE_LEVELS)) {
    const state=solve(level);store.update(s=>{s.games.bubble=state;reward(s,state);},'complete');
    const dates=store.get().journal.entries.filter(e=>e.id.startsWith('win:bubble')).map(e=>e.at);assert.ok(dates.every(at=>at>=1000));
    store.update(s=>reward(s,state),'complete');assert.deepEqual(store.get().journal.entries.filter(e=>e.id.startsWith('win:bubble')).map(e=>e.at),dates);
  }
  const now=store.get();assert.equal(now.journal.entries.filter(e=>e.id.startsWith('win:bubble')).length,3);assert.equal(JOURNAL_LIMIT,37);
  for(const id of ['meadow','cloud','stars'])assert.ok(JOURNAL_DEFINITIONS[`win:bubble:${id}`]);
  for(const game of GAME_IDS.filter(id=>id!=='bubble'))assert.deepEqual(now.games[game],baseline.games[game]);assert.equal(now.pet.name,baseline.pet.name);
  assert.deepEqual(parseBackup(store.exportText()),now);
});
test('bad bubble backup and failed storage replacement preserve current paused progress atomically', t => {
  const storage=disk(),store=createStore(storage,1000);t.after(()=>store.dispose());store.update(s=>s.games.bubble=pauseBubble(stepBubble(fireBubble(startBubble(createBubble())),50)));store.flush();const before=store.get();
  const bad=structuredClone(before);bad.games.bubble.score=1234;assert.throws(()=>store.replace(bad));assert.deepEqual(store.get(),before);
  storage.setItem=()=>{throw Error('quota');};assert.throws(()=>store.replace(createSave(1000)),/导入未生效/);assert.deepEqual(store.get(),before);assert.deepEqual(parseBackup(store.exportText()),before);
});
test('bubble lobby is pure, never starts a ready game and accurately advertises paused, border and completed runs', () => {
  const save=createSave(1000);save.games.bubble=createBubble();assert.equal(gameCard(save,'bubble').continuing,false);
  save.games.bubble=pauseBubble(startBubble(save.games.bubble));save.settings.activeGame='bubble';assert.equal(continueGame(save).game,'bubble');
  save.games.bubble.phase='stuck';assert.match(gameCard(save,'bubble').action,/免费悔球/);
  save.games.bubble=solve('meadow');save.stats.bubbleBest.meadow=save.games.bubble.score;const before=structuredClone(save);
  assert.equal(gameCard(save,'bubble').continuing,false);assert.match(gameCard(save,'bubble').record,new RegExp(`${save.games.bubble.score}`));assert.deepEqual(save,before);
});
test('markup includes original cover, keyboard-native controls, help, passport records and shared-module version pinning', () => {
  const html=read('index.html'),ui=read('assets/arcade/bubble-ui.js'),css=read('assets/arcade/bubble.css');
  for(const id of ['bubble-game','bubble-board','bubble-play','bubble-aim','bubble-level','bubble-status','bubble-score','bubble-best','bubble-left','bubble-shots','bubble-current','bubble-next','bubble-angle','bubble-fire','bubble-swap','bubble-undo','bubble-reset','bubble-overlay','bubble-overlay-title','bubble-overlay-note','bubble-overlay-play','bubble-next-level','record-bubble','bubble-best-meadow','bubble-best-cloud','bubble-best-stars'])assert.ok(html.includes(`id="${id}"`),id);
  assert.match(html,/id="bubble-board"[^>]*tabindex="0"[^>]*aria-describedby=/);assert.match(html,/id="bubble-status"[^>]*role="status"/);
  assert.match(css,/min-height:44px/);assert.match(css,/html\[data-theme="night"\] \.cabinet\.bubble-cabinet/);
  assert.match(ui,/pointercancel.*lostpointercapture/);assert.match(ui,/prefers-reduced-motion/);assert.match(ui,/MutationObserver/);assert.match(ui,/visibilitychange/);assert.match(ui,/arcade:before-export/);
  assert.doesNotMatch(ui,/setInterval|fetch\(|localStorage/);assert.doesNotMatch(read('assets/arcade/game-covers/bubble.svg'),/https?:\/\/(?!www\.w3\.org)/);
  const map=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]);
  for(const name of ['store','save-data','arcade-catalog','journal'])assert.equal(map.imports[`/assets/arcade/${name}.js`],`/assets/arcade/${name}.js?minesweeper-v1`);assert.equal(map.imports['/assets/arcade/games.js'],'/assets/arcade/games.js?shelf-v1');
});
