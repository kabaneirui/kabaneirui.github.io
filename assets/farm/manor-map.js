import {estateFacing} from './estate-map.js?animal-life-v4';
/** Presentation-only map. Nothing here can change coins, growth or the shared save. */
export const MANOR = Object.freeze({width:768,height:512,step:16,speed:112});
export const MANOR_SPAWN = Object.freeze({x:376,y:472});
export const MANOR_TARGETS = Object.freeze([
  ...Array.from({length:12},(_,slot)=>Object.freeze({group:'plots',slot,x:80+slot%4*64,y:278+Math.floor(slot/4)*52,width:48,height:36})),
  ...Array.from({length:4},(_,slot)=>Object.freeze({group:'trees',slot,x:384+slot%2*88,y:70+Math.floor(slot/2)*82,width:64,height:60})),
  ...Array.from({length:4},(_,slot)=>Object.freeze({group:'animals',slot,x:436+slot%2*108,y:296+Math.floor(slot/2)*70,width:76,height:56})),
]);
export const manorTarget = (group,slot) => MANOR_TARGETS.find(t=>t.group===group&&t.slot===slot)??null;
const inside=(x,y,r)=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height;
export function isManorWalkable(x,y,targets=MANOR_TARGETS){
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<16||y<16||x>752||y>496)return false;
  if(inside(x,y,{x:60,y:60,width:176,height:154})||inside(x,y,{x:602,y:50,width:134,height:164}))return false;
  return !targets.some(t=>inside(x,y,t));
}
export function manorPoint(clientX,clientY,rect){
  if(!rect||rect.width<=0||rect.height<=0||![clientX,clientY,rect.left,rect.top].every(Number.isFinite))return null;
  return {x:Math.max(0,Math.min(MANOR.width,(clientX-rect.left)*MANOR.width/rect.width)),y:Math.max(0,Math.min(MANOR.height,(clientY-rect.top)*MANOR.height/rect.height))};
}
const cols=MANOR.width/MANOR.step,rows=MANOR.height/MANOR.step;
const cell=(x,y)=>({x:x*16+8,y:y*16+8});
const index=(x,y)=>y*cols+x;
const gridPoint=p=>({x:Math.max(0,Math.min(cols-1,Math.floor(p.x/16))),y:Math.max(0,Math.min(rows-1,Math.floor(p.y/16)))});
/** Bounded BFS finds a reachable spot near an object, never walks through a pond or house. */
export function manorPath(from,to,targets=MANOR_TARGETS){
  if(!from||!to||![from.x,from.y,to.x,to.y].every(Number.isFinite))return [];
  const start=gridPoint(from),parents=new Int16Array(cols*rows).fill(-1),queue=[index(start.x,start.y)];
  parents[queue[0]]=queue[0];let best=queue[0],distance=Infinity;
  for(let head=0;head<queue.length;head++){
    const current=queue[head],x=current%cols,y=Math.floor(current/cols),p=cell(x,y),d=(p.x-to.x)**2+(p.y-to.y)**2;
    if(d<distance){best=current;distance=d;}
    for(const [dx,dy] of [[0,-1],[1,0],[0,1],[-1,0]]){
      const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=cols||ny>=rows)continue;
      const next=index(nx,ny),np=cell(nx,ny);if(parents[next]!==-1||!isManorWalkable(np.x,np.y,targets))continue;
      parents[next]=current;queue.push(next);
    }
  }
  const path=[];for(let n=best;n!==queue[0];n=parents[n])path.push(cell(n%cols,Math.floor(n/cols)));
  return path.reverse();
}
export function createManorWalker(){return {x:MANOR_SPAWN.x,y:MANOR_SPAWN.y,path:[],facing:'down',heading:'front-left',moving:false};}
export function advanceManorWalker(walker,seconds){
  let remaining=Math.max(0,Math.min(.1,Number.isFinite(seconds)?seconds:0))*MANOR.speed;
  walker.moving=walker.path.length>0;
  while(remaining>0&&walker.path.length){const target=walker.path[0],dx=target.x-walker.x,dy=target.y-walker.y,d=Math.hypot(dx,dy);
    if(d>0){walker.facing=Math.abs(dx)>Math.abs(dy)?(dx>0?'right':'left'):(dy>0?'down':'up');walker.heading=estateFacing(dx,dy,walker.heading);}
    if(d<=remaining){walker.x=target.x;walker.y=target.y;remaining-=d;walker.path.shift();}
    else{walker.x+=dx/d*remaining;walker.y+=dy/d*remaining;remaining=0;}
  }
  walker.moving=walker.path.length>0;return walker;
}
