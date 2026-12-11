/** Artistic calendar seasons for Beijing, not a weather feed or astronomical dates. */
export const TOWN_SEASONS = Object.freeze(['spring','summer','autumn','winter']);
export const TOWN_SEASON_MODES = Object.freeze(['auto',...TOWN_SEASONS]);
export const TOWN_SEASON_LABELS = Object.freeze({spring:'春日新绿',summer:'夏日树荫',autumn:'秋日暖色',winter:'冬日来信'});

export function resolveTownSeason(instant = Date.now()) {
  if (typeof instant !== 'number' || !Number.isFinite(instant)) throw new RangeError('Invalid town calendar');
  const beijing = new Date(instant + 8 * 60 * 60_000);
  if (!Number.isFinite(beijing.getTime())) throw new RangeError('Invalid town calendar');
  const month = beijing.getUTCMonth() + 1;
  return month >= 3 && month <= 5 ? 'spring' : month >= 6 && month <= 8 ? 'summer' : month >= 9 && month <= 11 ? 'autumn' : 'winter';
}

/** Timer-free. The existing town minute clock supplies instants; preferences stay in this page. */
export function createTownSeasons(root) {
  const select = root?.querySelector('#town-season'), label = root?.querySelector('#town-season-status');
  if (!select || !label) return null;
  let mode = 'auto', instant = null, disposed = false;
  function refresh(value = instant) {
    if (disposed) return;
    instant = value;
    let season = 'winter', valid = false;
    try { season = resolveTownSeason(instant); valid = true; } catch { /* Keep an honest, static winter postcard. */ }
    if (mode !== 'auto') season = mode;
    root.dataset.season = season;
    select.value = mode;
    select.disabled = false;
    const text = `${mode !== 'auto' ? '本页选择' : valid ? '北京月份' : '时钟暂不可用 · 静态'} · ${TOWN_SEASON_LABELS[season]}`;
    if (label.textContent !== text) label.textContent = text;
  }
  function change() {
    if (disposed) return;
    if (TOWN_SEASON_MODES.includes(select.value)) mode = select.value;
    refresh();
  }
  select.addEventListener('change',change);
  refresh();
  return {
    refresh,
    get mode(){return mode;},
    dispose(){if(disposed)return;disposed=true;select.removeEventListener('change',change);select.disabled=true;},
  };
}
