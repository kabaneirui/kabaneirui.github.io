/** Truthful, view-only playback feedback. Loading and a mounted iframe are not playback. */
import { EMBED_PROVIDERS } from './music-embeds.js';
export const MUSIC_STATE_EVENT = 'arcade:music-state';
const externalLabels = Object.freeze({
  loading:'加载中', ready:'已就绪 · 点播放', trying:'尝试播放', buffering:'缓冲中',
  playing:'播放中', paused:'已暂停', ended:'本曲结束', manual:'点一下播放', error:'播放失败',
});
export function musicFeedback(local = {}, external = null) {
  if (external?.mode === 'embed') {
    const status = external.blocked ? 'blocked' : external.mounted !== true ? 'idle'
      : Object.hasOwn(externalLabels, external.playbackStatus) ? external.playbackStatus : 'loaded';
    const key = external.track?.provider;
    const provider = Object.hasOwn(EMBED_PROVIDERS, key) ? EMBED_PROVIDERS[key] : '外部平台';
    const label = status === 'blocked' ? '为游戏停止' : status === 'idle' ? `${provider} · 未载入`
      : status === 'loaded' ? `${provider} · 已载入（状态由平台管理）` : `${provider} · ${externalLabels[status]}`;
    return {source:'embed', status, playing:status === 'playing', label};
  }
  const labels = {loading:'加载中', paused:'已暂停', blocked:'为游戏暂停', error:'播放失败', idle:'未播放'};
  const status = local.blocked ? 'blocked' : local.status === 'playing' && local.track?.src ? 'playing'
    : Object.hasOwn(labels, local.status) ? local.status : 'idle';
  return {source:'local', status, playing:status === 'playing',
    label:status === 'playing' ? `本地 · ${local.track.title}` : `本地 · ${labels[status]}`};
}
/** Deduplicate transport snapshots; timeupdate/layout must not repeatedly announce or restart a pet. */
export function createMusicFeedbackPublisher({render, dispatch}) {
  let previous = null;
  return {
    update(local, external) {
      const next = musicFeedback(local, external);
      if (previous && Object.keys(next).every(key => next[key] === previous[key])) return false;
      previous = {...next}; render({...next}); dispatch({...next}); return true;
    },
    get:() => previous ? {...previous} : null,
  };
}
