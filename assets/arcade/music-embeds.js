/** Official iframe URLs only; autoplay must be explicitly requested, never copied from a link. */
export const EMBED_LIMIT = 20;
export const EMBED_PROVIDERS = Object.freeze({ youtube:'YouTube', soundcloud:'SoundCloud', spotify:'Spotify', apple:'Apple Podcasts' });
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const check = (ok, message) => { if (!ok) throw Error(`外部音乐：${message}`); };
const safeId = v => typeof v === 'string' && /^[a-zA-Z0-9:_-]{1,100}$/.test(v) && !['constructor','__proto__','prototype'].includes(v);
const videoId = v => typeof v === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(v);
const listId = v => typeof v === 'string' && /^[a-zA-Z0-9_-]{10,100}$/.test(v);

export const supportsMusicEmbedAutoplay = provider => ['spotify','soundcloud'].includes(provider);

export function parseMusicEmbed(raw, {autoplay = false} = {}) {
  check(typeof raw === 'string' && raw.trim().length <= 1000 && !/[\u0000-\u0020\u007f\\<>"']/.test(raw.trim()), '请粘贴完整的 HTTPS 分享链接，不要粘贴 iframe 代码。');
  let url; try { url = new URL(raw.trim()); } catch { throw Error('外部音乐：链接格式不正确。'); }
  check(url.protocol === 'https:' && !url.username && !url.password && !url.port, '仅接受无账号凭据的 HTTPS 平台链接。');
  const host = url.hostname, path = url.pathname;
  if (['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be','www.youtube-nocookie.com'].includes(host)) {
    const short = host === 'youtu.be';
    const match = path.match(/^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]+)\/?$/);
    const id = short ? path.replace(/^\//,'').replace(/\/$/,'') : path === '/watch' ? url.searchParams.get('v') : match?.[1];
    if (videoId(id) && path !== '/embed/videoseries') return { provider:'youtube', url:`https://www.youtube.com/watch?v=${id}`, src:`https://www.youtube-nocookie.com/embed/${id}?autoplay=0&playsinline=1&rel=0`, kind:'video' };
    const list = url.searchParams.get('list');
    check(['/playlist','/embed/videoseries'].includes(path) && listId(list), 'YouTube 链接需要有效的视频或播放列表编号。');
    return { provider:'youtube', url:`https://www.youtube.com/playlist?list=${list}`, src:`https://www.youtube-nocookie.com/embed/videoseries?list=${list}&autoplay=0&playsinline=1&rel=0`, kind:'video' };
  }
  if (['soundcloud.com','www.soundcloud.com','m.soundcloud.com','w.soundcloud.com'].includes(host)) {
    if (host === 'w.soundcloud.com') {
      check(path === '/player/' || path === '/player', '请使用 SoundCloud 分享链接。');
      const inner = url.searchParams.get('url');
      check(typeof inner === 'string' && inner.startsWith('https://soundcloud.com/'), 'SoundCloud 播放器需要公开分享链接。');
      return parseMusicEmbed(inner, {autoplay});
    }
    check(!url.searchParams.has('secret_token'), '暂不保存私密链接，请使用公开曲目。');
    const segments = path.replace(/\/$/,'').split('/').slice(1);
    check((segments.length === 2 || (segments.length === 3 && segments[1] === 'sets')) && segments.every(s => /^[a-zA-Z0-9_-]{1,200}$/.test(s)) && !segments.some(s => /^s-/.test(s)), 'SoundCloud 需要公开曲目或 sets 歌单的完整链接，短链接请先在原平台展开。');
    const canonical = `https://soundcloud.com/${segments.join('/')}`;
    return { provider:'soundcloud', url:canonical, src:`https://w.soundcloud.com/player/?url=${encodeURIComponent(canonical)}&auto_play=${autoplay === true ? 'true' : 'false'}&hide_related=true&show_comments=false&show_user=true&show_reposts=false&visual=false`, kind:segments[1] === 'sets' ? 'list' : 'audio' };
  }
  if (host === 'open.spotify.com') {
    const match = path.match(/^\/(?:intl-[a-z]{2}\/)?(?:embed\/)?(track|album|playlist|episode|show)\/([a-zA-Z0-9]{22})\/?$/);
    check(match, 'Spotify 需要歌曲、专辑、歌单、播客节目或单集的完整链接。');
    const [, type, id] = match;
    return { provider:'spotify', url:`https://open.spotify.com/${type}/${id}`, src:`https://open.spotify.com/embed/${type}/${id}?theme=0`, kind:type === 'track' || type === 'episode' ? 'audio' : 'list' };
  }
  if (['podcasts.apple.com','embed.podcasts.apple.com'].includes(host)) {
    check(/^\/[a-z]{2}\/podcast\/(?:[^/]+\/)?id\d{5,20}\/?$/.test(path), 'Apple Podcasts 需要节目或单集分享链接。');
    const episode = url.searchParams.get('i');
    check(episode === null || /^\d{5,20}$/.test(episode), 'Apple Podcasts 单集编号不正确。');
    const suffix = episode ? `?i=${episode}` : '';
    return { provider:'apple', url:`https://podcasts.apple.com${path}${suffix}`, src:`https://embed.podcasts.apple.com${path}${suffix}`, kind:episode ? 'audio' : 'list' };
  }
  throw Error('外部音乐：目前支持 YouTube、SoundCloud、Spotify 和 Apple Podcasts 的完整 HTTPS 分享链接。');
}

export function validateEmbedTracks(raw) {
  check(Array.isArray(raw) && raw.length <= EMBED_LIMIT, `最多保存 ${EMBED_LIMIT} 个外部条目。`);
  const ids = new Set(), urls = new Set();
  return raw.map(t => {
    check(object(t) && safeId(t.id) && !ids.has(t.id), '条目编号重复或不正确。'); ids.add(t.id);
    check(typeof t.title === 'string' && t.title.trim() === t.title && t.title.length > 0 && t.title.length <= 100 && !/[\u0000-\u001f\u007f]/.test(t.title), '标题需要 1～100 个字符。');
    const parsed = parseMusicEmbed(t.url);
    check(!urls.has(parsed.url), '这个链接已经在列表里了。'); urls.add(parsed.url);
    return { id:t.id, title:t.title, url:parsed.url, provider:parsed.provider };
  });
}
export function validateExternalMusic(raw) {
  check(object(raw) && ['local','embed'].includes(raw.mode) && (raw.selectedId === null || safeId(raw.selectedId)), '播放来源或选曲不正确。');
  check(raw.autoplay === undefined || typeof raw.autoplay === 'boolean', '自动播放偏好需要是开关。');
  return { mode:raw.mode, selectedId:raw.selectedId, tracks:validateEmbedTracks(raw.tracks), ...(raw.autoplay === undefined ? {} : {autoplay:raw.autoplay}) };
}
export function validateEmbedPlaylist(raw) {
  check(object(raw) && raw.version === 1, '网站外部曲目清单版本不正确。');
  return validateEmbedTracks(raw.tracks);
}
/** Site defaults never become personal bookmarks or overwrite saved local preferences. */
export function validateEmbedSiteConfig(raw) {
  const tracks = validateEmbedPlaylist(raw);
  const defaultTrackId = raw.defaultTrackId ?? null;
  check(defaultTrackId === null || (safeId(defaultTrackId) && tracks.some(t => t.id === defaultTrackId)), '默认条目需要在全站歌单中。');
  check(raw.autoplay === undefined || typeof raw.autoplay === 'boolean', '全站自动播放设置不正确。');
  const autoplay = raw.autoplay ?? false;
  check(!autoplay || supportsMusicEmbedAutoplay(tracks.find(t => t.id === defaultTrackId)?.provider), '自动播放尝试目前支持 Spotify 与 SoundCloud 默认条目。');
  return {tracks, defaultTrackId, autoplay};
}
export function mergeEmbedTracks(publicTracks, personalTracks) {
  const ids = new Set(), urls = new Set();
  return [...publicTracks.map(t => ({...t, personal:false})), ...personalTracks.map(t => ({...t, personal:true}))]
    .filter(t => { if (ids.has(t.id) || urls.has(t.url)) return false; ids.add(t.id); urls.add(t.url); return true; });
}

/** Mounted is NOT playing. Cross-origin playback/progress stays in the real platform UI. */
export function createEmbedController(mount, onChange = () => {}) {
  let tracks = [], selectedId = null, release = null, mounted = false, message = '点击「载入平台播放器」才会连接第三方。', disposed = false;
  const blocks = new Map();
  const selected = () => tracks.find(t => t.id === selectedId) ?? null;
  const snapshot = () => ({ tracks:tracks.map(t=>({...t})), selectedId, track:selected(), mounted, blocked:blocks.size>0, message });
  const publish = () => { if (!disposed) onChange(snapshot()); };
  function unload(note = '播放器已卸载并停止；重新载入可能从头开始。') {
    const oldRelease = release; release = null; mounted = false;
    oldRelease?.(); message = blocks.size ? [...blocks.values()].at(-1) : note; publish();
  }
  function select(id) {
    if (!tracks.some(t => t.id === id)) return false;
    if (id !== selectedId) unload('条目选好了，点击载入后在平台里播放。');
    selectedId = id; publish(); return true;
  }
  function setTracks(next, id = selectedId) {
    const before = selected(); tracks = next.map(t=>({...t}));
    selectedId = tracks.some(t=>t.id === id) ? id : tracks[0]?.id ?? null;
    const after = selected();
    if (mounted && (!after || before?.url !== after.url || before?.id !== after.id)) unload();
    publish();
  }
  function load({autoplay = false} = {}) {
    if (disposed || blocks.size || !selected()) { publish(); return false; }
    if (mounted) return true;
    const descriptor = parseMusicEmbed(selected().url, {autoplay:autoplay === true});
    try { release = mount({...selected(), ...descriptor, autoplay:autoplay === true}); mounted = true; message = '已放入平台播放器，请使用里面的播放按钮；是否可播放以平台提示为准。'; }
    catch { release = null; mounted = false; message = '播放器没有载入成功。可以重试，或去原平台打开。'; }
    publish(); return mounted;
  }
  function block(key, note) { blocks.set(key,note); unload(note); }
  function unblock(key) { if (!blocks.delete(key)) return; message = blocks.size ? [...blocks.values()].at(-1) : '可以重新载入了，不会自动恢复外部播放。'; publish(); }
  return { get:snapshot, load, unload, select, setTracks, block, unblock, dispose() { if (disposed) return; unload(); disposed=true; } };
}
