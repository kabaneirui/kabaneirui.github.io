import {sharingPostId} from '../sharing/community-link.js?noticeboard-v1';

/** Presentation-only routes. No game store, audio, backend, saved personal content or hotkeys. */
export const SITE_SECTIONS=Object.freeze([
  ['home','首页','#site-map'],['arcade','街机厅','#game-shelf'],['manor','兔兔庄园','#shared-manor'],
  ['studio','像素画室','#pixel-doodle'],['mail','信箱 / 树洞','#rabbit-mailbox'],
  ['aquarium','像素水族箱','#pixel-aquarium'],['profile','小兔 / 手帐','#pet-home'],
  ['sharing','分享角','#sharing-corner'],
].map(([id,name,href])=>Object.freeze({id,name,href})));
export const SITE_NAVIGATION_KEY='march-rabbit-navigation-v1';
const section=id=>SITE_SECTIONS.find(s=>s.id===id)??null;
const coordinate=value=>typeof value==='number'&&Number.isFinite(value)?Math.min(100000,Math.max(0,value)):0;
export function readNavigation(raw){
  try{const data=JSON.parse(raw);if(data?.version!==1||!section(data.view))return null;
    return {view:data.view,positions:Object.fromEntries(SITE_SECTIONS.map(s=>[s.id,coordinate(data.positions?.[s.id])]))};
  }catch{return null;}
}
export function resolveSiteTarget(hash,doc,surfaces){
  if(!hash||hash==='#')return {view:'home',target:doc.getElementById('site-home')};
  let id;try{id=decodeURIComponent(hash.startsWith('#')?hash.slice(1):hash);}catch{return null;}
  const postId=sharingPostId(hash),target=doc.getElementById(postId?'sharing-corner':id);if(!target)return null;
  const surface=surfaces.find(node=>node===target||node.contains(target));
  return surface&&section(surface.dataset.siteSurface)?{view:surface.dataset.siteSurface,target,...(postId?{postId}:{})}:null;
}
export function mountSiteNavigation(nav,{
  hostWindow=typeof window==='undefined'?null:window,leaveGame=()=>{},getStorage=()=>hostWindow.sessionStorage,
}={}){
  if(!nav||!hostWindow)return null;
  const doc=nav.ownerDocument,$=id=>doc.getElementById(id),home=$('site-home');
  const surfaces=[...doc.querySelectorAll('[data-site-surface]')],links=[...nav.querySelectorAll('[data-site-link]')];
  const select=$('site-section-select'),name=$('site-section-name'),status=$('site-navigation-status');
  const intro=doc.querySelector('.lobby-intro'),system=doc.querySelector('.retro-system-line'),town=$('site-map'),hero=doc.querySelector('.hero');
  if(!home||!select||!name||!status||!intro||!system||!town||!hero||SITE_SECTIONS.some(s=>!surfaces.some(n=>n.dataset.siteSurface===s.id)))return null;
  const original=surfaces.map(node=>[node,node.hidden]),moved=[intro,system,town].map(node=>[node,node.parentNode,node.nextSibling]);
  for(const [node] of moved)home.append(node); // Move the existing nodes exactly once, never clone their controls/listeners.
  const previousLabel=hero.getAttribute('aria-labelledby');
  const cleanups=[],positions=Object.fromEntries(SITE_SECTIONS.map(s=>[s.id,0]));
  let current=null,disposed=false,frame=null,revision=0,storage=null,historyRestore=null;
  const on=(target,type,fn,options)=>{target.addEventListener(type,fn,options);cleanups.push(()=>target.removeEventListener(type,fn,options));};
  try{storage=getStorage();const saved=readNavigation(storage?.getItem(SITE_NAVIGATION_KEY));if(saved){current=saved.view;Object.assign(positions,saved.positions);}}catch{storage=null;}
  const savedView=current;current=null;
  try{historyRestore=hostWindow.history.scrollRestoration;hostWindow.history.scrollRestoration='manual';}catch{/* Hash navigation still works without History API. */}
  function persist(){if(!current)return;try{storage?.setItem(SITE_NAVIGATION_KEY,JSON.stringify({version:1,view:current,positions}));}catch{/* Navigation works with storage disabled/full. */}}
  function remember(){if(current)positions[current]=coordinate(hostWindow.scrollY);}
  function cancel(){revision++;if(frame!==null)hostWindow.cancelAnimationFrame(frame);frame=null;}
  function changed(postId=null){doc.dispatchEvent(new hostWindow.CustomEvent('site:section-change',{detail:{view:current,...(postId?{postId}:{})}}));doc.dispatchEvent(new hostWindow.CustomEvent('arcade:doodle-layout'));}
  function selectView(view,{target=null,postId=null,restore=false,focus=false,writeHistory=false,position=true}={}){
    const route=section(view);if(disposed||!route)return false;
    const switched=current!==view;if(switched){remember();cancel();if(current==='arcade'&&!$('arcade-player')?.hidden)leaveGame();}
    current=view;
    for(const node of surfaces)node.hidden=node.dataset.siteSurface!==view;
    for(const link of links){if(link.dataset.siteLink===view)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');}
    select.value=view;name.textContent=route.name;nav.hidden=false;doc.documentElement.dataset.siteView=view;
    if(writeHistory){try{if(hostWindow.location.hash!==route.href)hostWindow.history.pushState(null,'',route.href);}catch{/* Do not refresh the page when history is unavailable. */}}
    persist();changed(postId);
    if(!position){cancel();status.textContent=`已到${route.name}。其他分区仍保留在本页。`;return true;}
    // One bounded frame after layout. Another navigation or pagehide cancels it.
    cancel();const token=revision;
    const place=()=>{frame=null;if(disposed||token!==revision)return;
      if(restore)hostWindow.scrollTo({top:positions[view],left:0,behavior:'instant'});
      else if(target){target.scrollIntoView({block:'start',behavior:'instant'});}
      else nav.scrollIntoView({block:'start',behavior:'instant'});
      if(focus){const heading=target?.matches?.('h1,h2,h3')?target:target?.querySelector?.('h1,h2,h3');
        const destination=heading??name;if(!destination.hasAttribute('tabindex'))destination.setAttribute('tabindex','-1');destination.focus({preventScroll:true});}
      status.textContent=`已到${route.name}。其他分区仍保留在本页。`;changed(postId);
    };
    frame=hostWindow.requestAnimationFrame(place);return true;
  }
  function fromLocation(initial=false){const hash=hostWindow.location.hash;
    const result=resolveSiteTarget(hash,doc,surfaces);
    if(result){selectView(result.view,{target:hash?result.target:null,postId:result.postId,restore:hash===section(result.view).href||!hash&&!!savedView,focus:!initial&&!result.postId});}
    else if(initial)selectView(savedView??'home',{restore:!!savedView});
  }
  on(doc,'click',event=>{
    if(event.defaultPrevented||event.button!==0)return;
    const manage=event.target?.closest?.('[data-pet-manage]');
    if(manage&&$('desktop-pet-menu')?.contains(manage))selectView('profile',{position:false,writeHistory:true});
  },true);
  // Reveal before the existing journal handler renders/focuses the requested entry.
  on(doc,'arcade:journal-open',event=>{if(typeof event.detail?.id==='string')selectView('profile',{position:false,writeHistory:true});},true);
  on(doc,'click',event=>{
    if(disposed||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const link=event.target?.closest?.('a[href]');if(!link||link.hasAttribute('download')||link.getAttribute('target')&&link.getAttribute('target')!=='_self')return;
    let url;try{url=new URL(link.getAttribute('href'),hostWindow.location.href);}catch{return;}
    const page=new URL(hostWindow.location.href);if(url.origin!==page.origin||url.pathname!==page.pathname||url.search!==page.search)return;
    const raw=link.getAttribute('href');if(!url.hash&&raw!=='#')return;
    const result=resolveSiteTarget(url.hash,doc,surfaces);if(!result)return;
    event.preventDefault();
    // A primary menu returns to the last scroll position; town/building and old anchors land on their exact target.
    const primary=nav.contains(link);selectView(result.view,{target:result.target,postId:result.postId,restore:primary,focus:!primary&&!result.postId});
    try{const href=url.hash||'#';if(hostWindow.location.hash!==href)hostWindow.history.pushState(null,'',href);}catch{/* Already switched without a reload. */}
  });
  on(select,'change',()=>{if(section(select.value))selectView(select.value,{restore:true,writeHistory:true});else select.value=current;});
  on(hostWindow,'hashchange',()=>fromLocation());
  on(hostWindow,'pagehide',()=>{remember();persist();cancel();});
  on(doc,'visibilitychange',()=>{if(doc.hidden){remember();persist();cancel();}});
  on(hostWindow,'pageshow',event=>{if(event.persisted)fromLocation(true);});
  on(doc,'arcade:game-change',event=>{hero.setAttribute('aria-labelledby',event.detail?.view==='game'?'player-title':'lobby-title');if(event.detail?.view==='game'&&current!=='arcade')selectView('arcade',{writeHistory:true,position:false});});
  const initial=resolveSiteTarget(hostWindow.location.hash,doc,surfaces);
  if(!hostWindow.location.hash&&savedView)selectView(savedView,{restore:true});else if(initial)selectView(initial.view,{target:hostWindow.location.hash?initial.target:null,postId:initial.postId,restore:savedView===initial.view&&hostWindow.location.hash===section(initial.view).href});else fromLocation(true);
  return {get view(){return current;},navigate:(view,options)=>selectView(view,options),dispose(){if(disposed)return;remember();persist();cancel();disposed=true;for(const fn of cleanups)fn();
    for(const [node,parent,next] of moved.reverse())parent.insertBefore(node,next);for(const [node,hidden] of original)node.hidden=hidden;
    if(previousLabel===null)hero.removeAttribute('aria-labelledby');else hero.setAttribute('aria-labelledby',previousLabel);
    nav.hidden=true;delete doc.documentElement.dataset.siteView;try{hostWindow.history.scrollRestoration=historyRestore;}catch{/* Unsupported browser. */}
    doc.dispatchEvent(new hostWindow.CustomEvent('arcade:doodle-layout'));
  }};
}

/** Reuse the existing buttons: selecting a cabinet never starts or resets its game. */
export function mountGamePicker(root,{hostWindow=typeof window==='undefined'?null:window}={}){
  if(!root||!hostWindow)return null;const doc=root.ownerDocument,picker=doc.getElementById('site-game-select'),choices=[...doc.querySelectorAll('.game-choice')];
  if(!picker||choices.length!==10)return null;
  let disposed=false;const selected=()=>choices.find(b=>b.getAttribute('aria-pressed')==='true')?.id.slice(7);
  const sync=()=>{const value=selected();if(value)picker.value=value;};
  const change=()=>{if(disposed||doc.getElementById('arcade-player')?.hidden)return;const button=choices.find(b=>b.id==='choose-'+picker.value);if(button)button.click();else sync();};
  picker.addEventListener('change',change);doc.addEventListener('arcade:game-change',sync);sync();root.hidden=false;
  return {dispose(){if(disposed)return;disposed=true;picker.removeEventListener('change',change);doc.removeEventListener('arcade:game-change',sync);root.hidden=true;}};
}
