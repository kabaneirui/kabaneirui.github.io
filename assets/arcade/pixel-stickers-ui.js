import {STICKER_KEY,STICKER_MAX,STICKER_BYTES,addSticker,updateSticker,removeSticker,stickerRect,stickerPosition,readStickers,writeStickers,parseStickers,serializeStickers} from './pixel-stickers.js?stickers-v1';
import {drawDoodle} from './pixel-doodle.js?doodle-v1';
/** Independent, snapshot-based viewport decorations. No shared game/farm state. */
export function mountPixelStickers(root,{layer,dock,getStorage=()=>window.localStorage,hostWindow=window,urlAPI=URL,newId=()=>hostWindow.crypto?.randomUUID?.()??'sticker-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)}={}){
  if(!root||!layer||!dock)return null;
  const doc=root.ownerDocument,$=id=>root.querySelector('#'+id),cleanups=[];
  const listen=(target,type,fn)=>{target.addEventListener(type,fn);cleanups.push(()=>target.removeEventListener(type,fn));};
  const storage=()=>{try{return getStorage();}catch{return null;}};
  const saved=readStickers(storage());let value=saved.layout,expectedRaw=saved.raw,issue=['damaged','unavailable'].includes(saved.kind)?saved.kind:null;
  let editing=false,selected=value.entries[0]?.id??null,drag=null,pending=null,disposed=false,unsaved=false,backupURL=null,readToken=0;
  const views=new Map(),say=text=>{$('sticker-status').textContent=text;},protectedSave=()=>['damaged','conflict'].includes(issue);
  const gameOpen=()=>{const player=doc.getElementById?.('arcade-player');return !!player&&!player.hidden;};
  const viewport=()=>({width:doc.documentElement?.clientWidth||hostWindow.innerWidth,height:hostWindow.innerHeight});
  const layoutChanged=()=>doc.dispatchEvent(new hostWindow.CustomEvent('arcade:doodle-layout'));
  const canEdit=()=>editing&&!gameOpen()&&!pending&&!protectedSave()&&!disposed;
  function invalidateBackup(){if(backupURL){const old=backupURL;backupURL=null;hostWindow.setTimeout(()=>urlAPI.revokeObjectURL(old),1000);}$('sticker-download').hidden=true;$('sticker-download').removeAttribute('href');$('sticker-export-text').value='';$('sticker-copy-backup').hidden=true;}
  function positionViews(){for(const entry of value.entries){const view=views.get(entry.id);if(!view)continue;const rect=stickerRect(entry,viewport());Object.assign(view.style,{left:rect.left+'px',top:rect.top+'px',width:rect.size+'px',height:rect.size+'px'});view.dataset.selected=String(entry.id===selected);}}
  function cancel(){readToken++;pending=null;$('sticker-confirm').hidden=true;layoutChanged();}
  function render(){
    const cards=[],elements=[];views.clear();
    for(const entry of value.entries){
      const view=doc.createElement('div');view.className='pixel-sticker';view.dataset.stickerId=entry.id;view.setAttribute('role',editing?'button':'img');view.setAttribute('aria-label',editing?`移动贴纸：${entry.title}。方向键移动，Shift 加速；加减键缩放，Escape 锁定。`:entry.title+'像素贴纸');view.tabIndex=editing?0:-1;
      const canvas=doc.createElement('canvas');canvas.width=canvas.height=128;canvas.setAttribute('aria-hidden','true');const ctx=canvas.getContext?.('2d');if(ctx)drawDoodle(ctx,entry.doc,{cell:4});view.append(canvas);
      const handle=doc.createElement('button');handle.type='button';handle.className='sticker-resize';handle.dataset.stickerResize='true';handle.setAttribute('aria-label','调整大小：'+entry.title);handle.textContent='↘';handle.hidden=!editing;handle.disabled=!canEdit();view.append(handle);views.set(entry.id,view);elements.push(view);
      const button=doc.createElement('button');button.type='button';button.dataset.stickerSelect=entry.id;button.textContent=entry.title;button.setAttribute('aria-pressed',String(entry.id===selected));button.disabled=!!pending||protectedSave();cards.push(button);
    }
    layer.replaceChildren(...elements);layer.hidden=gameOpen();layer.dataset.editing=String(editing);positionViews();$('sticker-list').replaceChildren(...cards);
    $('sticker-count').textContent=`${value.entries.length} / ${STICKER_MAX} 张 · ${issue||unsaved?'未保存或原存档受保护':'当前浏览器'} · ${editing?'布置中':'已锁定'}`;
    $('sticker-toggle').textContent=editing?'✓ 完成布置并锁定':'✥ 开始布置';$('sticker-toggle').setAttribute('aria-pressed',String(editing));$('sticker-toggle').disabled=protectedSave()||!!pending||!value.entries.length;
    dock.hidden=!editing;const active=value.entries.find(e=>e.id===selected);$('sticker-selected').textContent=active?'正在布置：'+active.title:'从相册选一张作品做贴纸吧。';$('sticker-size').value=active?.size??128;
    for(const id of ['sticker-size','sticker-remove','sticker-up','sticker-down','sticker-left','sticker-right','sticker-smaller','sticker-larger'])$(id).disabled=!canEdit()||!active;
    $('sticker-notice').hidden=!issue;$('sticker-notice-text').textContent=issue==='damaged'?'贴纸存档损坏或版本不支持，原始内容已保留；不会覆盖。请先备份原始存档。':issue==='conflict'?'另一页修改了贴纸，已暂停写入。请先备份本页，再明确载入本机布置；不会影响画作或相册。':issue==='unavailable'?'本页贴纸尚未保存，离开前请导出 JSON 备份。可以重试保存。':'';
    $('sticker-retry').hidden=issue!=='unavailable';$('sticker-reload').hidden=issue!=='conflict';$('sticker-original').hidden=issue!=='damaged';$('sticker-import-preview').disabled=protectedSave()||!!pending;$('sticker-import-file').disabled=protectedSave()||!!pending;
    layoutChanged();
  }
  function persist(candidate){
    if(protectedSave())throw Error('原贴纸存档受保护，请先处理存档提示。');
    if(serializeStickers(candidate)===serializeStickers(value))return !issue&&!unsaved;
    const result=writeStickers(storage(),candidate,expectedRaw);value=candidate;invalidateBackup();
    if(result.kind==='saved'){expectedRaw=result.raw;issue=null;unsaved=false;}else{issue=result.kind;unsaved=true;if(protectedSave())editing=false;}
    render();return result.kind==='saved';
  }
  const savedMessage=()=>issue||unsaved?'只留在本页，请先导出 JSON 备份。':'已保存到当前浏览器。';
  function finishDrag(commit=true){
    if(!drag)return;const action=drag;drag=null;
    try{if(action.target.hasPointerCapture?.(action.pointerId))action.target.releasePointerCapture(action.pointerId);}catch{/* Capture may already have ended. */}
    if(!commit){positionViews();return;}
    try{if(action.patch&&canEdit()){persist(updateSticker(value,action.id,action.patch));say('贴纸布置已更新。'+savedMessage());}}catch(error){say(error.message);positionViews();}
  }
  function setEditing(next){if(!next)readToken++;finishDrag();if(next&&gameOpen()){editing=false;render();say('游戏打开中，贴纸暂时隐藏且锁定；先收起游戏，再布置贴纸。');return;}if(next&&(protectedSave()||pending||!value.entries.length))return;editing=next;render();say(next?'拖动贴纸或右下角缩放。也可选名称，再用方向按钮和尺寸滑块；完成后锁定，不会挡住点击。':'贴纸已锁定，不拦截鼠标／触摸。'+savedMessage());}
  function change(patch){if(!canEdit()||!selected)return;finishDrag();if(patch.size){const entry=value.entries.find(e=>e.id===selected),r=stickerRect(entry,viewport());patch={...patch,...stickerPosition({...entry,size:patch.size},r.left,r.top,viewport())};}try{persist(updateSticker(value,selected,patch));say('贴纸布置已更新。'+savedMessage());}catch(error){say(error.message);}}
  function move(dx,dy){const entry=value.entries.find(e=>e.id===selected);if(!entry||!canEdit())return;const r=stickerRect(entry,viewport());change(stickerPosition(entry,r.left+dx,r.top+dy,viewport()));}
  function resize(delta){const entry=value.entries.find(e=>e.id===selected);if(entry)change({size:Math.max(64,Math.min(224,entry.size+delta))});}
  function ask(kind,incoming=null){finishDrag();pending={kind,incoming,id:selected};$('sticker-confirm-text').textContent=kind==='remove'?'只移除选中的主页贴纸？相册原作、当前画布和其他存档都保留。':kind==='reload'?'载入本机贴纸布置？本页未保存的布置将不再显示，请先导出备份。其他存档不变。':`用备份的 ${incoming.entries.length} 张贴纸替换当前布置？请先备份现有布置。只替换贴纸，不修改相册、画布或其他存档。`;$('sticker-confirm-yes').textContent=kind==='remove'?'确认移除贴纸':kind==='reload'?'确认载入本机布置':'确认替换贴纸布置';$('sticker-confirm').hidden=false;$('sticker-confirm-no').focus({preventScroll:true});render();}
  function previewImport(raw){if(disposed||protectedSave()||pending)return;try{ask('import',parseStickers(raw));say('备份检查通过，确认前不会改变布置。');}catch(error){say(error.message);}}
  function exportText(text,filename,message){invalidateBackup();backupURL=urlAPI.createObjectURL(new Blob([text],{type:'application/json'}));$('sticker-download').href=backupURL;$('sticker-download').download=filename;$('sticker-download').hidden=false;$('sticker-export-text').value=text;$('sticker-copy-backup').hidden=false;say(message);layoutChanged();}
  listen($('sticker-toggle'),'click',()=>setEditing(!editing));listen(dock.querySelector('button'),'click',()=>{setEditing(false);$('sticker-toggle').focus({preventScroll:true});});
  listen($('sticker-list'),'click',event=>{const button=event.target.closest('[data-sticker-select]');if(!button||!$('sticker-list').contains(button)||pending||protectedSave())return;finishDrag();selected=button.dataset.stickerSelect;setEditing(true);[...$('sticker-list').children].find(b=>b.dataset.stickerSelect===selected)?.focus({preventScroll:true});});
  for(const [id,dx,dy] of [['left',-12,0],['right',12,0],['up',0,-12],['down',0,12]])listen($('sticker-'+id),'click',()=>move(dx,dy));
  listen($('sticker-smaller'),'click',()=>resize(-16));listen($('sticker-larger'),'click',()=>resize(16));listen($('sticker-size'),'change',()=>{const size=Number($('sticker-size').value);if(Number.isFinite(size))change({size:Math.max(64,Math.min(224,Math.round(size)))});});
  listen($('sticker-remove'),'click',()=>{if(canEdit()&&selected)ask('remove');});listen($('sticker-confirm-no'),'click',()=>{cancel();render();$('sticker-toggle').focus({preventScroll:true});say('已取消，布置保持不变。');});
  listen($('sticker-confirm-yes'),'click',()=>{
    if(!pending||disposed)return;const action=pending;
    try{
      if(action.kind==='reload'){const current=readStickers(storage());if(!['empty','loaded'].includes(current.kind))throw Error('本机布置暂时无法读取，保留本页贴纸。');value=current.layout;expectedRaw=current.raw;issue=null;unsaved=false;invalidateBackup();}
      else {if(protectedSave())throw Error('原贴纸存档受保护，请先处理存档提示。');persist(action.kind==='remove'?removeSticker(value,action.id):action.incoming);}
      selected=value.entries[0]?.id??null;editing=false;cancel();render();$('sticker-toggle').focus({preventScroll:true});say((action.kind==='remove'?'已移除贴纸，原作没有删除。':action.kind==='reload'?'已载入本机贴纸布置。':'已替换贴纸布置，其他存档不变。')+savedMessage());
    }catch(error){say(error.message);}
  });
  listen(layer,'pointerdown',event=>{
    if(!canEdit()||drag||event.isPrimary===false||event.button!==0)return;const target=event.target.closest('[data-sticker-id]');if(!target||!layer.contains(target))return;
    const entry=value.entries.find(e=>e.id===target.dataset.stickerId);if(!entry)return;event.preventDefault();selected=entry.id;positionViews();$('sticker-selected').textContent='正在布置：'+entry.title;$('sticker-size').value=entry.size;for(const b of $('sticker-list').children)b.setAttribute('aria-pressed',String(b.dataset.stickerSelect===selected));
    target.focus({preventScroll:true});drag={id:entry.id,pointerId:event.pointerId,target,entry,rect:stickerRect(entry,viewport()),startX:event.clientX,startY:event.clientY,resize:!!event.target.closest('[data-sticker-resize]'),patch:null};try{target.setPointerCapture?.(event.pointerId);}catch{/* Window pointer events remain a fallback. */}
  });
  listen(hostWindow,'pointermove',event=>{
    if(!drag||drag.pointerId!==event.pointerId||!canEdit())return;event.preventDefault();const dx=event.clientX-drag.startX,dy=event.clientY-drag.startY;if(!Number.isFinite(dx)||!Number.isFinite(dy))return;
    drag.patch=drag.resize?{size:Math.max(64,Math.min(224,Math.round(drag.entry.size+Math.max(dx,dy))))}:stickerPosition(drag.entry,drag.rect.left+dx,drag.rect.top+dy,viewport());
    if(drag.resize)Object.assign(drag.patch,stickerPosition({...drag.entry,...drag.patch},drag.rect.left,drag.rect.top,viewport()));
    const r=stickerRect({...drag.entry,...drag.patch},viewport());Object.assign(drag.target.style,{left:r.left+'px',top:r.top+'px',width:r.size+'px',height:r.size+'px'});
  });
  listen(hostWindow,'pointerup',event=>{if(drag?.pointerId===event.pointerId)finishDrag();});listen(hostWindow,'pointercancel',event=>{if(drag?.pointerId===event.pointerId)finishDrag(false);});listen(layer,'lostpointercapture',event=>{if(drag?.pointerId===event.pointerId)finishDrag(false);});
  listen(layer,'keydown',event=>{
    if(event.defaultPrevented||!canEdit()||event.altKey||event.ctrlKey||event.metaKey)return;const target=event.target.closest('[data-sticker-id]');if(!target)return;selected=target.dataset.stickerId;
    const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(directions[event.key]){event.preventDefault();const [dx,dy]=directions[event.key],step=event.shiftKey?24:4;move(dx*step,dy*step);}
    else if(['+','=','-','_'].includes(event.key)){event.preventDefault();resize(['-','_'].includes(event.key)?-16:16);}
    else if(event.key==='Escape'){event.preventDefault();setEditing(false);$('sticker-toggle').focus({preventScroll:true});}
    else return;
    if(editing)views.get(selected)?.focus({preventScroll:true});
  });
  listen(root,'keydown',event=>{if(event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();if(pending){cancel();render();say('已取消，布置保持不变。');}else setEditing(false);$('sticker-toggle').focus({preventScroll:true});}});
  listen(hostWindow,'resize',()=>{finishDrag(false);positionViews();layoutChanged();});listen(hostWindow,'blur',()=>{finishDrag();if(editing)setEditing(false);});listen(hostWindow,'pagehide',()=>{finishDrag();if(editing)setEditing(false);});
  listen(doc,'visibilitychange',()=>{if(doc.hidden){finishDrag();if(editing)setEditing(false);}});listen(doc,'arcade:game-change',()=>{finishDrag();if(editing)setEditing(false);layer.hidden=gameOpen();});
  listen(hostWindow,'storage',event=>{if(event.key!==STICKER_KEY&&event.key!==null)return;const currentStorage=storage();if(event.storageArea&&currentStorage&&event.storageArea!==currentStorage)return;const current=readStickers(currentStorage);if(current.kind!=='unavailable'&&current.raw===expectedRaw)return;finishDrag(false);issue=current.kind==='unavailable'?'unavailable':'conflict';editing=false;render();say('贴纸存储发生变化，请先备份本页，再处理提示。');});
  listen($('sticker-export'),'click',()=>{finishDrag();exportText(serializeStickers(value),'三月兔-主页贴纸-v1.json','贴纸 JSON 已生成，请点击下载，或展开文本手动复制。只含贴纸像素与布局，不含相册或游戏存档。');});
  listen($('sticker-original'),'click',()=>{if(issue==='damaged'&&expectedRaw!==null)exportText(expectedRaw,'三月兔-贴纸原始存档.txt','原始贴纸存档已准备好，没有覆盖它。');});
  listen($('sticker-retry'),'click',()=>{if(protectedSave()||pending)return;const result=writeStickers(storage(),value,expectedRaw);if(result.kind==='saved'){expectedRaw=result.raw;issue=null;unsaved=false;}else{issue=result.kind;if(protectedSave())editing=false;}render();say(result.kind==='saved'?'贴纸已保存到当前浏览器。':'本次仍未保存，请先导出 JSON 备份。');});
  listen($('sticker-reload'),'click',()=>{if(!pending&&issue==='conflict')ask('reload');});listen($('sticker-import-preview'),'click',()=>previewImport($('sticker-import-text').value));
  listen($('sticker-import-file'),'change',async()=>{const file=$('sticker-import-file').files?.[0];$('sticker-import-file').value='';if(!file||pending||protectedSave()||disposed)return;const token=++readToken;try{if(file.size>STICKER_BYTES)throw Error('文件超过 128 KB，未读取。');const text=await file.text();if(disposed||token!==readToken)return;previewImport(text);}catch(error){if(!disposed&&token===readToken)say(error.message||'文件无法读取，布置没有改变。');}});
  render();
  return {get:()=>parseStickers(serializeStickers(value)),get editing(){return editing;},get busy(){return !!pending;},setEditing,previewImport,
    add(art){if(disposed)return {ok:false,message:'贴纸功能已关闭。'};if(pending)return {ok:false,message:'请先确认或取消当前贴纸操作。'};finishDrag();try{const candidate=addSticker(value,art,newId()),id=candidate.entries.at(-1).id;selected=id;const stored=persist(candidate);if(!protectedSave())setEditing(true);const message='已做成主页贴纸。'+(stored?(gameOpen()?'已保存；收起游戏后可以布置。':'可拖动布置；完成后锁定。'):savedMessage());say(message);return {ok:true,message};}catch(error){say(error.message);return {ok:false,message:error.message};}},
    dispose(){finishDrag(false);disposed=true;readToken++;invalidateBackup();for(const cleanup of cleanups)cleanup();layer.replaceChildren();dock.hidden=true;},
  };
}
