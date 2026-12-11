import {COMMUNITY_TYPES,shareId,validatePublicShare} from './community-schema.js?community-v1';
import {loadSharingAPI,createSharingClient} from './community-client.js?noticeboard-v1';
import {sharingPostId,sharingPostHref} from './community-link.js?noticeboard-v1';

/** Fetch a single still-public recommendation, independent of shelf pagination and drafts. */
export function mountCommunityDetail(root,{hostWindow=typeof window==='undefined'?null:window,loadAPI=loadSharingAPI,makeClient=createSharingClient}={}){
  if(!root||!hostWindow)return null;const doc=root.ownerDocument,$=id=>doc.getElementById(id);
  const ids=['community-detail-dialog','community-detail-close','community-detail-title','community-detail-meta','community-detail-status','community-detail-body','community-detail-summary','community-detail-reason','community-detail-reason-text','community-detail-source','community-detail-permalink','community-detail-retry','community-status','sharing-community-tab'];
  const nodes=Object.fromEntries(ids.map(id=>[id,$(id)]));if(Object.values(nodes).some(n=>!n))return null;const n=id=>nodes[id],dialog=n('community-detail-dialog'),cleanups=[];
  let disposed=false,suspended=false,opened=false,currentId=null,revision=0,client=null,opener=null;
  const modal=typeof dialog.showModal==='function',on=(target,event,fn)=>{target.addEventListener(event,fn);cleanups.push(()=>target.removeEventListener(event,fn));};
  const visible=()=>!disposed&&!suspended&&!doc.hidden&&!root.hidden;
  const isOpen=()=>modal?dialog.open:opened;
  if(!modal){dialog.dataset.nonmodal='true';dialog.setAttribute('role','dialog');}
  const layout=()=>doc.dispatchEvent(new hostWindow.CustomEvent('arcade:doodle-layout'));
  function clear(){n('community-detail-body').hidden=true;n('community-detail-title').textContent='兔友的推荐纸条';n('community-detail-meta').textContent='';n('community-detail-summary').textContent='';n('community-detail-reason-text').textContent='';n('community-detail-reason').open=false;n('community-detail-source').hidden=true;n('community-detail-source').removeAttribute('href');n('community-detail-permalink').hidden=true;n('community-detail-permalink').removeAttribute('href');n('community-detail-retry').hidden=true;}
  function dismiss(restore=false){
    revision++;currentId=null;const previous=opener;opener=null;
    if(isOpen()){opened=false;if(modal)dialog.close();else dialog.removeAttribute('open');}clear();
    if(restore&&visible())(previous?.isConnected&&!previous.closest('[hidden]')?previous:n('sharing-community-tab')).focus({preventScroll:true});layout();
  }
  async function read(id){
    const token=++revision;clear();n('community-detail-status').textContent='正在重新确认这条公开推荐…';
    try{
      if(!client){const api=await loadAPI({fetcher:hostWindow.fetch.bind(hostWindow),pageURL:hostWindow.location.href});if(token!==revision||!visible())return;client=makeClient(api,{fetcher:hostWindow.fetch.bind(hostWindow)});}
      const s=validatePublicShare(await client.item(id));if(token!==revision||!visible())return;
      if(s.id!==id)throw Error('推荐编号与内容不一致。');
      n('community-detail-title').textContent=s.title;const date=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s.createdAt));
      n('community-detail-meta').textContent=`${COMMUNITY_TYPES[s.type]}${s.creator?' / '+s.creator:''} · ${s.nickname} · ${date}`;
      n('community-detail-summary').textContent=s.summary;n('community-detail-reason').hidden=!s.reason;n('community-detail-reason-text').textContent=s.reason;
      if(s.link){n('community-detail-source').href=s.link;n('community-detail-source').hidden=false;}
      n('community-detail-permalink').href=sharingPostHref(id);n('community-detail-permalink').hidden=false;n('community-detail-body').hidden=false;
      n('community-detail-status').textContent='这是一条公开的兔友推荐。昵称由访客填写，并非身份认证。';layout();
    }catch(e){if(token===revision&&visible()){n('community-detail-status').textContent=e.message+(e.status===404?' 请回公共书架看看其他故事。':' 请稍后重试；不会用旧纸条冒充最新内容。');n('community-detail-retry').hidden=e.status===404;}}
  }
  function show(id){
    if(!visible()||!shareId(id)||id===currentId&&isOpen())return;
    // Retain the live public form and its draft; only switch audience if necessary.
    opener=doc.activeElement;currentId=id;
    if(n('sharing-community-tab').getAttribute('aria-pressed')!=='true')n('sharing-community-tab').click();
    try{if(!isOpen()){if(modal)dialog.showModal();else dialog.setAttribute('open','');opened=true;}n('community-detail-close').focus({preventScroll:true});void read(id);layout();}
    catch{dismiss();n('community-status').textContent='推荐详情暂时不能打开，请在公共书架中浏览。';}
  }
  on(n('community-detail-close'),'click',()=>dismiss(true));on(dialog,'cancel',event=>{event.preventDefault();dismiss(true);});
  on(dialog,'close',()=>{if(!isOpen()){opened=false;revision++;currentId=null;opener=null;clear();layout();}});
  on(n('community-detail-retry'),'click',()=>{if(currentId&&visible())void read(currentId);});
  on(doc,'site:section-change',event=>{if(event.detail?.view==='sharing'&&event.detail.postId)show(event.detail.postId);else dismiss();});
  on(doc,'sharing:audience-change',event=>{if(!event.detail?.shared)dismiss();});on(doc,'arcade:game-change',event=>{if(event.detail?.view==='game')dismiss();});
  on(doc,'visibilitychange',()=>{if(doc.hidden)dismiss();});on(hostWindow,'pagehide',()=>{suspended=true;dismiss();});
  on(hostWindow,'pageshow',()=>{suspended=false;const id=sharingPostId(hostWindow.location.hash);if(id&&doc.documentElement?.dataset.siteView==='sharing')show(id);});
  if(doc.documentElement?.dataset.siteView==='sharing')show(sharingPostId(hostWindow.location.hash));
  return {dispose(){if(disposed)return;dismiss();disposed=true;for(const cleanup of cleanups)cleanup();}};
}
if(typeof document!=='undefined')mountCommunityDetail(document.getElementById('sharing-corner'));
