import {validateDoodle} from './pixel-doodle.js?doodle-v1';
export const DOODLE_SAVE_KEY='march-rabbit:pixel-doodle:v1';
export const DOODLE_SAVE_LIMIT=20000;
/** Read only this key. Bad or future-format saves remain untouched. */
export function readDoodleSave(storage) {
  let raw;try{raw=storage.getItem(DOODLE_SAVE_KEY);}catch{return {kind:'unavailable',raw:null,doc:null};}
  if(raw===null)return {kind:'empty',raw,doc:null};
  try{if(typeof raw!=='string'||raw.length>DOODLE_SAVE_LIMIT)throw Error('oversize');return {kind:'loaded',raw,doc:validateDoodle(JSON.parse(raw))};}
  catch{return {kind:'damaged',raw,doc:null};}
}
/** Optimistic local concurrency check; never overwrite another tab without an explicit choice. */
export function writeDoodleSave(storage,value,expectedRaw,{force=false}={}) {
  const doc=validateDoodle(value),raw=JSON.stringify(doc);
  try{const current=storage.getItem(DOODLE_SAVE_KEY);if(!force&&current!==expectedRaw)return {kind:'conflict'};storage.setItem(DOODLE_SAVE_KEY,raw);return {kind:'saved',raw};}
  catch{return {kind:'unavailable'};}
}
