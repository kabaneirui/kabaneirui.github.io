/** Occasional visual listening, never rhythm detection, saved progression or rewards. */
import { dailyAllowed, unitRandom } from './companion-life.js?pet-theater-v1';
export const PET_MUSIC_TIMING = Object.freeze({duration:3600, interval:8000, maxInterval:14000, speech:90000, retry:1500});
export function petMusicAllowed(context) {
  return dailyAllowed(context) && !context.gameView
    && !context.yielding && !context.dailyActive && !context.speechActive;
}
export function createPetMusic({getContext, onStart, onStop, now = () => performance.now(), setTimer = setTimeout, clearTimer = clearTimeout, random = Math.random, chooseGesture = null}) {
  let playing = false, active = false, disposed = false, timer = null, epoch = 0, nextAt = 0, nextSpeechAt = 0, lastGesture = null;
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
    const choice=chooseGesture?.(context,lastGesture);
    if(chooseGesture&&(!choice||typeof choice.id!=='string'||!Number.isFinite(choice.duration)||choice.duration<300||choice.duration>5000)){schedule(PET_MUSIC_TIMING.retry,sync);return;}
    const duration=choice?.duration??PET_MUSIC_TIMING.duration;
    active = true; nextAt = now() + PET_MUSIC_TIMING.interval + unitRandom(random) * (PET_MUSIC_TIMING.maxInterval - PET_MUSIC_TIMING.interval);
    const speak = context.chatter !== false && now() >= nextSpeechAt;
    if (speak) nextSpeechAt = now() + PET_MUSIC_TIMING.speech;
    const variant = choice?.id??['sway','bounce','nod'][Math.floor(unitRandom(random) * 3)];lastGesture=variant;
    const token=epoch;onStart({speak, variant, duration});
    if(disposed||!active||token!==epoch)return;
    schedule(duration, () => { stop(); sync(); });
  }
  return {
    setPlayback(state) { playing = state?.playing === true && state.status === 'playing' && ['embed','local'].includes(state.source); sync(); },
    sync,
    interrupt(delay = 4000) { if (disposed) return; if (playing) nextAt = Math.max(nextAt, now() + delay); cancel(); stop(); sync(); },
    active:() => active,
    dispose() { if (disposed) return; disposed = true; playing = false; cancel(); stop(); },
  };
}
