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

/** Injectable controller session makes ready races, autoplay rejection and stop testable. */
export function createSpotifySession({loadApi, element, url, autoplay = false, notify = () => {}, fallback = () => {}, schedule = setTimeout, cancel = clearTimeout}) {
  let disposed = false, controller = null, attempted = false, confirmed = false, ready = false, failed = false;
  let readyTimer = null, attemptTimer = null;
  const emit = (status, message) => { if (!disposed) notify({status, message}); };
  const clearTimers = () => { cancel(readyTimer); cancel(attemptTimer); readyTimer = attemptTimer = null; };
  const destroy = c => { try { c?.pause(); } catch {} try { c?.destroy(); } catch {} };
  function unavailable() {
    if (disposed || failed) return;
    failed = true; clearTimers(); destroy(controller); controller = null;
    fallback(); emit('manual', '自动播放接口暂时不可用；请使用平台内的播放按钮，或去 Spotify 打开。');
  }
  function tryPlay() {
    if (disposed || failed || attempted || confirmed || !ready || !autoplay) return;
    attempted = true;
    emit('trying', '正在尝试自动播放；如果没有声音，请点 Spotify 播放器里的播放按钮。');
    attemptTimer = schedule(() => {
      if (!disposed && !confirmed) emit('manual', '尚未确认播放。浏览器或平台可能需要你的点击，请使用 Spotify 播放按钮。');
    }, 6000);
    try {
      const result = controller.play();
      if (result?.catch) result.catch(() => {
        if (disposed || confirmed) return;
        cancel(attemptTimer); emit('manual', '自动播放没有开始，请点 Spotify 播放器里的播放按钮。');
      });
    } catch {
      cancel(attemptTimer); emit('manual', '自动播放没有开始，请点 Spotify 播放器里的播放按钮。');
    }
  }
  function markPlaying() {
    if (disposed || failed) return;
    confirmed = true; cancel(attemptTimer);
    emit('playing', 'Spotify 已报告开始播放。音量、进度及下一首请使用平台内的控件。');
  }
  emit('loading', '正在连接 Spotify 并准备站长歌单；可随时停止或收起。');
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
          emit('ready', 'Spotify 已准备好，请用平台里的播放按钮。'); tryPlay();
        });
        c.addListener('playback_started', markPlaying);
        c.addListener('playback_update', event => {
          if (disposed || failed) return;
          const data = event?.data;
          if (typeof data?.isPaused !== 'boolean' || typeof data?.isBuffering !== 'boolean') return;
          if (data.isPaused) { cancel(attemptTimer); emit('paused', 'Spotify 已暂停；继续播放请使用平台内的按钮。'); }
          else if (data.isBuffering) emit('buffering', 'Spotify 正在缓冲，是否可播放以平台提示为准。');
          else if (typeof data.playingURI === 'string' && /^spotify:(track|episode):[a-zA-Z0-9]{22}$/.test(data.playingURI)) markPlaying();
        });
      } catch { unavailable(); }
    });
  }).catch(unavailable);
  return {
    dispose() { if (disposed) return; disposed = true; clearTimers(); destroy(controller); controller = null; },
  };
}
