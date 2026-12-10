import {DECORATIONS,decorationRect} from './decorations.js?decorations-v1';
import {animalFrame,ANIMAL_FOOT_ANCHOR} from './animal-visual.js?decorations-v1';
import {animalLifePose} from './animal-life.js?decorations-v1';
import {ESTATE_VIEW,estateProject} from './estate-map.js?decorations-v1';
import {validateLayout,targetsForLayout} from './layout.js?decorations-v1';
const palette={grass:'#a6cc69',grass2:'#afd474',grass3:'#a1c662',road:'#ead4a6',ink:'#466243'};
function polygon(c,points,fill,stroke){c.beginPath();points.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();c.fillStyle=fill;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=1;c.stroke();}}
function tile(c,x,y,w,h,color,line){polygon(c,[estateProject(x,y),estateProject(x+w,y),estateProject(x+w,y+h),estateProject(x,y+h)],color,line);}
function oval(c,x,y,rx,ry,color){c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill();}
function sprite(c,img,p,width,height){if(img)c.drawImage(img,p.x-width/2,p.y-height,width,height);}
/** Both views use the same foot anchor; turning cannot jump or move the shadow. */
export function drawEstateAnimal(c,images,kind,p,size,heading,action='idle'){
  const frame=animalFrame(kind,heading,action);if(!frame)return;
  const image=images[frame.key]??images[`${kind}-front`];if(!image)return;
  c.save();c.translate(p.x,p.y);if(frame.flip)c.scale(-1,1);
  c.drawImage(image,-size/2,-size*ANIMAL_FOOT_ANCHOR,size,size);c.restore();
}
function flower(c,x,y,i){const p=estateProject(x,y);c.fillStyle='#6b9a4e';c.fillRect(p.x,p.y-5,2,7);const hue=['#fff3b4','#efadbd','#e8e2fb','#fafbf1'][i%4];oval(c,p.x,p.y-7,3.2,2.6,hue);oval(c,p.x,p.y-7,1.1,1,'#f0ce67');}
function fence(c,x,y,w,h){const points=[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h},{x,y}];for(let i=1;i<points.length;i++){const a=estateProject(points[i-1].x,points[i-1].y),b=estateProject(points[i].x,points[i].y);c.strokeStyle='#c19c69';c.lineWidth=4;c.beginPath();c.moveTo(a.x,a.y-12);c.lineTo(b.x,b.y-12);c.stroke();for(let q=0;q<Math.hypot(b.x-a.x,b.y-a.y);q+=22){const t=q/Math.hypot(b.x-a.x,b.y-a.y),px=a.x+(b.x-a.x)*t,py=a.y+(b.y-a.y)*t;c.fillStyle='#f6e4b7';c.fillRect(px-2,py-24,4,25);}}}
function caption(c,text,x,y){const p=estateProject(x,y);c.font='bold 12px system-ui';const width=c.measureText(text).width+20;c.fillStyle='#fdf4d9ee';c.fillRect(p.x-width/2,p.y-15,width,23);c.fillStyle=palette.ink;c.textAlign='center';c.fillText(text,p.x,p.y+1);c.textAlign='left';}
/** Ground paths are painted before sprites; preview is never written to the world. */
export function drawEstateDecoration(c,images,item,{preview=false,valid=true}={}){
  const r=decorationRect(item),spec=DECORATIONS[item?.kind];if(!r||!spec)return;
  const p=estateProject(r.x+r.width/2,r.y+r.height/2),key=`decor-${item.kind}${item.kind==='bench'?`-${item.rotation}`:item.kind==='flowerbed'?`-${item.rotation%2}`:''}`;
  c.save();if(preview)c.globalAlpha=.65;
  if(item.kind==='path'){
    tile(c,r.x+1,r.y+1,r.width-2,r.height-2,'#c8c7b2','#989f8b');
    for(let n=0;n<3;n++)tile(c,r.x+3,r.y+3+n*9,r.width-6,7,n%2?'#e0ddc9':'#d7d5bd','#b1b6a1');
  }else{
    oval(c,p.x,p.y+2,item.kind==='pot'?10:spec.size*.23,5,'#546f3a24');
    const image=images[key];if(image)c.drawImage(image,p.x-spec.size/2,p.y-spec.size*232/256,spec.size,spec.size);
  }
  if(preview)tile(c,r.x,r.y,r.width,r.height,valid?'#f9edaf44':'#ed6e7344',valid?'#e5c269':'#bc464d');
  c.restore();
}
export function drawEstateTerrain(c){
  const g=c.createLinearGradient(0,0,0,840);g.addColorStop(0,'#96d6e1');g.addColorStop(1,'#e4f0da');c.fillStyle=g;c.fillRect(0,0,1280,840);
  // The floating edge and coastline are visual scenery, not shared resources.
  polygon(c,[estateProject(0,0),estateProject(768,0),{...estateProject(768,512),y:estateProject(768,512).y+24},{...estateProject(0,512),y:estateProject(0,512).y+24}], '#789950');
  for(let y=0;y<512;y+=16)for(let x=0;x<768;x+=16){const n=(Math.imul(x+7,83)^Math.imul(y+3,51))>>>0;tile(c,x,y,16,16,[palette.grass,palette.grass2,palette.grass3][n%3]);}
  tile(c,24,224,704,40,palette.road,'#dac391');tile(c,352,224,48,288,palette.road,'#dac391');tile(c,126,208,44,16,palette.road);
  for(let i=0;i<140;i++){const x=20+(i*113)%720,y=18+(i*71)%474;if((y>210&&y<276)||(x>345&&x<405)||(x>50&&x<350&&y>270)||(x>410&&y>280))continue;flower(c,x,y,i);}
  for(let x=0;x<768;x+=20){flower(c,x,10,x/20);flower(c,x,500,x/20+1);}for(let y=10;y<490;y+=20){flower(c,12,y,y/20);flower(c,756,y,y/20);}
  tile(c,40,216,216,6,'#d5b488');
}
export function drawEstate(c,{world,walker,selected,images={},time=0,now=0,effects=true,terrain=null,preview=null}){
  c.imageSmoothingEnabled=true;if(terrain)c.drawImage(terrain,0,0);else drawEstateTerrain(c);
  const layout=validateLayout(world?.layout),targets=targetsForLayout(layout),objects=[];
  layout.pastures.forEach((r,i)=>{tile(c,r.x,r.y,r.width,r.height,i?'#bad789':'#b4d483','#90b466');for(let n=0;n<15;n++)flower(c,r.x+8+n*13%(r.width-16),r.y+12+n*17%(r.height-24),n);fence(c,r.x,r.y,r.width,r.height);caption(c,i?'暖阳牧场':'花间牧场',r.x+r.width/2,r.y+6);});
  const decorations=world?.decorations?.items??[];
  for(const item of decorations)if(item){const r=decorationRect(item);if(item.kind==='path')drawEstateDecoration(c,images,item);else objects.push({depth:r.x+r.width/2+r.y+r.height/2,draw(){drawEstateDecoration(c,images,item);if(selected?.group==='decorations'&&decorations[selected.slot]===item)tile(c,r.x,r.y,r.width,r.height,'#fff4af33','#e2bd65');}});}
  objects.push({depth:350,draw(){const p=estateProject(148,202);oval(c,p.x,p.y,100,25,'#57783b33');sprite(c,images.cottage,p,205,212);}});
  objects.push({depth:489,draw(){sprite(c,images.greenhouse,estateProject(310,187),115,118);}});
  objects.push({depth:890,draw(){sprite(c,images.pond,estateProject(670,186),184,160);}});
  for(const t of targets){const e=world?.[t.group]?.[t.slot],p=estateProject(t.x+t.width/2,t.y+t.height/2);
    if(t.group==='plots'){tile(c,t.x,t.y,t.width,t.height,'#b38b61','#8f714f');tile(c,t.x+2,t.y+2,t.width-4,t.height-4,e?.watered?'#936e53':'#a7825c');for(let n=0;n<3;n++)tile(c,t.x+4,t.y+6+n*9,t.width-8,2,'#815f47');
      if(e)objects.push({depth:t.x+t.y+t.height,draw(){for(const dx of [12,32]){const pos=estateProject(t.x+dx,t.y+25);if(e.progress<.45){oval(c,pos.x-3,pos.y-5,5,3,'#93c766');oval(c,pos.x+3,pos.y-8,5,3,'#68a451');}else sprite(c,images[e.kind],pos,e.ready?27:21,e.ready?32:25);}}});
    }else if(t.group==='trees'){tile(c,t.x+8,t.y+24,t.width-16,t.height-28,'#8fb658');if(e)objects.push({depth:t.x+t.width/2+t.y+t.height,draw(){oval(c,p.x,p.y+5,33,11,'#5c793933');sprite(c,images['apple-tree'],{x:p.x,y:p.y+10},e.grown?84:54,e.grown?98:62);if(e.kind==='peach'){oval(c,p.x-18,p.y-39,5,5,'#f3aa95');oval(c,p.x+16,p.y-47,5,5,'#f3aa95');}}});else{oval(c,p.x,p.y,17,7,'#c6b28a');}}
    else if(e){
      const pose=animalLifePose(layout,t.slot,now,{kind:e.kind,night:!!world?.weather?.night,effects}),a=estateProject(pose.x,pose.y),size=e.grown?76:54;
      objects.push({depth:pose.x+pose.y,draw(){
        oval(c,a.x,a.y+2,e.grown?18:13,e.grown?7:5,'#546f3a28');
        let bob=0;if(effects){if(pose.moving)bob=Math.sin(time/210+t.slot)*1.2;else if(pose.action==='groom')bob=Math.sin(pose.phase*4)*.65;else if(pose.action==='peck')bob=Math.sin(pose.phase*6)*.75;}
        drawEstateAnimal(c,images,e.kind,{x:a.x,y:a.y+bob},size,pose.heading,pose.action);
        if(pose.action==='sleep'){c.fillStyle='#fff6d1';c.font='bold 11px system-ui';c.fillText('z',a.x+size*.2,a.y-size*.45-(effects?Math.sin(time/1400+t.slot)*2:0));}
      }});
    }
    if(!e&&t.group!=='plots'){c.fillStyle='#edf4d2';c.font='18px system-ui';c.fillText('+',p.x-5,p.y);}
    if(selected?.group===t.group&&selected.slot===t.slot){if(t.group!=='animals')tile(c,t.x-2,t.y-2,t.width+4,t.height+4,'#fff5c622','#fff1be');else oval(c,p.x,p.y,15,7,'#fff3c988');}
    if(e?.ready){c.fillStyle='#fff2b0';c.font='bold 17px system-ui';c.fillText('✦',p.x-7,p.y-28);}
  }
  for(const [x,y]of [[30,100],[45,450],[710,450],[410,35],[250,35]])objects.push({depth:x+y,draw(){sprite(c,images['apple-tree'],estateProject(x,y),64,78);}});
  objects.push({depth:walker.x+walker.y,draw(){const p=estateProject(walker.x,walker.y);oval(c,p.x,p.y+2,15,6,'#58724433');drawEstateAnimal(c,images,'rabbit',{x:p.x,y:p.y+(walker.moving&&effects?Math.sin(time/130)*1.5:0)},64,walker.heading);}});
  objects.sort((a,b)=>a.depth-b.depth).forEach(o=>o.draw());
  caption(c,'小兔的家',150,212);caption(c,'玻璃花房',302,210);caption(c,'庄园入口',376,492);
  if(preview?.kind)drawEstateDecoration(c,images,preview,{preview:true,valid:preview.valid});else if(preview)tile(c,preview.x,preview.y,preview.width,preview.height,preview.valid?'#fff4af66':'#ec786b66',preview.valid?'#fffae0':'#a44842');
  if(world?.weather?.night){c.fillStyle='#202e5544';c.fillRect(0,0,1280,840);for(const[x,y]of [[148,202],[376,475],[310,187]]){const p=estateProject(x,y);oval(c,p.x,p.y-18,23,20,'#f6d88633');}}
  if(world?.weather?.night)for(const item of decorations)if(item?.kind==='lamp'){const r=decorationRect(item),p=estateProject(r.x+r.width/2,r.y+r.height/2);oval(c,p.x,p.y-56,20,22,'#ffe9a133');oval(c,p.x,p.y-56,8,10,'#fff0b477');}
  if(effects&&['rain','snow'].includes(world?.weather?.kind)){c.fillStyle=world.weather.kind==='snow'?'#fffdf8aa':'#daf3f277';for(let i=0;i<70;i++)c.fillRect((i*137+time*.08)%1280,(i*71+time*(world.weather.kind==='snow'?.03:.22))%840,world.weather.kind==='snow'?3:1,world.weather.kind==='snow'?3:10);}
}
