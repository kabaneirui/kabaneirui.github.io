import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dailyAllowed, chooseDailyAction, dailyLine, DAILY_DURATIONS, DAILY_POSE_FRAMES, DAILY_TIMING, WALK_FRAMES, createDailyLife, createDailyPoseSequence } from '../assets/arcade/companion-life.js';
import { planPetWalk, petOverlaps, petPoint, DEFAULT_COMPANION } from '../assets/arcade/companion-geometry.js';
import { createSave, parseBackup, validateSave } from '../assets/arcade/save-data.js';
import {PET_IDLE_ACTIONS,PET_GESTURE_POSES} from '../assets/arcade/companion-actions.js';
import { createStore } from '../assets/arcade/store.js';

const calm = { activity: 'free', chatter: true, canWalk: true, idleMs: 0 };
const viewport = { width: 1200, height: 800 };
const pet = { width: 156, height: 185 };
function harness(overrides = {}, random = () => .5) {
  let clock = 0;
  let serial = 0;
  const timers = new Map();
  const context = { ...calm, ...overrides };
  const actions = [];
  let stops = 0;
  const life = createDailyLife({
    getContext: () => context,
    onAction: (kind, options) => actions.push({ kind, ...options }),
    onStop: () => stops++,
    now: () => clock, random,
    setTimer: (fn, delay) => { const id = ++serial; timers.set(id, { fn, due: clock + delay }); return id; },
    clearTimer: (id) => timers.delete(id),
  });
  function advance(ms) {
    const target = clock + ms;
    let ticks = 0;
    while (timers.size) {
      const [id, timer] = [...timers.entries()].sort((a, b) => a[1].due - b[1].due)[0];
      if (timer.due > target) break;
      assert.ok(++ticks < 10000, 'routine must not busy-loop');
      clock = timer.due; timers.delete(id); timer.fn();
    }
    clock = target;
  }
  return { life, context, actions, timers, advance, stops: () => stops };
}

test('all interruption guards suppress autonomous actions without changing context', () => {
  assert.equal(dailyAllowed(calm), true);
  for (const key of ['hidden', 'minimized', 'sleeping', 'reducedMotion', 'dragging', 'menuOpen', 'gameBusy', 'typing', 'hovered', 'focused', 'pointerDown', 'careActive']) {
    const context = { ...calm, [key]: true };
    assert.equal(dailyAllowed(context), false, key);
    assert.equal(chooseDailyAction(context, () => .99), null, key);
    assert.equal(context[key], true);
  }
});

test('stay mode excludes walking; doze is a short random gesture, not actual sleep or offline progression',()=>{
 const seen=new Set();for(let n=0;n<1000;n++){const action=chooseDailyAction({...calm,activity:'stay'},()=>n/1000);assert.notEqual(action,'walk');seen.add(action);assert.notEqual(chooseDailyAction({...calm,canWalk:false},()=>n/1000),'walk');}
 assert.ok(seen.has('doze'));assert.ok(seen.has('sit'));assert.equal(DAILY_DURATIONS.doze,2500);
});

test('local greetings and situational lines are bounded text, with safe fallbacks', () => {
  for (const kind of ['hello', 'idle', 'walk', 'win', 'unknown', 'constructor', '__proto__']) for (const value of [0, .5, .999, 1]) {
    const line = dailyLine(kind, () => value);
    assert.equal(typeof line, 'string');
    assert.ok(line.length > 0 && line.length < 60);
    assert.ok(!line.includes('<'));
  }
});

test('routine starts only once and waits naturally before its first action', () => {
  const h = harness(); h.life.start(); h.life.start();
  assert.equal(h.timers.size, 1);
  h.advance(5249); assert.equal(h.actions.length, 0);
  h.advance(1); assert.equal(h.actions[0].kind, 'walk');
  assert.equal(h.life.activity(), 'walk');
  assert.equal(h.timers.size, 1);
  h.advance(DAILY_DURATIONS.walk);
  assert.equal(h.life.activity(), null);
  assert.equal(h.stops(), 1);
  assert.equal(h.timers.size, 1);
});

test('pause cancels active actions and all future timers; restart never catches up offline', () => {
  const h = harness(); h.life.start(); h.life.preview('walk');
  h.life.pause(); assert.equal(h.stops(), 1);
  assert.equal(h.life.activity(), null); assert.equal(h.timers.size, 0);
  h.advance(3600000); assert.equal(h.actions.length, 1);
  h.life.start(); h.advance(5249); assert.equal(h.actions.length, 1);
  h.advance(1); assert.equal(h.actions.length, 2);
});

test('drag or menu interruption cancels the old pose and only schedules one retry', () => {
  const h = harness(); h.life.start(); h.life.preview('stretch');
  h.life.interrupt(); h.life.interrupt();
  assert.equal(h.stops(), 1); assert.equal(h.timers.size, 1);
  h.context.dragging = true; h.advance(12000);
  assert.equal(h.actions.length, 1);
  h.context.dragging = false; h.advance(7000);
  assert.equal(h.actions.length, 2);
});

test('sleep, minimize, reduced motion and visibility stop polling until explicitly resumed', () => {
  for (const key of ['hidden', 'minimized', 'sleeping', 'reducedMotion']) {
    const h = harness({ [key]: true }); h.life.start(); h.advance(5250);
    assert.equal(h.actions.length, 0); assert.equal(h.timers.size, 0);
    h.life.pause(); h.context[key] = false; h.life.start(); h.advance(5250);
    assert.equal(h.actions.length, 1);
  }
});

test('preview respects pause, guard flags, stay mode, safe paths and action whitelist', () => {
  const h = harness(); assert.equal(h.life.preview('walk'), false);
  h.life.start(); assert.equal(h.life.preview('unknown'), false);
  h.context.activity = 'stay'; assert.equal(h.life.preview('walk'), false);
  assert.equal(h.life.preview('stretch'), true);
  h.context.typing = true; assert.equal(h.life.preview('blink'), false);
  h.context.typing = false; h.context.activity = 'free'; h.context.canWalk = false;
  assert.equal(h.life.preview('walk'), false);
});

test('autonomous chatter is rate-limited, while mute prevents even explicit preview chatter', () => {
  const h = harness({}, () => .1); h.life.start(); h.advance(90000);
  assert.equal(h.actions.filter((a) => a.speak).length, 0);
  h.advance(15000); assert.equal(h.actions.filter((a) => a.speak).length, 1);
  h.advance(80000); assert.equal(h.actions.filter((a) => a.speak).length, 1);
  h.context.chatter = false; h.life.preview('stretch');
  assert.equal(h.actions.at(-1).speak, false);
});

test('automatic walks have a cooldown instead of immediately bouncing back', () => {
  const h = harness({}, () => .47); h.life.start(); h.life.preview('walk');
  h.advance(20000); assert.equal(h.actions.filter((a) => a.kind === 'walk').length, 1);
  h.advance(20000); assert.ok(h.actions.filter((a) => a.kind === 'walk').length >= 2);
});

test('strolls are horizontal and confined to a short safe bottom lane across sizes', () => {
  for (const screen of [{ width: 1200, height: 800 }, { width: 390, height: 844 }, { width: 320, height: 640 }]) {
    for (const dimensions of [pet, { width: 96, height: 125 }]) {
      const from = petPoint(DEFAULT_COMPANION, screen, dimensions);
      const plan = planPetWalk(from, screen, dimensions);
      assert.ok(plan);
      assert.equal(plan.to.top, from.top);
      assert.ok(plan.to.left >= 12 && plan.to.left + dimensions.width <= screen.width - 12);
      assert.ok(Math.abs(plan.to.left - from.left) >= 36 && Math.abs(plan.to.left - from.left) <= 112);
      assert.deepEqual(plan.from, from);
    }
  }
});

test('no walking through game boards, tiny gaps, or from manually placed mid-page positions', () => {
  assert.equal(planPetWalk({ left: 400, top: 200 }, viewport, pet), null);
  const from = petPoint(DEFAULT_COMPANION, viewport, pet);
  assert.equal(planPetWalk(from, viewport, pet, [{ left: 900, top: 500, width: 300, height: 300 }]), null);
  const narrow = { left: 300, top: from.top };
  assert.equal(planPetWalk(narrow, viewport, pet, [{ left: 100, top: from.top, width: 180, height: 185 }, { left: 470, top: from.top, width: 180, height: 185 }]), null);
});

test('walk planning can reverse away from obstacles and stops before a thin obstacle', () => {
  const from = { left: 400, top: 603 };
  const obstacle = { left: 350, top: 603, width: 20, height: 185 };
  const plan = planPetWalk(from, viewport, pet, [obstacle], -1);
  assert.ok(plan && plan.direction === 1);
  for (let x = plan.from.left; x <= plan.to.left; x += 2) assert.equal(petOverlaps({ left: x, top: 603 }, pet, obstacle), false);
  const short = planPetWalk(from, viewport, pet, [{ left: 300, top: 603, width: 18, height: 185 }], -1);
  assert.ok(short.to.left >= 328);
});

test('old display preferences receive daily defaults without losing existing progress', () => {
  const save = createSave(1000); save.pet.name = '糯米'; save.pet.coins = 37;
  save.settings.companion = { x: .2, y: .4, size: 'small', minimized: true };
  const migrated = parseBackup(JSON.stringify(save));
  assert.deepEqual(migrated.pet, save.pet);
  assert.deepEqual(migrated.settings.companion, { ...save.settings.companion, activity: 'free', chatter: true });
  for (const bad of [{ activity: 'run' }, { chatter: 'yes' }, { activity: null }, { chatter: null }]) {
    const invalid = createSave(1000); Object.assign(invalid.settings.companion, bad);
    assert.throws(() => validateSave(invalid), /桌宠/);
  }
});

test('daily settings round-trip via local save and JSON, while routines never mutate the save', (t) => {
  let disk = null; const storage = { getItem: () => disk, setItem: (_, value) => disk = value };
  const original = createStore(storage, 1000); t.after(() => original.dispose());
  original.update((save) => { save.settings.companion.activity = 'stay'; save.settings.companion.chatter = false; });
  original.flush();
  const reloaded = createStore(storage, 2000); t.after(() => reloaded.dispose());
  assert.equal(reloaded.get().settings.companion.activity, 'stay');
  assert.equal(parseBackup(reloaded.exportText()).settings.companion.chatter, false);
  const before = original.exportText();
  const h = harness(); h.life.start(); h.advance(300000); h.life.pause();
  assert.equal(original.exportText(), before);
});

test('all eight daily poses have compact real-alpha WebP headers and 384px canvases', () => {
  assert.equal(WALK_FRAMES.length, 4);
  for (const pose of [...WALK_FRAMES, 'blink', 'look', 'stretch', 'doze']) {
    const file = readFileSync(new URL(`../assets/arcade/pet-art/${pose}.webp`, import.meta.url));
    assert.equal(file.toString('ascii', 8, 12), 'WEBP');
    assert.equal(file.toString('ascii', 12, 16), 'VP8X');
    assert.ok(file[20] & 0x10);
    assert.equal(file.readUIntLE(24, 3) + 1, 384);
    assert.equal(file.readUIntLE(27, 3) + 1, 384);
    assert.ok(file.byteLength < 120000);
  }
});

test('idle action variety never repeats immediately; self-play needs an actually equipped toy',()=>{
  const seen=new Set();for(let n=0;n<100;n++){const kind=chooseDailyAction({...calm,activity:'stay',toy:null},()=>n/100);seen.add(kind);assert.notEqual(kind,'toy');assert.notEqual(chooseDailyAction({...calm,lastAction:kind},()=>n/100),kind);}for(const {id} of PET_IDLE_ACTIONS.filter(a=>a.id!=='walk'))assert.ok(seen.has(id));
  for(const toy of ['yarn','carrot'])assert.equal(chooseDailyAction({...calm,activity:'stay',toy},()=>.99),'toy');
  const h=harness();h.life.start();assert.equal(h.life.preview('toy'),false);h.context.toy='yarn';assert.equal(h.life.preview('toy'),true);h.life.pause();
});
test('sprite timelines are finite, valid existing poses, and strictly inside each gesture duration',()=>{
  const allowed=new Set(['idle','happy','blink','look','stretch','doze','walk-1','walk-2',...PET_GESTURE_POSES]);
  for(const [kind,frames] of Object.entries(DAILY_POSE_FRAMES)){assert.equal(frames[0][0],0);for(let i=0;i<frames.length;i++){assert.ok(allowed.has(frames[i][1]));assert.ok(frames[i][0]<(kind==='courier'?3000:DAILY_DURATIONS[kind]));if(i)assert.ok(frames[i][0]>frames[i-1][0]);}assert.ok(Object.isFrozen(frames));}
});
test('sprite-frame timer is single, cancellable and immune to stale callbacks or disposal',()=>{
  let id=0;const timers=new Map(),stale=[],poses=[];const runner=createDailyPoseSequence({setPose:p=>poses.push(p),setTimer:(fn,delay)=>{const key=++id;timers.set(key,{fn,delay});stale.push(fn);return key;},clearTimer:key=>timers.delete(key)});
  assert.equal(runner.play('invalid'),false);assert.equal(runner.play('hop'),true);assert.deepEqual(poses,['happy']);assert.equal(timers.size,1);runner.cancel();assert.equal(timers.size,0);for(const fn of stale)fn();assert.deepEqual(poses,['happy']);
  runner.play('groom');assert.equal(poses.at(-1),'look');runner.dispose();for(const fn of stale)fn();assert.equal(poses.at(-1),'look');assert.equal(timers.size,0);assert.equal(runner.play('peek'),false);
});
test('hidden/paused routines ignore stale wakeups; resume once without catching up',()=>{
  let clock=0,id=0;const pending=new Map(),stale=[],actions=[];const context={...calm};
  const life=createDailyLife({getContext:()=>context,now:()=>clock,random:()=>0,onAction:k=>actions.push(k),onStop:()=>{},setTimer:(fn,delay)=>{const key=++id;pending.set(key,{fn,delay});stale.push(fn);return key;},clearTimer:key=>pending.delete(key)});
  life.start();life.pause();for(const fn of stale)fn();assert.equal(actions.length,0);assert.equal(pending.size,0);life.start();context.hidden=true;const entry=[...pending.entries()][0];pending.delete(entry[0]);entry[1].fn();context.hidden=false;life.start();assert.equal(pending.size,1);life.pause();
});
test('music, active games and existing speech take precedence over ambient gestures and chatter',()=>{
  for(const key of ['gameView','yielding','careActive'])assert.equal(chooseDailyAction({...calm,[key]:true},()=>.9),null);
  const h=harness({speechActive:true});h.life.start();h.advance(100000);assert.ok(h.actions.length>5);assert.ok(h.actions.every(a=>!a.speak));h.life.pause();
});
test('new gestures are decorative and clean up on interaction without granting toys or saving progress',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');const ui=read('assets/arcade/pet-companion.js'),css=read('assets/arcade/pet-life.css'),html=read('index.html');
  assert.match(ui,/poseSequence.cancel/);assert.match(ui,/toy: pet.growth.equipped.toy/);assert.match(ui,/poseSequence.play\(kind\)/);assert.match(html,/id="pet-play-sparkles"[^>]*aria-hidden="true" hidden/);assert.match(css,/pointer-events:none/);assert.match(css,/prefers-reduced-motion:reduce/);assert.doesNotMatch(css,/infinite|https?:|position:fixed/);assert.match(html,/pet-life.css\?town-season-v1/);
});
