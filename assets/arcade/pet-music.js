/** Occasional visual listening, never rhythm detection, saved progression or rewards. */
import { dailyAllowed, unitRandom } from './companion-life.js?pet-life-v2';
export const PET_MUSIC_TIMING = Object.freeze({duration:3600, interval:8000, maxInterval:14000, speech:90000, retry:1500});
export function petMusicAllowed(context) {
  return dailyAllowed(context) && !context.gameView
    && !context.yielding && !context.dailyActive && !context.speechActive;
}
export function createPetMusic({getContext, onStart, onStop, now = () => performance.now(), setTimer = setTimeout, clearTimer = clearTimeout, random = Math.random}) {
  let playing = false, active = false, disposed = false, timer = null, epoch = 0, nextAt = 0, nextSpeechAt = 0;
  function cancel() { clearTimer(timer); timer = null; epoch++; }
  function stop() { if (!active) return; active = false; onStop(); }
  function schedule(delay, fn) {
    cancel(); const token = epoch;
    timer = setTimer(() => { if (disposed || token !== epoch) return; timer = null; fn(); }, delay);
  }
  function sync() {
    if (disposed) return;
    const context = getContext();
    if (!playing || context.hidden || context.minimized || context.sleeping || context.reducedMotion || context.gameView) {
      cancel(); stop(); return;
    }
    if (!petMusicAllowed(context)) { stop(); schedule(PET_MUSIC_TIMING.retry, sync); return; }
    if (active) return;
    if (now() < nextAt) { schedule(nextAt - now(), sync); return; }
    active = true; nextAt = now() + PET_MUSIC_TIMING.interval + unitRandom(random) * (PET_MUSIC_TIMING.maxInterval - PET_MUSIC_TIMING.interval);
    const speak = context.chatter !== false && now() >= nextSpeechAt;
    if (speak) nextSpeechAt = now() + PET_MUSIC_TIMING.speech;
    const variant = ['sway','bounce','nod'][Math.floor(unitRandom(random) * 3)];
    onStart({speak, variant, duration:PET_MUSIC_TIMING.duration});
    schedule(PET_MUSIC_TIMING.duration, () => { stop(); sync(); });
  }
  return {
    setPlayback(state) { playing = state?.playing === true && state.status === 'playing' && ['embed','local'].includes(state.source); sync(); },
    sync,
    interrupt(delay = 4000) { if (disposed) return; if (playing) nextAt = Math.max(nextAt, now() + delay); cancel(); stop(); sync(); },
    active:() => active,
    dispose() { if (disposed) return; disposed = true; playing = false; cancel(); stop(); },
  };
}
