import {mountCottageEditor} from './cottage-editor.js?furnish-v1';
import {COTTAGE_FURNITURE} from './cottage.js?cottage-life-v1';
import {validateDecorations} from './decorations.js?decorations-v1';
import {mountDecorationEditor} from './decoration-ui.js?furnish-v1';
import {animalLifeLabel} from './animal-life.js?decorations-v1';
import {animalArtPath} from './animal-visual.js?decorations-v1';
import {validateLayout,targetsForLayout} from './layout.js?decorations-v1';
import {ESTATE_VIEW,targetAnchor} from './estate-map.js?decorations-v1';
import {validateRealWeather} from './weather.js';
import {MANOR,MANOR_TARGETS,manorTarget} from './manor-map.js?decorations-v1';
import {mountManorGame} from './manor-game.js?cottage-life-v1';
import {CROPS,TREES,ANIMALS,createWorld,worldView,durationText,farmName} from './world.js?furnish-v1';
import {createFarmClient} from './client.js?furnish-v1';
const $=id=>document.getElementById(id);let client=null,visible=document.hasFocus(),timer=null,pending=null,connectionError=null,submitting=false,closed=false;
const nodes={plots:[],trees:[],animals:[]};
let demoNight=false;let planning=false;let decorator=null;let manor=null,roomEditor=null,selected=manorTarget('plots',0);const targetButtons=new Map(),selectedButtons={};
function feedback(text){$('farm-feedback').textContent=text;}
function build(){
  for(const t of MANOR_TARGETS){const b=document.createElement('button');b.type='button';b.className='manor-object';b.dataset.group=t.group;b.dataset.slot=t.slot;b.style&&Object.assign(b.style,{left:`${t.x/MANOR.width*100}%`,top:`${t.y/MANOR.height*100}%`,width:`${t.width/MANOR.width*100}%`,height:`${t.height/MANOR.height*100}%`});b.setAttribute('aria-label',`选择 ${t.slot+1} 号${t.group==='plots'?'菜地':t.group==='trees'?'果树':'牧场'}`);b.addEventListener('click',()=>{if(manor)manor.select(t);else chooseManor(t);});$('manor-targets').append(b);targetButtons.set(`${t.group}:${t.slot}`,b);}
  for(const type of ['plant','water','harvest','tree','fruit','adopt','feed','collect']){const b=document.createElement('button');b.type='button';b.dataset.type=type;selectedButtons[type]=b;$('manor-selected-actions').append(b);}

  for(const [id,types] of [['farm-crop',CROPS],['farm-tree',TREES],['farm-animal',ANIMALS]])for(const [key,item] of Object.entries(types)){const o=document.createElement('option');o.value=key;o.textContent=`${item.name} · ${item.cost} 币 · ${item.hours} 小时`;$(id).append(o);}
  for(const [group,count] of [['plots',12],['trees',4],['animals',4]])for(let slot=0;slot<count;slot++){
    const card=document.createElement('article');card.className='farm-tile';const number=document.createElement('span');number.className='tile-number';number.textContent=`${group==='plots'?'PATCH':group==='trees'?'TREE':'FRIEND'} ${String(slot+1).padStart(2,'0')}`;
    const title=document.createElement('h3'),art=document.createElement('div');art.className='farm-art';const image=document.createElement('img');image.width=80;image.height=80;image.alt='';art.append(image);
    const time=document.createElement('p');time.className='tile-time';const by=document.createElement('p');by.className='tile-by';const actions=document.createElement('div');actions.className='tile-actions';
    const buttons={};for(const type of group==='plots'?['plant','water','harvest']:group==='trees'?['tree','fruit']:['adopt','feed','collect']){const b=document.createElement('button');b.type='button';b.dataset.type=type;b.dataset.group=group;b.dataset.slot=slot;buttons[type]=b;actions.append(b);}
    card.append(number,title,art,time,by,actions);$('farm-'+group).append(card);nodes[group].push({card,title,art,image,time,by,buttons});
  }
}
function render(){
  if(!client)return;const snapshot=client.get(),now=snapshot.now,s=worldView(snapshot.state??createWorld(Math.floor(now)),Math.floor(now),{realWeather:true});
  let live=null;try{if(snapshot.realWeather?.current)live=validateRealWeather(snapshot.realWeather.current,Math.floor(now));}catch{}
  const zone=live?.timeZone??'Asia/Shanghai',hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',hourCycle:'h23'}).format(now));
  s.weather=live?{...live,name:{sunny:'晴朗',cloudy:'多云',rain:'降雨',snow:'降雪'}[live.kind]}:{kind:'unknown',night:snapshot.mode==='demo'?demoNight:hour<7||hour>=19};
  $('manor-demo-night').hidden=snapshot.mode!=='demo';
  document.body.dataset.weather=s.weather.kind;document.body.dataset.night=s.weather.night;
  $('farm-clock-zone').textContent=`${new Date(now).toLocaleDateString('zh-CN',{timeZone:zone,month:'long',day:'numeric'})} · ${zone}`;
  $('farm-clock').textContent=new Date(now).toLocaleTimeString('zh-CN',{timeZone:zone,hour12:false,hour:'2-digit',minute:'2-digit'});
  $('farm-weather').textContent=live?`${live.location} · ${s.weather.name} · ${Math.round(live.temperature)}°C`:'真实天气 · '+(snapshot.mode==='demo'?(demoNight?'本机夜色预览（非真实天气）':'本机示例不读取天气'):snapshot.realWeather?.status==='unconfigured'?'尚未指定庄园城市':'暂时无法获取');$('farm-weather-next').textContent=live?`${live.stale?'缓存天气 · ':''}Open-Meteo 估算 · 更新于 ${new Date(live.observedAt).toLocaleTimeString('zh-CN',{timeZone:zone,hour:'2-digit',minute:'2-digit'})}`:'不读取访客定位；不会用随机天气冒充实况';
  const connected=!!snapshot.state,enabled=connected&&!snapshot.busy;
  $('farm-mode').textContent=snapshot.mode==='shared'?'兔友共享农牧场':snapshot.mode==='demo'?'本机试种 · 不与其他访客共享':'尚未连接共享服务';
  $('farm-refresh').disabled=snapshot.mode!=='shared'||snapshot.busy;$('farm-demo').hidden=snapshot.mode==='shared'||snapshot.mode==='demo';
  for(const [id,value] of [['coins',s.coins],['harvests',s.harvests],['revision',s.revision]])$('farm-'+id).textContent=connected?String(value):'—';
  if(snapshot.mode==='disconnected')$('farm-sync').textContent='共享服务尚未配置；本机试种只保存在当前浏览器，不上传 GitHub，也不与其他访客共享。';
  else if(snapshot.mode==='demo')$('farm-sync').textContent=snapshot.persistent?'本机试种：只保存在当前浏览器，不上传 GitHub。新种植仍按真实时间成长。':'本机试种：浏览器存储不可用，仅本次页面有效；不上传 GitHub。';
  else if(snapshot.mode==='shared'&&connectionError)$('farm-sync').textContent=connectionError+' 共享连接失败，不会切换成本机试种。';
  else if(snapshot.mode==='shared'&&connected){const b=snapshot.backup;$('farm-sync').textContent=b?.status==='synced'?`共享进度已归档到 GitHub · 版本 ${b.revision}`:b?.status==='error'?'操作已保存在共享后端，但 GitHub 归档失败；站长需要检查配置。':'操作即时共享，GitHub 归档待同步。';}
  for(const group of ['plots','trees','animals'])for(let slot=0;slot<s[group].length;slot++){
    const e=s[group][slot],n=nodes[group][slot];n.card.dataset.ready=String(!!e?.ready);n.title.textContent=e?e.name:group==='plots'?'空地，等一颗种子':group==='trees'?'空位，种一棵果树':'空位，迎接小伙伴';
    n.art.dataset.stage=e?(e.stage??(e.grown?'ripe':'growing')):'empty';n.image.hidden=!e;if(e){n.image.dataset.storybook=String(!!animalArtPath(e.kind));n.image.src=new URL(animalArtPath(e.kind)??`./art/${e.kind}.svg`,import.meta.url).href;}
    n.time.textContent=!e?'准备好，随时可以开始':e.ready?(group==='animals'?`${e.product}已经准备好了`:'成熟啦，大家都可以收获'):group==='animals'&&!e.grown?`还有${durationText(e.adultAt-now)}长大`:`还有${durationText(e.readyAt-now)}${group==='animals'?'准备好礼物':'成熟'}`;
    n.by.textContent=e?`由 ${e.by} ${group==='animals'?'迎接':'种下'}${group==='plots'&&e.watered?' · 已补水':''}${group==='animals'?' · '+animalLifeLabel(e.kind,s.weather.night):''}`:'所有兔友都可以一起照顾';
    for(const [type,b] of Object.entries(n.buttons)){
      const create=['plant','tree','adopt'].includes(type),labels={plant:'播种',tree:'种树',adopt:'迎接',water:'浇水',harvest:'收菜',fruit:'采果子',feed:'照顾它',collect:'收下礼物'};
      b.textContent=labels[type];b.hidden=create?!!e:!e;b.disabled=!enabled||(!create&&((['harvest','fruit','collect'].includes(type)&&!e?.ready)||(type==='water'&&(e?.ready||(e?.wateredAt!==null&&now-e?.wateredAt<3600000)))||(type==='feed'&&e?.fedAt!==null&&now-e?.fedAt<3600000)));
      b.setAttribute('aria-label',`${labels[type]} · ${slot+1} 号${group==='plots'?'菜地':group==='trees'?'果树':'牧场'}`);
    }
  }
  renderManor(s,snapshot);decorator?.update(snapshot);if(planning)updateDraft();renderRoom(snapshot);
  const list=$('farm-journal');list.replaceChildren();for(const entry of s.journal.slice().reverse()){const li=document.createElement('li');li.textContent=`${new Date(entry.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})} · ${entry.by}：${entry.text}`;list.append(li);}if(!s.journal.length){const li=document.createElement('li');li.textContent='农场还在等第一位兔友。';list.append(li);}
}
function chooseManor(target){selected=targetsForLayout(client?.get().state?.layout).find(t=>t.group===target.group&&t.slot===target.slot)??target;if(planning){$('manor-build-type').value=selected.group==='animals'?'rehome':'move';loadDraft();}render();}
function renderManor(state,snapshot){
  const targets=targetsForLayout(state.layout);selected=targets.find(t=>t.group===selected.group&&t.slot===selected.slot)??selected;
  const e=state[selected.group][selected.slot],source=nodes[selected.group][selected.slot];
  $('manor-selected-label').textContent=`${selected.group==='plots'?'菜园':selected.group==='trees'?'果园':'牧场'} · ${selected.slot+1} 号`;
  $('manor-selected-title').textContent=source.title.textContent;
  $('manor-selected-time').textContent=source.time.textContent;$('manor-selected-by').textContent=source.by.textContent;
  const art=$('manor-selected-art');art.hidden=!e;if(e){art.dataset.storybook=String(!!animalArtPath(e.kind));art.src=new URL(animalArtPath(e.kind)??`./art/${e.kind}.svg`,import.meta.url).href;}
  if(selected.group==='animals')$('manor-selected-by').textContent+=` · ${selected.zone===0?'花间牧场':'暖阳牧场'}（${selected.zone+1} 区）`;
  for(const [type,b] of Object.entries(selectedButtons)){const original=source.buttons[type];b.hidden=!original||original.hidden;b.disabled=!original||original.disabled;b.textContent=original?.textContent||'';b.dataset.group=selected.group;b.dataset.slot=selected.slot;b.setAttribute('aria-label',original?.getAttribute?.('aria-label')??`${b.textContent} · ${selected.slot+1} 号`);}
  for(const target of targets){const b=targetButtons.get(`${target.group}:${target.slot}`),entry=state[target.group][target.slot];const point=targetAnchor(target);b.style&&Object.assign(b.style,{left:`${(point.x-18)/ESTATE_VIEW.width*100}%`,top:`${(point.y-9)/ESTATE_VIEW.height*100}%`,width:`${36/ESTATE_VIEW.width*100}%`,height:`${32/ESTATE_VIEW.height*100}%`});b.textContent=target.group==='animals'?`${target.slot+1} ♡`:String(target.slot+1);b.setAttribute('aria-pressed',String(target.group===selected.group&&target.slot===selected.slot));b.dataset.ready=String(!!entry?.ready);b.title=`${target.slot+1} 号${target.group==='plots'?'菜地':target.group==='trees'?'果树':'牧场'} · ${entry?.name??'等你来照顾'}`;}
  $('manor-build-apply').disabled=!snapshot.state||snapshot.busy||snapshot.capabilities?.layout!==1;
  $('manor-build-note').textContent=snapshot.capabilities?.layout===1?'规划免费，保留作物与动物成长；冲突时不会覆盖其他兔友的修改。':'共享后端尚未升级布局功能；可用本机试建体验，不会改动公共庄园。';
  manor?.update(state,decorator?.active?{group:'decorations',slot:decorator.selectedSlot}:selected);
}
async function submit(action){
  if(submitting)return;submitting=true;$('farm-retry').disabled=true;$('farm-retry').hidden=true;
  try{pending=action;const task=client.act(action);render();const result=await task;pending=null;connectionError=null;feedback(result.message||'操作已共享。');return result;}
  catch(e){feedback(e.message+' 未确认成功，可重试同一个操作；不会自动重复扣费。');$('farm-retry').hidden=false;}
  finally{submitting=false;$('farm-retry').disabled=false;render();}
}
function operate(event){const b=event.target.closest('button[data-type]');if(!b||b.disabled)return;try{const type=b.dataset.type,action={id:crypto.randomUUID(),type,slot:Number(b.dataset.slot),by:farmName($('farm-name').value)};if(['plant','tree','adopt'].includes(type))action.kind=$(type==='plant'?'farm-crop':type==='tree'?'farm-tree':'farm-animal').value;void submit(action);}catch(e){feedback(e.message);}}
$('farm-map').addEventListener('click',operate);$('manor-selected-actions').addEventListener('click',operate);
$('farm-retry').addEventListener('click',()=>{if(pending)void submit(pending);});
$('farm-demo').addEventListener('click',()=>{try{client.demo();feedback('本机示例已打开：可以先收获成熟样例，再试着种下新作物。');render();schedule();}catch(e){feedback(e.message);}});
async function refresh(){if(!client||closed)return;try{await client.refresh();connectionError=null;}catch(e){connectionError=e.message;}finally{render();schedule();}}
$('farm-refresh').addEventListener('click',refresh);
function schedule(){clearTimeout(timer);timer=null;if(closed||document.hidden||!visible||!client)return;if(client.get().mode==='disconnected')return;timer=setTimeout(()=>void refresh(),30000);}
document.addEventListener('visibilitychange',()=>{schedule();if(!document.hidden&&visible)void refresh();});
window.addEventListener('blur',()=>{visible=false;schedule();});window.addEventListener('focus',()=>{visible=true;void refresh();});
window.addEventListener('pagehide',()=>{closed=true;clearTimeout(timer);});window.addEventListener('pageshow',()=>{closed=false;schedule();});
build();
const canvas=$('manor-canvas'),outdoorCanvasLabel=canvas.getAttribute('aria-label');if(typeof canvas.getContext==='function'){
  manor=mountManorGame(canvas,{onSelect:chooseManor,onRoomChange:()=>render(),onLife:state=>{$('manor-room-life').setAttribute('aria-pressed',String(state.enabled));$('manor-room-life').textContent=`小兔自主生活：${state.enabled?'开':'关'}`;$('manor-room-life-note').textContent=!state.enabled?'自主生活已关闭；仍可手动散步和家具互动。':state.paused?'场景动画已关闭，自主生活暂停；仍可手动互动。':state.message+' 只是本页生活动作，不改变公共存档。';},onRoomPlace:p=>roomEditor?.place(p),onFurnishingCancel:()=>roomEditor?.close(),onFurniture:item=>{$('manor-room-note').textContent=roomEditor?.active?'布置中，小兔会原地等你。金色框是预览，不会自动保存。':item?.message??'小兔正在屋里散步。点击家具，可以坐下看书或休息。';},onDecorationSelect:slot=>decorator?.select(slot),onPlace:p=>decorator?.active?decorator.place(p):placeDraft(p),onEffects:enabled=>{$('manor-effects').setAttribute('aria-pressed',String(enabled));$('manor-effects').textContent=`场景动画：${enabled?'开':'关'}`;},onHint:text=>{$('manor-hint').textContent=text;},now:()=>client?.get().now??Date.now()});
  if(!manor){$('manor-hint').textContent='浏览器无法显示场景，仍可使用列表操作。';$('manor-targets').hidden=true;}
}
function loadDraft(){const typeValue=$('manor-build-type').value;$('manor-build-position').hidden=typeValue==='rehome';$('manor-build-size').hidden=typeValue!=='pasture';const s=client?.get().state;if(!s)return;const layout=validateLayout(s.layout),type=$('manor-build-type').value,zone=Number($('manor-build-zone').value)||0,p=type==='pasture'?layout.pastures[zone]:selected;
  $('manor-build-x').value=String(Math.round(p.x/16));$('manor-build-y').value=String(Math.round(p.y/16));$('manor-build-w').value=String(Math.round((p.width??112)/16));$('manor-build-h').value=String(Math.round((p.height??144)/16));updateDraft();}
function draftAction(){const snapshot=client.get(),type=$('manor-build-type').value,zone=Number($('manor-build-zone').value)||0;const action={id:crypto.randomUUID(),type,slot:type==='pasture'?zone:selected.slot,by:farmName($('farm-name').value),expectedRevision:snapshot.state.revision};
  if(type==='rehome'){if(selected.group!=='animals')throw Error('先选择想换区的动物伙伴。');action.zone=zone;return action;}
  for(const key of ['x','y'])action[key]=Number($('manor-build-'+key).value)*16;
  if(type==='move'){if(!['plots','trees'].includes(selected.group))throw Error('先选择要移动的菜地或果树。');action.group=selected.group;}else{action.width=Number($('manor-build-w').value)*16;action.height=Number($('manor-build-h').value)*16;}return action;}
function updateDraft(){if(!planning||!client?.get().state)return;$('manor-build-apply').disabled=true;const snapshot=client.get(),canApply=!snapshot.busy&&snapshot.capabilities?.layout===1;let rect=null;try{const a=draftAction(),l=validateLayout(client.get().state.layout);if(a.type==='rehome'){l.animalZones[a.slot]=a.zone;validateLayout(l);validateDecorations(snapshot.state.decorations,l);$('manor-build-apply').disabled=!canApply;manor?.setPreview(null);feedback(`准备让 ${a.slot+1} 号伙伴搬入 ${a.zone+1} 号散养区。`);return;}
  rect={x:a.x,y:a.y,width:a.type==='pasture'?a.width:selected.width,height:a.type==='pasture'?a.height:selected.height,valid:false};if(a.type==='move')l[a.group][a.slot]={x:a.x,y:a.y};else l.pastures[a.slot]={x:a.x,y:a.y,width:a.width,height:a.height};validateLayout(l);validateDecorations(snapshot.state.decorations,l);rect.valid=true;$('manor-build-apply').disabled=!canApply;feedback('浅金色是预览位置；点击「确认规划」才保存。');}catch(e){feedback(e.message);}manor?.setPreview(rect);}
function placeDraft(p){if(!planning)return;$('manor-build-x').value=String(Math.round(p.x/16));$('manor-build-y').value=String(Math.round(p.y/16));updateDraft();}
$('manor-plan').addEventListener('click',()=>{if(manor?.indoors)return;decorator?.close();planning=!planning;$('manor-plan').setAttribute('aria-pressed',String(planning));$('manor-plan').textContent=planning?'结束规划':'规划庄园';$('manor-builder').hidden=!planning;manor?.setPlanning(planning);if(planning){$('manor-build-type').value=selected.group==='animals'?'rehome':'move';loadDraft();}else{manor?.setPreview(null);feedback('回到散步模式，未确认的预览不会保存。');}});
for(const id of ['manor-build-type','manor-build-zone'])$(id).addEventListener('change',loadDraft);
for(const id of ['manor-build-x','manor-build-y','manor-build-w','manor-build-h'])$(id).addEventListener('input',updateDraft);
$('manor-build-apply').addEventListener('click',()=>{if($('manor-build-apply').disabled)return;try{void submit(draftAction());}catch(e){feedback(e.message);}});
decorator=mountDecorationEditor({submit,onMode:active=>{if(active){planning=false;$('manor-plan').setAttribute('aria-pressed','false');$('manor-plan').textContent='规划庄园';$('manor-builder').hidden=true;}manor?.setPlanning(active);if(!active&&client)render();},onPreview:value=>manor?.setPreview(value),onSelect:slot=>manor?.selectDecoration(slot)});
roomEditor=mountCottageEditor({submit,onMode:active=>{manor?.setFurnishing(active);$('manor-room-panel').dataset.furnishing=String(active);$('manor-room-actions').hidden=active;for(const b of $('manor-room-actions').children)b.disabled=active;for(const b of $('manor-dpad').children)b.disabled=active;if(manor?.indoors){canvas.setAttribute('aria-label',roomCanvasLabel(active));$('manor-room-note').textContent=active?'布置中，小兔会原地等你。金色框是预览，不会自动保存。':'点击家具可以休息；移动会结束动作。';$('manor-hint').textContent=active?'点地板给选中的家具预览位置；确认才保存，Escape 先取消布置。':'点击家具或方向键散步；Escape 回到庄园。';}},onPreview:value=>manor?.setRoomPreview(value)});
function roomCanvasLabel(editing){return editing?'小兔之家布置模式：点击地板预览家具位置；确认才保存；Escape 取消布置并留在屋里。':'小兔之家：点击家具互动，点击地板或用方向键 / WASD 散步；地图获得焦点时按 Escape 回到庄园。';}
function renderRoom(snapshot){
  const indoors=!!manor?.indoors;canvas.setAttribute('aria-label',indoors?roomCanvasLabel(!!roomEditor?.active):outdoorCanvasLabel??'庄园地图：点击小路散步，点击小屋门口进入室内。');$('manor-home').disabled=!manor||!snapshot?.state;$('manor-home').textContent=indoors?'回到庄园':'进入小兔之家';$('manor-home').setAttribute('aria-pressed',String(indoors));
  $('manor-room-life').disabled=!manor||!snapshot?.state;
  $('manor-outdoor-inspect').hidden=indoors;$('manor-room-panel').hidden=!indoors;$('manor-targets').hidden=indoors||!manor;$('manor-plan').disabled=indoors;
  roomEditor?.update(snapshot,indoors);
  if(indoors){$('manor-decorate').disabled=true;const label=$('farm-weather').textContent;$('manor-room-weather').textContent=`窗外 · ${label}`;}
}
function toggleHome(){if(!manor||!client?.get().state)return;if(!manor.indoors){decorator?.close();planning=false;$('manor-builder').hidden=true;$('manor-plan').setAttribute('aria-pressed','false');$('manor-plan').textContent='规划庄园';$('manor-room-note').textContent='点击家具，或者选择下面的小动作。移动会结束休息。';}roomEditor?.close();manor.setRoom(!manor.indoors);}
for(const item of COTTAGE_FURNITURE){const b=document.createElement('button');b.type='button';b.dataset.furniture=item.id;b.textContent={bed:'躺下休息',desk:'坐下看书',fireplace:'暖暖爪子',bookshelf:'翻翻书架',window:'看看窗外',rug:'地毯上坐坐'}[item.id];b.addEventListener('click',()=>manor?.interactFurniture(item.id));$('manor-room-actions').append(b);}
$('manor-room-panel').addEventListener('keydown',event=>{if(event.key==='Escape'&&manor?.indoors){event.preventDefault();if(roomEditor?.active)roomEditor.close();else manor.setRoom(false);$('manor-home').focus?.();}});
$('manor-room-life').addEventListener('click',()=>{if(!$('manor-room-life').disabled)manor?.setLife($('manor-room-life').getAttribute('aria-pressed')!=='true');});
$('manor-home').addEventListener('click',toggleHome);$('manor-room-exit').addEventListener('click',()=>{roomEditor?.close();if(manor?.indoors)manor.setRoom(false);});
$('manor-demo-night').addEventListener('click',()=>{if(client?.get().mode!=='demo')return;demoNight=!demoNight;$('manor-demo-night').setAttribute('aria-pressed',String(demoNight));$('manor-demo-night').textContent=demoNight?'回到白天示例':'试看片刻夜色';render();});
$('manor-effects').addEventListener('click',()=>{const enabled=$('manor-effects').getAttribute('aria-pressed')!=='true';$('manor-effects').setAttribute('aria-pressed',String(enabled));$('manor-effects').textContent=`场景动画：${enabled?'开':'关'}`;manor?.setEffects(enabled);});
if(typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches){$('manor-effects').setAttribute('aria-pressed','false');$('manor-effects').textContent='场景动画：关';}
$('manor-dpad').addEventListener('click',event=>{const b=event.target.closest('button[data-manor-direction]');if(b)manor?.move(b.dataset.manorDirection);});
const params=typeof window.location==='object'?new URLSearchParams(window.location.search):new URLSearchParams();
if(params.get('embed')==='1')document.body.dataset.embed='true';
try{const response=await fetch(new URL('./config.json?estate-v2',import.meta.url).href,{cache:'no-store'});if(!response.ok)throw Error('农场配置加载失败。');const config=await response.json();if(config.version!==1||!(config.apiBase===null||typeof config.apiBase==='string'))throw Error('农场配置不正确。');let storage=null;try{storage=window.localStorage;}catch{}client=createFarmClient({base:params.get('demo')==='1'?null:config.apiBase,storage});if(params.get('demo')==='1')client.demo();render();if(params.get('demo')!=='1'&&config.apiBase)await refresh();schedule();}catch(e){$('farm-sync').textContent=e.message+' 未连接共享服务。';$('farm-demo').disabled=true;$('farm-refresh').disabled=true;}
