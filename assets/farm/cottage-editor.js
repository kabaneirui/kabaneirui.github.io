import {COTTAGE_FURNITURE,validateCottageLayout} from './cottage-layout.js?furnish-v1';
/** Explicit commit only; refresh and cancellation never write a room draft. */
export function mountCottageEditor({submit,onMode=()=>{},onPreview=()=>{}}){
  const $=id=>document.getElementById(id),cleanups=[];let snapshot=null,inside=false,open=false,slot=0,revision=null,edit=0;
  const listen=(node,type,fn)=>{node.addEventListener(type,fn);cleanups.push(()=>node.removeEventListener(type,fn));};
  const available=()=>inside&&!!snapshot?.state&&snapshot.capabilities?.cottageLayout===1&&!snapshot.busy;
  for(const [index,item]of COTTAGE_FURNITURE.entries()){const option=document.createElement('option');option.value=String(index);option.textContent=item.name;$('room-build-item').append(option);}
  function mode(value){open=!!value;edit++;$('manor-room-builder').hidden=!open;$('manor-room-build').textContent=open?'结束室内布置':'布置小屋';$('manor-room-build').setAttribute('aria-pressed',String(open));onMode(open);if(!open)onPreview(null);}
  function read(){return {x:Number($('room-build-x').value)*16,y:Number($('room-build-y').value)*16};}
  function preview(){
    if(!open||!snapshot?.state)return;const item=COTTAGE_FURNITURE[slot],draft=read();let valid=false,message='';
    try{const next=validateCottageLayout(snapshot.state.cottageLayout);next.positions[slot]=draft;validateCottageLayout(next);valid=true;message='金色是预览；点击「确认家具位置」才保存。';}catch(e){message=e.message;}
    const stale=revision!==snapshot.state.revision,current=validateCottageLayout(snapshot.state.cottageLayout).positions[slot],unchanged=draft.x===current.x&&draft.y===current.y;
    $('room-build-apply').disabled=!available()||!valid||stale||unchanged;$('room-build-repreview').hidden=!stale;
    $('room-build-note').textContent=!available()?'共享后端还未支持室内布置，或操作正在提交。':stale?'其他兔友更新了庄园，请重新预览后再确认。':unchanged&&valid?'这是当前保存的位置；移动后才能确认。':message;
    $('room-build-art').src=new URL(`./art/estate/cottage-${item.id}-v1.png`,import.meta.url).href;
    $('room-build-rule').textContent=['window','fireplace'].includes(item.id)?'窗户和壁炉沿后墙摆放，只能左右移动；暂不旋转。':item.id==='rug'?'地毯可铺在家具下面，不阻挡行走；暂不旋转。':'不重叠、不挡门口，并保留所有家具的通路；暂不旋转。';
    $('room-build-y').disabled=['window','fireplace'].includes(item.id);
    onPreview({slot,...draft,valid:valid&&!stale});
  }
  function begin(index=slot){if(!available())return;slot=index;revision=snapshot.state.revision;edit++;const p=validateCottageLayout(snapshot.state.cottageLayout).positions[slot];$('room-build-item').value=String(slot);$('room-build-x').value=String(p.x/16);$('room-build-y').value=String(p.y/16);if(!open)mode(true);preview();}
  function rebase(){revision=snapshot?.state?.revision;edit++;preview();}
  function close(){mode(false);}
  listen($('manor-room-build'),'click',()=>{if(!available())return;if(open)close();else begin();});
  listen($('room-build-item'),'change',()=>{const index=Number($('room-build-item').value);if(Number.isInteger(index)&&index>=0&&index<COTTAGE_FURNITURE.length)begin(index);});
  for(const id of ['room-build-x','room-build-y'])listen($(id),'input',rebase);
  listen($('room-build-repreview'),'click',rebase);
  listen($('room-build-default'),'click',()=>{const item=COTTAGE_FURNITURE[slot];$('room-build-x').value=String(item.x/16);$('room-build-y').value=String(item.y/16);rebase();});
  listen($('room-build-cancel'),'click',close);
  listen($('manor-room-builder'),'keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation?.();close();$('manor-room-build').focus?.();}});
  listen($('room-build-apply'),'click',()=>{if($('room-build-apply').disabled||!available())return;const action={id:crypto.randomUUID(),type:'furnish',slot,...read(),by:$('farm-name').value,expectedRevision:revision},submittedEdit=edit;void submit(action).then(result=>{if(result&&open&&submittedEdit===edit)begin(slot);});});
  mode(false);
  return {update(value,isInside){snapshot=value;inside=!!isInside;if(!inside&&open)close();$('manor-room-build').disabled=!available();$('manor-room-build').title=snapshot?.capabilities?.cottageLayout===1?(snapshot.mode==='demo'?'本机示例不与其他访客共享':'免费布置现有 6 件家具，所有兔友共享'):'共享后端尚未升级室内布置';if(open)preview();},place(p){if(!open||!available())return;const item=COTTAGE_FURNITURE[slot];$('room-build-x').value=String(Math.round(p.x/16));$('room-build-y').value=String(['window','fireplace'].includes(item.id)?item.y/16:Math.round(p.y/16));rebase();},close,get active(){return open;},dispose(){close();for(const fn of cleanups)fn();}};
}
