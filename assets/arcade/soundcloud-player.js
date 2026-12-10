/** Optional official Widget API; no OAuth, downloads or audio proxy. */
const API_URL = 'https://w.soundcloud.com/player/api.js';
let widgetApi = null, apiPending = null;
export function loadSoundCloudWidgetApi() {
  if (widgetApi) return Promise.resolve(widgetApi);
  if (typeof window.SC?.Widget === 'function') return Promise.resolve(widgetApi = window.SC.Widget);
  if (apiPending) return apiPending;
  apiPending = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    let settled = false;
    const cleanup = () => { clearTimeout(timer); script.onload = script.onerror = null; };
    const fail = () => {
      if (settled) return; settled = true; cleanup(); script.remove();
      reject(Error('SoundCloud 接口暂时不可用。'));
    };
    const timer = setTimeout(fail, 12000);
    script.onload = () => {
      if (settled) return;
      if (typeof window.SC?.Widget !== 'function') { fail(); return; }
      settled = true; widgetApi = window.SC.Widget; cleanup(); resolve(widgetApi);
    };
    script.src = API_URL; script.async = true; script.onerror = fail;
    document.body.append(script);
  }).catch(error => { apiPending = null; throw error; });
  return apiPending;
}

/** Keep the original iframe alive; readiness or play() alone never proves playback. */
export function createSoundCloudSession({loadApi, frame, autoplay = false, notify = () => {}, schedule = setTimeout, cancel = clearTimeout, activationTarget = globalThis.document}) {
  let disposed = false, failed = false, widget = null, ready = false, attempted = false, hasPlayed = false, playing = false, gestureUsed = false, epoch = 0;
  let readyTimer = null, attemptTimer = null;
  const bindings = [];
  const emit = (status, message) => { if (!disposed) notify({status, message, canPlay:ready && !failed && !playing}); };
  const stopListening = () => {
    activationTarget?.removeEventListener?.('click', activate);
    activationTarget?.removeEventListener?.('keydown', activate);
  };
  const unbind = () => { for (const name of bindings.splice(0)) { try { widget?.unbind(name); } catch {} } };
  const clearTimers = () => { cancel(readyTimer); cancel(attemptTimer); readyTimer = attemptTimer = null; };
  function unavailable() {
    if (disposed || failed) return;
    failed = true; epoch++; clearTimers(); stopListening(); unbind();
    // Do not replace/reload a frame that may already be playing via auto_play=true.
    emit('manual', 'SoundCloud 自动播放接口暂时不可用；播放器仍保留，可使用平台内的播放按钮。');
  }
  function requestPlay({manual = false} = {}) {
    if (disposed || failed || !ready || playing || (hasPlayed && !manual)) return false;
    attempted = true; const token = ++epoch; cancel(attemptTimer);
    emit('trying', '正在尝试播放 SoundCloud；没声音时可点「播放歌单」或平台里的播放按钮。');
    const rejected = () => {
      if (disposed || failed || playing || token !== epoch) return;
      cancel(attemptTimer); emit('manual', 'SoundCloud 尚未开始播放。请点「播放歌单」或平台里的播放按钮。');
    };
    attemptTimer = schedule(() => {
      if (!disposed && !failed && !playing && token === epoch) emit('manual', '尚未确认 SoundCloud 播放。首次有效点击页面会再尝试一次，也可直接点播放按钮。');
    }, 6000);
    try { const result = widget.play(); if (result?.catch) result.catch(rejected); }
    catch { rejected(); }
    return true;
  }
  function activate(event) {
    if (!autoplay || disposed || failed || hasPlayed || gestureUsed || !ready || !event?.isTrusted) return;
    if (event.type === 'keydown' && (event.repeat || event.ctrlKey || event.metaKey || event.altKey || !['Enter',' '].includes(event.key))) return;
    if (event.target?.closest?.('input, select, textarea, [contenteditable], #music-source-local, #music-source-embed, #music-mini-stop, #music-embed-stop, #music-mini-play, #music-embed-load, #music-open-default, #music-embed-remove, #pet-restore-confirm')) return;
    gestureUsed = true; stopListening(); requestPlay();
  }
  function markPlaying() {
    if (disposed || failed) return;
    hasPlayed = true; playing = true; epoch++; cancel(attemptTimer); stopListening();
    emit('playing', 'SoundCloud 已报告开始播放。收起设置可继续听；音量和切歌请使用平台内的控件。');
  }
  function bind(name, fn) {
    if (typeof name !== 'string') throw Error('缺少 SoundCloud 播放事件。');
    bindings.push(name); widget.bind(name, fn);
  }
  emit('loading', '正在连接 SoundCloud；收起设置不会卸载播放器。');
  if (autoplay) {
    activationTarget?.addEventListener?.('click', activate);
    activationTarget?.addEventListener?.('keydown', activate);
  }
  readyTimer = schedule(unavailable, 18000);
  Promise.resolve().then(loadApi).then(api => {
    if (disposed || failed) return;
    widget = api(frame);
    const events = api.Events;
    bind(events.READY, () => {
      if (disposed || failed || ready) return;
      ready = true; cancel(readyTimer);
      try {
        // Bind transport events only after ready, so stop cannot leave queued late bindings.
        bind(events.PLAY, markPlaying);
        bind(events.PAUSE, () => {
          if (disposed || failed) return;
          playing = false; epoch++; cancel(attemptTimer);
          emit(hasPlayed ? 'paused' : 'manual', hasPlayed ? 'SoundCloud 已暂停，请用平台里的按钮继续。' : 'SoundCloud 尚未开始播放；可点「播放歌单」或平台里的播放按钮。');
        });
        bind(events.FINISH, () => {
          if (disposed || failed) return;
          playing = false; epoch++; cancel(attemptTimer); emit('ended', 'SoundCloud 报告曲目已结束，后续播放与切歌由平台管理。');
        });
        bind(events.ERROR, unavailable);
        emit('ready', 'SoundCloud 已准备好。');
        if (autoplay && !attempted && !hasPlayed) requestPlay();
        // auto_play may have begun before SDK listeners bound: check real widget state once.
        const token = epoch;
        try { widget.isPaused(value => { if (!disposed && !failed && token === epoch && value === false) markPlaying(); }); }
        catch { /* Keep native platform controls usable if the optional query is unavailable. */ }
      } catch { unavailable(); }
    });
  }).catch(unavailable);
  return {
    play() { if (!ready || disposed || failed) return false; gestureUsed = true; stopListening(); return requestPlay({manual:true}); },
    dispose() {
      if (disposed) return; disposed = true; epoch++; clearTimers(); stopListening(); unbind();
      try { widget?.pause(); } catch {}
      widget = null;
    },
  };
}
