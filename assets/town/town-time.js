/** Modern Beijing wall time (UTC+08:00), independent of the visitor's time zone.
 * These fixed artistic periods are not weather, sunrise or sunset predictions.
 */
export const TOWN_LIGHTING_MODES = Object.freeze(['auto', 'day', 'night']);
export const TOWN_PERIOD_LABELS = Object.freeze({ dawn: '清晨', day: '白天', dusk: '傍晚', night: '夜晚' });
const MINUTE = 60_000;

export function resolveTownTime(instant = Date.now()) {
  if (typeof instant !== 'number' || !Number.isFinite(instant)) throw new RangeError('Invalid town clock');
  const beijing = new Date(instant + 8 * 60 * MINUTE);
  if (!Number.isFinite(beijing.getTime())) throw new RangeError('Invalid town clock');
  const hour = beijing.getUTCHours(), minute = beijing.getUTCMinutes();
  const period = hour >= 5 && hour < 8 ? 'dawn' : hour >= 8 && hour < 17 ? 'day' : hour >= 17 && hour < 19 ? 'dusk' : 'night';
  return { period, clock: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`, delay: MINUTE - ((instant % MINUTE + MINUTE) % MINUTE) };
}

/** One minute-aligned timeout, only while the map is visible and foregrounded.
 * Preference is page-local. No persistence, network, game or music dependency.
 */
export function createTownLighting(root, { hostWindow, now = () => Date.now(), onTime = () => {} } = {}) {
  const select = root?.querySelector('#town-lighting'), label = root?.querySelector('#town-time');
  if (!select || !label || !hostWindow) return null;
  let mode = 'auto', active = false, disposed = false, timer = null, revision = 0;
  function stop() {
    revision += 1;
    if (timer !== null) hostWindow.clearTimeout?.(timer);
    timer = null;
  }
  function refresh() {
    if (disposed) return;
    stop();
    const refreshRevision = revision;
    let time = null, instant = null;
    try { instant = now(); time = resolveTownTime(instant); } catch { /* Static fallback until the next lifecycle or user event. */ }
    onTime(time ? instant : null);
    if (disposed || revision !== refreshRevision) return;
    const period = mode === 'auto' ? time?.period ?? 'day' : mode;
    root.dataset.period = period;
    select.value = mode;
    select.disabled = false;
    const description = mode === 'auto' ? time ? TOWN_PERIOD_LABELS[period] : '静态白天' : `固定${TOWN_PERIOD_LABELS[period]}`;
    const text = `${time ? `北京 ${time.clock}` : '北京时间暂不可用'} · ${description}`;
    if (label.textContent !== text) label.textContent = text;
    if (active && time && hostWindow.setTimeout && hostWindow.clearTimeout) {
      const current = revision;
      timer = hostWindow.setTimeout(() => {
        if (disposed || !active || current !== revision) return;
        timer = null;
        refresh();
      }, time.delay);
    }
  }
  function change() {
    if (disposed) return;
    if (TOWN_LIGHTING_MODES.includes(select.value)) mode = select.value;
    refresh();
  }
  select.addEventListener('change', change);
  refresh();
  return {
    get mode() { return mode; },
    setActive(value) {
      if (disposed) return;
      active = value === true;
      // Resume from real wall time, never accumulate missed background ticks.
      refresh();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      active = false;
      stop();
      select.removeEventListener('change', change);
      select.disabled = true;
    },
  };
}
