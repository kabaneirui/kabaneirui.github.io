import {validateLayout,targetsForLayout,overlap} from './layout.js';
/** Small, free shared decoration inventory. Stable slots are never shifted on removal. */
export const DECORATION_LIMIT=24;
export const DECORATIONS=Object.freeze({
  flowerbed:Object.freeze({name:'木边花坛',width:48,height:32,solid:true,size:100}),
  pot:Object.freeze({name:'花草盆栽',width:16,height:16,solid:true,size:58}),
  bench:Object.freeze({name:'薄荷长椅',width:48,height:24,solid:true,size:98}),
  lamp:Object.freeze({name:'暖光路灯',width:16,height:16,solid:true,size:82}),
  path:Object.freeze({name:'石板小路',width:32,height:32,solid:false,size:40}),
});
const own=(kind)=>typeof kind==='string'&&Object.hasOwn(DECORATIONS,kind);
const check=(condition,message)=>{if(!condition)throw Error(message);};
const fixedSolids=[{x:60,y:60,width:176,height:154},{x:602,y:50,width:134,height:164}];
const greenhouse={x:264,y:96,width:80,height:112};
const mainRoads=[{x:352,y:224,width:48,height:288},{x:24,y:224,width:704,height:40},{x:126,y:208,width:44,height:16}];
export function createDecorations(){return {version:1,items:Array(DECORATION_LIMIT).fill(null)};}
export function decorationRect(item){
  if(!item||!own(item.kind))return null;
  const spec=DECORATIONS[item.kind],swapped=item.rotation%2===1;
  return {x:item.x,y:item.y,width:swapped?spec.height:spec.width,height:swapped?spec.width:spec.height};
}
export function decorationObstacles(raw){return (raw?.items??[]).filter(i=>i&&DECORATIONS[i.kind]?.solid).map(decorationRect);}
export function decorationArtPath(kind,rotation=0){
  if(!own(kind)||kind==='path'||!Number.isInteger(rotation)||rotation<0||rotation>3)return null;
  return `./art/estate/decor-${kind}${kind==='bench'?`-${rotation}`:kind==='flowerbed'?`-${rotation%2}`:''}-v1.png`;
}
/** Match the player grid, leaving every resource accessible from the entrance. */
function accessible(layout,decorations){
  const targets=targetsForLayout(layout),blocked=[...fixedSolids,...targets.filter(t=>t.group!=='animals'),...decorationObstacles(decorations)],cols=48,rows=32;
  const free=(x,y)=>x>=16&&y>=16&&x<=752&&y<=496&&!blocked.some(r=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height);
  const start=29*cols+23,seen=new Uint8Array(cols*rows),queue=[start];seen[start]=1;
  for(let head=0;head<queue.length;head++){
    const n=queue[head],x=n%cols,y=Math.floor(n/cols);
    for(const[dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,ny=y+dy,i=ny*cols+nx;if(nx<0||nx>=cols||ny<0||ny>=rows||seen[i]||!free(nx*16+8,ny*16+8))continue;seen[i]=1;queue.push(i);}
  }
  // Require a reachable approach within the same 60-unit resource-selection tolerance.
  return targets.every(t=>queue.some(n=>Math.hypot(n%cols*16+8-(t.x+t.width/2),Math.floor(n/cols)*16+8-(t.y+t.height/2))<60));
}
export function validateDecorations(raw,layoutRaw){
  const layout=validateLayout(layoutRaw),d=raw===undefined?createDecorations():structuredClone(raw);
  check(d&&d.version===1&&Object.keys(d).every(k=>['version','items'].includes(k))&&Array.isArray(d.items)&&d.items.length===DECORATION_LIMIT,'庄园装饰格式不正确，最多 24 件。');
  const resources=[...targetsForLayout(layout).filter(t=>t.group!=='animals'),...layout.pastures],placed=[],ids=new Set();
  for(const item of d.items)if(item!==null){
    check(item&&Object.keys(item).every(k=>['id','kind','x','y','rotation','by','placedAt'].includes(k))&&typeof item.id==='string'&&/^[a-z0-9-]{16,64}$/i.test(item.id)&&!ids.has(item.id)&&own(item.kind),'装饰编号或种类不正确。');ids.add(item.id);
    check(Number.isInteger(item.x)&&Number.isInteger(item.y)&&item.x%16===0&&item.y%16===0&&Number.isInteger(item.rotation)&&item.rotation>=0&&item.rotation<=3,'装饰需要按 16 格对齐，旋转为 0–3。');
    check(typeof item.by==='string'&&item.by.trim().length>=1&&item.by.trim().length<=12&&!/[<>\p{C}]/u.test(item.by)&&Number.isSafeInteger(item.placedAt)&&item.placedAt>=0,'装饰记录不正确。');
    const r=decorationRect(item);check(r.x>=24&&r.y>=24&&r.x+r.width<=744&&r.y+r.height<=472,'请把装饰放在庄园边界内。');
    check(![...fixedSolids,greenhouse].some(s=>overlap(s,r)),'不能把装饰放在小屋、花房或池塘里。');
    check(!resources.some(s=>overlap(s,r)),'不能覆盖菜地、果树或散养区。');
    check(!DECORATIONS[item.kind].solid||!mainRoads.some(s=>overlap(s,r)),'花坛、盆栽、长椅和路灯不能挡住主路。');
    check(!placed.some(s=>overlap(s,r)),'装饰之间不能重叠。');placed.push(r);
  }
  if(placed.length)check(accessible(layout,d),'请留出通往菜地、果树和牧场的通道。');
  return {version:1,items:d.items.map(item=>item===null?null:{id:item.id,kind:item.kind,x:item.x,y:item.y,rotation:item.rotation,by:item.by.trim(),placedAt:item.placedAt})};
}
