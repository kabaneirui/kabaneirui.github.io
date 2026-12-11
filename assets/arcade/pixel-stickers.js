import {validateDoodle} from './pixel-doodle.js?doodle-v1';
import {albumTitle} from './doodle-album.js?album-v1';
export const STICKER_KEY='march-rabbit:pixel-stickers:v1';
export const STICKER_FORMAT='march-rabbit-pixel-stickers';
export const STICKER_MAX=6,STICKER_BYTES=128*1024;
export const emptyStickers=()=>({format:STICKER_FORMAT,version:1,entries:[]});
const keys=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const idOK=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(id);
const ratio=v=>Number.isFinite(v)&&v>=0&&v<=1;
export function validateStickers(value){
  if(!keys(value,'entries,format,version')||value.format!==STICKER_FORMAT||value.version!==1||!Array.isArray(value.entries)||value.entries.length>STICKER_MAX)throw Error('这不是有效的主页贴纸 v1（最多 6 张）。');
  const ids=new Set();
  const entries=Array.from(value.entries,e=>{
    if(!keys(e,'doc,id,size,title,x,y')||!idOK(e.id)||ids.has(e.id)||!ratio(e.x)||!ratio(e.y)||!Number.isInteger(e.size)||e.size<64||e.size>224)throw Error('贴纸编号、位置或尺寸不正确。');
    ids.add(e.id);return {id:e.id,title:albumTitle(e.title),doc:validateDoodle(e.doc),x:e.x,y:e.y,size:e.size};
  });return {format:STICKER_FORMAT,version:1,entries};
}
export function parseStickers(raw){
  if(typeof raw!=='string'||raw.length>STICKER_BYTES||new TextEncoder().encode(raw).length>STICKER_BYTES)throw Error('贴纸备份不能超过 128 KB。');
  let value;try{value=JSON.parse(raw);}catch{throw Error('贴纸 JSON 无法读取，没有修改布置。');}return validateStickers(value);
}
export const serializeStickers=value=>JSON.stringify(validateStickers(value));
export function addSticker(value,art,id){
  const layout=validateStickers(value);
  if(layout.entries.length>=STICKER_MAX)throw Error('贴纸已满（6 张）。可以先备份，再移除一张贴纸；相册原作不受影响。');
  if(!idOK(id)||layout.entries.some(e=>e.id===id))throw Error('贴纸编号无法创建，请重试。');
  const doc=validateDoodle(art?.doc);if(!doc.pixels.some(c=>c!==null))throw Error('这张作品完全透明，先画几个像素再做贴纸吧。');
  layout.entries.push({id,title:albumTitle(art.title),doc,x:layout.entries.length%2===0?.08:.82,y:.22+Math.floor(layout.entries.length/2)*.24,size:128});return layout;
}
export function updateSticker(value,id,patch){
  const layout=validateStickers(value),entry=layout.entries.find(e=>e.id===id);if(!entry)throw Error('这张贴纸已不在当前布置里。');
  if(!patch||typeof patch!=='object'||Array.isArray(patch)||Object.keys(patch).some(k=>!['x','y','size'].includes(k)))throw Error('只可以调整贴纸的位置与大小。');
  Object.assign(entry,patch);return validateStickers(layout);
}
export function removeSticker(value,id){const layout=validateStickers(value);if(!layout.entries.some(e=>e.id===id))throw Error('这张贴纸已不在当前布置里。');layout.entries=layout.entries.filter(e=>e.id!==id);return layout;}
/** Coordinates describe available viewport space, not document scroll position. */
export function stickerRect(entry,viewport){
  const width=Math.max(1,Number.isFinite(viewport?.width)?viewport.width:1),height=Math.max(1,Number.isFinite(viewport?.height)?viewport.height:1);
  const inset=Math.min(12,width/4,height/4,(width-1)/2,(height-1)/2),size=Math.max(1,Math.min(entry.size,width-2*inset,height-2*inset));
  return {left:inset+entry.x*Math.max(0,width-2*inset-size),top:inset+entry.y*Math.max(0,height-2*inset-size),size,inset,width,height};
}
export function stickerPosition(entry,left,top,viewport){const r=stickerRect(entry,viewport),clamp=v=>Math.max(0,Math.min(1,v));return {x:clamp((left-r.inset)/Math.max(1,r.width-2*r.inset-r.size)),y:clamp((top-r.inset)/Math.max(1,r.height-2*r.inset-r.size))};}
export function readStickers(storage){let raw;try{raw=storage.getItem(STICKER_KEY);}catch{return {kind:'unavailable',raw:null,layout:emptyStickers()};}if(raw===null)return {kind:'empty',raw,layout:emptyStickers()};try{return {kind:'loaded',raw,layout:parseStickers(raw)};}catch{return {kind:'damaged',raw,layout:emptyStickers()};}}
export function writeStickers(storage,value,expectedRaw){const raw=serializeStickers(value);try{if(storage.getItem(STICKER_KEY)!==expectedRaw)return {kind:'conflict'};storage.setItem(STICKER_KEY,raw);return {kind:'saved',raw};}catch{return {kind:'unavailable'};}}
