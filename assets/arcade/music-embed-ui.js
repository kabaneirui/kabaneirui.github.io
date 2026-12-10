import { EMBED_LIMIT, EMBED_PROVIDERS, supportsMusicEmbedAutoplay, parseMusicEmbed, validateEmbedTracks, validateEmbedSiteConfig, mergeEmbedTracks, createEmbedController } from './music-embeds.js';
import { resolveMusicEmbedStartup } from './music.js';
import { loadSpotifyIframeApi, createSpotifySession } from './spotify-player.js?persistent-v2';
import { loadSoundCloudWidgetApi, createSoundCloudSession } from './soundcloud-player.js?soundcloud-v1';

export function initMusicEmbedUI({ getOptions, setOptions, pauseLocal, onChange, expandPanel, spotifyApiLoader = loadSpotifyIframeApi, soundcloudApiLoader = loadSoundCloudWidgetApi }) {
  const $ = id => document.getElementById(id);
  const select = $('music-embed-track'), host = $('music-embed-host');
  let preferences = getOptions().external ?? {mode:'local', selectedId:null, tracks:[]};
  let publicTracks = [], configured = false, renderedList = '';
  let site = {tracks:[], defaultTrackId:null, autoplay:false}, localReady = false, hasLocalMusic = false;
  let startupDecided = false, startupCancelled = false, platformState = null, platformSession = null;
  function makeFrame(track) {
    const frame = document.createElement('iframe');
    styleFrame(frame, track);
    frame.src = track.src;
    return frame;
  }
  function styleFrame(frame, track) {
    frame.title = `${EMBED_PROVIDERS[track.provider]} 播放器：${track.title}`;
    frame.className = `music-provider-frame music-provider-${track.provider} music-provider-${track.kind}`;
    frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.loading = 'eager';
  }
  function mount(track) {
    platformState = null;
    if (track.provider === 'spotify' && track.autoplay) {
      const element = document.createElement('div'); host.replaceChildren(element);
      const session = platformSession = createSpotifySession({
        loadApi:spotifyApiLoader, element, url:track.url, autoplay:true,
        notify(state) {
          platformState = state;
          const frame = host.querySelector('iframe'); if (frame) styleFrame(frame, track);
          render();
        },
        fallback() { host.replaceChildren(makeFrame(track)); },
      });
      return () => { session.dispose(); platformSession = null; platformState = null; host.replaceChildren(); };
    }
    const frame = makeFrame(track); host.replaceChildren(frame);
    if (track.provider === 'soundcloud' && track.autoplay) {
      const session = platformSession = createSoundCloudSession({
        loadApi:soundcloudApiLoader, frame, autoplay:true,
        notify(state) { platformState = state; render(); },
      });
      return () => { session.dispose(); platformSession = null; platformState = null; frame.remove(); host.replaceChildren(); };
    }
    return () => { frame.remove(); host.replaceChildren(); };
  }
  const player = createEmbedController(mount, render);
  function render(state = player.get()) {
    const external = preferences.mode === 'embed';
    $('music-local-panel').hidden = external;
    $('music-embed-panel').hidden = !external;
    $('music-source-local').setAttribute('aria-pressed', String(!external));
    $('music-source-embed').setAttribute('aria-pressed', String(external));
    const key = JSON.stringify(state.tracks.map(t=>[t.id,t.title,t.provider,t.personal]));
    if (key !== renderedList) {
      renderedList = key;
      select.replaceChildren(...state.tracks.map(t=>{
        const option = document.createElement('option'); option.value=t.id;
        option.textContent = `${EMBED_PROVIDERS[t.provider]} · ${t.title}${t.personal ? ' · 我的收藏' : ''}`;
        return option;
      }));
    }
    select.value = state.selectedId ?? '';
    select.disabled = state.tracks.length === 0;
    $('music-embed-load').disabled = !state.track || state.blocked || state.mounted;
    $('music-embed-stop').disabled = !state.mounted;
    $('music-embed-remove').disabled = !state.track?.personal;
    $('music-embed-message').textContent = state.tracks.length ? (state.mounted && platformState ? platformState.message : state.message) : '还没有外部条目。粘贴公开分享链接，或由站长配置全站歌单。';
    $('music-embed-placeholder').hidden = state.mounted;
    $('music-embed-placeholder').textContent = state.blocked ? state.message : state.track ? `尚未连接 ${EMBED_PROVIDERS[state.track.provider]}。载入后请使用平台内的播放按钮。` : '这里会显示真正的平台播放器，不下载或转存音频。';
    const link = $('music-embed-original');
    link.hidden = !state.track;
    if (state.track) { link.href=state.track.url; link.textContent=`去 ${EMBED_PROVIDERS[state.track.provider]} 打开 ↗`; }
    else link.removeAttribute('href');
    $('music-source-note').textContent = external ? '外部播放器的音量、进度和播放状态由原平台管理；本地音量、循环与切歌不会控制它。' : '本地音频 · 音量、进度与循环都在这里控制。';
    $('music-mini-stop').hidden = !external || !state.mounted;
    const retry = $('music-mini-play');
    retry.hidden = !external || !state.mounted || !platformSession || preferences.autoplay !== true || platformState?.canPlay !== true || ['playing','buffering'].includes(platformState?.status);
    retry.disabled = state.blocked || platformState?.status === 'loading';
    $('music-embed-count').textContent = `${preferences.tracks.length} / ${EMBED_LIMIT} 我的收藏${configured ? ` · ${publicTracks.length} 个全站条目` : ''}`;
    const auto = $('music-embed-autoplay');
    auto.disabled = !supportsMusicEmbedAutoplay(state.track?.provider);
    auto.checked = !auto.disabled && preferences.autoplay === true;
    const shortcut = $('music-open-default');
    shortcut.hidden = !configured || !site.defaultTrackId;
    shortcut.disabled = state.blocked;
    $('music-player-badge').textContent = external && auto.checked ? 'AUTOPLAY / BEST EFFORT' : 'NO AUTOPLAY';
    onChange?.({ ...state, mode:preferences.mode, playbackStatus:state.mounted ? platformState?.status ?? null : null });
    document.dispatchEvent(new CustomEvent('arcade:music-layout'));
  }
  function persist(next) {
    preferences = next;
    setOptions({...getOptions(), external:next});
  }
  function sync() { player.setTracks(mergeEmbedTracks(publicTracks, preferences.tracks), preferences.selectedId); render(); }
  function source(mode) {
    startupCancelled = true;
    if (mode === preferences.mode) { persist({...preferences, mode}); render(); return; }
    pauseLocal('已切换播放来源，点播放才会响起。');
    player.unload('已切换播放来源，不会自动播放。');
    persist({...preferences, mode}); render();
  }
  $('music-mini-play').addEventListener('click', () => { if (!player.get().blocked) platformSession?.play(); });
  $('music-source-local').addEventListener('click', () => source('local'));
  $('music-source-embed').addEventListener('click', () => source('embed'));
  select.addEventListener('change', () => { startupCancelled = true; player.select(select.value); persist({...preferences, selectedId:select.value}); render(); });
  $('music-embed-load').addEventListener('click', () => { startupCancelled = true; pauseLocal('使用外部播放器时，本地音乐先安静一下。'); player.load({autoplay:preferences.autoplay === true}); });
  for (const id of ['music-embed-stop','music-mini-stop']) $(id).addEventListener('click',()=>{ startupCancelled = true; player.unload(); });
  $('music-embed-add-form').addEventListener('submit', event => {
    event.preventDefault(); startupCancelled = true;
    try {
      const parsed = parseMusicEmbed($('music-embed-url').value);
      if (mergeEmbedTracks(publicTracks,preferences.tracks).some(t=>t.url === parsed.url)) throw Error('这个链接已经在列表里了，原来的收藏保持不变。');
      const title = $('music-embed-title').value.trim() || `${EMBED_PROVIDERS[parsed.provider]} 收藏 ${preferences.tracks.length+1}`;
      const id = `embed:${crypto.randomUUID()}`;
      const tracks = validateEmbedTracks([...preferences.tracks, {id,title,url:parsed.url}]);
      persist({...preferences,selectedId:id,tracks}); sync();
      $('music-embed-url').value=''; $('music-embed-title').value='';
      $('music-embed-feedback').textContent='已收藏链接，尚未连接平台。点击载入后再播放。';
    } catch (error) { $('music-embed-feedback').textContent=error.message || '链接未添加，原收藏没有改变。'; }
  });
  $('music-embed-remove').addEventListener('click', () => {
    startupCancelled = true; const track = player.get().track; if (!track?.personal) return;
    player.unload('已移除这一条收藏。');
    const tracks = preferences.tracks.filter(t=>t.id!==track.id);
    const nextId = mergeEmbedTracks(publicTracks,tracks)[0]?.id ?? null;
    persist({...preferences,selectedId:nextId,tracks}); sync();
    $('music-embed-feedback').textContent='已移除本地收藏链接，不会删除原平台内容。';
  });
  function openPanel() {
    if (expandPanel) { expandPanel(); return; }
    $('music-panel').hidden = false;
    $('music-toggle').setAttribute('aria-expanded', 'true');
    document.dispatchEvent(new CustomEvent('arcade:music-layout'));
  }
  $('music-embed-autoplay').addEventListener('change', () => {
    startupCancelled = true;
    persist({...preferences, selectedId:player.get().selectedId, autoplay:$('music-embed-autoplay').checked});
    // Disabling also cancels a pending ready callback, rather than letting it start later.
    if (!preferences.autoplay) player.unload('自动播放已关闭。重新载入后使用平台里的播放按钮。');
    render();
  });
  $('music-open-default').addEventListener('click', () => {
    if (!site.defaultTrackId || player.get().blocked) return;
    startupCancelled = true; pauseLocal('使用站长歌单时，本地音乐先暂停。'); player.unload();
    const autoplay = preferences.autoplay ?? site.autoplay;
    persist({...preferences,mode:'embed',selectedId:site.defaultTrackId,autoplay}); sync(); openPanel();
    player.load({autoplay});
  });
  function decideStartup() {
    if (!configured || !localReady || startupDecided) return;
    startupDecided = true;
    if (startupCancelled) return;
    const startup = resolveMusicEmbedStartup(getOptions(), site, hasLocalMusic);
    preferences = startup.preferences; sync();
    if (startup.automatic && !player.get().blocked && player.get().selectedId === preferences.selectedId && supportsMusicEmbedAutoplay(player.get().track?.provider)) {
      pauseLocal('正在使用已选的外部歌单。'); player.load({autoplay:true});
    }
  }
  async function init() {
    try {
      const response = await fetch('/assets/arcade/music/embeds.json?soundcloud-default-v1');
      if (!response.ok) throw Error('网站歌单暂时不可用。');
      site = validateEmbedSiteConfig(await response.json()); publicTracks = site.tracks; configured=true;
    } catch { $('music-embed-feedback').textContent='全站外部歌单暂时无法读取，仍可添加自己的收藏。'; }
    sync(); decideStartup();
  }
  sync(); void init();
  return {
    get:() => ({...player.get(),mode:preferences.mode,playbackStatus:player.get().mounted ? platformState?.status ?? null : null}),
    setLocalAvailability(value) { localReady = true; hasLocalMusic = value; decideStartup(); },
    unload:note=>{startupCancelled = true; player.unload(note);}, block:(key,note)=>{startupCancelled = true; player.block(key,note);}, unblock:key=>player.unblock(key),
    restore(options) { startupCancelled = true; player.unload('已恢复链接收藏，点击载入才会连接平台。'); preferences=options.external??{mode:'local',selectedId:null,tracks:[]}; sync(); },
  };
}
