import {PET_IDLE_ACTIONS,PET_GESTURE_FRAMES,choosePetAction} from './companion-actions.js?pet-state-v1';
/** Local-only daily routine. No save writes, offline progression, or AI calls. */
export const DAILY_DURATIONS = Object.freeze({blink:340,stretch:2800,groom:2800,toy:4000,...Object.fromEntries(PET_IDLE_ACTIONS.map(a=>[a.id,a.duration]))});
export const WALK_FRAMES = Object.freeze(['walk-1', 'walk-2', 'walk-3', 'walk-4']);
export const DAILY_TIMING = Object.freeze({ first: 3500, firstRange: 3500, rest: 4500, restRange: 4500, retry: 2000 });
export const DAILY_POSE_FRAMES = Object.freeze(Object.fromEntries(Object.entries({
  blink: [[0,'blink'],[120,'idle'],[190,'blink'],[300,'idle']],
  courier: [[0,'look'],[850,'happy'],[1900,'blink'],[2700,'idle']],
  stretch: [[0,'stretch'],[1700,'happy'],[2500,'idle']],
  groom: [[0,'look'],[700,'blink'],[1100,'look'],[2300,'idle']],
  toy: [[0,'look'],[700,'happy'],[1900,'look'],[2900,'happy'],[3800,'idle']],
  ...PET_GESTURE_FRAMES,
}).map(([key, frames]) => [key, Object.freeze(frames.map(frame => Object.freeze(frame)))])));
export const DAILY_LINES = Object.freeze({
  hello: ['你回来啦。我给你留了一个软软的位置。', '今天也在这里陪你。慢慢来就好。', '又见面啦，要不要一起玩一小会儿？'],
  idle: ['我在旁边待着，你忙你的就好。', '刚刚发了一个很小很小的呆。', '这里好安静，适合把心情放软一点。'],
  hop: ['蹦一下，快乐就到耳朵尖啦。', '一、二！小兔的原地运动时间。'],
  groom: ['理一理耳朵，今天也是蓬松的小兔。', '把毛毛整理好，继续陪你。'],
  peek: ['咦，刚刚好像有一颗小星星。', '伸手接住一个小小的好心情。'],
  toy: ['推一推小玩具，自己也能玩得很开心。', '你忙你的，我和小玩具待一会儿。'],
  yawn:['哈——伸个懒腰，继续陪你。'],
  roll:['滚一圈，稳稳站好啦。'],
  grimace:['偷偷做个鬼脸，逗你开心。'],
  nuzzle:['蹭一下屏幕，和你近一点点。'],
  shake:['抖抖毛毛，又是一只蓬松兔。'],
  sit:['坐下来发会儿呆，真舒服。'],
  scratch:['挠一挠耳朵尖，好啦。'],
  tail:['看，我的小尾巴也会摇。'],
  doze:['脑袋点一点，我只是打个小盹。'],
  look:['歪歪头，看看这个小世界。'],
  music: ['这首好好听，陪你一起听一会儿。', '耳朵也跟着轻轻摇起来啦。', '你忙你的，我在旁边听歌。'],
  walk: ['去旁边溜达两步，一会儿就回来。', '小兔散步中，不着急，不赶路。'],
  win: ['过关啦！给你一个小兔击掌。', '我看到了，你做到了！', '又完成了一个小挑战，真棒。'],
});
export const unitRandom = random => { const value = random(); return Number.isFinite(value) ? Math.max(0, Math.min(.999999, value)) : .5; };
const sample = (values, random) => values[Math.floor(unitRandom(random) * values.length)];
export function dailyLine(kind, random = Math.random) { return sample(Object.hasOwn(DAILY_LINES, kind) ? DAILY_LINES[kind] : DAILY_LINES.idle, random); }
export function dailyAllowed(context) {
  return !['hidden', 'minimized', 'sleeping', 'reducedMotion', 'dragging', 'menuOpen', 'gameBusy', 'gameView', 'yielding', 'typing', 'hovered', 'focused', 'pointerDown', 'careActive'].some(key => context[key]);
}
export function chooseDailyAction(context, random = Math.random) {
  if (!dailyAllowed(context)) return null;
  return choosePetAction(context,random)?.id??null;
}
/** A single cancellable sprite-frame timer. Never mutate position or saved equipment. */
export function createDailyPoseSequence({setPose, frames: frameTable = DAILY_POSE_FRAMES, setTimer = setTimeout, clearTimer = clearTimeout}) {
  let timer = null, epoch = 0, disposed = false;
  function cancel() { clearTimer(timer); timer = null; epoch++; }
  return {
    play(kind) {
      if (disposed || !Object.hasOwn(frameTable, kind)) return false;
      cancel(); const frames = frameTable[kind], token = epoch;
      function next(index) {
        if (disposed || token !== epoch) return;
        timer = null; setPose(frames[index][1]);
        if (disposed || token !== epoch) return;
        if (index + 1 < frames.length) timer = setTimer(() => next(index + 1), frames[index + 1][0] - frames[index][0]);
      }
      next(0); return true;
    },
    cancel,
    dispose() { disposed = true; cancel(); },
  };
}
/** Single cancellable timer, injectable clock for deterministic lifecycle tests. */
export function createDailyLife({ getContext, onAction, onStop, now = () => performance.now(), random = Math.random, setTimer = setTimeout, clearTimer = clearTimeout, chooseAction = chooseDailyAction, durations = DAILY_DURATIONS }) {
  let timer = null, active = null, running = false, epoch = 0, lastAction = null;
  let nextWalkAt = 0, nextLineAt = now() + 90000;
  function cancel() { clearTimer(timer); timer = null; epoch++; }
  function schedule(delay) { cancel(); const token = epoch; timer = setTimer(() => { if (token !== epoch) return; tick(); }, delay); }
  function stopAction() { if (active) { active = null; onStop(); } }
  function startAction(kind, forced = false) {
    const context = getContext();
    if (!Object.hasOwn(durations,kind) || !Number.isFinite(durations[kind]) || durations[kind] <= 0 || !dailyAllowed(context) || (kind === 'walk' && (context.activity !== 'free' || !context.canWalk)) || (kind === 'toy' && !['yarn','carrot'].includes(context.toy))) return false;
    const startEpoch = epoch;
    if (active) stopAction();
    if (!running || startEpoch !== epoch) return false;
    active = kind; lastAction = kind;
    if (kind === 'walk') nextWalkAt = now() + 25000;
    const speak = !!context.chatter && !context.speechActive && (forced || now() >= nextLineAt);
    if (speak) nextLineAt = now() + 90000;
    const token=epoch;onAction(kind, { duration: durations[kind], speak, forced });
    if(token!==epoch||active!==kind||!running)return false;
    schedule(durations[kind]); return true;
  }
  function tick() {
    timer = null;
    if (!running) return;
    const context = getContext();
    if (context.hidden || context.minimized || context.sleeping || context.reducedMotion || context.gameView) { running = false; stopAction(); return; }
    if (active) { const token = epoch; stopAction(); if (running && token === epoch) schedule(DAILY_TIMING.rest + unitRandom(random) * DAILY_TIMING.restRange); return; }
    const token = epoch;
    const action = dailyAllowed(context) ? chooseAction({ ...context, lastAction:context.lastAction??lastAction, canWalk: context.canWalk && now() >= nextWalkAt }, random) : null;
    if (!running || token !== epoch) return;
    if (!action || !startAction(action)) { if (running && token === epoch) schedule(DAILY_TIMING.retry); }
  }
  return {
    start() { if (running) return; running = true; schedule(DAILY_TIMING.first + unitRandom(random) * DAILY_TIMING.firstRange); },
    pause() { running = false; cancel(); stopAction(); },
    interrupt(delay = 6000) { cancel(); stopAction(); if (running) schedule(delay); },
    preview(kind) { if (!running || !Object.hasOwn(durations, kind)) return false; return startAction(kind, true); },
    activity: () => active,
  };
}
