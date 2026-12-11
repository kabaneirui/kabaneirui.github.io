import {defaultAquarium,createAquariumWorld,inviteFish,moveDecor,aquariumPoint,hitDecor,DECOR,SPECIES,MAX_FISH} from './aquarium.js?aquarium-v1';
import {AQUARIUM_SAVE_KEY,readAquariumSave,writeAquariumSave} from './save.js?aquarium-v1';
import {drawAquarium,speciesLabels} from './art.js?aquarium-v1';
/** No game store, network, audio or global hotkeys. All interaction stays in this window. */
export function mountAquarium(root,{hostWindow=window,getStorage=()=>hostWindow.localStorage,random=Math.random}={}){
  if(!root)return null;const doc=root.ownerDocument,$=id=>root.querySelector('#'+id),canvas=$('aqua-canvas'),cleanups=[];
  let layout=null,world=null,ctx=null,active=false,disposed=false,storage=null,expectedRaw=null,issue=null,dirty=false,draft=null,selected=null,drag=null,replacePending=false,frame=null,lastTime=null,inView=false,focused=true,cursor={x:240,y:100};
  const motion=hostWindow.matchMedia?.('(prefers-reduced-motion: reduce)');
  const listen=(target,type,fn)=>{target.addEventListener(type,fn);cleanups.push(()=>target.removeEventListener(type,fn));};
  const announce=()=>doc.dispatchEvent(new hostWindow.CustomEvent('arcade:doodle-layout'));
  const say=text=>{$('aqua-status').textContent=text;};
  const current=()=>draft??layout;
  function obtainStorage(){try{storage=getStorage();}catch{storage=null;}return storage;}
  function decorOptions(){const options=layout.decor.map(d=>{const option=doc.createElement('option');option.value=d.id;option.textContent=DECOR[d.type].name+' · '+d.id;return option;});$('aqua-decor').replaceChildren(...options);}
  function paint(){if(ctx&&world)drawAquarium(ctx,current(),world.snapshot(),{selected,editing:!!draft,cursor:doc.activeElement===canvas&&!draft?cursor:null});}
  function render(){
    $('aqua-panel').hidden=!active;$('aqua-cover').hidden=active;$('aqua-edit-panel').hidden=!draft;
    $('aqua-edit').disabled=!active||!ctx||!!draft;$('aqua-feed').disabled=!active||!ctx||!!draft;
    $('aqua-background').disabled=!!draft;$('aqua-light').disabled=!!draft;
    for(const species of Object.keys(SPECIES))$('aqua-add-'+species).disabled=!active||!!draft||layout.fish.length>=MAX_FISH;
    if(layout){$('aqua-background').value=layout.background;$('aqua-light').checked=layout.light;$('aqua-residents').textContent=`${layout.fish.length} / ${MAX_FISH} 条 · ${speciesLabels(layout)}`;}
    $('aqua-storage').hidden=!issue;$('aqua-storage-load').hidden=issue!=='conflict';$('aqua-storage-retry').hidden=issue!=='unavailable';$('aqua-storage-replace').hidden=!['conflict','damaged'].includes(issue);
    $('aqua-storage-original').hidden=expectedRaw===null;
    $('aqua-storage-text').textContent=issue==='damaged'?'原水族箱存档损坏或版本不支持，原文保留、自动保存已暂停。可先查看原始存档；只有确认替换才覆盖。':issue==='conflict'?'另一页修改了水族箱，自动保存已暂停。本页布置仍保留；可先复制备份，再载入本机版本或确认替换。':issue==='unavailable'?'本机存储不可用，当前布置只在本页。仍可看鱼和布置，请复制备份，或恢复存储后重试。':'';
    $('aqua-save-state').textContent=issue?'未保存 · '+(issue==='unavailable'?'本机存储不可用':'原存档受保护'):dirty?'本页有未保存内容':expectedRaw===null?'第一次打开不写存档':'布置已保存在当前浏览器';
    $('aqua-replace-confirm').hidden=!replacePending;$('aqua-motion-state').textContent=draft?'布置预览 · 小鱼安静等待':motion?.matches?'系统减少动态效果 · 静态观赏':!$('aqua-motion').checked?'静态观赏':!active||doc.hidden||!focused||!inView?'离开画面时暂停':gameOpen()?'游戏中 · 水族箱暂停':'小鱼自在游动';
    if(draft){const d=draft.decor.find(d=>d.id===selected);$('aqua-decor').value=selected??'';$('aqua-position').textContent=d?`${DECOR[d.type].name} · ${d.x}, ${d.y} / 8 像素格`:'选择一件装饰';}
    if(layout)canvas.setAttribute('aria-label',`像素水族箱，${layout.fish.length} 条小鱼，${draft?'正在布置预览':'可点击投喂'}。`);canvas.dataset.editing=String(!!draft);paint();
  }
  function persist(force=false){if(!layout||!dirty)return;if(['damaged','conflict'].includes(issue)&&!force){render();return;}const result=writeAquariumSave(obtainStorage(),layout,expectedRaw,{force});if(result.kind==='saved'){expectedRaw=result.raw;issue=null;dirty=false;}else issue=result.kind;render();announce();}
  function changed(next){layout=next;world.setLayout(layout);dirty=true;$('aqua-backup-panel').hidden=true;$('aqua-backup-text').value='';persist();render();}
  function stop(){if(frame!==null)hostWindow.cancelAnimationFrame(frame);frame=null;lastTime=null;}
  function visible(){const r=canvas.getBoundingClientRect();return r.width>0&&r.height>0&&r.bottom>0&&r.top<(hostWindow.innerHeight??800);}
  function gameOpen(){const game=doc.getElementById?.('arcade-player');return game&&!game.hidden;}
  function allowed(){return active&&!disposed&&ctx&&!draft&&!doc.hidden&&focused&&inView&&!gameOpen()&&!motion?.matches&&$('aqua-motion').checked;}
  function tick(time){frame=null;if(!allowed()){lastTime=null;return;}if(lastTime!==null)world.step(Math.max(0,(time-lastTime)/1000));lastTime=time;paint();frame=hostWindow.requestAnimationFrame(tick);}
  function sync(){inView=active&&visible();if(!allowed())stop();else if(frame===null){lastTime=null;frame=hostWindow.requestAnimationFrame(tick);}if(layout)render();}
  function cancelDrag(){if(!drag)return;const id=drag.pointerId;drag=null;try{if(canvas.hasPointerCapture?.(id))canvas.releasePointerCapture(id);}catch{/* Capture can already be gone. */}}
  function cancelEdit(){cancelDrag();draft=null;selected=null;sync();announce();}
  function open(){
    if(disposed)return;if(!layout){const saved=readAquariumSave(obtainStorage());layout=saved.layout??defaultAquarium();expectedRaw=saved.raw;issue=['damaged','unavailable'].includes(saved.kind)?saved.kind:null;world=createAquariumWorld(layout,{random});try{ctx=canvas.getContext('2d');}catch{ctx=null;}canvas.width=480;canvas.height=270;decorOptions();}
    active=true;render();sync();say(ctx?'小鱼住下来了。点击水面或「撒一点鱼食」投喂；不赶进度，离线不会掉状态。':'浏览器无法显示画布。仍可选择背景、灯光和邀请小鱼，其他主页功能不受影响。');announce();
  }
  function close(){if(!active)return;cancelEdit();replacePending=false;active=false;stop();$('aqua-backup-panel').hidden=true;$('aqua-backup-text').value='';render();$('aqua-open').focus({preventScroll:true});announce();}
  function feed(point=cursor){if(!active||disposed||draft||!ctx||doc.hidden)return false;const ok=world.feed(point);say(ok?'撒下一点鱼食，小鱼会慢慢游过来。':'先让小鱼吃一会儿吧；有效观赏时间间隔 3 秒再投喂。');paint();return ok;}
  function edit(){if(!active||!ctx||draft||disposed)return;draft=structuredClone(layout);decorOptions();selected=draft.decor[0]?.id??null;stop();render();announce();say('拖动装饰，或选择后用方向按钮移动。现在只预览；确认才保存，取消不改变原布置。');}
  function commitEdit(){if(!draft||drag||disposed)return;const next=draft;draft=null;selected=null;if(JSON.stringify(next)!==JSON.stringify(layout))changed(next);sync();announce();say(issue?'布置已在本页更新，但尚未保存；请查看存档提示。':'布置已确认。小鱼继续自在游动。');}
  function nudge(dx,dy){if(!draft||!selected||drag)return;const d=draft.decor.find(d=>d.id===selected);draft=moveDecor(draft,selected,{x:d.x+dx,y:d.y+dy});render();}
  listen($('aqua-open'),'click',open);listen($('aqua-close'),'click',close);listen($('aqua-feed'),'click',()=>feed());listen($('aqua-edit'),'click',edit);
  listen($('aqua-edit-cancel'),'click',()=>{if(!draft)return;cancelEdit();say('已取消布置，原水族箱没有改变。');});listen($('aqua-edit-save'),'click',commitEdit);
  for(const [name,dx,dy] of [['left',-8,0],['right',8,0],['up',0,-8],['down',0,8]])listen($('aqua-'+name),'click',()=>nudge(dx,dy));
  listen($('aqua-decor'),'change',()=>{if(!draft||drag)return;if(draft.decor.some(d=>d.id===$('aqua-decor').value))selected=$('aqua-decor').value;render();});
  for(const species of Object.keys(SPECIES))listen($('aqua-add-'+species),'click',()=>{if(!active||draft||disposed)return;try{changed(inviteFish(layout,species));say(issue?'小鱼已来到本页，但尚未保存。':`${SPECIES[species].name}来做客了，已记住这位小住民。`);}catch(error){say(error.message);}});
  listen($('aqua-background'),'change',()=>{const value=$('aqua-background').value;if(!active||draft||disposed||!['lagoon','twilight','moon'].includes(value)||value===layout.background)return;changed({...layout,background:value});});
  listen($('aqua-light'),'change',()=>{if(!active||draft||disposed||$('aqua-light').checked===layout.light)return;changed({...layout,light:$('aqua-light').checked});});
  listen($('aqua-motion'),'change',sync);
  listen(canvas,'pointerdown',event=>{
    if(!active||disposed||drag||event.button!==0)return;const point=aquariumPoint(event.clientX,event.clientY,canvas.getBoundingClientRect());if(!point)return;
    if(!draft)return;const hit=hitDecor(draft,point);if(!hit)return;selected=hit;drag={pointerId:event.pointerId,start:structuredClone(draft),point,decor:{...draft.decor.find(d=>d.id===hit)}};event.preventDefault();try{canvas.setPointerCapture(event.pointerId);}catch{/* Window pointerup also handles release. */}render();
  });
  listen(canvas,'pointermove',event=>{if(!draft||!drag||drag.pointerId!==event.pointerId)return;const point=aquariumPoint(event.clientX,event.clientY,canvas.getBoundingClientRect());if(!point)return;event.preventDefault();draft=moveDecor(draft,selected,{x:drag.decor.x+point.x-drag.point.x,y:drag.decor.y+point.y-drag.point.y});render();});
  function finishPointer(event,cancel=false){if(!drag||drag.pointerId!==event.pointerId)return;if(cancel)draft=drag.start;cancelDrag();render();}
  listen(canvas,'pointerup',event=>finishPointer(event));listen(hostWindow,'pointerup',event=>finishPointer(event));
  for(const type of ['pointercancel','lostpointercapture'])listen(canvas,type,event=>finishPointer(event,true));
  listen(canvas,'click',event=>{if(!active||draft||event.button!==0)return;const point=aquariumPoint(event.clientX,event.clientY,canvas.getBoundingClientRect());if(point){cursor=point;feed(point);}});
  listen(canvas,'contextmenu',event=>{if(draft)event.preventDefault();});
  listen(canvas,'keydown',event=>{if(!active||event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey)return;const dirs={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]};if(dirs[event.key]){event.preventDefault();if(draft)nudge(...dirs[event.key]);else{cursor={x:Math.max(28,Math.min(452,cursor.x+dirs[event.key][0])),y:Math.max(28,Math.min(190,cursor.y+dirs[event.key][1]))};paint();}}else if((event.key===' '||event.key==='Enter')&&!draft){event.preventDefault();if(!event.repeat)feed();}});
  listen(root,'keydown',event=>{if(event.key!=='Escape'||!active||event.defaultPrevented)return;event.preventDefault();if(replacePending){replacePending=false;render();}else if(draft){cancelEdit();say('已取消布置。');}else close();});
  listen(canvas,'focus',paint);listen(canvas,'blur',paint);
  listen($('aqua-backup'),'click',()=>{if(!active)return;$('aqua-backup-text').value=JSON.stringify(current(),null,2);$('aqua-backup-panel').hidden=false;say('这是当前水族箱的 JSON 备份，可选择文字复制。只在本页生成，不上传。');announce();});
  listen($('aqua-storage-original'),'click',()=>{if(expectedRaw===null)return;$('aqua-backup-text').value=expectedRaw;$('aqua-backup-panel').hidden=false;say('原始水族箱存档保留在这里，可先选择文字复制。没有覆盖。');announce();});
  listen($('aqua-storage-retry'),'click',()=>{if(!active||draft)return;dirty=true;persist();});
  listen($('aqua-storage-replace'),'click',()=>{if(!active||draft||!['damaged','conflict'].includes(issue))return;replacePending=true;render();announce();});
  listen($('aqua-replace-no'),'click',()=>{replacePending=false;render();announce();});
  listen($('aqua-replace-yes'),'click',()=>{if(!replacePending)return;replacePending=false;dirty=true;persist(true);say(issue?'仍未保存，请先复制备份。':'已确认用本页水族箱替换原存档。');});
  listen($('aqua-storage-load'),'click',()=>{if(!active||draft)return;const saved=readAquariumSave(obtainStorage());if(['loaded','empty'].includes(saved.kind)){layout=saved.layout??defaultAquarium();expectedRaw=saved.raw;issue=null;dirty=false;world.setLayout(layout);replacePending=false;$('aqua-backup-panel').hidden=true;$('aqua-backup-text').value='';render();say('已载入本机水族箱，没有改动其他存档。');}else{issue=saved.kind;render();}announce();});
  listen(hostWindow,'storage',event=>{if(!layout||event.key!==AQUARIUM_SAVE_KEY&&event.key!==null||event.storageArea&&storage&&event.storageArea!==storage)return;const saved=readAquariumSave(obtainStorage());if(saved.kind==='unavailable')issue='unavailable';else if(saved.raw!==expectedRaw)issue='conflict';else return;replacePending=false;render();announce();});
  listen(doc,'site:section-change',sync);
  listen(hostWindow,'scroll',sync);listen(hostWindow,'resize',()=>{if(drag){draft=drag.start;cancelDrag();}sync();});
  listen(hostWindow,'blur',()=>{focused=false;if(draft)cancelEdit();sync();});listen(hostWindow,'focus',()=>{focused=true;sync();});
  listen(doc,'visibilitychange',()=>{if(doc.hidden&&draft)cancelEdit();sync();});listen(hostWindow,'pagehide',()=>{focused=false;cancelEdit();stop();});
  if(motion?.addEventListener)listen(motion,'change',sync);else if(motion?.addListener){motion.addListener(sync);cleanups.push(()=>motion.removeListener(sync));}
  const game=doc.getElementById?.('arcade-player');if(game&&hostWindow.MutationObserver){const observer=new hostWindow.MutationObserver(sync);observer.observe(game,{attributes:true,attributeFilter:['hidden']});cleanups.push(()=>observer.disconnect());}
  $('aqua-motion').checked=true;$('aqua-panel').hidden=true;$('aqua-cover').hidden=false;$('aqua-open').disabled=false;
  return {open,close,feed,edit,commitEdit,get:()=>layout?structuredClone(layout):null,scene:()=>world?.snapshot()??null,get running(){return frame!==null;},dispose(){if(disposed)return;cancelEdit();disposed=true;active=false;stop();for(const cleanup of cleanups)cleanup();}};
}
if(typeof document!=='undefined')mountAquarium(document.getElementById('pixel-aquarium'));
