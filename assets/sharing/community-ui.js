import {sharingPostHref} from './community-link.js?noticeboard-v1';
import {COMMUNITY_TYPES,validateShare,SharingError} from './community-schema.js?community-v1';
import {loadSharingAPI,createSharingClient} from './community-client.js?noticeboard-v1';

export function mountCommunity(root,{hostWindow=typeof window==='undefined'?null:window,loadAPI=loadSharingAPI,makeClient=createSharingClient}={}){
  if(!root||!hostWindow)return null;const doc=root.ownerDocument,$=id=>doc.getElementById(id);
  const ids=['sharing-personal-tab','sharing-community-tab','sharing-personal','community-panel','community-form','community-fields','community-send','community-consent','community-title','community-creator','community-nickname','community-summary','community-reason','community-link','community-type','community-list','community-filter','community-refresh','community-prev','community-next','community-page','community-status','community-list-status','community-admin-form','community-token','community-admin-status','community-admin-logout','community-delete-retry','community-demo'];
  const nodes=Object.fromEntries(ids.map(id=>[id,$(id)]));if(Object.values(nodes).some(n=>!n))return null;const n=id=>nodes[id],cleanups=[];
  let disposed=false,active=false,client=null,connected=false,connecting=null,type='all',page=1,result=null,readRevision=0,loading=false,writing=false,draft=null,uncertain=false,token='',authRevision=0,deleting=false,deleteCommand=null;
  const on=(target,event,fn)=>{target.addEventListener(event,fn);cleanups.push(()=>target.removeEventListener(event,fn));};
  const say=text=>{n('community-status').textContent=text;};
  const layout=()=>doc.dispatchEvent(new hostWindow.CustomEvent('arcade:doodle-layout'));
  const visible=()=>!disposed&&active&&!root.hidden&&!doc.hidden;
  const uuid=()=>{if(!hostWindow.crypto?.randomUUID)throw new SharingError('当前浏览器不能安全生成投稿编号，请换用现代浏览器。');return hostWindow.crypto.randomUUID();};
  function controls(){
    n('community-fields').disabled=!connected||writing||uncertain;n('community-send').disabled=!connected||writing||!n('community-consent').checked;
    n('community-send').textContent=writing?'正在发布…':uncertain?'用原编号重试发布':'公开分享 →';
    n('community-refresh').disabled=loading;n('community-prev').disabled=loading||page<=1;n('community-next').disabled=loading||!result||page>=result.pages;
    n('community-delete-retry').hidden=!deleteCommand||!token;n('community-delete-retry').disabled=deleting;
    n('community-admin-logout').hidden=!token;n('community-token').disabled=!!token;
  }
  function el(tag,cls,text){const e=doc.createElement(tag);e.className=cls;if(text!==undefined)e.textContent=text;return e;}
  function render(){
    if(disposed)return;const cards=(result?.items??[]).map(s=>{
      const card=el('article',`sharing-card sharing-card--${s.type}`),body=el('div','sharing-card-body');
      body.append(el('span','community-badge',COMMUNITY_TYPES[s.type]+' · 兔友分享'),el('h3','',s.title));
      const date=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s.createdAt));
      body.append(el('p','sharing-creator',`${s.creator?s.creator+' / ':''}${s.nickname} · ${date}`),el('p','community-text',s.summary));
      if(s.reason){const details=el('details','community-reason'),heading=el('summary','','看看推荐理由');details.append(heading,el('p','community-text',s.reason));body.append(details);}
      if(s.link){const a=el('a','sharing-source','作品来源 ↗（新窗口）');a.href=s.link;a.target='_blank';a.rel='noopener noreferrer';body.append(a);}
      const permalink=el('a','sharing-source','打开推荐纸条 →');permalink.href=sharingPostHref(s.id);body.append(permalink);
      if(token){const button=el('button','community-delete','站长删除…');button.type='button';button.dataset.deleteShare=s.id;button.disabled=deleting||!!deleteCommand;body.append(button);}
      card.append(body);return card;
    });n('community-list').replaceChildren(...cards);
    n('community-page').textContent=result?`第 ${page} / ${result.pages} 页 · 共 ${result.total} 条`:'尚未读取';controls();layout();
  }
  async function refresh(){
    const revision=++readRevision,selectedType=type,selectedPage=page;loading=true;controls();n('community-list-status').textContent='正在读取大家的分享…';
    try{if(!client||!connected)throw new SharingError('公共分享尚未连接，请点刷新重新连接。',503);const r=await client.list(selectedType,selectedPage);if(disposed||revision!==readRevision)return;result=r;page=r.page;render();n('community-list-status').textContent=r.total?'昵称由访客填写，并非身份认证。':'书架还空着，来分享第一部喜欢的作品吧。';}
    catch(e){if(!disposed&&revision===readRevision){n('community-list-status').textContent=e.message+' 已显示的内容可能不是最新。';}}
    finally{if(!disposed&&revision===readRevision){loading=false;controls();}}
  }
  async function connect(){
    if(connected){await refresh();return;}if(connecting)return connecting;
    connecting=(async()=>{try{const api=await loadAPI({fetcher:hostWindow.fetch.bind(hostWindow),pageURL:hostWindow.location.href});if(disposed)return;client=makeClient(api,{fetcher:hostWindow.fetch.bind(hostWindow)});const health=await client.health();if(disposed)return;if(!health.ready)throw new SharingError('公共分享尚未启用。',503);connected=true;say('小说、动画、游戏都可以分享；确认后直接公开，不需要账号。');await refresh();}catch(e){if(!disposed)say(e.message+' 站长精选仍可浏览；不会改为仅本机保存。');}finally{connecting=null;if(!disposed)controls();}})();return connecting;
  }
  function logout(){authRevision++;token='';n('community-token').value='';n('community-token').disabled=false;n('community-admin-status').textContent='管理密钥只在本页内存使用，离开分区或切后台即清除。';render();}
  function audience(shared){active=shared;n('sharing-personal').hidden=shared;n('community-panel').hidden=!shared;n('sharing-personal-tab').setAttribute('aria-pressed',String(!shared));n('sharing-community-tab').setAttribute('aria-pressed',String(shared));doc.dispatchEvent(new hostWindow.CustomEvent('sharing:audience-change',{detail:{shared}}));if(!shared)logout();else void connect();layout();}
  async function send(event){
    event.preventDefault();if(!visible()||!connected||writing||!n('community-consent').checked)return;
    try{if(!uncertain){draft=validateShare({version:1,id:uuid(),type:n('community-type').value,title:n('community-title').value,creator:n('community-creator').value,nickname:n('community-nickname').value,summary:n('community-summary').value,reason:n('community-reason').value,link:n('community-link').value});}if(!draft)throw new SharingError('缺少原稿，请重新填写。');writing=true;controls();say('正在公开发布，请稍等…');
      const receipt=await client.post(draft);if(disposed)return;
      n('community-form').reset();draft=null;uncertain=false;type='all';page=1;n('community-filter').value=type;say(receipt.replay?'原编号的分享已经发布过了，没有重复创建；如已被站长删除，不会恢复。':'分享成功！大家现在都能看到你的推荐。');
      // Publication is confirmed independently of a subsequent listing failure.
      await refresh();
    }catch(e){if(!disposed){uncertain=!!draft&&(!Number.isInteger(e.status)||e.status>=500||e.status===408);if(!uncertain)draft=null;say(e.message+(uncertain?' 原稿已锁定，请用同一编号重试，避免重复分享。':''));}}
    finally{if(!disposed){writing=false;controls();}}
  }
  async function remove(){
    if(!visible()||!token||!deleteCommand||deleting)return;deleting=true;render();try{await client.remove(deleteCommand,token);if(disposed)return;deleteCommand=null;n('community-admin-status').textContent='已删除所选分享，无法恢复。';await refresh();}
    catch(e){if(!disposed){n('community-admin-status').textContent=e.message;if(Number.isInteger(e.status)&&e.status<500&&e.status!==408)deleteCommand=null;}}
    finally{if(!disposed){deleting=false;render();}}
  }
  on(n('sharing-personal-tab'),'click',()=>audience(false));on(n('sharing-community-tab'),'click',()=>audience(true));
  on(n('community-refresh'),'click',()=>{void (connected?refresh():connect());});
  on(n('community-filter'),'change',()=>{type=n('community-filter').value;page=1;result=null;render();void refresh();});
  for(const [id,delta] of [['community-prev',-1],['community-next',1]])on(n(id),'click',()=>{if(n(id).disabled)return;page+=delta;void refresh();});
  on(n('community-consent'),'change',controls);on(n('community-form'),'submit',event=>{void send(event);});
  on(n('community-admin-form'),'submit',async event=>{event.preventDefault();if(!visible()||!connected||token)return;const candidate=n('community-token').value.trim(),revision=++authRevision;
    if(!/^[a-f0-9]{64}$/.test(candidate)){n('community-admin-status').textContent='请输入有效的站长密钥。';return;}
    n('community-admin-status').textContent='正在验证站长权限…';try{await client.list('all',1,candidate);if(revision!==authRevision||!visible())return;token=candidate;n('community-token').value='';n('community-admin-status').textContent='站长管理已开启。删除需要再次确认。';render();}catch(e){if(revision===authRevision&&!disposed){n('community-token').value='';n('community-admin-status').textContent=e.message;}}
  });
  on(n('community-admin-logout'),'click',logout);
  on(n('community-list'),'click',event=>{const button=event.target?.closest?.('[data-delete-share]');if(!button||!n('community-list').contains(button)||!token||deleting||deleteCommand)return;const s=result?.items.find(v=>v.id===button.dataset.deleteShare);if(!s||!hostWindow.confirm(`确认永久删除《${s.title}》的这条分享？无法恢复，其他作品不受影响。`))return;try{deleteCommand={version:1,id:uuid(),postId:s.id,revision:s.revision};void remove();}catch(e){n('community-admin-status').textContent=e.message;}});
  on(n('community-delete-retry'),'click',()=>{void remove();});
  on(doc,'visibilitychange',()=>{if(doc.hidden)logout();});on(doc,'site:section-change',event=>{if(event.detail?.view!=='sharing'){readRevision++;loading=false;logout();}});on(hostWindow,'pagehide',()=>{readRevision++;logout();});
  const url=new URL(hostWindow.location.href);n('community-demo').hidden=!(url.searchParams.get('mailbox-demo')==='1'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname));
  controls();return {get draft(){return draft;},get uncertain(){return uncertain;},get results(){return result;},dispose(){if(disposed)return;disposed=true;authRevision++;readRevision++;token='';draft=null;for(const cleanup of cleanups)cleanup();n('community-token').value='';n('community-fields').disabled=true;n('community-send').disabled=true;}};
}
if(typeof document!=='undefined')mountCommunity(document.getElementById('sharing-corner'));
