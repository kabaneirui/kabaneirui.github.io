/** Pure indoor layout rules shared by the browser and authoritative farm server. */
export const COTTAGE_FLOOR = Object.freeze({x:112,y:80,width:512,height:352});
export const COTTAGE_EXIT = Object.freeze({x:376,y:416});
export const COTTAGE_DOOR = Object.freeze({x:148,y:202});
export const COTTAGE_FURNITURE = Object.freeze([
  Object.freeze({id:'bed',name:'薄荷小床',x:144,y:112,width:128,height:144,size:184,solid:true,action:'rest',message:'小兔把爪爪收进被窝，休息一会儿。庄园里的成长和礼物照常计时。'}),
  Object.freeze({id:'desk',name:'窗边书桌',x:432,y:128,width:128,height:80,size:164,solid:true,action:'read',message:'小兔坐到书桌前，翻开今天的童话。移动即可结束看书。'}),
  Object.freeze({id:'fireplace',name:'暖暖壁炉',x:304,y:96,width:96,height:48,size:146,solid:true,action:'warm',message:'小兔在壁炉旁暖暖爪子。这里只是温暖的生活动作，不消耗金币。'}),
  Object.freeze({id:'bookshelf',name:'故事书架',x:144,y:304,width:80,height:48,size:144,solid:true,action:'browse',message:'书架上放着花园故事和兔友的旅行记，今天也有一个新故事。'}),
  Object.freeze({id:'window',name:'看向北京的窗',x:464,y:80,width:64,height:16,size:124,solid:false,action:'window',message:'窗外使用庄园统一的北京昼夜和天气；本机试建只显示明确标注的示例。'}),
  Object.freeze({id:'rug',name:'胡萝卜地毯',x:320,y:272,width:144,height:96,size:184,solid:false,action:'sit',message:'小兔在软软的地毯上坐下理毛，听一听屋里的安静。'}),
]);

const assert=(ok,message)=>{if(!ok)throw Error(message);};
const overlap=(a,b)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
export function createCottageLayout(){return {version:1,positions:COTTAGE_FURNITURE.map(({x,y})=>({x,y}))};}
export function cottageFurniture(raw){const l=raw??createCottageLayout();return COTTAGE_FURNITURE.map((i,slot)=>({...i,...l.positions[slot]}));}
export function roomPointWalkable(x,y,items){
  const f=COTTAGE_FLOOR;return Number.isFinite(x)&&Number.isFinite(y)&&x>=f.x+8&&y>=f.y+8&&x<=f.x+f.width-8&&y<=f.y+f.height-8&&!items.some(i=>i.solid&&x>=i.x&&x<i.x+i.width&&y>=i.y&&y<i.y+i.height);
}
function accessible(items){
  const cols=48,rows=32,start=24*cols+23,seen=new Uint8Array(cols*rows),queue=[start];seen[start]=1;
  for(let h=0;h<queue.length;h++){const n=queue[h];for(const[dx,dy]of [[0,-1],[1,0],[0,1],[-1,0]]){const x=n%cols+dx,y=Math.floor(n/cols)+dy,i=y*cols+x;if(x<0||x>=cols||y<0||y>=rows||seen[i]||!roomPointWalkable(x*16+8,y*16+8,items))continue;seen[i]=1;queue.push(i);}}
  return items.every(i=>queue.some(n=>Math.hypot(n%cols*16+8-i.x-i.width/2,Math.floor(n/cols)*16+8-i.y-i.height/2)<=88));
}
export function validateCottageLayout(raw){
  const l=raw===undefined?createCottageLayout():structuredClone(raw);
  assert(l&&l.version===1&&Object.keys(l).every(k=>['version','positions'].includes(k))&&Array.isArray(l.positions)&&l.positions.length===COTTAGE_FURNITURE.length,'室内布局格式不正确，需要 6 件固定家具。');
  for(const p of l.positions)assert(p&&Object.keys(p).length===2&&Object.keys(p).every(k=>['x','y'].includes(k))&&Number.isSafeInteger(p.x)&&Number.isSafeInteger(p.y)&&p.x%16===0&&p.y%16===0,'家具位置需要按 16 格对齐，不能附带种类或存档。');
  const f=COTTAGE_FLOOR,items=cottageFurniture(l),solids=[];
  for(const i of items){
    const wall=i.id==='window';assert(i.x>=f.x+16&&i.x+i.width<=f.x+f.width-16&&i.y>=(wall?f.y:f.y+16)&&i.y+i.height<=f.y+f.height-16,'请把家具放在小屋边界内。');
    if(i.id==='window'||i.id==='fireplace')assert(i.y===(wall?80:96),'窗户和壁炉需要沿后墙摆放，只能左右移动。');
    if(i.solid){assert(!solids.some(a=>overlap(a,i)),'床、书桌、书架和壁炉不能重叠。');assert(!overlap(i,{x:352,y:384,width:48,height:48}),'请留出小屋门口，家具不能挡住出口。');solids.push(i);}
  }
  const win=items.find(i=>i.id==='window'),fire=items.find(i=>i.id==='fireplace');assert(win.x>=fire.x+fire.width||fire.x>=win.x+win.width,'窗户和壁炉不能占用同一段后墙。');
  assert(accessible(items),'请留出从门口走到所有家具的通路。');
  return {version:1,positions:l.positions.map(({x,y})=>({x,y}))};
}
