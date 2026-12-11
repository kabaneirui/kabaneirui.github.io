import {ALBUM_KEY,ALBUM_MAX,ALBUM_BYTES,albumTitle,collectAlbum,renameAlbum,removeAlbum,mergeAlbum,readAlbum,writeAlbum,parseAlbum,serializeAlbum} from './doodle-album.js?album-v1';
import {drawDoodle} from './pixel-doodle.js?doodle-v1';
/** A separate local album. No game/farm state, uploads or automatic downloads. */
export function mountDoodleAlbum(root,{getStorage,hostWindow=window,urlAPI=URL,getCurrent,loadCurrent,onSticker=null,canAct=()=>true,onLayout=()=>{},now=()=>Date.now(),newId=()=>hostWindow.crypto?.randomUUID?.()??'art-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)}={}){
  if(!root)return null;
  const $=id=>root.querySelector('#'+id),doc=root.ownerDocument,cleanups=[];
  let value=null,expectedRaw=null,issue=null,unsaved=false,visible=false,disposed=false,pending=null,backupURL=null,rawURL=null,readToken=0;
  const listen=(target,name,fn)=>{target.addEventListener(name,fn);cleanups.push(()=>target.removeEventListener(name,fn));};
  const say=text=>{$('album-status').textContent=text;};
  const storage=()=>{try{return getStorage();}catch{return null;}};
  const protectedAlbum=()=>['damaged','conflict'].includes(issue);
  function releaseURL(id,url){$(id).hidden=true;$(id).removeAttribute('href');if(url)hostWindow.setTimeout(()=>urlAPI.revokeObjectURL(url),1000);}
  function invalidateBackup(){releaseURL('album-download',backupURL);backupURL=null;$('album-export-text').value='';$('album-copy-backup').hidden=true;}
  function cancel(){pending=null;$('album-confirm').hidden=true;$('album-confirm-name').hidden=true;onLayout();}
  function render(){
    if(!value)return;
    $('album-count').textContent=`${value.entries.length} / ${ALBUM_MAX} 张 · ${issue==='damaged'?'原存档受保护':issue==='conflict'?'另一页已修改':unsaved||issue==='unavailable'?'仅本页，尚未保存':'当前浏览器'}`;
    $('album-notice').hidden=!issue;
    $('album-notice-text').textContent=issue==='damaged'?'原相册损坏或版本不支持，已保留原始内容；不会覆盖。请先下载原始存档，或在其他浏览器使用有效备份。':issue==='conflict'?'另一页修改了相册，本页修改暂不覆盖它。先导出本页备份，再选择载入本机相册；当前画布不会被替换。':issue==='unavailable'?'相册暂时无法保存，本页收藏仍可打开和导出。离开前请下载 JSON 备份；这不等于已经保存在浏览器。':'';
    $('album-original').hidden=issue!=='damaged';$('album-retry').hidden=issue!=='unavailable';$('album-reload').hidden=issue!=='conflict';
    $('album-collect').disabled=protectedAlbum()||value.entries.length>=ALBUM_MAX;
    $('album-import-preview').disabled=protectedAlbum();$('album-import-file').disabled=protectedAlbum();
    const cards=[];
    for(const entry of value.entries){
      const card=doc.createElement('article');card.className='album-card';
      const art=doc.createElement('canvas');art.width=art.height=96;art.setAttribute('role','img');art.setAttribute('aria-label',entry.title+'的像素缩略图');
      const ctx=art.getContext?.('2d');if(ctx)drawDoodle(ctx,entry.doc,{cell:3,background:'#fff8eb'});
      const title=doc.createElement('h4');title.textContent=entry.title;
      const date=doc.createElement('time');date.dateTime=new Date(entry.updatedAt).toISOString();date.textContent=new Date(entry.updatedAt).toLocaleDateString('zh-CN');
      const actions=doc.createElement('div');actions.className='album-card-actions';
      for(const [action,label] of [['load','打开继续画'],['sticker','做成主页贴纸'],['rename','改名'],['delete','移除收藏']]){const button=doc.createElement('button');button.type='button';button.dataset.albumAction=action;button.dataset.albumId=entry.id;button.textContent=label;button.setAttribute('aria-label',`${label}：${entry.title}`);button.disabled=action==='sticker'?!onSticker:action!=='load'&&protectedAlbum();actions.append(button);}
      card.append(art,title,date,actions);cards.push(card);
    }
    $('album-list').replaceChildren(...cards);$('album-empty').hidden=value.entries.length>0;onLayout();
  }
  function initialize(){if(value)return;const saved=readAlbum(storage());value=saved.album;expectedRaw=saved.raw;issue=['damaged','unavailable'].includes(saved.kind)?saved.kind:null;render();}
  function save(candidate){
    if(protectedAlbum())throw Error('原相册受保护，请先备份并处理存档提示。');
    if(serializeAlbum(candidate)===serializeAlbum(value))return !unsaved&&!issue;
    const result=writeAlbum(storage(),candidate,expectedRaw);value=candidate;invalidateBackup();
    if(result.kind==='saved'){expectedRaw=result.raw;issue=null;unsaved=false;}else{issue=result.kind;unsaved=true;}
    render();return result.kind==='saved';
  }
  function collect(title=$('album-name').value){const candidate=collectAlbum(value,getCurrent(),albumTitle(title),newId(),now());return save(candidate);}
  function message(){return unsaved||issue?'仅留在本页，请先导出相册 JSON 备份。':'已保存在当前浏览器。';}
  function ask(kind,extra={}){
    if(pending||!canAct())return;
    const entry=extra.entry;pending={kind,...extra};
    $('album-confirm-name').hidden=kind!=='rename';$('album-confirm-name').value=entry?.title??'';
    $('album-confirm-save').hidden=kind!=='load';$('album-confirm-save').disabled=protectedAlbum()||value.entries.length>=ALBUM_MAX;
    $('album-confirm-text').textContent=kind==='load'?`打开「${entry.title}」会替换当前画布。可以先收藏当前画作再打开，也可以直接打开（可用撤销恢复）；取消则完全不变。`:kind==='rename'?`给「${entry.title}」换个名字，不会修改像素。`:kind==='delete'?`从相册移除「${entry.title}」？请先导出备份。只移除这张收藏，当前画布和其他存档不变。`:kind==='reload'?'载入本机的相册？本页未保存的收藏将不再显示，请先导出本页备份。当前画布保持不变。':`备份含 ${extra.incoming.entries.length} 张；新增 ${extra.summary.added} 张，跳过 ${extra.summary.skipped} 张相同作品，保留 ${extra.summary.copies} 张同编号副本。只合并，不覆盖原收藏，也不替换当前画布。`;
    $('album-confirm-yes').textContent=kind==='load'?'直接打开（可撤销）':kind==='rename'?'确认改名':kind==='delete'?'确认移除这张收藏':kind==='reload'?'确认载入本机相册':'确认合并相册';
    $('album-confirm').hidden=false;(kind==='rename'?$('album-confirm-name'):$('album-confirm-no')).focus({preventScroll:true});onLayout();
  }
  function complete(saveFirst=false){
    if(!pending||!canAct())return;
    const action=pending;
    try{
      if(action.kind==='load'){
        if(saveFirst&&!collect($('album-name').value)){say('当前画作未能保存到相册，因此没有替换画布。请先导出备份，或明确选择直接打开。');return;}
        loadCurrent(action.entry.doc);cancel();say(`已打开「${action.entry.title}」，可以撤销恢复原画布。`);return;
      }
      if(action.kind==='reload'){
        const saved=readAlbum(storage());if(!['loaded','empty'].includes(saved.kind)){say('本机相册仍无法读取，保留本页内容。');return;}
        value=saved.album;expectedRaw=saved.raw;issue=null;unsaved=false;invalidateBackup();cancel();render();say('已载入本机相册；当前画布没有改变。');return;
      }
      if(action.kind==='rename')save(renameAlbum(value,action.entry.id,$('album-confirm-name').value,now()));
      else if(action.kind==='delete')save(removeAlbum(value,action.entry.id));
      else save(mergeAlbum(value,action.incoming).album);
      cancel();$('album-toggle').focus({preventScroll:true});say((action.kind==='rename'?'作品已改名。':action.kind==='delete'?'已移除这张收藏。':'相册已合并，当前画布没有改变。')+message());
    }catch(error){say(error.message);}
  }
  function previewImport(raw){
    if(!visible||disposed||pending||!canAct())return;
    try{if(protectedAlbum())throw Error('原相册受保护，暂不导入。');const incoming=parseAlbum(raw),summary=mergeAlbum(value,incoming);ask('import',{incoming,summary});say('备份验证通过；确认合并前不会修改相册。');}catch(error){say(error.message);}
  }
  listen($('album-toggle'),'click',()=>{
    if(!canAct())return;initialize();visible=!visible;$('album-panel').hidden=!visible;$('album-toggle').setAttribute('aria-expanded',String(visible));$('album-toggle').textContent=visible?'▣ 收起作品相册':'▣ 打开作品相册';if(!visible){readToken++;cancel();}else render();onLayout();
  });
  listen($('album-collect'),'click',()=>{if(!visible||pending||!canAct())return;try{collect();say('已收藏当前画作。'+message());}catch(error){say(error.message);}});
  listen($('album-list'),'click',event=>{
    const button=event.target.closest('[data-album-action]');if(!button||!$('album-list').contains(button)||pending||!canAct())return;
    const entry=value.entries.find(e=>e.id===button.dataset.albumId);if(!entry)return;
    if(button.dataset.albumAction==='sticker'){if(onSticker){try{const result=onSticker(entry);say(result?.message??'已做成主页贴纸。');}catch(error){say(error.message);}}return;}
    if(button.dataset.albumAction!=='load'&&protectedAlbum())return;getCurrent();ask(button.dataset.albumAction,{entry});
  });
  listen($('album-confirm-no'),'click',()=>{cancel();$('album-toggle').focus({preventScroll:true});say('已取消，没有改变画作或收藏。');});
  listen($('album-confirm-yes'),'click',()=>complete());listen($('album-confirm-save'),'click',()=>complete(true));
  listen($('album-export'),'click',()=>{
    initialize();invalidateBackup();const text=serializeAlbum(value);backupURL=urlAPI.createObjectURL(new Blob([text],{type:'application/json'}));$('album-export-text').value=text;$('album-copy-backup').hidden=false;$('album-download').href=backupURL;$('album-download').download='三月兔-像素相册-v1.json';$('album-download').hidden=false;say('相册 JSON 已生成，请点击下载；也可展开备份文本手动复制。含收藏的像素与作品名，不含当前未收藏画布或游戏存档。');onLayout();
  });
  listen($('album-original'),'click',()=>{if(issue!=='damaged'||expectedRaw===null)return;releaseURL('album-original-download',rawURL);rawURL=urlAPI.createObjectURL(new Blob([expectedRaw],{type:'text/plain'}));$('album-original-download').href=rawURL;$('album-original-download').download='三月兔-相册原始存档.txt';$('album-original-download').hidden=false;say('原始存档已准备好，请点击下载；没有覆盖它。');onLayout();});
  listen($('album-import-preview'),'click',()=>previewImport($('album-import-text').value));
  listen($('album-import-file'),'change',async()=>{
    const file=$('album-import-file').files?.[0];$('album-import-file').value='';if(!file||!visible||pending||!canAct())return;
    const token=++readToken;
    try{if(file.size>ALBUM_BYTES)throw Error('文件超过 512 KB，未读取或导入。');const raw=await file.text();if(token!==readToken||disposed||!visible)return;previewImport(raw);}catch(error){if(token===readToken&&!disposed&&visible)say(error.message||'文件无法读取，没有修改相册。');}
  });
  listen($('album-reload'),'click',()=>{if(visible&&!pending)ask('reload');});
  listen($('album-retry'),'click',()=>{
    if(!visible||pending||protectedAlbum())return;const result=writeAlbum(storage(),value,expectedRaw);
    if(result.kind==='saved'){expectedRaw=result.raw;issue=null;unsaved=false;}else issue=result.kind;
    render();say(issue?'本次仍未保存，请保留 JSON 备份。':'相册已保存到当前浏览器。');
  });
  listen(hostWindow,'storage',event=>{
    if(!value||event.key!==ALBUM_KEY&&event.key!==null)return;
    const currentStorage=storage();if(event.storageArea&&currentStorage&&event.storageArea!==currentStorage)return;
    const saved=readAlbum(currentStorage);if(saved.kind!=='unavailable'&&saved.raw===expectedRaw)return;
    issue=saved.kind==='unavailable'?'unavailable':'conflict';render();say('相册存储发生变化，请先备份再处理提示。');
  });
  return {get:()=>value?parseAlbum(serializeAlbum(value)):null,get busy(){return !!pending;},get visible(){return visible;},cancel,previewImport,
    close(){visible=false;readToken++;cancel();$('album-panel').hidden=true;$('album-toggle').setAttribute('aria-expanded','false');$('album-toggle').textContent='▣ 打开作品相册';},
    dispose(){disposed=true;readToken++;cancel();invalidateBackup();releaseURL('album-original-download',rawURL);rawURL=null;for(const fn of cleanups)fn();},
  };
}
