import {DECORATIONS,decorationArtPath,decorationRect,decorationObstacles} from './decorations.js?decorations-v1';
import {MANOR_ANIMALS,animalArtPath,animalActivityArtPath} from './animal-visual.js?decorations-v1';
import {MANOR_TARGETS,manorPath,createManorWalker,advanceManorWalker,isManorWalkable} from './manor-map.js?decorations-v1';
import {drawEstate as drawManor,drawEstateTerrain as drawManorTerrain} from './estate-render.js?decorations-v1';
import {ANIMAL_ACTIVITIES,animalLifePose} from './animal-life.js?decorations-v1';
import {ESTATE_VIEW,estatePointer,estateProject} from './estate-map.js?decorations-v1';
import {validateLayout,targetsForLayout} from './layout.js?decorations-v1';
/** A portable Canvas shell: state and actions are injected, never fetched or saved here. */
export function mountManorGame(canvas,{onSelect=()=>{},onHint=()=>{},onPlace=()=>{},onEffects=()=>{},onDecorationSelect=()=>{},now=()=>Date.now()}={}){
  const ctx=canvas.getContext('2d');if(!ctx)return null;
  canvas.width=ESTATE_VIEW.width;canvas.height=ESTATE_VIEW.height;
  const walker=createManorWalker(),images={},keys=new Set(),cleanups=[];
  let world=null,selected=null,planning=false,preview=null,targets=MANOR_TARGETS,layoutSignature=null,raf=0,last=0,lastDraw=0,stopped=false,inView=true,disposed=false;
  const motion=window.matchMedia?.('(prefers-reduced-motion: reduce)');let effects=!motion?.matches;
  const terrain=document.createElement('canvas');terrain.width=ESTATE_VIEW.width;terrain.height=ESTATE_VIEW.height;
  const background=terrain.getContext('2d');if(background)drawManorTerrain(background);
  const listen=(target,type,fn)=>{target.addEventListener(type,fn);cleanups.push(()=>target.removeEventListener(type,fn));};
  function paint(time){drawManor(ctx,{world,walker,selected,images,time,now:now(),effects,terrain:background?terrain:null,preview});}
  function schedule(){if(!raf&&!stopped&&!disposed&&inView&&!document.hidden)raf=requestAnimationFrame(frame);}
  function frame(time){raf=0;const dt=last?Math.min(.05,(time-last)/1000):0;last=time;
    if(keys.size&&!walker.path.length){let dx=0,dy=0;for(const key of keys){if(['ArrowLeft','a'].includes(key))dx--;if(['ArrowRight','d'].includes(key))dx++;if(['ArrowUp','w'].includes(key))dy--;if(['ArrowDown','s'].includes(key))dy++;}if(dx||dy)walker.path=manorPath(walker,{x:walker.x+(Math.sign(dx)+Math.sign(dy))*16,y:walker.y+(Math.sign(dy)-Math.sign(dx))*16},[...targets.filter(t=>t.group!=='animals'),...decorationObstacles(world?.decorations)]);}
    advanceManorWalker(walker,dt);if(time-lastDraw>=60||!effects){paint(time);lastDraw=time;}
    if(effects||walker.path.length||keys.size)schedule();
  }
  function go(point){const path=manorPath(walker,point,[...targets.filter(t=>t.group!=='animals'),...decorationObstacles(world?.decorations)]);walker.path=path;onHint(path.length?'小兔正沿着小路走过去。':'这里暂时走不到；试试旁边的小路。');schedule();}
  listen(canvas,'pointerdown',event=>{if(event.button!==0&&event.pointerType!=='touch')return;const p=estatePointer(event.clientX,event.clientY,canvas.getBoundingClientRect());if(!p)return;canvas.focus({preventScroll:true});if(planning){onPlace(p);return;}const screen=estateProject(p.x,p.y),decorHit=(world?.decorations?.items??[]).map((item,slot)=>({item,slot,r:decorationRect(item)})).filter(d=>d.r).sort((a,b)=>(b.r.x+b.r.width/2+b.r.y+b.r.height/2)-(a.r.x+a.r.width/2+a.r.y+a.r.height/2)).find(({item,r})=>{if(item.kind==='path')return p.x>=r.x&&p.x<r.x+r.width&&p.y>=r.y&&p.y<r.y+r.height;const a=estateProject(r.x+r.width/2,r.y+r.height/2),size=DECORATIONS[item.kind].size;return Math.abs(screen.x-a.x)<size*.36&&screen.y>a.y-size*.85&&screen.y<a.y+7;}),decorSlot=decorHit?.slot??-1;if(decorSlot>=0){onDecorationSelect(decorSlot);return;}const layout=validateLayout(world?.layout),hit=targets.find(t=>{if(t.group==='animals'&&world?.animals?.[t.slot]){const a=animalLifePose(layout,t.slot,now(),{kind:world.animals[t.slot].kind,night:!!world?.weather?.night,effects});return Math.hypot(p.x-a.x,p.y-a.y)<24;}return t.group!=='animals'&&p.x>=t.x&&p.x<t.x+t.width&&p.y>=t.y&&p.y<t.y+t.height;});if(hit){onSelect(hit);go({x:hit.x+hit.width/2,y:hit.y+hit.height/2});}else go(p);});
  const moveKeys=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','a','s','d','w']);
  listen(canvas,'keydown',event=>{const key=event.key.length===1?event.key.toLowerCase():event.key;if(planning||!moveKeys.has(key)||event.ctrlKey||event.metaKey||event.altKey)return;event.preventDefault();keys.add(key);schedule();});
  listen(canvas,'keyup',event=>keys.delete(event.key.length===1?event.key.toLowerCase():event.key));
  listen(canvas,'blur',()=>keys.clear());listen(window,'blur',()=>keys.clear());
  function pause(){keys.clear();cancelAnimationFrame(raf);raf=0;last=0;}
  listen(document,'visibilitychange',()=>{if(document.hidden)pause();else schedule();});
  listen(window,'pagehide',()=>{stopped=true;pause();});listen(window,'pageshow',()=>{stopped=false;schedule();});
  let observer=null;if(typeof IntersectionObserver==='function'){observer=new IntersectionObserver(entries=>{inView=entries.some(e=>e.isIntersecting);if(inView)schedule();else pause();});observer.observe(canvas);}
  const reduceMotion=event=>{if(event.matches){effects=false;paint(performance.now());onEffects(false);schedule();}};
  if(motion?.addEventListener)listen(motion,'change',reduceMotion);else if(motion?.addListener){motion.addListener(reduceMotion);cleanups.push(()=>motion.removeListener(reduceMotion));}
  const loadingImages=[];
  function loadArt(key,path){const image=new Image();loadingImages.push(image);image.onload=()=>{if(disposed)return;images[key]=image;paint(performance.now());};image.src=new URL(path,import.meta.url).href;}
  for(const kind of ['carrot','radish','tomato','pumpkin','apple','peach','cottage','apple-tree','greenhouse','pond'])loadArt(kind,['cottage','apple-tree','greenhouse','pond'].includes(kind)?`./art/estate/${kind}-v2.png`:`./art/${kind}.svg`);
  for(const kind of MANOR_ANIMALS){for(const view of ['front','back'])loadArt(`${kind}-${view}`,animalArtPath(kind,view));for(const action of [ANIMAL_ACTIVITIES[kind],'sleep'])loadArt(`${kind}-${action}`,animalActivityArtPath(kind,action));}
  for(const kind of Object.keys(DECORATIONS))for(const rotation of kind==='bench'?[0,1,2,3]:kind==='flowerbed'?[0,1]:[0]){const path=decorationArtPath(kind,rotation);if(path)loadArt(`decor-${kind}${['bench','flowerbed'].includes(kind)?`-${rotation}`:''}`,path);}
  paint(0);schedule();
  return {
    update(state,selection){world=state;const signature=JSON.stringify([state?.layout,state?.decorations]);if(layoutSignature!==null&&signature!==layoutSignature)walker.path=[];layoutSignature=signature;targets=targetsForLayout(state?.layout);if(!isManorWalkable(walker.x,walker.y,[...targets.filter(t=>t.group!=='animals'),...decorationObstacles(state?.decorations)])){const spawn=createManorWalker();walker.x=spawn.x;walker.y=spawn.y;walker.path=[];walker.moving=false;onHint('布局更新了，小兔已回到入口，重新选择想去的地方吧。');}selected=selection;paint(performance.now());schedule();},
    select(target){target=targets.find(t=>t.group===target.group&&t.slot===target.slot)??target;selected=target;onSelect(target);if(!planning)go({x:target.x+target.width/2,y:target.y+target.height/2});paint(performance.now());},
    selectDecoration(slot){selected={group:'decorations',slot};paint(performance.now());},
    move(direction){if(planning)return;const offsets={up:[-16,-16],down:[16,16],left:[-16,16],right:[16,-16]},d=offsets[direction];if(d)go({x:walker.x+d[0],y:walker.y+d[1]});},
    setPlanning(value){planning=!!value;if(planning){walker.path=[];keys.clear();}},
    setPreview(value){preview=value;paint(performance.now());},
    setEffects(value){effects=!!value;paint(performance.now());schedule();},
    dispose(){disposed=true;pause();observer?.disconnect();for(const cleanup of cleanups)cleanup();for(const image of loadingImages)image.onload=null;},
  };
}
