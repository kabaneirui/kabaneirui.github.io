import {TANK_WIDTH,TANK_HEIGHT,DECOR,SPECIES} from './aquarium.js?aquarium-v1';
/** Original, code-native pixel art. Every visible pixel is an integer rectangle. */
const SPRITES={
  sun:['       oo           ','     ooyyoo         ','    oyyywwyo        ','o  oyyyyyyyyo       ','oooyyyyyykkyo       ','ooooyyyyykwyyo      ','oooyyyyyyyyyo       ','o  oyyyoyyyo        ','    oooyyoo         ','       oo           '],
  blue:['       oo           ','     oobboo         ','    obbwwbbo        ','oo obbbbbbbbo       ','ooobbbbbbkkbo       ','ooobbbbbbkwbbo      ','oo obbbbbbbbo       ','    obbbbbbbo       ','     oobbboo        ','       oo           '],
  pink:['       oo           ','     ooppboo        ','    oppwwppo        ','o  oppppppppo       ','oooppppppkkpo       ','oooopppppkwppo      ','ooopppppppppo       ','o  opppoppbo        ','    oooppbo         ','       oo           '],
};
const COLORS={o:'#26334d',y:'#ffbd72',w:'#fff3c9',k:'#16213e',b:'#83e5f0',p:'#f7a6cc'};
const THEMES={lagoon:['#164255','#225e66','#397778','#a9d8c5'],twilight:['#332b58','#544665','#695a7a','#f6c4cf'],moon:['#121c36','#223953','#304b63','#96bbd9']};
function pixel(ctx,color,x,y,w,h){ctx.fillStyle=color;ctx.fillRect(Math.round(x),Math.round(y),w,h);}
function fishSprite(ctx,f,time){const sprite=SPRITES[f.species],scale=f.species==='blue'?2:3;ctx.save();ctx.translate(Math.round(f.x),Math.round(f.y));ctx.scale(f.facing,1);const wag=Math.sin(time*5+f.y)>.1?1:0;for(const [y,row] of sprite.entries())for(const [x,c] of [...row].entries())if(c!==' ')pixel(ctx,COLORS[c],(x-10)*scale,(y-5)*scale+(x<4?wag*2:0),Math.ceil(scale),Math.ceil(scale));if(f.eating>0){pixel(ctx,'#fff3c9',24,-15,3,3);pixel(ctx,'#fff3c9',29,-20,2,2);}ctx.restore();}
function grass(ctx,d,t){for(let i=0;i<5;i++){const x=d.x-16+i*8,height=34+(i*13)%29,sway=Math.round(Math.sin(t*1.3+i)*3);for(let j=0;j<height;j+=6)pixel(ctx,i%2?'#81cbaa':'#4f9c8e',x+Math.round(j/height*sway),d.y-j-6,4,7);pixel(ctx,'#a6e2b6',x+sway,d.y-height,5,3);}pixel(ctx,'#497d79',d.x-19,d.y-5,38,6);}
function decoration(ctx,d,time){if(d.type==='grass'){grass(ctx,d,time);return;}if(d.type==='stone'){pixel(ctx,'#4c5876',d.x-22,d.y-15,44,16);pixel(ctx,'#8791ad',d.x-16,d.y-23,32,18);pixel(ctx,'#b1adc1',d.x-11,d.y-23,18,5);pixel(ctx,'#687992',d.x-20,d.y-9,40,8);}else if(d.type==='shell'){pixel(ctx,'#b376a0',d.x-16,d.y-17,32,15);pixel(ctx,'#e3a8c0',d.x-12,d.y-23,24,19);for(let i=-8;i<=8;i+=8)pixel(ctx,'#ffd7d5',d.x+i-2,d.y-21,3,16);pixel(ctx,'#aa779e',d.x-14,d.y-3,28,4);}else{for(const [x,h] of [[-14,24],[0,43],[12,32]]){pixel(ctx,'#d487bd',d.x+x,d.y-h,5,h);pixel(ctx,'#f5b1cf',d.x+x-4,d.y-h,13,5);}pixel(ctx,'#d487bd',d.x-14,d.y-16,31,5);pixel(ctx,'#765374',d.x-18,d.y-3,36,4);}}
export function drawAquarium(ctx,layout,scene,{selected=null,editing=false,cursor=null}={}){
  const colors=THEMES[layout.background];ctx.imageSmoothingEnabled=false;ctx.clearRect(0,0,TANK_WIDTH,TANK_HEIGHT);
  pixel(ctx,colors[0],0,0,480,270);for(let y=0;y<224;y+=32)pixel(ctx,colors[Math.min(2,Math.floor(y/80))],8,y+12,464,32);
  if(layout.light){for(let x=52;x<460;x+=92){pixel(ctx,'#e8f3cd0c',x,24,28,203);pixel(ctx,'#e8f3cd08',x+28,24,12,203);}}
  for(let i=0;i<25;i++){const x=12+(i*61)%453,y=38+(i*31)%171;pixel(ctx,'#a9d8ce28',x,y,2,2);}
  pixel(ctx,'#6b5b80',8,230,464,32);pixel(ctx,'#b9a0a6',8,242,464,21);pixel(ctx,'#dbbcb0',8,244,464,3);
  for(let i=0;i<35;i++)pixel(ctx,i%2?'#877c97':'#f0ceaf',16+(i*43)%447,249+(i*7)%12,3+(i%2),2);
  for(const d of [...layout.decor].sort((a,b)=>a.y-b.y))decoration(ctx,d,scene.time);
  for(const p of scene.food)pixel(ctx,'#ffe9ab',p.x-2,p.y-2,4,4);
  for(const f of scene.fish)fishSprite(ctx,f,scene.time);
  ctx.strokeStyle='#bdebe383';for(const b of scene.bubbles)ctx.strokeRect(Math.round(b.x+Math.sin(b.age*2)*4),Math.round(b.y),b.size,b.size);
  if(editing){for(let x=24;x<464;x+=8)pixel(ctx,'#e9daf333',x,256,1,2);const d=layout.decor.find(d=>d.id===selected);if(d){ctx.strokeStyle='#fff1a8';ctx.lineWidth=1;const s=DECOR[d.type];ctx.strokeRect(d.x-s.width/2-4,d.y-s.height-4,s.width+8,s.height+8);}}
  if(cursor){ctx.strokeStyle='#fff1a8';ctx.strokeRect(Math.round(cursor.x)-6,Math.round(cursor.y)-6,12,12);}
  if(!layout.light)pixel(ctx,'#080f2d68',8,24,464,239);
  pixel(ctx,'#a2e0d4',8,16,464,3);pixel(ctx,'#a2e0d438',12,24,3,192);pixel(ctx,'#a2e0d428',464,24,3,192);
  pixel(ctx,'#423653',0,0,480,12);pixel(ctx,'#b6a0c1',0,3,480,3);pixel(ctx,'#30243f',0,263,480,7);
  pixel(ctx,'#34465a',0,12,8,251);pixel(ctx,'#34465a',472,12,8,251);
}
export const speciesLabels=layout=>Object.keys(SPECIES).map(key=>`${SPECIES[key].name} ${layout.fish.filter(f=>f.species===key).length} 条`).join(' · ');
