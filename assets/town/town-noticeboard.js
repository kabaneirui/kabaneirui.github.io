import {COMMUNITY_TYPES,validateShareList} from '../sharing/community-schema.js?community-v1';
import {loadSharingAPI,createSharingClient} from '../sharing/community-client.js?noticeboard-v1';
import {sharingPostHref} from '../sharing/community-link.js?noticeboard-v1';

export const NOTICEBOARD_LIMIT=3;
export function noticeboardItems(result){return validateShareList(result,'all').items.slice(0,NOTICEBOARD_LIMIT);}

/** One read on the first visible visit, then explicit refreshes only. Public sharing, not mailbox activity. */
export function mountTownNoticeboard(root,{hostWindow=typeof window==='undefined'?null:window,loadAPI=loadSharingAPI,makeClient=createSharingClient}={}){
  if(!root||!hostWindow)return null;
  const doc=root.ownerDocument,$=id=>doc.getElementById(id),list=$('town-notice-list'),status=$('town-notice-status'),refresh=$('town-notice-refresh');
  if(!list||!status||!refresh)return null;
  const cleanups=[];let disposed=false,suspended=false,attempted=false,loading=false,revision=0,client=null,items=[];
  const on=(node,event,fn)=>{node.addEventListener(event,fn);cleanups.push(()=>node.removeEventListener(event,fn));};
  function visible(){
    if(disposed||suspended||doc.hidden)return false;
    const view=doc.documentElement?.dataset.siteView;if(view&&view!=='home')return false;
    for(let n=root;n;n=n.parentElement??n.parentNode)if(n.hidden)return false;
    return true;
  }
  function element(tag,cls,text){const node=doc.createElement(tag);node.className=cls;if(text!==undefined)node.textContent=text;return node;}
  function render(){
    const cards=items.map(s=>{
      const li=element('li','town-notice-slip town-notice-slip--'+s.type),link=element('a','town-notice-link');
      link.href=sharingPostHref(s.id);link.setAttribute('aria-label',`打开《${s.title}》的兔友推荐`);
      link.append(element('span','town-notice-type',COMMUNITY_TYPES[s.type]+' / 兔友推荐'),element('strong','town-notice-title',s.title),element('span','town-notice-author',s.nickname));
      const date=element('time','town-notice-date',new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit'}).format(new Date(s.createdAt)));
      date.dateTime=new Date(s.createdAt).toISOString();link.append(date,element('span','town-notice-open','揭开纸条 →'));li.append(link);return li;
    });
    list.replaceChildren(...cards);doc.dispatchEvent(new hostWindow.CustomEvent('arcade:doodle-layout'));
  }
  async function read(){
    if(!visible()||loading)return;
    attempted=true;loading=true;refresh.disabled=true;root.setAttribute('aria-busy','true');status.textContent='小兔正在整理公共书架的纸条…';const current=++revision;
    try{
      if(!client){const api=await loadAPI({fetcher:hostWindow.fetch.bind(hostWindow),pageURL:hostWindow.location.href});if(current!==revision||!visible())return;client=makeClient(api,{fetcher:hostWindow.fetch.bind(hostWindow)});}
      const result=await client.list('all',1);if(current!==revision||!visible())return;
      items=noticeboardItems(result);render();status.textContent=items.length?`最近 ${items.length} 张纸条 · 按公开分享的新旧顺序排列。`:'还没有兔友贴纸条。小兔留了个空位，等你分享喜欢的故事。';
    }catch(error){if(current===revision&&visible())status.textContent='纸条暂时没有取到：'+error.message+(items.length?' 保留的纸条可能已过期，点开会重新确认。':' 可以稍后点「刷新纸条」重试。');}
    finally{if(!disposed&&current===revision){loading=false;refresh.disabled=false;root.setAttribute('aria-busy','false');}}
  }
  function cancel(){revision++;if(loading){attempted=false;status.textContent=items.length?'已保留上次的纸条；可以主动刷新。':'等回到小镇，再整理纸条。';}loading=false;refresh.disabled=false;root.setAttribute('aria-busy','false');}
  const enter=()=>{if(visible()&&!attempted)void read();};
  on(refresh,'click',()=>{void read();});on(doc,'site:section-change',event=>{if(event.detail?.view==='home')enter();else cancel();});
  on(doc,'visibilitychange',()=>{if(doc.hidden)cancel();else enter();});on(hostWindow,'pagehide',()=>{suspended=true;cancel();});on(hostWindow,'pageshow',()=>{suspended=false;enter();});
  refresh.disabled=false;
  if(doc.readyState==='loading')on(doc,'DOMContentLoaded',enter);else enter();
  return {get items(){return items;},dispose(){if(disposed)return;cancel();disposed=true;for(const cleanup of cleanups)cleanup();refresh.disabled=true;}};
}
if(typeof document!=='undefined')mountTownNoticeboard(document.getElementById('town-noticeboard'));
