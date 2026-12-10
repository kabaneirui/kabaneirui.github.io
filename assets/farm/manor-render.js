import {MANOR,MANOR_TARGETS} from './manor-map.js?manor-v1';
const rect=(c,color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),w,h);};
function tree(c,x,y,size=1){c.save();c.translate(x,y);c.scale(size,size);rect(c,'#714b42',-5,-8,10,25);rect(c,'#ba8061',0,-4,3,21);rect(c,'#2c6851',-22,-44,44,32);rect(c,'#3f8b58',-28,-36,56,24);rect(c,'#63aa67',-19,-47,35,20);rect(c,'#88bd6d',-14,-44,17,7);rect(c,'#366b50',-23,-13,46,7);c.restore();}
function fence(c,x,y,w){rect(c,'#ad7955',x,y+7,w,5);rect(c,'#e3bc81',x,y+5,w,4);rect(c,'#bc8d65',x,y+17,w,4);for(let a=x;a<=x+w;a+=24){rect(c,'#7d5b4c',a,y,5,28);rect(c,'#ebc995',a,y,4,24);}}
function house(c){
  rect(c,'#325f4d55',58,196,184,24);rect(c,'#a77e5b',64,130,164,80);rect(c,'#f1d2a0',68,132,156,70);rect(c,'#d3a474',68,182,156,20);
  for(let y=142;y<200;y+=16)rect(c,'#be9767',68,y,156,2);
  rect(c,'#d37b68',55,108,182,31);rect(c,'#955366',55,134,182,7);
  for(let row=0;row<9;row++){const inset=row*8;rect(c,row%2?'#b66166':'#c8746b',55+inset,106-row*6,182-inset*2,7);}
  rect(c,'#e6a078',96,86,92,3);rect(c,'#8e6157',196,62,17,34);rect(c,'#d6aa86',194,59,21,6);
  for(const x of [82,180]){rect(c,'#846d56',x,150,30,27);rect(c,'#98c9bb',x+3,153,24,21);rect(c,'#f3e4af',x+14,153,3,21);rect(c,'#f3e4af',x+3,162,24,3);rect(c,'#714e50',x-4,176,38,7);for(let i=0;i<4;i++)rect(c,i%2?'#e9ae96':'#edcf88',x+i*7,171,5,6);}
  rect(c,'#7c5b50',132,153,31,51);rect(c,'#aa7956',136,158,23,45);rect(c,'#e9c888',152,179,3,3);rect(c,'#c7b898',128,204,39,8);
  rect(c,'#9b7056',246,177,3,32);rect(c,'#e8d3a0',233,168,27,16);rect(c,'#714e50',234,166,27,4);
}
function pond(c){
  rect(c,'#76946b',600,60,134,152);rect(c,'#e0d3a2',604,56,126,148);rect(c,'#397f91',612,64,110,132);rect(c,'#67b5b2',618,68,98,120);
  rect(c,'#87ccbe',630,76,74,8);rect(c,'#499a9f',618,176,98,12);rect(c,'#93d0c1',618,92,16,74);
  for(const [x,y] of [[660,112],[700,164],[634,155]]){rect(c,'#3f8966',x,y,16,8);rect(c,'#93b77b',x+2,y,11,4);rect(c,'#edd1ae',x+6,y-4,4,4);}
  rect(c,'#795d4b',599,202,135,8);rect(c,'#bc9570',599,200,135,6);for(let x=602;x<732;x+=11)rect(c,'#e3bc86',x,200,3,6);
}
export function drawManorTerrain(c){
  rect(c,'#7fa474',0,0,768,512);
  for(let y=0;y<512;y+=16)for(let x=0;x<768;x+=16){const n=(Math.imul(x+17,73)^Math.imul(y+9,19))>>>0;rect(c,n%3?'#87ad78':'#759c6b',x,y,16,16);if(n%5===0){rect(c,'#9dba7e',x+4,y+8,2,4);rect(c,'#6d9665',x+7,y+6,2,6);}}
  rect(c,'#dac49a',40,224,688,40);rect(c,'#efd9ad',40,230,688,27);rect(c,'#d5bd91',356,212,40,300);rect(c,'#ebd3a5',362,212,28,300);rect(c,'#ebd3a5',126,206,44,22);
  for(let x=48;x<728;x+=40){rect(c,'#beaa85',x,238,5,2);rect(c,'#f8dfb4',x+16,248,7,2);}for(let y=276;y<500;y+=32)rect(c,'#c1a784',368,y,8,2);
  rect(c,'#648d63',58,270,285,169);rect(c,'#a88c64',62,274,277,161);rect(c,'#aeb87a',66,278,269,153);
  rect(c,'#6e965e',410,281,280,165);rect(c,'#aac281',416,287,268,151);fence(c,416,275,268);fence(c,416,433,268);
  for(let y=295;y<432;y+=24){rect(c,'#e3bc81',416,y,4,23);rect(c,'#e3bc81',684,y,4,23);}fence(c,432,353,244);
  house(c);pond(c);
  for(const [x,y,s] of [[30,78,1.2],[28,180,.8],[35,360,1],[286,61,1],[332,88,.8],[748,286,1],[735,458,1.2],[72,486,.8],[246,489,1]])tree(c,x,y,s);
  for(let i=0;i<45;i++){const x=28+(i*137)%714,y=22+(i*83)%470;if((y>220&&y<268)||(x>350&&x<400)|| (x>55&&x<350&&y>265&&y<445)||(x>405&&x<690&&y>275))continue;rect(c,'#6c935e',x,y+4,2,4);rect(c,i%3?'#f4d2a1':'#caa9c2',x-2,y,6,4);rect(c,'#f6df97',x,y,2,2);}
  // Well, benches, lanterns and the welcoming garden gate are scenery, not fake save items.
  rect(c,'#526f63',290,171,35,30);rect(c,'#c0bf9e',287,172,40,10);rect(c,'#8a7963',292,153,4,28);rect(c,'#8a7963',318,153,4,28);rect(c,'#b07062',285,148,44,8);rect(c,'#deb796',294,185,26,3);
  rect(c,'#6d634d',546,231,4,22);rect(c,'#6d634d',580,231,4,22);rect(c,'#ac835a',541,225,49,9);rect(c,'#e4b882',541,220,49,5);
  fence(c,288,486,55);fence(c,408,486,55);rect(c,'#c19368',336,462,7,40);rect(c,'#c19368',408,462,7,40);rect(c,'#e6c994',332,459,15,6);rect(c,'#e6c994',404,459,15,6);
}
function crop(c,t,e,now,images){
  rect(c,'#6e4c42',t.x,t.y,t.width,t.height);rect(c,'#987054',t.x+2,t.y+2,t.width-4,t.height-4);
  for(let y=t.y+8;y<t.y+t.height;y+=9)rect(c,e?.watered?'#6d5145':'#745341',t.x+3,y,t.width-6,3);
  if(!e){rect(c,'#c7a477',t.x+21,t.y+12,6,12);rect(c,'#c7a477',t.x+18,t.y+15,12,6);return;}
  const p=Math.max(0,Math.min(1,(now-e.startedAt)/(e.readyAt-e.startedAt)));
  for(const dx of [7,26]){if(p<.5){rect(c,'#345943',t.x+dx+7,t.y+17,2,10);rect(c,'#a7d381',t.x+dx,t.y+14,8,6);rect(c,'#65a66b',t.x+dx+9,t.y+11,7,6);}else if(images[e.kind])c.drawImage(images[e.kind],t.x+dx-1,t.y+(p<1?7:1),p<1?21:26,p<1?21:30);}
}
function animal(c,t,e,now,time,effects,images){
  rect(c,'#cfbd8c',t.x,t.y,t.width,t.height);for(let i=0;i<10;i++)rect(c,'#e6d59a',t.x+4+(i*17)%65,t.y+8+(i*13)%44,7,2);
  if(!e){rect(c,'#95785b',t.x+30,t.y+21,16,13);rect(c,'#e5caa0',t.x+33,t.y+24,10,7);return;}
  const grown=now>=e.adultAt,size=grown?38:27,bob=effects?Math.round(Math.sin(time/900+t.slot)*2):0,dx=effects?Math.sin(time/2700+t.slot)*6:0;
  rect(c,'#746a5644',t.x+22+dx,t.y+44,30,5);if(images[e.kind])c.drawImage(images[e.kind],t.x+(t.width-size)/2+dx,t.y+t.height-size-7+bob,size,size);
}
function farmer(c,walker,time,effects){
  const x=Math.round(walker.x),y=Math.round(walker.y),step=walker.moving&&effects?Math.floor(time/130)%2:0;
  rect(c,'#314b4844',x-11,y+1,22,5);rect(c,'#3b3c54',x-9,y-9,7,11-step*2);rect(c,'#3b3c54',x+2,y-9,7,9+step*2);
  rect(c,'#f5e5bc',x-12,y-26,24,19);rect(c,'#6a86ad',x-9,y-18,18,13);rect(c,'#9cbfd0',x-6,y-16,12,8);
  rect(c,'#6f5556',x-12,y-41,24,19);rect(c,'#fff1d4',x-10,y-40,20,17);rect(c,'#fff1d4',x-9,y-53,6,17);rect(c,'#fff1d4',x+3,y-53,6,17);
  rect(c,'#e8aeaa',x-7,y-51,2,11);rect(c,'#e8aeaa',x+5,y-51,2,11);
  if(walker.facing!=='up'){rect(c,'#564752',x-6,y-33,3,4);rect(c,'#564752',x+3,y-33,3,4);rect(c,'#e8aeaa',x-8,y-27,4,3);rect(c,'#e8aeaa',x+4,y-27,4,3);}
  rect(c,'#d2ab73',x-15,y-41,30,4);rect(c,'#ead09a',x-10,y-46,20,6);rect(c,'#f3d98f',x+10,y-37,4,4);
}
export function drawManor(c,{world,walker,selected,images={},time=0,now=0,effects=true,terrain=null}){
  c.imageSmoothingEnabled=false;if(terrain)c.drawImage(terrain,0,0);else drawManorTerrain(c);
  for(const t of MANOR_TARGETS){const e=world?.[t.group]?.[t.slot]??null;
    if(t.group==='plots')crop(c,t,e,now,images);
    else if(t.group==='animals')animal(c,t,e,now,time,effects,images);
    else if(e){tree(c,t.x+32,t.y+48,e.grown ? .95 : .65);if(images[e.kind]&&now>=e.readyAt)c.drawImage(images[e.kind],t.x+17,t.y+10,30,30);}
    else{rect(c,'#638357',t.x+15,t.y+33,35,15);rect(c,'#a18a62',t.x+19,t.y+34,27,9);rect(c,'#e9d2a1',t.x+30,t.y+34,5,8);}
    if(selected?.group===t.group&&selected.slot===t.slot){c.strokeStyle='#fff0ba';c.lineWidth=2;c.strokeRect(t.x-3,t.y-3,t.width+6,t.height+6);}
    if(e&&now>=e.readyAt){rect(c,'#4c7048',t.x+t.width-13,t.y-9,14,12);rect(c,'#f9df8e',t.x+t.width-10,t.y-7,8,8);}
  }
  if(walker.path.length){const last=walker.path.at(-1);rect(c,'#f9df8e88',last.x-5,last.y-3,10,6);}
  farmer(c,walker,time,effects);
  const weather=world?.weather;
  if(weather?.night){rect(c,'rgba(26,27,63,.26)',0,0,MANOR.width,MANOR.height);for(const [x,y] of [[146,166],[250,171],[340,462],[412,462]]){rect(c,'rgba(255,215,130,.14)',x-15,y-15,30,30);rect(c,'#fff0b2',x-3,y-5,6,8);}}
  if(effects&&weather?.kind==='rain'){for(let i=0;i<55;i++){const x=(i*137+time*.075)%768,y=(i*71+time*.2)%512;rect(c,'#c4e5e955',x,y,1,8);}}
  if(effects&&weather?.kind==='snow'){for(let i=0;i<40;i++)rect(c,'#f4f4eebb',(i*131+Math.sin(time/1000+i)*7+768)%768,(i*79+time*.02)%512,2,2);}
  if(effects){for(let i=0;i<4;i++){const x=641+i*18,y=94+Math.sin(time/700+i)*3;rect(c,'#b7e2d0',x,y,10,1);}if(weather?.night)for(let i=0;i<12;i++)rect(c,'#f6e79b88',(i*177+time*.009)%768,280+(i*33)%205,2,2);}
}
