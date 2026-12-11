/** A payload-free, page-local cue. Never include a letter, visitor, ID or credential. */
export const MAIL_DELIVERY_EVENT = 'rabbit:public-letter-delivered';
export const MAIL_DELIVERY_TIMING = Object.freeze({duration:3000, expiry:45000, retry:400});

export function emitMailDelivery(doc, hostWindow) {
  doc.dispatchEvent(new hostWindow.CustomEvent(MAIL_DELIVERY_EVENT));
}

/** One bounded cue, one timer; unsafe gestures are dropped, never replayed offline. */
export function createMailDelivery({
  getState, onStart, onStop,
  now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout,
  retry = MAIL_DELIVERY_TIMING.retry,
}) {
  let phase = 'idle', deadline = 0, timer = null, epoch = 0, disposed = false;
  function clear() { clearTimer(timer); timer = null; epoch++; }
  function schedule(delay, callback) {
    clear(); const token = epoch;
    timer = setTimer(() => {
      if (disposed || token !== epoch) return;
      timer = null; callback();
    }, delay);
  }
  function cancel() {
    clear(); const active = phase === 'active'; phase = 'idle'; deadline = 0;
    if (active) onStop();
  }
  function sync() {
    if (disposed || phase === 'idle') return;
    const state = getState();
    if (state.discard) { cancel(); return; }
    if (phase === 'active') { if (!state.allowed) cancel(); return; }
    const remaining = deadline - now();
    if (remaining <= 0) { cancel(); return; }
    if (!state.allowed) {
      schedule(retry > 0 ? Math.min(retry, remaining) : remaining, retry > 0 ? sync : cancel);
      return;
    }
    clear(); phase = 'active'; const token = epoch; onStart();
    if (!disposed && phase === 'active' && token === epoch) schedule(MAIL_DELIVERY_TIMING.duration, cancel);
  }
  return {
    signal() {
      if (disposed || phase !== 'idle' || getState().discard) return false;
      deadline = now() + MAIL_DELIVERY_TIMING.expiry; phase = 'waiting'; sync();
      return true;
    },
    sync, cancel,
    get active() { return phase === 'active'; },
    get pending() { return phase === 'waiting'; },
    dispose() { if (disposed) return; disposed = true; cancel(); },
  };
}
