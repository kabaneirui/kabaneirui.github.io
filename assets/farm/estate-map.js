export const ESTATE_VIEW=Object.freeze({width:1280,height:840,originX:520,originY:55,tileX:16,tileY:8});
export function estateProject(x,y){return {x:520+(x-y),y:55+(x+y)/2};}
export function estateUnproject(x,y){const a=x-520,b=(y-55)*2;return {x:(a+b)/2,y:(b-a)/2};}
export function estatePointer(clientX,clientY,rect){if(!rect||rect.width<=0||rect.height<=0)return null;const p=estateUnproject((clientX-rect.left)*1280/rect.width,(clientY-rect.top)*840/rect.height);return Number.isFinite(p.x)&&Number.isFinite(p.y)?p:null;}
/** Project world velocity before selecting a view; world axes are not screen directions. */
export function estateFacing(dx,dy,previous='front-right'){
  const fallback=['front-right','front-left','back-right','back-left'].includes(previous)?previous:'front-right';
  if(!Number.isFinite(dx)||!Number.isFinite(dy))return fallback;
  const x=dx-dy,y=(dx+dy)/2,epsilon=.001;
  const side=Math.abs(x)>epsilon?(x<0?'left':'right'):fallback.split('-')[1];
  const view=Math.abs(y)>epsilon?(y<0?'back':'front'):fallback.split('-')[0];
  return `${view}-${side}`;
}
export function animalPose(layout,slot,now,effects=true){
  const zone=layout.animalZones[slot],r=layout.pastures[zone],phase=effects?now/6500+slot*2.37:slot*2.37;
  const velocity=p=>({x:(r.width-44)*.42*Math.cos(p),y:(r.height-44)*.42*.71*Math.cos(p*.71+slot)});
  const v=velocity(phase),earlier=velocity(phase-.02),previous=estateFacing(earlier.x,earlier.y);
  return {x:r.x+22+(r.width-44)*(.5+.42*Math.sin(phase)),y:r.y+22+(r.height-44)*(.5+.42*Math.sin(phase*.71+slot)),zone,
    heading:effects?estateFacing(v.x,v.y,previous):'front-right',moving:effects};
}
export function targetAnchor(target){return estateProject(target.x+target.width/2,target.y+target.height/2);}
