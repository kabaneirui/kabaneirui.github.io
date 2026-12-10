/** Bounded shared layout. Entity slots and growth records are never replaced by building. */
export const ESTATE_SIZE = Object.freeze({width:768,height:512});
export const DEFAULT_PASTURES = Object.freeze([{x:416,y:288,width:112,height:144},{x:544,y:288,width:144,height:144}]);
export function createLayout(){return {version:1,plots:Array.from({length:12},(_,i)=>({x:80+i%4*64,y:278+Math.floor(i/4)*52})),trees:Array.from({length:4},(_,i)=>({x:384+i%2*88,y:70+Math.floor(i/2)*82})),pastures:DEFAULT_PASTURES.map(p=>({...p})),animalZones:[0,0,1,1]};}
const solid=[{x:60,y:60,width:176,height:154},{x:602,y:50,width:134,height:164}];
export const overlap=(a,b)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
const sizes={plots:{width:48,height:36},trees:{width:64,height:60}};
const assert=(condition,message)=>{if(!condition)throw Error(message);};
export function validateLayout(raw){
  const l=raw===undefined?createLayout():structuredClone(raw);
  assert(l&&l.version===1&&Object.keys(l).every(k=>['version','plots','trees','pastures','animalZones'].includes(k)),'庄园布局格式不正确。');
  for(const [g,n]of [['plots',12],['trees',4]]){assert(Array.isArray(l[g])&&l[g].length===n,'布局不能改变现有存档位置数量。');for(const p of l[g])assert(p&&Object.keys(p).every(k=>['x','y'].includes(k))&&Number.isInteger(p.x)&&Number.isInteger(p.y),'种植位置不正确。');}
  assert(Array.isArray(l.pastures)&&l.pastures.length===2,'需要两片散养区域。');
  for(const p of l.pastures)assert(p&&Object.keys(p).every(k=>['x','y','width','height'].includes(k))&&['x','y','width','height'].every(k=>Number.isInteger(p[k]))&&p.width>=80&&p.width<=240&&p.height>=80&&p.height<=192,'散养区域大小不正确。');
  assert(Array.isArray(l.animalZones)&&l.animalZones.length===4&&l.animalZones.every(n=>n===0||n===1),'动物只能分配到已有散养区域。');
  const items=[...['plots','trees'].flatMap(g=>l[g].map(p=>({...p,...sizes[g]}))),...l.pastures];
  for(let i=0;i<items.length;i++){const p=items[i];assert(p.x>=24&&p.y>=24&&p.x+p.width<=744&&p.y+p.height<=472,'请把布局放在庄园边界内，并留出入口。');assert(!solid.some(s=>overlap(s,p)),'不能覆盖小屋或池塘。');assert(!items.slice(0,i).some(s=>overlap(s,p)),'菜地、果树和散养区域不能重叠。');assert(!overlap(p,{x:352,y:224,width:48,height:288})&&!overlap(p,{x:24,y:224,width:704,height:40}),'请保留通往庄园入口的主路。');}
  return {version:1,plots:l.plots.map(p=>({x:p.x,y:p.y})),trees:l.trees.map(p=>({x:p.x,y:p.y})),pastures:l.pastures.map(p=>({x:p.x,y:p.y,width:p.width,height:p.height})),animalZones:[...l.animalZones]};
}
export function targetsForLayout(layout){const l=validateLayout(layout);return [...['plots','trees'].flatMap(group=>l[group].map((p,slot)=>({group,slot,...p,...sizes[group]}))),...l.animalZones.map((zone,slot)=>{const r=l.pastures[zone],peers=l.animalZones.map((z,i)=>z===zone?i:-1).filter(i=>i>=0),i=peers.indexOf(slot);return {group:'animals',slot,zone,x:r.x+8+i%2*(r.width-16)/2,y:r.y+8+Math.floor(i/2)*(r.height-16)/2,width:(r.width-16)/2,height:(r.height-16)/2};})];}
