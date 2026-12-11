import {MAIL_DELIVERY_EVENT, createMailDelivery} from '../mailbox/feedback.js?mail-delivery-v1';
import { createTownSeasons } from './town-season.js?town-season-v1';
import { createTownLighting } from './town-time.js?town-season-v1';

/** Presentation-only navigation. No saves, game commands, backend or audio. */
export const TOWN_ROUTES = Object.freeze([
  Object.freeze({id:'arcade',name:'街机厅',href:'#game-shelf',hint:'十款小游戏都在这里，选一台再开始，不会清空进度。'}),
  Object.freeze({id:'studio',name:'像素画室',href:'#pixel-doodle',hint:'随手画点颜色，还可以收藏到相册、做成主页贴纸。'}),
  Object.freeze({id:'manor',name:'兔兔庄园',href:'#shared-manor',hint:'大家一起照顾的共享庄园；到达后再打开，不提前连接农场。'}),
  Object.freeze({id:'post',name:'小邮局',href:'#rabbit-mailbox',hint:'公开留言发送成功即公开，树洞仅站长可读；到达后再打开信箱。'}),
  Object.freeze({id:'aquarium',name:'水族馆',href:'#pixel-aquarium',hint:'看看小鱼、撒点鱼食，或布置一个安静的小角落。'}),
  Object.freeze({id:'home',name:'小兔之家',href:'#pet-home',hint:'看看团团的档案、随身小物和已经留下的冒险足迹。'}),
  Object.freeze({id:'sharing',name:'分享小屋',href:'#sharing-corner',hint:'站长精选与大家分享都在这里；小说、动画、游戏，每个人都可以推荐。'}),
]);
export const TOWN_DEFAULT_HINT = '点一栋小屋，去喜欢的角落。也可以用 Tab 选招牌、Enter 前往；原来的入口都还在。';
export function mountTown(root, {hostWindow=typeof window==='undefined'?null:window, now=()=>Date.now()}={}) {
  if (!root || !hostWindow) return null;
  const doc=root.ownerDocument, scene=root.querySelector('#town-scene'), toggle=root.querySelector('#town-motion'), hint=root.querySelector('#town-hint');
  if (!scene || !toggle || !hint) return null;
  const cleanups=[], media=hostWindow.matchMedia?.('(prefers-reduced-motion: reduce)');
  let enabled=true, inView=false, focused=doc.hasFocus?.()??true, disposed=false;
  const seasons=createTownSeasons(root);
  const lighting=createTownLighting(root,{hostWindow,now,onTime:instant=>seasons?.refresh(instant)});
  const envelope=root.querySelector('#town-mail-envelope');
  if(envelope)envelope.hidden=true;
  const delivery=createMailDelivery({
    now, retry:0,
    setTimer:hostWindow.setTimeout?.bind(hostWindow), clearTimer:hostWindow.clearTimeout?.bind(hostWindow),
    getState:()=>({
      discard:disposed || !enabled || reduced() || !focused || doc.hidden || gameOpen(),
      allowed:inView,
    }),
    onStart(){root.dataset.mailDelivery='true';if(envelope)envelope.hidden=false;},
    onStop(){delete root.dataset.mailDelivery;if(envelope)envelope.hidden=true;},
  });
  const on=(target,type,fn,options)=>{target.addEventListener(type,fn,options);cleanups.push(()=>target.removeEventListener(type,fn,options));};
  const reduced=()=>!media || media.matches;
  const gameOpen=()=>{const player=doc.getElementById('arcade-player');return !!player && !player.hidden;};
  const visible=()=>{const r=scene.getBoundingClientRect();return r.width>0 && r.height>0 && r.bottom>0 && r.top<(hostWindow.innerHeight??800);};
  function render() {
    const foreground=inView && focused && !doc.hidden && !gameOpen() && !disposed;
    root.dataset.motion=enabled && foreground && !reduced()?'on':'off';
    lighting?.setActive(foreground);
    toggle.disabled=disposed;
    toggle.setAttribute('aria-pressed',String(enabled));
    toggle.textContent=!enabled?'场景动画 OFF':reduced()?'场景动画 · 系统静态':'场景动画 ON';
    toggle.title='控制地图的小兔散步、烟囱、萤火虫、春日花瓣、秋日落叶、冬日飘雪和送信动画。本页有效，不写存档；系统减少动态效果优先。';
    delivery.sync();
  }
  function sync(){inView=visible();render();}
  function routeAt(target) {
    const link=target?.closest?.('[data-town-route]');
    if (!link || !root.contains(link)) return null;
    return TOWN_ROUTES.find(route=>route.id===link.dataset.townRoute && link.getAttribute('href')===route.href)??null;
  }
  function describe(target){const route=routeAt(target);hint.textContent=route?`${route.name} / ${route.hint}`:TOWN_DEFAULT_HINT;}
  on(toggle,'click',()=>{if(disposed)return;enabled=!enabled;render();});
  on(root,'pointerover',event=>describe(routeAt(event.target)?event.target:doc.activeElement));
  on(root,'pointerout',event=>{if(!root.contains(event.relatedTarget))describe(doc.activeElement);});
  on(root,'focusin',event=>describe(event.target));
  on(root,'focusout',event=>describe(event.relatedTarget));
  on(doc,MAIL_DELIVERY_EVENT,()=>{if(disposed)return;sync();delivery.signal();});
  on(doc,'visibilitychange',sync);on(doc,'arcade:game-change',sync);
  on(hostWindow,'blur',()=>{focused=false;render();});on(hostWindow,'focus',()=>{focused=true;sync();});
  on(hostWindow,'pagehide',()=>{focused=false;render();});
  on(hostWindow,'pageshow',()=>{focused=doc.hasFocus?.()??true;sync();});
  on(hostWindow,'resize',sync,{passive:true});
  if (media?.addEventListener) on(media,'change',render);
  else if (media?.addListener){media.addListener(render);cleanups.push(()=>media.removeListener(render));}
  if (hostWindow.IntersectionObserver){
    const observer=new hostWindow.IntersectionObserver(entries=>{if(disposed)return;const entry=entries.find(e=>e.target===scene);if(entry){inView=entry.isIntersecting;render();}},{threshold:0});
    observer.observe(scene);cleanups.push(()=>observer.disconnect());
  } else on(hostWindow,'scroll',sync,{passive:true});
  hint.textContent=TOWN_DEFAULT_HINT;sync();
  return {get enabled(){return enabled;},get running(){return root.dataset.motion==='on';},dispose(){if(disposed)return;disposed=true;delivery.dispose();lighting?.dispose();seasons?.dispose();for(const cleanup of cleanups)cleanup();render();}};
}
if(typeof document!=='undefined') mountTown(document.getElementById('site-map'));
