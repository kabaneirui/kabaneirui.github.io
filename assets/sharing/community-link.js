import {shareId} from './community-schema.js?community-v1';

/** A public recommendation ID is a route, never a stored identity or credential. */
export function sharingPostId(hash){
  if(typeof hash!=='string')return null;
  let value;try{value=decodeURIComponent(hash.replace(/^#/,''));}catch{return null;}
  const id=value.startsWith('sharing-post-')?value.slice(13):'';
  return shareId(id)?id:null;
}
export function sharingPostHref(id){
  if(!shareId(id))throw new TypeError('Invalid public sharing ID');
  return '#sharing-post-'+id;
}
