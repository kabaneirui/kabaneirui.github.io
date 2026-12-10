export const ESTATE_VIEW=Object.freeze({width:1280,height:840,originX:520,originY:55,tileX:16,tileY:8});
export function estateProject(x,y){return {x:520+(x-y),y:55+(x+y)/2};}
export function estateUnproject(x,y){const a=x-520,b=(y-55)*2;return {x:(a+b)/2,y:(b-a)/2};}
export function estatePointer(clientX,clientY,rect){if(!rect||rect.width<=0||rect.height<=0)return null;const p=estateUnproject((clientX-rect.left)*1280/rect.width,(clientY-rect.top)*840/rect.height);return Number.isFinite(p.x)&&Number.isFinite(p.y)?p:null;}
export function animalPose(layout,slot,now,effects=true){const zone=layout.animalZones[slot],r=layout.pastures[zone],phase=effects?now/6500+slot*2.37:slot*2.37;return {x:r.x+22+(r.width-44)*(.5+.42*Math.sin(phase)),y:r.y+22+(r.height-44)*(.5+.42*Math.sin(phase*.71+slot)),zone};}
export function targetAnchor(target){return estateProject(target.x+target.width/2,target.y+target.height/2);}
