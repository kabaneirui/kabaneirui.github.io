import {TOWN_SEASONS,TOWN_SEASON_LABELS} from './town-season.js?town-season-v1';
import {TOWN_PERIOD_LABELS} from './town-time.js?town-season-v1';

/** A fresh authored scene, not a screenshot or a save export. Logical pixels scale exactly 2×. */
export const TOWN_CARD_SIZE=Object.freeze({width:2048,height:1536,scale:2});
const freezeRows=rows=>Object.freeze(rows.map(row=>Object.freeze(row)));
export const TOWN_CARD_PLACES=freezeRows([
  ['arcade','街机厅',160,54],['studio','像素画室',480,54],['manor','兔兔庄园',800,54],
  ['post','小邮局',160,282],['aquarium','水族馆',480,282],['home','小兔之家',800,282],
  ['sharing','分享小屋',640,178],
]);
export const TOWN_CARD_QUOTES=Object.freeze({
  spring:Object.freeze(['慢慢走，花会开，喜欢的小事也会发芽。','今天的风，替你捎来一小片春天。','把愿望种下，等一朵花轻轻回答。','沿着花香走，总会遇见一点好心情。','新的一页，写点让自己开心的事吧。']),
  summer:Object.freeze(['树荫给你留了位置，今天也可以歇一会儿。','把夏天装进口袋，留一颗星星给今晚。','不赶路的时候，也能遇见好风景。','听一首喜欢的歌，让心情慢慢乘凉。','蝉声很长，快乐可以是一件小事。']),
  autumn:Object.freeze(['把小小的温暖收好，陪你走过金色的秋天。','落叶寄来一封信：今天也辛苦了。','给喜欢的故事，留一盏暖色的小灯。','小镇的晚风，替你翻到温柔的那一页。','收下这片秋色，慢慢走也很好。']),
  winter:Object.freeze(['给你留一扇暖窗，和一封不必急着回的信。','窗外下着小雪，屋里有故事等你。','天冷也没关系，小兔给你留了位置。','把今天的疲惫，放在暖灯旁歇一歇。','愿下一阵风，带来你期待的好消息。']),
});
/** Exclude the previous successful card; no timers, storage or remote text. */
export function chooseTownCardQuote(season,previous=null,random=Math.random){
  if(!Object.hasOwn(TOWN_CARD_QUOTES,season))throw Error('请选择有效的季节。');
  const pool=TOWN_CARD_QUOTES[season].filter(quote=>quote!==previous),value=random();
  if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>=1)throw Error('寄语随机值不正确。');
  return pool[Math.floor(value*pool.length)];
}
const WINDOWS=Object.freeze({
  arcade:freezeRows([[30,12,7,7],[41,12,7,7],[52,12,7,7],[63,12,7,7],[74,12,7,7],[33,52,13,2],[66,52,13,2]]),
  studio:freezeRows([[35,54,7,10],[57,53,20,2]]),manor:freezeRows([[33,47,8,10]]),
  post:freezeRows([[27,63,13,12],[72,63,13,12],[53,65,6,9]]),
  aquarium:freezeRows([[24,39,64,3],[24,42,3,29],[42,10,19,8],[61,12,7,4],[38,12,4,4]]),
  home:freezeRows([[31,48,6,11],[69,48,9,11]]),sharing:freezeRows([[24,47,18,16],[70,47,18,16]]),
});
const SNOW=Object.freeze({
  arcade:freezeRows([[18,13,76,4],[12,19,88,3]]),studio:freezeRows([[38,8,36,4],[30,15,52,3],[22,22,68,3],[14,29,84,3]]),
  manor:freezeRows([[38,6,19,4],[30,14,35,3],[22,22,51,3],[15,31,66,3]]),post:freezeRows([[29,9,54,4],[21,16,70,3],[13,24,86,4]]),
  sharing:freezeRows([[18,18,76,4],[10,26,92,4]]),
  aquarium:freezeRows([[24,10,64,4],[19,14,74,3],[11,21,90,4]]),home:freezeRows([[38,6,36,4],[30,14,52,3],[22,22,68,3],[14,30,84,3]]),
});
const sceneURL=season=>`/assets/town/art/village-${season}.svg?town-seasons-v2`;
const subjectURL=id=>`/assets/town/art/${id}.svg`;
export const TOWN_CARD_ASSETS=Object.freeze([...TOWN_SEASONS.map(sceneURL),...TOWN_CARD_PLACES.map(([id])=>subjectURL(id)),subjectURL('rabbit'),subjectURL('snow-rabbit')]);

export function townPostcardModel({season,period,quote},instant=Date.now()){
  if(!TOWN_SEASONS.includes(season)||!Object.hasOwn(TOWN_PERIOD_LABELS,period))throw Error('请选择有效的季节与昼夜。');
  quote??=TOWN_CARD_QUOTES[season][0];
  if(!TOWN_CARD_QUOTES[season].includes(quote))throw Error('请选择小镇的原创寄语。');
  let date='日期未记录',dateKey='undated';
  if(typeof instant==='number'&&Number.isFinite(instant)){
    const beijing=new Date(instant+8*60*60_000);
    if(Number.isFinite(beijing.getTime())&&beijing.getUTCFullYear()>=0&&beijing.getUTCFullYear()<=9999){
      dateKey=[String(beijing.getUTCFullYear()).padStart(4,'0'),String(beijing.getUTCMonth()+1).padStart(2,'0'),String(beijing.getUTCDate()).padStart(2,'0')].join('-');
      date=`${dateKey} · 北京日期`;
    }
  }
  return Object.freeze({season,period,date,dateKey,seasonLabel:TOWN_SEASON_LABELS[season],periodLabel:TOWN_PERIOD_LABELS[period],quote});
}
function validateModel(model){
  if(!model||!TOWN_SEASONS.includes(model.season)||!Object.hasOwn(TOWN_PERIOD_LABELS,model.period)||!TOWN_CARD_QUOTES[model.season].includes(model.quote)||model.seasonLabel!==TOWN_SEASON_LABELS[model.season]||model.periodLabel!==TOWN_PERIOD_LABELS[model.period]||!(/^(?:\d{4}-\d{2}-\d{2}|undated)$/.test(model.dateKey))||model.date!==(model.dateKey==='undated'?'日期未记录':`${model.dateKey} · 北京日期`))throw Error('明信片选项不正确，请重新选择。');
}
export function townPostcardFilename(model){validateModel(model);return `三月兔小镇-${model.season}-${model.period}-${model.dateKey}.png`;}
const abortError=()=>Object.assign(Error('本次制作已取消。'),{name:'AbortError'});
const checkAbort=signal=>{if(signal?.aborted)throw abortError();};

/** No external URLs, shared cache or background loop. Each request releases its handlers/timer. */
export function loadTownCardImage(src,{signal,createImage=()=>new Image(),setTimer=setTimeout,clearTimer=clearTimeout}={}){
  if(!TOWN_CARD_ASSETS.includes(src))return Promise.reject(Error('只能使用小镇的本地原创素材。'));
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(abortError());return;}
    let image,timer=null,finished=false;
    function finish(error){if(finished)return;finished=true;clearTimer(timer);signal?.removeEventListener('abort',abort);if(image){image.onload=image.onerror=null;if(error)image.removeAttribute?.('src');}error?reject(error):resolve(image);}
    const abort=()=>finish(abortError());
    try{
      image=createImage();signal?.addEventListener('abort',abort,{once:true});
      timer=setTimer(()=>finish(Error('素材打开得有点慢，请再试一次。')),8000);
      image.onload=()=>finish(image.naturalWidth>0&&image.naturalHeight>0?null:Error('小镇素材未能打开，请再试一次。'));
      image.onerror=()=>finish(Error('小镇素材未能打开，请再试一次。'));image.src=src;
    }catch(error){finish(error);}
  });
}
function rect(ctx,color,x,y,w,h){ctx.fillStyle=color;ctx.fillRect(x,y,w,h);}
function text(ctx,value,x,y,size,color='#eee5fa',align='left'){ctx.fillStyle=color;ctx.font=`${size}px "Fusion Pixel", "Courier New", monospace`;ctx.textAlign=align;ctx.fillText(value,x,y);}
function image(ctx,asset,x,y,w,h){if(!(asset?.naturalWidth>0&&asset?.naturalHeight>0))throw Error('小镇素材不完整，请再试一次。');ctx.drawImage(asset,x,y,w,h);}

export function drawTownPostcard(ctx,model,assets){
  validateModel(model);ctx.save();ctx.scale(2,2);ctx.imageSmoothingEnabled=false;ctx.textBaseline='top';
  rect(ctx,'#161625',0,0,1024,768);rect(ctx,'#76979b',16,16,992,736);rect(ctx,'#161625',18,18,988,732);
  for(const [x,y] of [[24,24],[992,24],[24,736],[992,736]])rect(ctx,'#ddafd9',x,y,8,8);
  text(ctx,'MARCH_RABBIT_TOWN / POSTCARD.EXE',40,40,16,'#9ad8cc');
  text(ctx,'把喜欢的小镇，装进口袋。',40,72,32);
  text(ctx,`${model.seasonLabel} / ${model.periodLabel}`,42,120,16,'#d9c898');
  rect(ctx,'#b5a0ce',870,34,114,102);rect(ctx,'#faf0d8',874,38,106,94);
  for(let x=878;x<979;x+=12){rect(ctx,'#161625',x,34,4,4);rect(ctx,'#161625',x,132,4,4);}
  for(let y=42;y<130;y+=12){rect(ctx,'#161625',870,y,4,4);rect(ctx,'#161625',980,y,4,4);}
  image(ctx,assets.rabbit,886,38,84,72);text(ctx,'兔兔邮政',927,110,12,'#5a486d','center');
  const sx=32,sy=160;
  image(ctx,assets.terrain,sx,sy,960,460);
  for(const [id,,cx,y] of TOWN_CARD_PLACES){const x=cx-56;image(ctx,assets[id],sx+x,sy+y,112,96);if(model.season==='winter')for(const [rx,ry,w,h] of SNOW[id])rect(ctx,'#eff5ef',sx+x+rx,sy+y+ry,w,h);}
  image(ctx,assets.rabbit,sx+290,sy+216,42,36);
  if(model.season==='winter')image(ctx,assets.snowRabbit,sx+876,sy+390,36,48);
  const tint={dawn:'#bda6cb26',day:'#00000000',dusk:'#ad5d7338',night:'#10234f88'}[model.period];
  rect(ctx,tint,sx,sy,960,460);
  const light=model.period==='night'?1:model.period==='dusk'?.65:model.period==='dawn'?.25:model.season==='winter'?.35:0;
  if(light){
    ctx.globalAlpha=light;
    for(const [id,,cx,y] of TOWN_CARD_PLACES)for(const [x,wy,w,h] of WINDOWS[id])rect(ctx,id==='aquarium'||id==='arcade'?'#a0e6e5':'#ffe0a3',sx+cx-56+x,sy+y+wy,w,h);
    for(const [x,y] of [[109,190],[206,273],[401,191],[541,273],[723,190],[847,273]])rect(ctx,'#ffe0a3',sx+x,sy+y,10,7);
    ctx.globalAlpha=1;
  }
  for(const [,label,cx,y] of TOWN_CARD_PLACES){rect(ctx,'#182438',sx+cx-66,sy+y+98,132,28);text(ctx,label,sx+cx,sy+y+104,16,'#efe4fa','center');}
  rect(ctx,'#8fa4b4',32,158,960,2);rect(ctx,'#8fa4b4',32,620,960,2);
  rect(ctx,'#25283b',32,638,960,64);text(ctx,model.quote,48,654,24,'#efe3ce');
  text(ctx,model.date,40,720,16,'#a4bbb4');text(ctx,'三月兔寄 / 不必赶路',984,720,16,'#b6a6c8','right');ctx.restore();
}

export async function renderTownPostcard(model,{signal,createCanvas=()=>document.createElement('canvas'),loadImage=loadTownCardImage,setTimer=setTimeout,clearTimer=clearTimeout}={}){
  validateModel(model);checkAbort(signal);
  const batch=new AbortController(),forward=()=>batch.abort();signal?.addEventListener('abort',forward,{once:true});
  try{
    const slots=[['terrain',sceneURL(model.season)],...TOWN_CARD_PLACES.map(([id])=>[id,subjectURL(id)]),['rabbit',subjectURL('rabbit')],...(model.season==='winter'?[['snowRabbit',subjectURL('snow-rabbit')]]:[])];
    const images=await Promise.all(slots.map(([,url])=>loadImage(url,{signal:batch.signal})));checkAbort(batch.signal);
    const canvas=createCanvas();canvas.width=TOWN_CARD_SIZE.width;canvas.height=TOWN_CARD_SIZE.height;
    const ctx=canvas.getContext('2d');if(!ctx||typeof canvas.toBlob!=='function')throw Error('这个浏览器暂时不能制作 PNG；你仍可以逛小镇。');
    drawTownPostcard(ctx,model,Object.fromEntries(slots.map(([key],i)=>[key,images[i]])));checkAbort(batch.signal);
    return await new Promise((resolve,reject)=>{
      let timer=null,finished=false;
      function finish(error,blob){if(finished)return;finished=true;clearTimer(timer);batch.signal.removeEventListener('abort',abort);error?reject(error):resolve(blob);}
      const abort=()=>finish(abortError());batch.signal.addEventListener('abort',abort,{once:true});
      timer=setTimer(()=>finish(Error('图片制作得有点慢，请再试一次。')),8000);
      try{canvas.toBlob(blob=>{if(batch.signal.aborted){finish(abortError());return;}if(!blob||blob.type!=='image/png'||!blob.size)finish(Error('PNG 没有生成成功，请再试一次。'));else finish(null,blob);},'image/png');}catch{finish(Error('PNG 没有生成成功，请再试一次。'));}
    });
  }catch(error){batch.abort();throw error;}finally{signal?.removeEventListener('abort',forward);}
}
