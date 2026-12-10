import {CROPS,TREES,ANIMALS,createWorld,worldView,durationText,farmName} from './world.js?farm-v1';
import {createFarmClient} from './client.js?farm-v1';
const $=id=>document.getElementById(id);let client=null,visible=document.hasFocus(),timer=null,pending=null,connectionError=null,submitting=false,closed=false;
const nodes={plots:[],trees:[],animals:[]};
function feedback(text){$('farm-feedback').textContent=text;}
function build(){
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
  if(!client)return;const snapshot=client.get(),now=snapshot.now,s=worldView(snapshot.state??createWorld(Math.floor(now)),Math.floor(now));
  document.body.dataset.weather=s.weather.kind;document.body.dataset.night=s.weather.night;
  $('farm-clock').textContent=new Date(now).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false,hour:'2-digit',minute:'2-digit'});
  $('farm-weather').textContent=`游戏天气 · ${s.weather.name} · ${s.weather.night?'夜晚':'白天'}`;$('farm-weather-next').textContent=`${durationText(s.weather.nextAt-now)}后切换天气`;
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
    n.art.dataset.stage=e?(e.stage??(e.grown?'ripe':'growing')):'empty';n.image.hidden=!e;if(e)n.image.src=`/assets/farm/art/${e.kind}.svg`;
    n.time.textContent=!e?'准备好，随时可以开始':e.ready?(group==='animals'?`${e.product}已经准备好了`:'成熟啦，大家都可以收获'):group==='animals'&&!e.grown?`还有${durationText(e.adultAt-now)}长大`:`还有${durationText(e.readyAt-now)}${group==='animals'?'准备好礼物':'成熟'}`;
    n.by.textContent=e?`由 ${e.by} ${group==='animals'?'迎接':'种下'}${group==='plots'&&e.watered?' · 已补水':''}`:'所有兔友都可以一起照顾';
    for(const [type,b] of Object.entries(n.buttons)){
      const create=['plant','tree','adopt'].includes(type),labels={plant:'播种',tree:'种树',adopt:'迎接',water:'浇水',harvest:'收菜',fruit:'采果子',feed:'照顾它',collect:'收下礼物'};
      b.textContent=labels[type];b.hidden=create?!!e:!e;b.disabled=!enabled||(!create&&((['harvest','fruit','collect'].includes(type)&&!e?.ready)||(type==='water'&&(e?.ready||(e?.wateredAt!==null&&now-e?.wateredAt<3600000)))||(type==='feed'&&e?.fedAt!==null&&now-e?.fedAt<3600000)));
      b.setAttribute('aria-label',`${labels[type]} · ${slot+1} 号${group==='plots'?'菜地':group==='trees'?'果树':'牧场'}`);
    }
  }
  const list=$('farm-journal');list.replaceChildren();for(const entry of s.journal.slice().reverse()){const li=document.createElement('li');li.textContent=`${new Date(entry.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})} · ${entry.by}：${entry.text}`;list.append(li);}if(!s.journal.length){const li=document.createElement('li');li.textContent='农场还在等第一位兔友。';list.append(li);}
}
async function submit(action){
  if(submitting)return;submitting=true;$('farm-retry').disabled=true;$('farm-retry').hidden=true;
  try{pending=action;const task=client.act(action);render();const result=await task;pending=null;connectionError=null;feedback(result.message||'操作已共享。');}
  catch(e){feedback(e.message+' 未确认成功，可重试同一个操作；不会自动重复扣费。');$('farm-retry').hidden=false;}
  finally{submitting=false;$('farm-retry').disabled=false;render();}
}
$('farm-map').addEventListener('click',event=>{const b=event.target.closest('button[data-type]');if(!b||b.disabled)return;try{const type=b.dataset.type,action={id:crypto.randomUUID(),type,slot:Number(b.dataset.slot),by:farmName($('farm-name').value)};if(['plant','tree','adopt'].includes(type))action.kind=$(type==='plant'?'farm-crop':type==='tree'?'farm-tree':'farm-animal').value;void submit(action);}catch(e){feedback(e.message);}});
$('farm-retry').addEventListener('click',()=>{if(pending)void submit(pending);});
$('farm-demo').addEventListener('click',()=>{try{client.demo();feedback('本机示例已打开：可以先收获成熟样例，再试着种下新作物。');render();schedule();}catch(e){feedback(e.message);}});
async function refresh(){if(!client||closed)return;try{await client.refresh();connectionError=null;}catch(e){connectionError=e.message;}finally{render();schedule();}}
$('farm-refresh').addEventListener('click',refresh);
function schedule(){clearTimeout(timer);timer=null;if(closed||document.hidden||!visible||!client)return;if(client.get().mode==='disconnected')return;timer=setTimeout(()=>void refresh(),30000);}
document.addEventListener('visibilitychange',()=>{schedule();if(!document.hidden&&visible)void refresh();});
window.addEventListener('blur',()=>{visible=false;schedule();});window.addEventListener('focus',()=>{visible=true;void refresh();});
window.addEventListener('pagehide',()=>{closed=true;clearTimeout(timer);});window.addEventListener('pageshow',()=>{closed=false;schedule();});
build();try{const response=await fetch('/assets/farm/config.json?farm-v2',{cache:'no-store'});if(!response.ok)throw Error('农场配置加载失败。');const config=await response.json();if(config.version!==1||!(config.apiBase===null||typeof config.apiBase==='string'))throw Error('农场配置不正确。');let storage=null;try{storage=window.localStorage;}catch{}client=createFarmClient({base:config.apiBase,storage});render();if(config.apiBase)await refresh();schedule();}catch(e){$('farm-sync').textContent=e.message+' 未连接共享服务。';$('farm-demo').disabled=true;$('farm-refresh').disabled=true;}
