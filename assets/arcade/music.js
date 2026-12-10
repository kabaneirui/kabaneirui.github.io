/** Local audio controls; optional external bookmarks keep explicit platform autoplay opt-in. */
import { validateExternalMusic } from './music-embeds.js';
export const MUSIC_DEFAULTS = Object.freeze({ volume:25, loop:'all', trackId:'once-upon-a-time' });
export const MUSIC_LIMITS = Object.freeze({ tracks:20, fileBytes:20*1024*1024, totalBytes:100*1024*1024 });
const ownObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const check=(ok,message)=>{if(!ok)throw Error(`背景音乐：${message}`);};
const safeId=v=>typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,100}$/.test(v)&&!['constructor','__proto__','prototype'].includes(v);
export function validateMusicOptions(raw){
  if(raw===undefined)return {...MUSIC_DEFAULTS};
  check(ownObject(raw)&&Number.isSafeInteger(raw.volume)&&raw.volume>=0&&raw.volume<=100&&['all','one','off'].includes(raw.loop)&&safeId(raw.trackId),'播放设置不正确。');
  return {volume:raw.volume,loop:raw.loop,trackId:raw.trackId,...(raw.external===undefined?{}:{external:validateExternalMusic(raw.external)})};
}
/** Resolve a display/attempt only. Never write this result to the save on startup. */
export function resolveMusicEmbedStartup(options, site, hasLocalMusic = false) {
  const clean = validateMusicOptions(options);
  if (clean.external) return {preferences:clean.external, automatic:clean.external.mode === 'embed' && clean.external.autoplay === true};
  const pristine = Object.keys(MUSIC_DEFAULTS).every(key => clean[key] === MUSIC_DEFAULTS[key]);
  const useDefault = !hasLocalMusic && pristine && site.defaultTrackId !== null;
  return {
    preferences:{mode:useDefault ? 'embed' : 'local', selectedId:site.defaultTrackId, tracks:[], ...(useDefault ? {autoplay:site.autoplay} : {})},
    automatic:useDefault && site.autoplay,
  };
}
export function validateMusicPlaylist(raw){
  check(ownObject(raw)&&raw.version===1&&Array.isArray(raw.tracks)&&raw.tracks.length<=MUSIC_LIMITS.tracks,'曲目清单不正确。');
  const ids=new Set();return raw.tracks.map(track=>{
    check(ownObject(track)&&safeId(track.id)&&!ids.has(track.id),'曲目编号重复或不正确。');ids.add(track.id);
    for(const key of ['title','artist'])check(typeof track[key]==='string'&&track[key].trim()===track[key]&&track[key].length>0&&track[key].length<=100&&!/[\u0000-\u001f\u007f]/.test(track[key]),'曲目信息不正确。');
    check(track.src===null||(typeof track.src==='string'&&/^\/assets\/arcade\/music\/[a-zA-Z0-9_-]+\.(mp3|ogg|wav|m4a|aac)$/i.test(track.src)),'音频只能引用本站音乐目录内的文件。');
    return {id:track.id,title:track.title,artist:track.artist,src:track.src};
  });
}
export function musicTitle(name){return String(name).replace(/[\u0000-\u001f\u007f]/g,'').replace(/\.[^.]+$/,'').trim().slice(0,80)||'本地音乐';}
export function matchMusicTrack(name,tracks){const clean=s=>s.toLowerCase().replace(/\.[^.]+$/,'').replace(/^\d+[\s._-]*/,'').replace(/[^a-z0-9]/g,'');return tracks.find(t=>clean(t.id)===clean(name)||clean(t.title)===clean(name))?.id??null;}
export function validateMusicFiles(files,existing=[]){
  check(files.length>0&&files.length<=MUSIC_LIMITS.tracks,'请一次选择 1～20 首音乐。');
  for(const file of files){
    check(file instanceof Blob&&typeof file.name==='string'&&/\.(mp3|ogg|wav|m4a|aac)$/i.test(file.name),'仅支持 MP3、OGG、WAV、M4A 或 AAC 音频。');
    check(file.size>0&&file.size<=MUSIC_LIMITS.fileBytes,'单首音频需要大于 0 且不超过 20 MB。');
    check(!file.type||/^(audio\/|application\/ogg$)/i.test(file.type),'文件类型不是音频。');
  }
  check(existing.length+files.length<=MUSIC_LIMITS.tracks,'本地音乐最多保存 20 首。重新给已有曲目添加文件不会占新位置。');
  check(existing.reduce((n,e)=>n+e.file.size,0)+files.reduce((n,f)=>n+f.size,0)<=MUSIC_LIMITS.totalBytes,'本地音乐总大小不能超过 100 MB。');
  return files;
}
export function musicTime(seconds){if(!Number.isFinite(seconds)||seconds<0)return '0:00';const s=Math.floor(seconds);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;}

/** Injectable media element makes async cancellation and playlist transitions testable. */
export function createMusicController(audio,initialOptions=MUSIC_DEFAULTS,onChange=()=>{},onPreference=()=>{}){
  let options=validateMusicOptions(initialOptions),tracks=[],status='idle',message='点播放才会响起。先给喜欢的曲目添加音频。',epoch=0,wanted=false,loadedId=null,disposed=false;
  const blocks=new Map(),listeners=[];
  const selected=()=>tracks.find(t=>t.id===options.trackId)??null;
  const snapshot=()=>({options:{...options},tracks:tracks.map(t=>({...t})),status,message,blocked:blocks.size>0,track:selected(),currentTime:Number.isFinite(audio.currentTime)?Math.max(0,audio.currentTime):0,duration:Number.isFinite(audio.duration)?Math.max(0,audio.duration):0});
  const publish=()=>{if(!disposed)onChange(snapshot());};
  function pause(note='音乐已暂停，点播放继续。'){wanted=false;epoch++;audio.pause();status=blocks.size?'blocked':'paused';message=blocks.size?[...blocks.values()].at(-1):note;publish();}
  async function play(){
    if(disposed)return false;
    if(blocks.size){status='blocked';message=[...blocks.values()].at(-1);publish();return false;}
    const track=selected();if(!track?.src){status='idle';message='这首还没有音频。点「给这首添加音频」，或导入本地音乐。';publish();return false;}
    const token=++epoch;wanted=true;status='loading';message='正在准备这段旋律…';
    if(loadedId!==track.id||audio.getAttribute('src')!==track.src){audio.pause();audio.src=track.src;audio.load();loadedId=track.id;}
    audio.volume=options.volume/100;publish();
    try{await audio.play();if(disposed||token!==epoch){if(!wanted||blocks.size)audio.pause();return false;}if(blocks.size||!wanted){audio.pause();return false;}status='playing';message=`正在播放：${track.title}`;publish();return true;}
    catch{if(token!==epoch||disposed)return false;wanted=false;audio.pause();status='error';message='暂时无法播放。请再点一次播放，或换一份浏览器支持的音频文件。';publish();return false;}
  }
  function setOptions(raw,{persist=true}={}){options=validateMusicOptions(raw);audio.volume=options.volume/100;if(persist)onPreference({...options});publish();}
  function select(id,{autoplay=status==='playing'||status==='loading',persist=true}={}){
    if(!tracks.some(t=>t.id===id))return false;
    pause('曲目选好了，点播放开始。');options={...options,trackId:id};loadedId=null;audio.removeAttribute('src');audio.load();
    if(persist)onPreference({...options});publish();if(autoplay)void play();return true;
  }
  function next(direction=1,{autoplay=status==='playing'||status==='loading'}={}){
    const available=tracks.filter(t=>t.src);if(!available.length){message='先添加一首可播放的音乐。';publish();return false;}
    const at=available.findIndex(t=>t.id===options.trackId),i=at<0?0:(at+(direction<0?-1:1)+available.length)%available.length;return select(available[i].id,{autoplay});
  }
  function setTracks(nextTracks){
    const old=selected();tracks=nextTracks.map(t=>({...t}));const now=selected();
    if(old?.src&&(!now||old.src!==now.src)){pause('曲库已更新，点播放开始。');loadedId=null;audio.removeAttribute('src');audio.load();}
    publish();
  }
  function block(reason,note){blocks.set(reason,note);pause(note);}
  function unblock(reason){if(!blocks.delete(reason))return;if(!blocks.size){status='paused';message='可以继续听了，点播放再开始。';}else message=[...blocks.values()].at(-1);publish();}
  function seek(seconds){if(!selected()?.src||!Number.isFinite(audio.duration)||audio.duration<=0||!Number.isFinite(seconds))return;audio.currentTime=Math.min(audio.duration,Math.max(0,seconds));publish();}
  function restore(raw){pause('播放设置已恢复，不会自动播放。');options=validateMusicOptions(raw);audio.volume=options.volume/100;loadedId=null;audio.removeAttribute('src');audio.load();publish();}
  const listen=(event,fn)=>{audio.addEventListener(event,fn);listeners.push([event,fn]);};
  listen('ended',()=>{if(!wanted||blocks.size||disposed)return;if(options.loop==='one'){audio.currentTime=0;void play();return;}const available=tracks.filter(t=>t.src),last=available.at(-1)?.id===options.trackId;if(options.loop==='off'&&last){pause('这一轮播放完了，点播放可再听。');return;}next(1,{autoplay:true});});
  listen('error',()=>{if(!wanted||disposed)return;pause('音频没有加载成功。检查文件格式，或重新添加这首音乐。');status='error';publish();});
  listen('play',()=>{if(!wanted||blocks.size||disposed){audio.pause();return;}status='playing';publish();});
  listen('pause',()=>{if(wanted&&status==='playing'&&!audio.ended&&!blocks.size&&!disposed){wanted=false;epoch++;status='paused';message='音乐已暂停，点播放继续。';publish();}});
  for(const event of ['timeupdate','loadedmetadata','durationchange'])listen(event,publish);
  audio.preload='none';audio.volume=options.volume/100;
  return {get:snapshot,play,pause,select,next,setOptions,setTracks,block,unblock,seek,restore,dispose(){if(disposed)return;pause();disposed=true;for(const [event,fn]of listeners)audio.removeEventListener(event,fn);audio.removeAttribute('src');audio.load();}};
}
