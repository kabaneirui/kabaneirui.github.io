import {domFixture} from './mailbox-dom.js';
import {mountAquarium} from '../../assets/aquarium/ui.js';
import {AQUARIUM_SAVE_KEY} from '../../assets/aquarium/save.js';
export function aquariumFixture({raw=null,noCanvas=false,unavailable=false,reduced=false}={}){
  const f=domFixture(),saved=new Map([['arcade-save','original game'],['march-rabbit:pixel-doodle:v1','original paint'],['march-rabbit:farm-demo:v1','original farm']]),accesses=[],writes=[],frames=new Map();if(raw!==null)saved.set(AQUARIUM_SAVE_KEY,raw);
  let failRead=unavailable,failWrite=unavailable,count=0;const storage={getItem(k){accesses.push(k);if(failRead)throw Error('blocked');return saved.get(k)??null;},setItem(k,v){if(failWrite)throw Error('quota');writes.push([k,v]);saved.set(k,v);}};
  f.document.getElementById=id=>f.node(id);f.node('arcade-player').hidden=true;f.win.innerHeight=800;
  const media=f.document.createElement('div');media.matches=reduced;f.win.matchMedia=()=>media;f.win.requestAnimationFrame=fn=>{frames.set(++count,fn);return count;};f.win.cancelAnimationFrame=id=>frames.delete(id);
  const ctx={clearRect(){},fillRect(){},strokeRect(){},save(){},restore(){},translate(){},scale(){}};
  const canvas=f.node('aqua-canvas');canvas.getContext=()=>noCanvas?null:ctx;let rect={left:0,top:0,width:480,height:270,bottom:270};canvas.getBoundingClientRect=()=>rect;
  let capture=null;canvas.setPointerCapture=id=>capture=id;canvas.hasPointerCapture=id=>capture===id;canvas.releasePointerCapture=id=>{capture=null;canvas.fire('lostpointercapture',{pointerId:id});};
  const controller=mountAquarium(f.root,{hostWindow:f.win,getStorage:()=>storage,random:()=>.4});
  return {...f,canvas,ctx,controller,media,saved,storage,accesses,writes,frames,block(read,write=read){failRead=read;failWrite=write;},rect(value){rect={...rect,...value};},tick(time){const callbacks=[...frames.values()];frames.clear();for(const fn of callbacks)fn(time);},down(x,y,args={}){return canvas.fire('pointerdown',{clientX:x,clientY:y,button:0,pointerId:1,...args});},move(x,y,args={}){return canvas.fire('pointermove',{clientX:x,clientY:y,pointerId:1,...args});},up(args={}){return canvas.fire('pointerup',{pointerId:1,...args});},key(key,args={}){return canvas.fire('keydown',{key,...args});}};
}
