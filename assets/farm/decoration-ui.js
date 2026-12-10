import {DECORATIONS,DECORATION_LIMIT,createDecorations,decorationArtPath,decorationRect,validateDecorations} from './decorations.js?decorations-v1';
/** DOM editor with explicit commit: preview and automatic refresh never write a save. */
export function mountDecorationEditor({submit,onMode=()=>{},onPreview=()=>{},onSelect=()=>{}}){
  const $=id=>document.getElementById(id),cleanups=[];let open=false,slot=0,draft=null,revision=null,snapshot=null;
  const listen=(node,type,fn)=>{node.addEventListener(type,fn);cleanups.push(()=>node.removeEventListener(type,fn));};
  const items=()=>snapshot?.state?.decorations?.items??createDecorations().items;
  function available(){return !!snapshot?.state&&snapshot.capabilities?.decorations===1&&!snapshot.busy;}
  for(const[kind,spec]of Object.entries(DECORATIONS)){const option=document.createElement('option');option.value=kind;option.textContent=spec.name;$('decor-kind').append(option);}
  function mode(value){open=!!value;$('manor-decoration-panel').hidden=!open;$('manor-decorate').setAttribute('aria-pressed',String(open));$('manor-decorate').textContent=open?'结束装修':'装修庄园';onMode(open);if(!open){draft=null;for(const b of $('decor-list').children)b.setAttribute('aria-pressed','false');onPreview(null);}}
  function readDraft(){return {kind:$('decor-kind').value,x:Number($('decor-x').value)*16,y:Number($('decor-y').value)*16,rotation:Number($('decor-rotation').value)};}
  function preview(){
    if(!open||!draft||!snapshot?.state)return;
    const existing=items()[slot];$('decor-kind').disabled=!!existing;if(existing)$('decor-kind').value=existing.kind;
    draft=readDraft();let valid=false,message='';
    try{const next=structuredClone(snapshot.state.decorations??createDecorations()),original=items()[slot];next.items[slot]={...(original??{id:'decoration-preview-000000',by:'预览小兔',placedAt:snapshot.state.updatedAt}),...draft};validateDecorations(next,snapshot.state.layout);valid=true;message='浅金色可以放置；只有点击「确认装修」才保存。';}catch(e){message=e.message;}
    const stale=revision!==snapshot.state.revision;
    $('decor-note').textContent=!available()?'共享后端尚未支持装修，或操作正在提交；可用本机试建体验。':stale?'其他兔友更新了庄园。请点击「重新预览」检查新布局，再确认。':message;
    $('decor-apply').disabled=!available()||!valid||stale;$('decor-remove').disabled=!available()||!items()[slot]||stale;
    $('decor-remove').hidden=!items()[slot];$('decor-repreview').hidden=!stale;
    const art=decorationArtPath(draft.kind,draft.rotation),image=$('decor-art');image.hidden=!art;if(art)image.src=new URL(art,import.meta.url).href;
    $('decor-title').textContent=`${items()[slot]?'调整':'摆放'} · ${slot+1} 号装饰位`;
    onPreview({...draft,...decorationRect(draft),valid:valid&&!stale});
  }
  function begin(index){
    if(!available()||index<0||index>=DECORATION_LIMIT)return;
    slot=index;const original=items()[slot];draft=original?{...original}:{kind:'flowerbed',x:32,y:416,rotation:0};revision=snapshot.state.revision;
    $('decor-kind').value=draft.kind;$('decor-kind').disabled=!!original;$('decor-x').value=String(draft.x/16);$('decor-y').value=String(draft.y/16);$('decor-rotation').value=String(draft.rotation);
    mode(true);for(const b of $('decor-list').children)b.setAttribute('aria-pressed',String(Number(b.dataset.slot)===slot));onSelect(slot);preview();
  }
  function newItem(){const empty=items().findIndex(i=>i===null);if(empty<0){begin(items().findIndex(Boolean));return;}begin(empty);}
  function update(value){
    snapshot=value;const list=$('decor-list');list.replaceChildren();let count=0;
    items().forEach((item,index)=>{if(!item)return;count++;const b=document.createElement('button');b.type='button';b.dataset.slot=String(index);b.textContent=`${index+1} · ${DECORATIONS[item.kind].name}`;b.setAttribute('aria-label',`调整 ${index+1} 号${DECORATIONS[item.kind].name}`);b.setAttribute('aria-pressed',String(open&&slot===index));b.disabled=!available();b.addEventListener('click',()=>begin(index));list.append(b);});
    $('decor-count').textContent=`${count} / ${DECORATION_LIMIT} 件 · 免费摆放`;$('decor-new').disabled=!available()||count===DECORATION_LIMIT;
    $('manor-decorate').disabled=!available();$('manor-decorate').title=snapshot?.capabilities?.decorations===1?(snapshot.mode==='demo'?'本机装修示例，不与其他访客共享':'免费装修；其他兔友也能看到'):'共享后端还未升级装修功能，可进入本机试建';
    if(open&&draft)preview();
  }
  listen($('manor-decorate'),'click',()=>{if(!available())return;if(open)mode(false);else newItem();});
  listen($('manor-decoration-panel'),'keydown',event=>{if(event.key==='Escape'){event.preventDefault();mode(false);$('manor-decorate').focus?.();}});
  listen($('decor-new'),'click',newItem);listen($('decor-cancel'),'click',()=>mode(false));
  for(const id of ['decor-kind','decor-x','decor-y','decor-rotation'])listen($(id),id==='decor-x'||id==='decor-y'?'input':'change',()=>{revision=snapshot?.state?.revision;preview();});
  listen($('decor-rotate'),'click',()=>{$('decor-rotation').value=String((Number($('decor-rotation').value)+1)%4);revision=snapshot?.state?.revision;preview();});
  listen($('decor-repreview'),'click',()=>{revision=snapshot?.state?.revision;preview();});
  function commit(remove=false){
    if((remove?$('decor-remove'):$('decor-apply')).disabled||!draft)return;
    const original=items()[slot],action={id:crypto.randomUUID(),type:remove?'undecorate':original?'redecorate':'decorate',slot,by:document.getElementById('farm-name').value,expectedRevision:revision,
      ...(!remove?{...readDraft(),...(original?{kind:undefined}:{})}:{})};if(original)delete action.kind;
    // Keep the submitted ID in the existing retry flow; no optimistic render or local writes.
    const committedSlot=slot;void submit(action).then(result=>{if(!result||!open||slot!==committedSlot)return;if(remove)mode(false);else begin(committedSlot);});
  }
  listen($('decor-apply'),'click',()=>commit());listen($('decor-remove'),'click',()=>commit(true));
  mode(false);
  return {update,select:begin,close:()=>mode(false),get active(){return open;},get selectedSlot(){return slot;},place(p){if(!open||!draft)return;$('decor-x').value=String(Math.round(p.x/16));$('decor-y').value=String(Math.round(p.y/16));revision=snapshot?.state?.revision;preview();},dispose(){mode(false);for(const fn of cleanups)fn();}};
}
