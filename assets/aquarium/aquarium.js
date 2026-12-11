/** A little local aquarium. Saved layout never contains clocks, hunger or animation. */
export const TANK_WIDTH=480,TANK_HEIGHT=270,MAX_FISH=6;
export const SPECIES=Object.freeze({sun:{name:'糖橘',color:'#ffbd72',speed:30},blue:{name:'小蓝',color:'#83e5f0',speed:38},pink:{name:'桃桃',color:'#f7a6cc',speed:25}});
export const BACKGROUNDS=Object.freeze(['lagoon','twilight','moon']);
export const DECOR=Object.freeze({grass:{name:'卷卷水草',width:38,height:66},stone:{name:'圆圆小石',width:46,height:24},shell:{name:'粉色贝壳',width:32,height:26},coral:{name:'星星珊瑚',width:38,height:46}});
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const idOK=id=>typeof id==='string'&&/^[a-z0-9-]{1,24}$/.test(id);
export const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function defaultAquarium(){return {version:1,background:'lagoon',light:true,fish:[{id:'fish-1',species:'sun'},{id:'fish-2',species:'blue'},{id:'fish-3',species:'pink'}],decor:[{id:'grass-left',type:'grass',x:64,y:248},{id:'stone-center',type:'stone',x:192,y:248},{id:'shell-right',type:'shell',x:280,y:248},{id:'coral-right',type:'coral',x:368,y:248},{id:'grass-right',type:'grass',x:424,y:248}]};}
export function validateAquarium(value){
  if(!exact(value,'background,decor,fish,light,version')||value.version!==1||!BACKGROUNDS.includes(value.background)||typeof value.light!=='boolean'||!Array.isArray(value.fish)||value.fish.length<1||value.fish.length>MAX_FISH||!Array.isArray(value.decor)||value.decor.length>8)throw Error('水族箱存档格式或版本不正确。');
  const ids=new Set();for(const f of value.fish){if(!exact(f,'id,species')||!idOK(f.id)||ids.has(f.id)||!Object.hasOwn(SPECIES,f.species))throw Error('小鱼资料不正确。');ids.add(f.id);}
  ids.clear();for(const d of value.decor){if(!exact(d,'id,type,x,y')||!idOK(d.id)||ids.has(d.id)||!Object.hasOwn(DECOR,d.type)||!Number.isInteger(d.x)||d.x%8||d.x<32||d.x>448||!Number.isInteger(d.y)||d.y%8||d.y<216||d.y>256)throw Error('装饰位置不正确。');ids.add(d.id);}
  return structuredClone(value);
}
export function inviteFish(layout,species){const next=validateAquarium(layout);if(!Object.hasOwn(SPECIES,species))throw Error('没有这种小鱼。');if(next.fish.length>=MAX_FISH)throw Error('鱼缸里最多住 6 条小鱼，留一点自在的空间。');let i=1;while(next.fish.some(f=>f.id==='fish-'+i))i++;next.fish.push({id:'fish-'+i,species});return next;}
export function moveDecor(layout,id,point){const next=validateAquarium(layout),d=next.decor.find(d=>d.id===id);if(!d||!Number.isFinite(point.x)||!Number.isFinite(point.y))throw Error('请选择一件装饰。');d.x=clamp(Math.round(point.x/8)*8,32,448);d.y=clamp(Math.round(point.y/8)*8,216,256);return next;}
export function aquariumPoint(clientX,clientY,rect){if(!rect||!Number.isFinite(rect.width)||!Number.isFinite(rect.height)||rect.width<=0||rect.height<=0)return null;const x=(clientX-rect.left)/rect.width*TANK_WIDTH,y=(clientY-rect.top)/rect.height*TANK_HEIGHT;return Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&x<=TANK_WIDTH&&y>=0&&y<=TANK_HEIGHT?{x,y}:null;}
export function hitDecor(layout,point){if(!point)return null;return [...layout.decor].sort((a,b)=>a.y-b.y).reverse().find(d=>Math.abs(d.x-point.x)<=DECOR[d.type].width/2+8&&point.y>=d.y-DECOR[d.type].height-8&&point.y<=d.y+8)?.id??null;}
export function createAquariumWorld(initial,{random=Math.random}={}){
  let layout=validateAquarium(initial),time=0,lastFeed=-Infinity,nextFood=0;const fish=[],food=[],bubbles=[];
  const unit=()=>{const v=random();return Number.isFinite(v)?clamp(v,0,0.999999):.5;};
  function wander(f){f.target={x:46+unit()*388,y:46+unit()*150};f.nextTurn=time+2+unit()*4;}
  function setLayout(value){layout=validateAquarium(value);const old=new Map(fish.map(f=>[f.id,f]));fish.length=0;for(const [i,s] of layout.fish.entries()){const f=old.get(s.id)??{...s,x:90+i*61,y:76+(i%3)*40,vx:i%2?-10:10,vy:0,facing:i%2?-1:1,eating:0};f.species=s.species;wander(f);fish.push(f);}}
  function feed(point){if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y)||time-lastFeed<3||food.length>9)return false;lastFeed=time;for(let i=0;i<3;i++)food.push({id:++nextFood,x:clamp(point.x+(i-1)*9,28,452),y:clamp(point.y,28,190),age:0});return true;}
  function step(seconds){if(!Number.isFinite(seconds)||seconds<=0)return;const dt=Math.min(seconds,.05);time+=dt;
    for(const p of food){p.y=Math.min(233,p.y+17*dt);p.age+=dt;}
    for(const f of fish){f.eating=Math.max(0,f.eating-dt);let pellet=null,distance=Infinity;for(const p of food){const d=Math.hypot(p.x-f.x,p.y-f.y);if(d<distance){pellet=p;distance=d;}}
      if(!pellet&&time>=f.nextTurn)wander(f);const target=pellet??f.target;const dx=target.x-f.x,dy=target.y-f.y,length=Math.hypot(dx,dy),speed=pellet?62:SPECIES[f.species].speed;
      const k=Math.min(1,dt*3);f.vx+=(length>2?dx/length*speed-f.vx:-f.vx)*k;f.vy+=(length>2?dy/length*speed-f.vy:-f.vy)*k;
      f.x=clamp(f.x+f.vx*dt,42,438);f.y=clamp(f.y+f.vy*dt,38,235);if(Math.abs(f.vx)>3)f.facing=f.vx<0?-1:1;
      if(pellet&&Math.hypot(pellet.x-f.x,pellet.y-f.y)<10){food.splice(food.indexOf(pellet),1);f.eating=.7;}
    }
    for(let i=food.length-1;i>=0;i--)if(food[i].age>16)food.splice(i,1);
    for(const b of bubbles){b.y-=b.speed*dt;b.age+=dt;}for(let i=bubbles.length-1;i>=0;i--)if(bubbles[i].y<24)bubbles.splice(i,1);
    if(bubbles.length<18&&unit()<dt*2.6)bubbles.push({x:40+unit()*395,y:238,size:2+Math.floor(unit()*3),speed:17+unit()*13,age:0});
  }
  setLayout(layout);
  return {setLayout,step,feed,get layout(){return structuredClone(layout);},snapshot:()=>({time,fish:structuredClone(fish),food:structuredClone(food),bubbles:structuredClone(bubbles)})};
}
