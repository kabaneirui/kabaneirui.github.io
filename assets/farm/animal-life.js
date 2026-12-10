import {estateFacing} from './estate-map.js?decorations-v1';
/** A bounded, deterministic visual routine. No per-frame position belongs in a shared save. */
import {ANIMAL_ACTIVITIES} from './animal-visual.js?decorations-v1';
export {ANIMAL_ACTIVITIES};
export const ANIMAL_LIFE_LABELS=Object.freeze({walk:'散步',idle:'看看周围',groom:'理理绒毛',graze:'吃点青草',peck:'啄啄草地',sleep:'安静休息'});
const mod=(n,d)=>(n%d+d)%d;
function seed(n,slot){let x=Math.imul(n+1,1597334677)^Math.imul(slot+3,3812015801);x=Math.imul(x^(x>>>16),2246822507);return (x>>>0)/4294967296;}
function point(rect,index,slot){
  const corners=[[.24,.24],[.76,.24],[.76,.76],[.24,.76]],corner=corners[mod(index,4)],jitter=seed(index,slot)*.12-.06;
  return {x:rect.x+22+(rect.width-44)*(corner[0]+jitter),y:rect.y+22+(rect.height-44)*(corner[1]-jitter)};
}
/** Absolute time only selects a small current leg: days away never cause catch-up loops. */
export function animalLifePose(layout,slot,now,{kind='rabbit',night=false,effects=true}={}){
  const zone=layout.animalZones[slot],rect=layout.pastures[zone],activity=ANIMAL_ACTIVITIES[kind]??'idle';
  if(night||!effects){const p=point(rect,slot,slot);return {...p,zone,heading:slot%2?'front-left':'front-right',moving:false,action:night?'sleep':'idle',phase:0};}
  const walk=kind==='sheep'?14500:kind==='chicken'?10000:12000,look=3500,play=kind==='chicken'?6500:8000,rest=3000,period=walk+look+play+rest;
  const clock=(Number.isFinite(now)?now:0)+slot*7313,leg=Math.floor(clock/period),elapsed=mod(clock,period),a=point(rect,leg,slot),b=point(rect,leg+1,slot);
  const heading=estateFacing(b.x-a.x,b.y-a.y),walking=elapsed<walk;
  // Smooth starts/stops; stationary activities have their own independent source poses.
  const u=Math.min(1,elapsed/walk),t=u*u*(3-2*u),action=walking?'walk':elapsed<walk+look?'idle':elapsed<walk+look+play?activity:'idle';
  const activityStart=walk+look;
  return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,zone,heading:action===activity&&activity!=='idle'?`front-${heading.split('-')[1]}`:heading,
    moving:walking,action,phase:action===activity?Math.max(0,elapsed-activityStart)/1000:elapsed/1000};
}
export function animalLifeLabel(kind,night){return night?'正安静休息；成长和礼物照常计时':`${kind==='sheep'?'慢慢散步、停留吃草':kind==='chicken'?'散步、看看周围、低头啄地':'散步、看看周围、坐下理毛'}；夜间安静休息`;}
