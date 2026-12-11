import {estateProject} from './estate-map.js?cottage-v1';
import {drawEstateAnimal} from './estate-render.js?cottage-v1';
/** Local room navigation and presentation only: no clocks, network or save mutations. */
export {COTTAGE_FLOOR,COTTAGE_EXIT,COTTAGE_DOOR,COTTAGE_FURNITURE} from './cottage-layout.js?furnish-v1';
import {COTTAGE_FLOOR,COTTAGE_EXIT,COTTAGE_FURNITURE,cottageFurniture,roomPointWalkable} from './cottage-layout.js?furnish-v1';
export function createCottageWalker(){return {x:COTTAGE_EXIT.x,y:COTTAGE_EXIT.y-16,path:[],heading:'back-right',moving:false};}
export function cottageWalkable(x,y,layout){return roomPointWalkable(x,y,cottageFurniture(layout));}
export function cottagePath(from,to,layout){
  const items=cottageFurniture(layout),walkable=(x,y)=>roomPointWalkable(x,y,items);
  if(!from||!to||![from.x,from.y,to.x,to.y].every(Number.isFinite)||!walkable(from.x,from.y))return [];
  const cols=48,rows=32,cell=n=>({x:n%cols*16+8,y:Math.floor(n/cols)*16+8}),start=Math.floor(from.y/16)*cols+Math.floor(from.x/16),parents=new Int16Array(cols*rows).fill(-1),queue=[start];
  parents[start]=start;let best=start,distance=Infinity;
  for(let head=0;head<queue.length;head++){
    const n=queue[head],p=cell(n),d=(p.x-to.x)**2+(p.y-to.y)**2;if(d<distance){distance=d;best=n;}
    for(const[dx,dy]of [[0,-1],[1,0],[0,1],[-1,0]]){const x=n%cols+dx,y=Math.floor(n/cols)+dy,i=y*cols+x;if(x<0||x>=cols||y<0||y>=rows||parents[i]!==-1)continue;const next=cell(i);if(!walkable(next.x,next.y))continue;parents[i]=n;queue.push(i);}
  }
  const path=[];for(let i=best;i!==start;i=parents[i])path.push(cell(i));return path.reverse();
}
/** Check the player's grid cell against the entrance after a shared layout change. */
export function cottageReachable(point,layout){
  if(!point||!cottageWalkable(point.x,point.y,layout))return false;
  const spawn=createCottageWalker(),goal={x:Math.floor(point.x/16)*16+8,y:Math.floor(point.y/16)*16+8};
  const end=cottagePath(spawn,goal,layout).at(-1)??{x:Math.floor(spawn.x/16)*16+8,y:Math.floor(spawn.y/16)*16+8};
  return end.x===goal.x&&end.y===goal.y;
}
export function cottageFurnitureHit(p,layout){
  if(!p||![p.x,p.y].every(Number.isFinite))return null;
  const screen=estateProject(p.x,p.y);
  const layer=i=>i.id==='rug'?0:i.id==='window'?1:2;
  return cottageFurniture(layout).sort((a,b)=>layer(b)-layer(a)||(b.x+b.y+b.width/2+b.height/2)-(a.x+a.y+a.width/2+a.height/2)).find(i=>{
    const anchor=estateProject(i.x+i.width/2,i.y+i.height/2);
    return Math.abs(screen.x-anchor.x)<i.size*.36&&screen.y>anchor.y-i.size*.85&&screen.y<anchor.y+8;
  })??null;
}
function polygon(c,points,fill,line){c.beginPath();points.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();c.fillStyle=fill;c.fill();if(line){c.strokeStyle=line;c.lineWidth=1;c.stroke();}}
function tile(c,r,fill,line){polygon(c,[estateProject(r.x,r.y),estateProject(r.x+r.width,r.y),estateProject(r.x+r.width,r.y+r.height),estateProject(r.x,r.y+r.height)],fill,line);}
function oval(c,x,y,rx,ry,color){c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill();}
function art(c,image,p,size){if(image)c.drawImage(image,p.x-size/2,p.y-size*232/256,size,size);}
export function drawCottage(c,{world,walker,images={},action=null,time=0,effects=true,preview=null,selection=null,thought=null}){
  const night=!!world?.weather?.night,f=COTTAGE_FLOOR,items=cottageFurniture(world?.cottageLayout),g=c.createLinearGradient(0,0,0,840);g.addColorStop(0,night?'#405467':'#cbded3');g.addColorStop(1,night?'#869788':'#f2e8cf');c.fillStyle=g;c.fillRect(0,0,1280,840);
  // Cutaway walls are behind the floor, leaving the front sides open to the player.
  const a=estateProject(f.x,f.y),b=estateProject(f.x+f.width,f.y),d=estateProject(f.x,f.y+f.height),lift=p=>({x:p.x,y:p.y-132});
  polygon(c,[a,b,lift(b),lift(a)],night?'#d0c8af':'#f4ead3','#c6ba9c');polygon(c,[a,d,lift(d),lift(a)],night?'#b7c3a5':'#dde4c5','#b7c5a3');
  for(let y=f.y;y<f.y+f.height;y+=16)for(let x=f.x;x<f.x+f.width;x+=64)tile(c,{x,y,width:64,height:16},(x/64+y/16)%2?'#d4ac7d':'#dab88b','#c8a67a');
  tile(c,{x:f.x,y:f.y+f.height,width:f.width,height:8},'#a78059');
  const rug=items.find(i=>i.id==='rug');art(c,images['cottage-rug'],estateProject(rug.x+rug.width/2,rug.y+rug.height/2),rug.size);
  // A translucent pane carries actual weather/daylight; no fabricated temperature.
  const win=items.find(i=>i.id==='window'),wp=estateProject(win.x+win.width/2,win.y+win.height/2);
  oval(c,wp.x,wp.y-58,32,36,night?'#36506b':'#aed9dd');art(c,images['cottage-window'],wp,win.size);
  // Tint only the four glass panes; the source window is daytime art, so leaving
  // it untouched would falsely keep blue daytime skies during Beijing nights.
  if(night){for(const pane of [[[91,82],[120,72],[120,122],[89,118]],[[136,74],[159,83],[166,127],[136,123]],[[88,132],[120,138],[120,160],[87,153]],[[136,139],[167,146],[168,166],[136,161]]])polygon(c,pane.map(([x,y])=>({x:wp.x+(x-128)*win.size/256,y:wp.y+(y-232)*win.size/256})),'#183653d9');oval(c,wp.x+10,wp.y-63,4,4,'#fff0b9');}else if(world?.weather?.kind==='sunny'){oval(c,wp.x+10,wp.y-64,4,4,'#f7df8b');}
  if(['rain','snow'].includes(world?.weather?.kind)){
    c.fillStyle=world.weather.kind==='snow'?'#fffaf1':'#6c91b1';for(let i=0;i<9;i++)c.fillRect(wp.x-16+i%3*12,wp.y-66+((i*7+(effects?time*.025:0))%22),2,world.weather.kind==='snow'?2:5);
  }
  const objects=items.filter(i=>i.id!=='window'&&i.id!=='rug').map(i=>({depth:i.x+i.width/2+i.y+i.height/2,draw(){const p=estateProject(i.x+i.width/2,i.y+i.height/2);oval(c,p.x,p.y+2,i.size*.24,8,'#64563e20');art(c,images['cottage-'+i.id],p,i.size);}}));
  const rest=action?.id==='bed',bed=items[0],point=rest?{x:bed.x+bed.width/2,y:bed.y+bed.height/2}:walker;
  objects.push({depth:rest?bed.x+bed.width/2+bed.y+bed.height/2+1:walker.x+walker.y,draw(){const p=estateProject(point.x,point.y);oval(c,p.x,p.y+2,16,6,'#65563c22');drawEstateAnimal(c,images,'rabbit',{x:p.x+(rest?8:0),y:p.y-(rest?45:0)},64,walker.heading,rest?'sleep':['desk','rug'].includes(action?.id)?'groom':'idle');if(action?.id==='desk'){c.fillStyle='#fff5d9';c.fillRect(p.x+10,p.y-29,18,12);c.strokeStyle='#a37c53';c.strokeRect?.(p.x+10,p.y-29,18,12);}}});
  objects.sort((a,b)=>a.depth-b.depth).forEach(i=>i.draw());
  if(effects&&typeof thought==='string'&&thought){
    const anchor=estateProject(point.x,point.y),chars=Array.from(thought).slice(0,32),lines=[chars.slice(0,16).join(''),chars.slice(16).join('')].filter(Boolean);c.font='13px system-ui';
    const width=Math.max(...lines.map(t=>c.measureText(t).width))+24,height=lines.length*18+18,x=Math.max(12,Math.min(1280-width-12,anchor.x-width/2)),y=Math.max(14,anchor.y-(rest?108:80)-height);
    polygon(c,[{x:x+6,y},{x:x+width-6,y},{x:x+width,y:y+6},{x:x+width,y:y+height-6},{x:x+width-6,y:y+height},{x:anchor.x+5,y:y+height},{x:anchor.x,y:y+height+7},{x:anchor.x-5,y:y+height},{x:x+6,y:y+height},{x,y:y+height-6},{x,y:y+6}],'#fff9e9','#a9bd90');
    c.fillStyle='#446144';c.textAlign='center';lines.forEach((line,n)=>c.fillText(line,x+width/2,y+18+n*18));c.textAlign='left';
  }

  if(selection!==null&&items[selection])tile(c,items[selection],'#fff4af22','#c6a356');
  if(preview){const item=items[preview.slot];if(item){const draft={...item,x:preview.x,y:preview.y};c.save();c.globalAlpha=.55;art(c,images['cottage-'+item.id],estateProject(draft.x+draft.width/2,draft.y+draft.height/2),item.size);c.restore();tile(c,draft,preview.valid?'#fff4af44':'#ef7d7444',preview.valid?'#caab53':'#b54c4c');}}

  if(night){c.fillStyle='#49362c18';c.fillRect(0,0,1280,840);}const fire=items.find(i=>i.id==='fireplace'),fp=estateProject(fire.x+fire.width/2,fire.y+fire.height/2);oval(c,fp.x,fp.y-32,36,30,'#ffd58b28');oval(c,fp.x,fp.y-32,15+(effects?Math.sin(time/500)*2:0),12,'#ffc57625');
  const exit=estateProject(COTTAGE_EXIT.x,COTTAGE_EXIT.y);tile(c,{x:352,y:408,width:48,height:16},'#b9c99e','#80946d');c.fillStyle='#526443';c.font='bold 13px system-ui';c.textAlign='center';c.fillText('回到庄园 ↘',exit.x,exit.y+24);c.textAlign='left';
}
