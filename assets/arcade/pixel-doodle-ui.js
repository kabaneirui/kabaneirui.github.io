import {DOODLE_SIZE,DOODLE_PALETTE,blankDoodle,doodlePoint,paintDoodleLine,fillDoodle,doodleTemplate,createDoodleHistory,drawDoodle,renderDoodlePNG} from './pixel-doodle.js?doodle-v1';
import {DOODLE_SAVE_KEY,readDoodleSave,writeDoodleSave} from './doodle-save.js?doodle-v1';
import {mountDoodleAlbum} from './doodle-album-ui.js?album-v1';
import {mountPixelStickers} from './pixel-stickers-ui.js?stickers-v1';
const TOOL_NAMES={pencil:'画笔',eraser:'橡皮',fill:'填色',picker:'取色'};
/** Scoped input and isolated autosave: opening this window never changes the arcade store. */
export function mountPixelDoodle(root,{getStorage=()=>window.localStorage,hostWindow=window,renderPNG=renderDoodlePNG,urlAPI=URL,onSticker=null}={}) {
  if(!root)return null;
  const $=id=>root.querySelector('#'+id),doc=root.ownerDocument,canvas=$('doodle-canvas'),preview=$('doodle-preview');
  const tools=[...root.querySelectorAll('[data-doodle-tool]')],templates=[...root.querySelectorAll('[data-doodle-template]')],cleanups=[];
  let editor=null,active=false,disposed=false,storage=null,expectedRaw=null,storageIssue=null,dirty=false,pointer=null,previous=null,cursor={x:15,y:15},tool='pencil',color=DOODLE_PALETTE[2],brush=1,showGrid=true,confirmKind=null,exportToken=0,objectUrl=null,busy=false;
  const listen=(target,event,fn)=>{target.addEventListener(event,fn);cleanups.push(()=>target.removeEventListener(event,fn));};
  const layoutChanged=()=>doc.dispatchEvent(new hostWindow.CustomEvent('arcade:doodle-layout'));
  const say=text=>{$('doodle-status').textContent=text;};
  function obtainStorage(){try{storage=getStorage();}catch{storage=null;}return storage;}
  function invalidatePNG(){const hadPreview=!$('doodle-png-preview').hidden;exportToken++;busy=false;$('doodle-export').disabled=false;$('doodle-export').textContent='生成 PNG ↓';$('doodle-png-preview').hidden=true;$('doodle-png-preview').removeAttribute('src');$('doodle-download').hidden=true;$('doodle-download').removeAttribute('href');if(objectUrl){const url=objectUrl;objectUrl=null;hostWindow.setTimeout(()=>urlAPI.revokeObjectURL(url),1000);}if(hadPreview)layoutChanged();}
  function notice(){
    const wasHidden=$('doodle-storage-notice').hidden;
    $('doodle-storage-notice').hidden=!storageIssue;
    $('doodle-storage-force').hidden=!['damaged','conflict'].includes(storageIssue);
    $('doodle-storage-load').hidden=storageIssue!=='conflict';$('doodle-storage-retry').hidden=storageIssue!=='unavailable';
    $('doodle-storage-text').textContent=storageIssue==='damaged'?'检测到旧画作损坏或版本不支持，原始内容没有被覆盖。可以先导出本页画作；只有明确选择覆盖，才会替换旧内容。':storageIssue==='conflict'?'另一个页面修改了画作，自动保存已暂停。你可以继续画和导出，或明确选择载入另一页／使用本页覆盖。':storageIssue==='unavailable'?'浏览器暂时不能保存画作。本页仍可画画、撤销和导出；离开前请保存 PNG。':'';
    if(wasHidden!==$('doodle-storage-notice').hidden)layoutChanged();
  }
  function render(){
    if(!editor)return;
    const value=editor.get(),ctx=canvas.getContext?.('2d'),small=preview.getContext?.('2d');
    if(ctx)drawDoodle(ctx,value,{checker:true,grid:showGrid,cursor:doc.activeElement===canvas?cursor:null});
    if(small)drawDoodle(small,value,{cell:4,background:'#fff8eb'});
    const content=value.pixels[cursor.y*DOODLE_SIZE+cursor.x]??'透明';
    $('doodle-position').textContent=`${String(cursor.x+1).padStart(2,'0')}, ${String(cursor.y+1).padStart(2,'0')} / 32 · ${content}`;
    canvas.setAttribute('aria-label',`32 × 32 像素画布，第 ${cursor.y+1} 行第 ${cursor.x+1} 列，${content}。当前${TOOL_NAMES[tool]}。`);
    $('doodle-undo').disabled=!editor.canUndo;$('doodle-redo').disabled=!editor.canRedo;
    $('doodle-grid').setAttribute('aria-pressed',String(showGrid));$('doodle-color').value=color;$('doodle-color-value').textContent=color.toUpperCase();
    for(const button of tools)button.setAttribute('aria-pressed',String(button.dataset.doodleTool===tool));
    for(const button of $('doodle-palette').children)button.setAttribute('aria-pressed',String(button.dataset.color===color));
    $('doodle-pixel-count').textContent=`${value.pixels.filter(c=>c!==null).length} / 1024 像素`;
    $('doodle-save-state').textContent=storageIssue?'未保存 · '+(storageIssue==='unavailable'?'本机存储不可用':'原画作受保护'):dirty?'本页有未保存内容':expectedRaw===null?'画完第一笔后自动保存':'已保存在当前浏览器';notice();
  }
  function persist(force=false){
    if(!editor||!dirty)return;
    if(['damaged','conflict'].includes(storageIssue)&&!force){render();return;}
    const result=writeDoodleSave(obtainStorage(),editor.get(),expectedRaw,{force});
    if(result.kind==='saved'){expectedRaw=result.raw;storageIssue=null;dirty=false;}
    else storageIssue=result.kind;
    render();
  }
  function changed(){dirty=true;invalidatePNG();render();}
  function finishStroke(){
    if(pointer===null)return;const id=pointer;pointer=null;previous=null;
    const modified=editor.commit();try{if(canvas.hasPointerCapture?.(id))canvas.releasePointerCapture(id);}catch{/* Capture may already have been released by the browser. */}
    if(modified){changed();persist();say('这一笔画好了。可以撤销，或者继续画。');}else render();
  }
  function setTool(next){if(!TOOL_NAMES[next]||!active)return;finishStroke();tool=next;render();say(`已选择${TOOL_NAMES[tool]}。`);}
  function applyPoint(point,from=point){
    cursor=point;
    if(tool==='picker'){
      const sampled=editor.get().pixels[point.y*DOODLE_SIZE+point.x];if(sampled){color=sampled;tool='pencil';say('已取色，画笔现在使用 '+color.toUpperCase()+'。');}else say('这里是透明像素，没有可以取用的颜色。');render();return false;
    }
    const value=tool==='fill'?fillDoodle(editor.get(),point,color):paintDoodleLine(editor.get(),from,point,tool==='eraser'?null:color,brush);
    const modified=editor.replace(value);if(modified){invalidatePNG();say('正在画画，落笔结束后自动保存；导出图片需要重新生成。');}render();return modified;
  }
  function single(point){if(tool==='picker'){applyPoint(point);return;}editor.begin();applyPoint(point);if(editor.commit()){changed();persist();say('画作已更新。');}else render();}
  function command(kind){
    if(!active||confirmKind||album?.busy)return;finishStroke();
    if(kind==='undo'||kind==='redo'){if(editor[kind]()){changed();persist();say(kind==='undo'?'已撤销上一步。':'已恢复上一步。');}return;}
    confirmKind=kind;$('doodle-confirm').hidden=false;$('doodle-confirm-text').textContent=kind==='clear'?'要清空这张画布吗？确认后仍可撤销；不会清除游戏、宠物或农场存档。':`要用${kind==='rabbit'?'小兔':'胡萝卜'}模板替换当前画布吗？确认后仍可撤销。`;$('doodle-confirm-yes').focus({preventScroll:true});layoutChanged();
  }
  function dismissConfirm(){const wasOpen=confirmKind!==null;confirmKind=null;$('doodle-confirm').hidden=true;if(wasOpen)layoutChanged();}
  function open(){
    if(disposed)return;active=true;
    if(!editor){const saved=readDoodleSave(obtainStorage());editor=createDoodleHistory(saved.doc??blankDoodle());expectedRaw=saved.raw;storageIssue=['damaged','unavailable'].includes(saved.kind)?saved.kind:null;}
    $('doodle-cover').hidden=true;$('doodle-panel').hidden=false;render();
    if(!canvas.getContext?.('2d')){canvas.hidden=true;say('浏览器无法显示画布；可以使用模板和导出，其他功能不受影响。');}else say('画一个小东西吧。鼠标／手指拖动画画，方向键选格、空格落笔。');
    $('doodle-tools').querySelector('[data-doodle-tool="pencil"]').focus({preventScroll:true});layoutChanged();
  }
  function close(){finishStroke();persist();album?.close();active=false;dismissConfirm();invalidatePNG();$('doodle-panel').hidden=true;$('doodle-cover').hidden=false;$('doodle-open').focus({preventScroll:true});layoutChanged();}
  const album=mountDoodleAlbum($('doodle-album'),{getStorage,hostWindow,urlAPI,onSticker,onLayout:layoutChanged,canAct:()=>active&&!confirmKind,
    getCurrent:()=>{finishStroke();return editor.get();},
    loadCurrent:value=>{finishStroke();editor.begin();editor.replace(value);if(editor.commit()){changed();persist();}else render();say('已打开相册画作；可以撤销恢复之前的画布。');canvas.focus({preventScroll:true});},
  });
  for(const [i,swatch] of DOODLE_PALETTE.entries()){
    const button=doc.createElement('button');button.type='button';button.className='doodle-swatch';button.dataset.color=swatch;button.style.setProperty('--swatch',swatch);button.setAttribute('aria-label',`颜色 ${i+1} · ${swatch.toUpperCase()}`);button.setAttribute('aria-pressed',String(color===swatch));
    listen(button,'click',()=>{if(!active)return;finishStroke();color=swatch;render();});$('doodle-palette').append(button);
  }
  canvas.width=canvas.height=512;preview.width=preview.height=128;
  listen($('doodle-open'),'click',open);listen($('doodle-close'),'click',close);
  $('doodle-open').disabled=false;
  for(const button of tools)listen(button,'click',()=>setTool(button.dataset.doodleTool));
  for(const button of templates)listen(button,'click',()=>command(button.dataset.doodleTemplate));
  for(const kind of ['undo','redo','clear'])listen($('doodle-'+kind),'click',()=>command(kind));
  listen($('doodle-brush'),'change',()=>{finishStroke();const value=Number($('doodle-brush').value);brush=[1,2,3].includes(value)?value:1;});
  listen($('doodle-color'),'input',()=>{if(!active)return;finishStroke();const value=$('doodle-color').value;if(/^#[0-9a-f]{6}$/i.test(value))color=value.toLowerCase();render();});
  listen($('doodle-grid'),'click',()=>{showGrid=!showGrid;render();});
  listen($('doodle-transparent'),'change',()=>{invalidatePNG();say('背景选项已变更，请重新生成 PNG 后再下载。');});
  listen($('doodle-confirm-no'),'click',()=>{dismissConfirm();canvas.focus({preventScroll:true});});
  listen($('doodle-confirm-yes'),'click',()=>{
    if(!active||!confirmKind)return;const next=confirmKind==='clear'?blankDoodle():doodleTemplate(confirmKind);editor.begin();editor.replace(next);dismissConfirm();if(editor.commit()){changed();persist();}else render();say('画布已更新；不满意可以撤销。');canvas.focus({preventScroll:true});
  });
  listen(canvas,'pointerdown',event=>{
    if(!active||pointer!==null||confirmKind||album?.busy||(event.button!==0&&event.pointerType!=='touch'))return;
    const point=doodlePoint(event.clientX,event.clientY,canvas.getBoundingClientRect());if(!point)return;
    event.preventDefault();canvas.focus({preventScroll:true});
    if(tool==='fill'||tool==='picker'){single(point);return;}
    pointer=event.pointerId;previous=point;editor.begin();applyPoint(point);try{canvas.setPointerCapture?.(pointer);}catch{/* Window pointerup still completes the stroke. */}
  });
  listen(canvas,'pointermove',event=>{
    if(!active||pointer!==event.pointerId)return;const point=doodlePoint(event.clientX,event.clientY,canvas.getBoundingClientRect());if(!point){previous=null;return;}event.preventDefault();applyPoint(point,previous??point);previous=point;
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])listen(canvas,name,event=>{if(pointer===event.pointerId)finishStroke();});
  listen(hostWindow,'pointerup',event=>{if(pointer===event.pointerId)finishStroke();});
  listen(hostWindow,'blur',finishStroke);
  listen(canvas,'focus',render);listen(canvas,'blur',()=>{finishStroke();render();});
  listen(canvas,'keydown',event=>{
    if(!active||event.defaultPrevented||event.altKey||confirmKind||album?.busy||pointer!==null)return;
    const key=event.key.toLowerCase();
    if(event.ctrlKey||event.metaKey)return;
    const directions={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]};
    if(directions[key]){event.preventDefault();const [dx,dy]=directions[key];cursor={x:Math.max(0,Math.min(31,cursor.x+dx)),y:Math.max(0,Math.min(31,cursor.y+dy))};render();say(`第 ${cursor.y+1} 行，第 ${cursor.x+1} 列。`);}
    else if(key===' '||key==='enter'){event.preventDefault();if(!event.repeat)single(cursor);}
    else if({p:'pencil',e:'eraser',f:'fill',i:'picker'}[key]){event.preventDefault();setTool({p:'pencil',e:'eraser',f:'fill',i:'picker'}[key]);}
    else if(key==='escape'){event.preventDefault();close();}
  });
  // History shortcuts belong to the whole paint window, not only its canvas.
  // Native fields keep their own undo; no document/window keyboard listener is added.
  listen(root,'keydown',event=>{
    if(!active||event.defaultPrevented||event.altKey||pointer!==null||!root.contains(event.target))return;
    const key=event.key.toLowerCase();
    if(album?.busy){if(key==='escape'){event.preventDefault();album.cancel();$('album-toggle').focus({preventScroll:true});}else if((event.ctrlKey||event.metaKey)&&!event.target.closest('input,textarea,select')&&(key==='z'||key==='y'))event.preventDefault();return;}
    if(event.target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))return;
    const history=(event.ctrlKey||event.metaKey)&&(key==='z'||key==='y');
    if(confirmKind){
      if(key==='escape'){event.preventDefault();dismissConfirm();canvas.focus({preventScroll:true});}
      else if(history)event.preventDefault();
      return;
    }
    if(history){event.preventDefault();command(key==='y'||event.shiftKey?'redo':'undo');}
    else if(key==='escape'){event.preventDefault();close();}
  });
  listen($('doodle-storage-retry'),'click',()=>{finishStroke();dirty=true;persist();});
  listen($('doodle-storage-force'),'click',()=>{finishStroke();dirty=true;persist(true);say(storageIssue?'本次仍未保存，可以先导出 PNG。':'已用本页画作替换旧的本机画作。');});
  listen($('doodle-storage-load'),'click',()=>{
    finishStroke();const saved=readDoodleSave(obtainStorage());if(saved.kind==='loaded'||saved.kind==='empty'){editor=createDoodleHistory(saved.doc??blankDoodle());expectedRaw=saved.raw;dirty=false;storageIssue=null;invalidatePNG();dismissConfirm();render();say('已载入另一页的画作，旧的撤销记录已清空。');}else{storageIssue=saved.kind;render();}
  });
  listen(hostWindow,'storage',event=>{
    if(!editor||!(event.key===DOODLE_SAVE_KEY||event.key===null))return;
    if(event.storageArea&&storage&&event.storageArea!==storage)return;
    const current=readDoodleSave(obtainStorage());if(current.kind==='unavailable'){storageIssue='unavailable';}else if(current.raw===expectedRaw)return;else storageIssue='conflict';render();
  });
  listen($('doodle-export'),'click',async()=>{
    if(!active||busy)return;finishStroke();invalidatePNG();const token=exportToken,value=editor.get();busy=true;$('doodle-export').disabled=true;$('doodle-export').textContent='正在生成…';say('正在本机生成 PNG，不会上传画作。');
    try{
      const blob=await renderPNG(value,{transparent:$('doodle-transparent').checked});if(disposed||!active||token!==exportToken)return;
      objectUrl=urlAPI.createObjectURL(blob);$('doodle-png-preview').src=objectUrl;$('doodle-png-preview').hidden=false;$('doodle-download').href=objectUrl;$('doodle-download').download='三月兔-像素涂鸦.png';$('doodle-download').hidden=false;say('PNG 已生成。点击下载；手机也可长按图片保存。');layoutChanged();
    }catch(error){if(active&&!disposed&&token===exportToken)say(error.message||'PNG 生成失败，请重试；画作没有丢失。');}
    finally{if(token===exportToken){busy=false;$('doodle-export').disabled=false;$('doodle-export').textContent='生成 PNG ↓';}}
  });
  listen($('doodle-download'),'click',()=>say('已发起 PNG 下载。如果浏览器没有自动保存，可长按预览图片。'));
  listen(doc,'visibilitychange',()=>{if(doc.hidden)finishStroke();});
  listen(hostWindow,'pagehide',()=>{finishStroke();persist();invalidatePNG();});
  return {open,close,get:()=>editor?.get()??null,dispose(){finishStroke();album?.dispose();disposed=true;active=false;invalidatePNG();for(const cleanup of cleanups)cleanup();}};
}
if(typeof document!=='undefined'){
  const stickers=mountPixelStickers(document.getElementById('pixel-stickers'),{layer:document.getElementById('sticker-layer'),dock:document.getElementById('sticker-dock')});
  mountPixelDoodle(document.getElementById('pixel-doodle'),{onSticker:stickers?entry=>stickers.add(entry):null});
}
