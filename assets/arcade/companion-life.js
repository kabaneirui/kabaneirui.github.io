/** Local-only daily routine. No save writes, offline progression, or AI calls. */
export const DAILY_DURATIONS = Object.freeze({ blink: 220, look: 2200, stretch: 2600, doze: 3800, walk: 3600 });
export const WALK_FRAMES = Object.freeze(['walk-1', 'walk-2', 'walk-3', 'walk-4']);
export const DAILY_LINES = Object.freeze({
  hello: ['你回来啦。我给你留了一个软软的位置。', '今天也在这里陪你。慢慢来就好。', '又见面啦，要不要一起玩一小会儿？'],
  idle: ['我在旁边待着，你忙你的就好。', '刚刚发了一个很小很小的呆。', '这里好安静，适合把心情放软一点。'],
  walk: ['去旁边溜达两步，一会儿就回来。', '小兔散步中，不着急，不赶路。'],
  win: ['过关啦！给你一个小兔击掌。', '我看到了，你做到了！', '又完成了一个小挑战，真棒。'],
});
const sample = (values, random) => values[Math.min(values.length - 1, Math.floor(random() * values.length))];
export function dailyLine(kind, random = Math.random) { return sample(DAILY_LINES[kind] ?? DAILY_LINES.idle, random); }
export function dailyAllowed(context) {
  return !['hidden', 'minimized', 'sleeping', 'reducedMotion', 'dragging', 'menuOpen', 'gameBusy', 'typing', 'hovered', 'focused', 'pointerDown', 'careActive'].some((key) => context[key]);
}
export function chooseDailyAction(context, random = Math.random) {
  if (!dailyAllowed(context)) return null;
  const choices = ['blink', 'blink', 'look', 'stretch'];
  if (context.activity === 'free' && context.canWalk) choices.push('walk');
  if (context.idleMs >= 90000) choices.push('doze');
  return sample(choices, random);
}

/** Single cancellable timer, injectable clock for deterministic lifecycle tests. */
export function createDailyLife({ getContext, onAction, onStop, now = () => performance.now(), random = Math.random, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let timer = null;
  let active = null;
  let running = false;
  let nextWalkAt = 0;
  let nextLineAt = now() + 90000;
  function schedule(delay) {
    clearTimer(timer);
    timer = setTimer(tick, delay);
  }
  function stopAction() {
    if (active) { active = null; onStop(); }
  }
  function startAction(kind, forced = false) {
    const context = getContext();
    if (!dailyAllowed(context) || (kind === 'walk' && (context.activity !== 'free' || !context.canWalk))) return false;
    if (active) stopAction();
    active = kind;
    if (kind === 'walk') nextWalkAt = now() + 25000;
    const speak = context.chatter && (forced || now() >= nextLineAt);
    if (speak) nextLineAt = now() + 90000;
    onAction(kind, { duration: DAILY_DURATIONS[kind], speak });
    schedule(DAILY_DURATIONS[kind]);
    return true;
  }
  function tick() {
    timer = null;
    if (!running) return;
    if (active) { stopAction(); schedule(7000 + random() * 6000); return; }
    const context = getContext();
    if (context.hidden || context.minimized || context.sleeping || context.reducedMotion) return;
    const action = chooseDailyAction({ ...context, canWalk: context.canWalk && now() >= nextWalkAt }, random);
    if (action) startAction(action);
    else schedule(7000);
  }
  return {
    start() { if (running) return; running = true; schedule(7000 + random() * 5000); },
    pause() { running = false; clearTimer(timer); timer = null; stopAction(); },
    interrupt(delay = 12000) { clearTimer(timer); timer = null; stopAction(); if (running) schedule(delay); },
    preview(kind) { if (!running || !Object.hasOwn(DAILY_DURATIONS, kind)) return false; return startAction(kind, true); },
    activity: () => active,
  };
}
