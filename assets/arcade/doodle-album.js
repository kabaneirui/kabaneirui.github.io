import {validateDoodle} from './pixel-doodle.js?doodle-v1';
export const ALBUM_KEY='march-rabbit:pixel-album:v1';
export const ALBUM_FORMAT='march-rabbit-pixel-album';
export const ALBUM_MAX=24;
export const ALBUM_BYTES=512*1024;
export const emptyAlbum=()=>({format:ALBUM_FORMAT,version:1,entries:[]});
const keys=(value,expected)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===expected;
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(id);
const validTime=t=>Number.isSafeInteger(t)&&t>=0&&t<=8640000000000000;
export function albumTitle(value){
  if(typeof value!=='string')throw Error('作品名需要是文字。');
  const title=value.trim();
  if(!title||[...title].length>40||/[\u0000-\u001f\u007f-\u009f]/.test(title))throw Error('作品名需要 1～40 个字，不能包含换行或控制字符。');
  return title;
}
export function validateAlbum(value){
  if(!keys(value,'entries,format,version')||value.format!==ALBUM_FORMAT||value.version!==1||!Array.isArray(value.entries)||value.entries.length>ALBUM_MAX)throw Error('这不是有效的像素相册 v1（最多 24 张）。');
  const ids=new Set(),entries=Array.from(value.entries,entry=>{
    if(!keys(entry,'createdAt,doc,id,title,updatedAt')||!validId(entry.id)||ids.has(entry.id)||!validTime(entry.createdAt)||!validTime(entry.updatedAt)||entry.updatedAt<entry.createdAt)throw Error('相册作品的编号或日期不正确。');
    ids.add(entry.id);return {id:entry.id,title:albumTitle(entry.title),createdAt:entry.createdAt,updatedAt:entry.updatedAt,doc:validateDoodle(entry.doc)};
  });
  return {format:ALBUM_FORMAT,version:1,entries};
}
export function parseAlbum(raw){
  if(typeof raw!=='string'||raw.length>ALBUM_BYTES||new TextEncoder().encode(raw).length>ALBUM_BYTES)throw Error('相册备份过大，请使用不超过 512 KB 的 JSON 文件。');
  let value;try{value=JSON.parse(raw);}catch{throw Error('相册 JSON 无法读取；没有修改任何画作。');}
  return validateAlbum(value);
}
export const serializeAlbum=value=>JSON.stringify(validateAlbum(value));
export function collectAlbum(value,doc,title,id,now){
  const album=validateAlbum(value);
  if(album.entries.length>=ALBUM_MAX)throw Error('相册已满（24 张）。请先备份，再整理不需要的收藏。');
  if(!validId(id)||album.entries.some(e=>e.id===id)||!validTime(now))throw Error('无法创建作品编号或日期，请重试。');
  album.entries.unshift({id,title:albumTitle(title),createdAt:now,updatedAt:now,doc:validateDoodle(doc)});return album;
}
export function renameAlbum(value,id,title,now){
  const album=validateAlbum(value),entry=album.entries.find(e=>e.id===id);
  if(!entry||!validTime(now))throw Error('作品已不在当前相册里，请重新选择。');
  const next=albumTitle(title);if(next!==entry.title){entry.title=next;entry.updatedAt=Math.max(entry.updatedAt,now);}return album;
}
export function removeAlbum(value,id){
  const album=validateAlbum(value);if(!album.entries.some(e=>e.id===id))throw Error('作品已不在当前相册里。');
  album.entries=album.entries.filter(e=>e.id!==id);return album;
}
/** Merge only; imports never replace existing entries. Same-ID variants get a new ID. */
export function mergeAlbum(current,incoming){
  const album=validateAlbum(current),other=validateAlbum(incoming),ids=new Set(album.entries.map(e=>e.id)),added=[];let skipped=0,copies=0;
  for(const entry of other.entries){
    const payload=e=>JSON.stringify([e.title,e.createdAt,e.updatedAt,e.doc]);
    if([...album.entries,...added].some(e=>payload(e)===payload(entry))){skipped++;continue;}
    if(ids.has(entry.id)){const base=entry.id.slice(0,50);let suffix=2,id;do{id=base+'-copy-'+suffix++;}while(ids.has(id));entry.id=id;copies++;}
    ids.add(entry.id);added.push(entry);
  }
  if(album.entries.length+added.length>ALBUM_MAX)throw Error('合并后会超过 24 张，未导入任何作品。请先备份并整理相册。');
  album.entries=[...added,...album.entries];return {album,added:added.length,skipped,copies};
}
export function readAlbum(storage){
  let raw;try{raw=storage.getItem(ALBUM_KEY);}catch{return {kind:'unavailable',raw:null,album:emptyAlbum()};}
  if(raw===null)return {kind:'empty',raw,album:emptyAlbum()};
  try{return {kind:'loaded',raw,album:parseAlbum(raw)};}catch{return {kind:'damaged',raw,album:emptyAlbum()};}
}
export function writeAlbum(storage,value,expectedRaw){
  const raw=serializeAlbum(value);
  try{if(storage.getItem(ALBUM_KEY)!==expectedRaw)return {kind:'conflict'};storage.setItem(ALBUM_KEY,raw);return {kind:'saved',raw};}catch{return {kind:'unavailable'};}
}
