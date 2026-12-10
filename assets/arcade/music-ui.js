import { store } from './store.js';
import { createMusicController, validateMusicPlaylist, musicTime } from './music.js';
import { createMusicLibrary } from './music-library.js';
import { initMusicEmbedUI } from './music-embed-ui.js?soundcloud-default-v1';
import { EMBED_PROVIDERS } from './music-embeds.js';
import { createMusicPanelController } from './music-panel.js?persistent-v2';
const $=id=>document.getElementById(id),panel=$('music-panel'),select=$('music-track'),audio=$('music-audio');
let presets=[],entries=[],urls=[],loading=true,importing=false,target=null,library=null,view={game:store.get().settings.activeGame,view:'lobby'},renderKey='',seekEditing=false;
try{library=createMusicLibrary(window.indexedDB);}catch{library=createMusicLibrary();}
let embeds = null;
const shelf=createMusicPanelController({panel,toggle:$('music-toggle'),close:$('music-close'),focus:()=>{(embeds?.get().mode==='embed'?$('music-embed-track'):select).focus({preventScroll:true});},onLayout:()=>document.dispatchEvent(new CustomEvent('arcade:music-layout'))});
const controller=createMusicController(audio,store.get().settings.music,render,options=>store.update(save=>{save.settings.music=options;},'music-options'));
function rebuild(){
  controller.pause('曲库已接好，点播放开始。');const old=urls;urls=[];
  const local=entries.map(e=>{const src=URL.createObjectURL(e.file);urls.push(src);return {...e,src};});
  controller.setTracks([...presets.map(p=>local.find(e=>e.id===p.id)??p),...local.filter(e=>!presets.some(p=>p.id===e.id))]);
  for(const url of old)URL.revokeObjectURL(url);
}
function externalStrip(state) {
  const provider=EMBED_PROVIDERS[state.track?.provider]??'外部平台';
  return state.blocked?'为游戏停止':state.playbackStatus==='playing'?`${provider} · 播放中`:state.playbackStatus==='trying'?`${provider} · 尝试播放`:state.mounted?'外部播放器已载入':'外部音乐 · 未载入';
}
function render(state){
  const key=JSON.stringify(state.tracks.map(t=>[t.id,t.title,t.artist,Boolean(t.src)]));
  if(key!==renderKey){renderKey=key;select.replaceChildren(...state.tracks.map(t=>{const option=document.createElement('option');option.value=t.id;option.textContent=`${t.title}${t.src?'':' · 待添加音频'}`;return option;}));}
  if(state.tracks.some(t=>t.id===state.options.trackId))select.value=state.options.trackId;
  const playing=['playing','loading'].includes(state.status);$('music-play').textContent=state.status==='loading'?'准备中…':playing?'暂停 Ⅱ':'播放 ▷';$('music-play').setAttribute('aria-label',playing?'暂停背景音乐':'播放背景音乐');
  $('music-play').disabled=loading||importing||state.blocked||!state.track?.src;$('music-prev').disabled=$('music-next').disabled=loading||importing||!state.tracks.some(t=>t.src);select.disabled=loading||importing;
  $('music-strip-state').textContent=playing?state.track?.title??'播放中':state.status==='blocked'?'为游戏暂停':'未播放';$('music-strip-icon').dataset.playing=String(state.status==='playing');
  $('music-now').textContent=state.track?`${state.track.title} · ${state.track.artist}`:loading?'正在打开曲目清单…':'还没有曲目';$('music-status').textContent=state.message;
  $('music-volume-value').textContent=`${state.options.volume}%`;if(document.activeElement!==$('music-volume'))$('music-volume').value=state.options.volume;$('music-loop').value=state.options.loop;
  $('music-current').textContent=musicTime(state.currentTime);$('music-duration').textContent=musicTime(state.duration);$('music-seek').disabled=state.duration<=0;$('music-seek').max=state.duration||1;if(!seekEditing)$('music-seek').value=state.currentTime;
  if(embeds?.get().mode==='embed'){const external=embeds.get();$('music-strip-state').textContent=externalStrip(external);$('music-strip-icon').dataset.playing=String(external.playbackStatus==='playing');}
  $('music-attach').disabled=loading||importing||!presets.some(t=>t.id===state.options.trackId);$('music-import').disabled=loading||importing;
}
embeds=initMusicEmbedUI({getOptions:()=>controller.get().options,setOptions:options=>controller.setOptions(options),pauseLocal:note=>controller.pause(note),expandPanel:()=>shelf.setExpanded(true),onChange:state=>{shelf.sync(state);if(state.mode==='embed'){$('music-strip-state').textContent=externalStrip(state);$('music-strip-icon').dataset.playing=String(state.playbackStatus==='playing');}else render(controller.get());}});
function blockMusic(key,note){controller.block(key,note);embeds.block(key,note);}
function unblockMusic(key){controller.unblock(key);embeds.unblock(key);}
function syncBlocks(){if(view.view==='game'&&view.game==='rhythm')blockMusic('rhythm','音游需要自己的节拍，音乐已停止。离开音游后手动播放或载入。');else unblockMusic('rhythm');if(view.view==='game'&&view.game==='brawl'&&store.get().settings.brawlFeedback.sound)blockMusic('effects','大乱斗音效已开启，背景音乐先安静一下。关闭音效或离开后可手动继续。');else unblockMusic('effects');}
$('music-play').addEventListener('click',()=>{if(['playing','loading'].includes(controller.get().status))controller.pause();else void controller.play();});
$('music-prev').addEventListener('click',()=>controller.next(-1));$('music-next').addEventListener('click',()=>controller.next(1));select.addEventListener('change',()=>controller.select(select.value));
$('music-volume').addEventListener('input',()=>controller.setOptions({...controller.get().options,volume:Number($('music-volume').value)}));$('music-loop').addEventListener('change',()=>controller.setOptions({...controller.get().options,loop:$('music-loop').value}));
$('music-seek').addEventListener('input',()=>{seekEditing=true;$('music-current').textContent=musicTime(Number($('music-seek').value));});$('music-seek').addEventListener('change',()=>{seekEditing=false;controller.seek(Number($('music-seek').value));});$('music-seek').addEventListener('blur',()=>{if(seekEditing){seekEditing=false;render(controller.get());}});
function pick(id=null){target=id;$('music-files').multiple=!id;$('music-files').value='';$('music-files').click();}
$('music-attach').addEventListener('click',()=>pick(controller.get().options.trackId));$('music-import').addEventListener('click',()=>pick());
$('music-files').addEventListener('change',async event=>{
  const files=Array.from(event.target.files??[]);if(!files.length||importing)return;importing=true;controller.pause('正在把本地音乐放好…');
  try{const result=await library.add(files,presets,target);entries=result.entries;rebuild();controller.select(result.added[0],{autoplay:false});$('music-storage').textContent=result.persistent?'音频已保存在当前浏览器，刷新后仍在。JSON 游戏备份只带播放设置，不含音频。':'浏览器暂时无法保存音频：本次页面仍可播放，刷新后需要重新选择文件。';}
  catch(error){$('music-storage').textContent=error.message||'没有添加成功，原来的音乐仍保留。';}
  finally{importing=false;target=null;event.target.value='';render(controller.get());syncBlocks();}
});
document.addEventListener('arcade:game-change',event=>{view=event.detail;syncBlocks();});
window.addEventListener('pagehide',()=>blockMusic('page','离开页面时音乐已暂停。'));window.addEventListener('pageshow',()=>unblockMusic('page'));
store.subscribe((save,event)=>{if(event.reason==='restore'){controller.restore(save.settings.music);embeds.restore(save.settings.music);syncBlocks();}else if(event.reason==='brawl-feedback')syncBlocks();});
async function init(){
  try{const response=await fetch('/assets/arcade/music/playlist.json?music-v1');if(!response.ok)throw Error('曲目清单没有加载成功。');presets=validateMusicPlaylist(await response.json());}
  catch{$('music-storage').textContent='预置曲目清单暂时不可用，仍可以导入本地音乐。';}
  const result=await library.list();entries=result.entries;loading=false;rebuild();if(!result.persistent)$('music-storage').textContent='浏览器暂时无法保存音频，可以在本次页面选择文件试听。';syncBlocks();embeds.setLocalAvailability(entries.length > 0 || presets.some(t=>t.src));render(controller.get());
}
render(controller.get());void init();
