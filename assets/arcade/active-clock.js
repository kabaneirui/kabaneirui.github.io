/** A single cancellable clock only while a game needs it. No polling or background catch-up. */
export function createActiveClock({allowed, onTick, interval = 250, setTimer = setTimeout, clearTimer = clearTimeout}) {
  let timer = null, epoch = 0, disposed = false;
  function stop() {
    epoch++;
    if (timer !== null) clearTimer(timer);
    timer = null;
  }
  function schedule() {
    const token = epoch;
    timer = setTimer(() => {
      // Canceled callbacks cannot clear a newer timer, even if delivered late.
      if (disposed || token !== epoch) return;
      timer = null;
      if (!allowed()) return;
      onTick();
      // A render inside onTick may have already synchronized the same clock.
      if (!disposed && token === epoch && timer === null && allowed()) schedule();
    }, interval);
  }
  return {
    sync() {if (disposed) return; if (!allowed()) {stop(); return;} if (timer === null) schedule();},
    stop,
    dispose() {disposed = true; stop();},
  };
}
