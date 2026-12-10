/** Optional official iFrame API. No OAuth, Web Playback SDK, proxy or audio download. */
const API_URL = 'https://open.spotify.com/embed/iframe-api/v1';
let spotifyApi = null, apiPending = null;

export function loadSpotifyIframeApi() {
  if (spotifyApi) return Promise.resolve(spotifyApi);
  if (apiPending) return apiPending;
  apiPending = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const previous = window.onSpotifyIframeApiReady;
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer); script.onerror = null;
      if (window.onSpotifyIframeApiReady === ready) window.onSpotifyIframeApiReady = previous;
    };
    const fail = () => {
      if (settled) return; settled = true; cleanup(); script.remove();
      reject(Error('Spotify API 暂时不可用。'));
    };
    const ready = api => {
      if (settled) return;
      if (typeof api?.createController !== 'function') { fail(); return; }
      settled = true; spotifyApi = api; cleanup(); resolve(api);
    };
    const timer = setTimeout(fail, 12000);
    window.onSpotifyIframeApiReady = ready;
    script.src = API_URL; script.async = true; script.onerror = fail;
    document.body.append(script);
  }).catch(error => { apiPending = null; throw error; });
  return apiPending;
}

/** Autoplay is best effort; a real page gesture gets one retry, never a retry loop. */
export function createSpotifySession({loadApi, element, url, autoplay = false, notify = () => {}, fallback = () => {}, schedule = setTimeout, cancel = clearTimeout, activationTarget = globalThis.document}) {
  let disposed = false, controller = null, attempted = false, confirmed = false, ready = false, failed = false;
  let readyTimer = null, attemptTimer = null, gestureUsed = false, playEpoch = 0;
  const emit = (status, message) => { if (!disposed) notify({status, message, canPlay:ready && !confirmed && !failed}); };
  const clearTimers = () => { cancel(readyTimer); cancel(attemptTimer); readyTimer = attemptTimer = null; };
  const destroy = c => { try { c?.pause(); } catch {} try { c?.destroy(); } catch {} };
  const stopListening = () => {
    activationTarget?.removeEventListener?.('click', activate);
    activationTarget?.removeEventListener?.('keydown', activate);
  };
  function unavailable() {
    if (disposed || failed) return;
    failed = true; playEpoch++; clearTimers(); stopListening(); destroy(controller); controller = null;
    fallback(); emit('manual', '自动播放接口暂时不可用；请使用平台内的播放按钮，或去 Spotify 打开。');
  }
  function requestPlay() {
    if (disposed || failed || !ready || confirmed) return false;
    attempted = true; const epoch = ++playEpoch;
    cancel(attemptTimer);
    emit('trying', '正在尝试播放；若没有声音，可点「播放歌单」或 Spotify 播放器里的播放按钮。');
    const rejected = () => {
      if (disposed || failed || confirmed || epoch !== playEpoch) return;
      cancel(attemptTimer); emit('manual', '浏览器或 Spotify 尚未允许播放。可点「播放歌单」再试，或使用平台里的播放按钮。');
    };
    attemptTimer = schedule(() => {
      if (!disposed && !confirmed && epoch === playEpoch) emit('manual', '尚未确认播放。首次点击页面时会补充尝试；也可点「播放歌单」或 Spotify 播放按钮。');
    }, 6000);
    try {
      const result = controller.play();
      if (result?.catch) result.catch(rejected);
    } catch { rejected(); }
    return true;
  }
  function activate(event) {
    if (!autoplay || disposed || failed || confirmed || gestureUsed || !ready || !event?.isTrusted) return;
    if (event.type === 'keydown' && (event.repeat || event.ctrlKey || event.metaKey || event.altKey || !['Enter',' '].includes(event.key))) return;
    // Do not turn source changes, stop, restore, typing or the explicit retry into a play request.
    if (event.target?.closest?.('input, select, textarea, [contenteditable], #music-source-local, #music-source-embed, #music-mini-stop, #music-embed-stop, #music-mini-play, #music-embed-load, #music-open-default, #music-embed-remove, #pet-restore-confirm')) return;
    gestureUsed = true; stopListening(); requestPlay();
  }
  function markPlaying() {
    if (disposed || failed) return;
    confirmed = true; playEpoch++; cancel(attemptTimer); stopListening();
    emit('playing', 'Spotify 已报告开始播放。收起设置可继续听；音量、进度及下一首请使用平台内控件。');
  }
  emit('loading', '正在连接 Spotify 并准备站长歌单；收起设置不会停止播放。');
  if (autoplay) {
    activationTarget?.addEventListener?.('click', activate);
    activationTarget?.addEventListener?.('keydown', activate);
  }
  readyTimer = schedule(unavailable, 18000);
  Promise.resolve().then(loadApi).then(api => {
    if (disposed || failed) return;
    api.createController(element, {url, width:'100%', height:352}, c => {
      if (disposed || failed) { destroy(c); return; }
      controller = c;
      try {
        c.addListener('ready', () => {
          if (disposed || failed || ready) return;
          ready = true; cancel(readyTimer);
          emit('ready', 'Spotify 已准备好，请用平台里的播放按钮。');
          if (autoplay && !attempted) requestPlay();
        });
        c.addListener('playback_started', markPlaying);
        c.addListener('playback_update', event => {
          if (disposed || failed) return;
          const data = event?.data;
          if (typeof data?.isPaused !== 'boolean' || typeof data?.isBuffering !== 'boolean') return;
          if (data.isPaused) { playEpoch++; cancel(attemptTimer); emit('paused', 'Spotify 已暂停；继续播放请使用平台内的按钮。'); }
          else if (data.isBuffering) emit('buffering', 'Spotify 正在缓冲，是否可播放以平台提示为准。');
          else if (typeof data.playingURI === 'string' && /^spotify:(track|episode):[a-zA-Z0-9]{22}$/.test(data.playingURI)) markPlaying();
        });
      } catch { unavailable(); }
    });
  }).catch(unavailable);
  return {
    play() { if (!ready) return false; gestureUsed = true; stopListening(); return requestPlay(); },
    dispose() { if (disposed) return; disposed = true; playEpoch++; clearTimers(); stopListening(); destroy(controller); controller = null; },
  };
}
