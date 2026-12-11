/** Small, portable pixel-art rules. No DOM, clocks, network or game-save dependency. */
export const DOODLE_SIZE = 32;
export const DOODLE_HISTORY_LIMIT = 50;
export const DOODLE_PALETTE = Object.freeze([
  '#241d39','#fff8eb','#be9bff','#ff86c8','#74e5eb','#9bdc9c','#ffb878','#ffe49b',
  '#69518b','#b7abc9','#d8c8f0','#efb5cc','#438e98','#5a965f','#c77550','#ac873f',
]);
const colorOK = value => value === null || (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value));
const checkColor = value => { if (!colorOK(value)) throw Error('颜色必须是六位色值或透明。'); return value?.toLowerCase() ?? null; };
const pointOK = p => p && Number.isInteger(p.x) && Number.isInteger(p.y) && p.x >= 0 && p.y >= 0 && p.x < DOODLE_SIZE && p.y < DOODLE_SIZE;
export function validateDoodle(value) {
  if (!value || Array.isArray(value) || typeof value !== 'object' || Object.keys(value).sort().join(',') !== 'pixels,size,version' || value.version !== 1 || value.size !== DOODLE_SIZE || !Array.isArray(value.pixels) || value.pixels.length !== DOODLE_SIZE ** 2) throw Error('这不是有效的 32 × 32 像素画作。');
  const pixels = Array.from(value.pixels, checkColor);
  return {version:1,size:DOODLE_SIZE,pixels};
}
export const blankDoodle = () => ({version:1,size:DOODLE_SIZE,pixels:Array(DOODLE_SIZE ** 2).fill(null)});
export function doodlePoint(clientX, clientY, rect) {
  if (![clientX,clientY,rect?.left,rect?.top,rect?.width,rect?.height].every(Number.isFinite) || rect.width <= 0 || rect.height <= 0) return null;
  const point = {x:Math.floor((clientX - rect.left) / rect.width * DOODLE_SIZE),y:Math.floor((clientY - rect.top) / rect.height * DOODLE_SIZE)};
  return pointOK(point) ? point : null;
}
/** Bresenham interpolation keeps a fast mouse or finger stroke continuous. */
export function paintDoodleLine(value, from, to, color, brush = 1) {
  const doc = validateDoodle(value); color = checkColor(color);
  if (!pointOK(from) || !pointOK(to) || ![1,2,3].includes(brush)) throw Error('画笔位置或大小不正确。');
  let {x,y} = from; const dx = Math.abs(to.x-x),dy = -Math.abs(to.y-y),sx = x < to.x ? 1 : -1,sy = y < to.y ? 1 : -1; let error = dx+dy;
  const offset = Math.floor(brush/2);
  for (;;) {
    for (let oy=0;oy<brush;oy++) for (let ox=0;ox<brush;ox++) {
      const xx=x+ox-offset,yy=y+oy-offset;if (pointOK({x:xx,y:yy})) doc.pixels[yy*DOODLE_SIZE+xx]=color;
    }
    if (x===to.x && y===to.y) break;
    const e=error*2;if(e>=dy){error+=dy;x+=sx;}if(e<=dx){error+=dx;y+=sy;}
  }
  return doc;
}
export function fillDoodle(value, point, color) {
  const doc=validateDoodle(value);color=checkColor(color);if(!pointOK(point))throw Error('填色位置不正确。');
  const start=point.y*DOODLE_SIZE+point.x,target=doc.pixels[start];if(target===color)return doc;
  const queue=[start];doc.pixels[start]=color;
  for(let head=0;head<queue.length;head++){
    const i=queue[head],x=i%DOODLE_SIZE,y=Math.floor(i/DOODLE_SIZE);
    for(const j of [x>0?i-1:-1,x<DOODLE_SIZE-1?i+1:-1,y>0?i-DOODLE_SIZE:-1,y<DOODLE_SIZE-1?i+DOODLE_SIZE:-1])if(j>=0&&doc.pixels[j]===target){doc.pixels[j]=color;queue.push(j);}
  }
  return doc;
}
export function doodleTemplate(kind) {
  const doc=blankDoodle();
  const sprites={
    rabbit:[
      '...oo.....oo....','..owwo...owwo...','..owpo...opwo...','..owpo...opwo...','..owpo...opwo...',
      '..owwo...owwo...','...owooooowo....','..owwwwwwwwwo...','.owwwwwwwwwwwo..','owwwowwwwowwwwo.',
      'owwwowwwwowwwwo.','owpwwwwwwwwwpwo.','.owwwwpppwwwwo..','..owwwwwwwwwo...','...ooooooooo....',
    ],
    carrot:[
      '.......gg.......','...gg..gg..gg...','...gggggggggg...','.....gggggg.....','.....oooooo.....',
      '....occcccco....','...occcccccco...','...occttcccco...','...occccccco....','....occccco.....',
      '....octtco......','.....occo.......','.....oco........','......o.........',
    ],
  };
  if(typeof kind!=='string'||!Object.hasOwn(sprites,kind))throw Error('没有这个像素模板。');
  const rows=sprites[kind];
  const colors={o:'#241d39',w:'#fff8eb',p:'#ff86c8',g:'#9bdc9c',c:'#ffb878',t:'#c77550'},left=8,top=Math.floor((DOODLE_SIZE-rows.length)/2);
  for(let y=0;y<rows.length;y++)for(let x=0;x<rows[y].length;x++)if(colors[rows[y][x]])doc.pixels[(top+y)*DOODLE_SIZE+left+x]=colors[rows[y][x]];
  return doc;
}
const same = (a,b) => a.pixels.every((value,i)=>value===b.pixels[i]);
/** One completed stroke is one undo item. History is bounded and never persisted. */
export function createDoodleHistory(initial=blankDoodle()) {
  let doc=validateDoodle(initial),before=null;const past=[],future=[];
  return {
    get:()=>validateDoodle(doc),
    begin(){if(before)return false;before=validateDoodle(doc);return true;},
    replace(value){const next=validateDoodle(value);const changed=!same(doc,next);doc=next;return changed;},
    commit(){if(!before)return false;const changed=!same(before,doc);if(changed){past.push(before);if(past.length>DOODLE_HISTORY_LIMIT)past.shift();future.length=0;}before=null;return changed;},
    cancel(){if(!before)return false;doc=before;before=null;return true;},
    undo(){if(before||!past.length)return false;future.push(doc);doc=past.pop();return true;},
    redo(){if(before||!future.length)return false;past.push(doc);doc=future.pop();return true;},
    get canUndo(){return !before&&past.length>0;},get canRedo(){return !before&&future.length>0;},
  };
}
export function drawDoodle(ctx,value,{cell=16,checker=false,grid=false,cursor=null,background=null}={}) {
  const doc=validateDoodle(value);if(!ctx||!Number.isInteger(cell)||cell<1||cell>32)throw Error('画布暂时不可用。');
  background=checkColor(background);const width=DOODLE_SIZE*cell;ctx.clearRect(0,0,width,width);
  if(background){ctx.fillStyle=background;ctx.fillRect(0,0,width,width);}
  for(let y=0;y<DOODLE_SIZE;y++)for(let x=0;x<DOODLE_SIZE;x++){
    const color=doc.pixels[y*DOODLE_SIZE+x];
    if(color||checker){ctx.fillStyle=color??((x+y)%2?'#e4dce9':'#f8f2fb');ctx.fillRect(x*cell,y*cell,cell,cell);}
  }
  if(grid){ctx.beginPath();ctx.strokeStyle='#241d3940';ctx.lineWidth=1;for(let i=1;i<DOODLE_SIZE;i++){ctx.moveTo(i*cell+.5,0);ctx.lineTo(i*cell+.5,width);ctx.moveTo(0,i*cell+.5);ctx.lineTo(width,i*cell+.5);}ctx.stroke();}
  if(pointOK(cursor)){ctx.lineWidth=3;ctx.strokeStyle='#241d39';ctx.strokeRect(cursor.x*cell+1.5,cursor.y*cell+1.5,cell-3,cell-3);ctx.lineWidth=1;ctx.strokeStyle='#ffffff';ctx.strokeRect(cursor.x*cell+2.5,cursor.y*cell+2.5,cell-5,cell-5);}
}
export async function renderDoodlePNG(value,{transparent=false,createCanvas=()=>document.createElement('canvas')}={}) {
  const doc=validateDoodle(value),canvas=createCanvas();canvas.width=canvas.height=512;
  const ctx=canvas.getContext?.('2d');if(!ctx||!canvas.toBlob)throw Error('浏览器暂时不能生成 PNG，画作仍然保留。');
  drawDoodle(ctx,doc,{background:transparent?null:'#fff8eb'});
  return new Promise((resolve,reject)=>{try{canvas.toBlob(blob=>blob?.type==='image/png'&&blob.size>0?resolve(blob):reject(Error('PNG 没有生成成功，请重试。')),'image/png');}catch{reject(Error('PNG 没有生成成功，请重试。'));}});
}
