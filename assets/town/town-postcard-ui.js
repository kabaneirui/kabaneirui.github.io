import {chooseTownCardQuote,townPostcardModel,townPostcardFilename,renderTownPostcard} from './town-postcard.js?town-card-v2';
import {TOWN_SEASONS} from './town-season.js?town-season-v1';
import {TOWN_PERIOD_LABELS} from './town-time.js?town-season-v1';

export function mountTownPostcard(dialog,{hostWindow=typeof window==='undefined'?null:window,now=()=>Date.now(),render=renderTownPostcard,random=Math.random}={}){
  if(!dialog||!hostWindow)return null;
  const doc=dialog.ownerDocument,$=id=>doc.getElementById(id);
  const town=$('site-map'),opener=$('town-card-open'),close=$('town-card-close'),season=$('town-card-season'),period=$('town-card-period'),generate=$('town-card-generate'),preview=$('town-card-preview'),download=$('town-card-download'),status=$('town-card-status'),caption=$('town-card-caption');
  if([town,opener,close,season,period,generate,preview,download,status,caption].some(n=>!n)||typeof dialog.showModal!=='function'||!hostWindow.URL?.createObjectURL||!hostWindow.AbortController)return null;
  const cleanups=[],retired=new Set();let revision=0,controller=null,url=null,reap=null,disposed=false,working=false,restoreFocus=true,lastQuote=null;
  const on=(target,event,fn)=>{target.addEventListener(event,fn);cleanups.push(()=>target.removeEventListener(event,fn));};
  const say=text=>{status.textContent=text;};
  function retire(value){if(!value)return;retired.add(value);if(reap===null)reap=hostWindow.setTimeout(()=>{reap=null;for(const old of retired)hostWindow.URL.revokeObjectURL(old);retired.clear();},1000);}
  function release(){preview.hidden=true;preview.removeAttribute('src');download.hidden=true;download.removeAttribute('href');download.removeAttribute('download');caption.textContent='';retire(url);url=null;}
  function invalidate(){revision++;controller?.abort();controller=null;working=false;generate.disabled=disposed;dialog.setAttribute('aria-busy','false');}
  function changed(){if(disposed)return;invalidate();release();generate.textContent='生成明信片';say('选项已改变，点「生成明信片」制作新图片。');}
  function shutdown(){invalidate();release();generate.textContent='生成明信片';if(restoreFocus&&!disposed&&!doc.hidden&&$('arcade-player')?.hidden&&opener.isConnected)opener.focus({preventScroll:true});}
  async function make(){
    if(disposed||!dialog.open||working)return;
    invalidate();release();const token=revision;
    try{
      if(!['current',...TOWN_SEASONS].includes(season.value)||!['current','day','night'].includes(period.value))throw Error('请选择有效的季节与昼夜。');
      const selectedSeason=season.value==='current'?(TOWN_SEASONS.includes(town.dataset.season)?town.dataset.season:'winter'):season.value;
      const selectedPeriod=period.value==='current'?(Object.hasOwn(TOWN_PERIOD_LABELS,town.dataset.period)?town.dataset.period:'day'):period.value;
      const model=townPostcardModel({season:selectedSeason,period:selectedPeriod,quote:chooseTownCardQuote(selectedSeason,lastQuote,random)},now());
      controller=new hostWindow.AbortController();working=true;generate.disabled=true;dialog.setAttribute('aria-busy','true');say('正在用小镇的本地素材制作明信片…');
      const blob=await render(model,{signal:controller.signal});
      if(disposed||token!==revision||!dialog.open)return;
      if(!blob||blob.type!=='image/png'||!blob.size)throw Error('PNG 没有生成成功，请再试一次。');
      url=hostWindow.URL.createObjectURL(blob);preview.src=url;preview.alt=`小镇明信片：${model.seasonLabel}，${model.periodLabel}。${model.quote} ${model.date}。`;preview.hidden=false;
      download.href=url;download.download=townPostcardFilename(model);download.hidden=false;caption.textContent=`${model.seasonLabel} · ${model.periodLabel} · ${model.date} / ${model.quote}`;lastQuote=model.quote;
      generate.textContent='重新生成明信片';say('做好啦。2048 × 1536 PNG 仅在本机生成；手机也可长按预览保存。');
    }catch(error){if(!disposed&&token===revision&&dialog.open){controller?.abort();release();say(error.name==='AbortError'?'制作已取消，可再试一次。':error.message||'这次没有生成成功，请再试一次。');}}
    finally{if(token===revision&&!disposed){controller=null;working=false;generate.disabled=false;dialog.setAttribute('aria-busy','false');}}
  }
  on(opener,'click',()=>{if(disposed||!$('arcade-player')?.hidden||dialog.open)return;restoreFocus=true;invalidate();release();season.value=period.value='current';generate.textContent='生成明信片';say('先选择季节与昼夜，再生成一张能带走的小镇。');try{dialog.showModal();close.focus({preventScroll:true});}catch{opener.title='这个浏览器暂时不能打开明信片窗口。';}});
  on(close,'click',()=>dialog.close());on(dialog,'close',shutdown);
  on(dialog,'cancel',()=>{invalidate();release();});
  on(season,'change',changed);on(period,'change',changed);on(generate,'click',()=>{void make();});
  on(download,'click',()=>{if(url)say('已发起 PNG 下载。若浏览器未自动保存，可以长按预览图片保存。');});
  on(doc,'visibilitychange',()=>{if(doc.hidden&&working){invalidate();say('页面已隐藏，本次制作已取消；返回后可以重新生成。');}});
  on(hostWindow,'pagehide',()=>{restoreFocus=false;invalidate();release();if(dialog.open)dialog.close();});
  on(doc,'arcade:game-change',()=>{if(!$('arcade-player')?.hidden){restoreFocus=false;invalidate();release();if(dialog.open)dialog.close();}});
  opener.disabled=false;
  return {get working(){return working;},dispose(){if(disposed)return;disposed=true;invalidate();release();for(const cleanup of cleanups)cleanup();if(dialog.open)dialog.close();if(reap!==null)hostWindow.clearTimeout(reap);reap=null;for(const old of retired)hostWindow.URL.revokeObjectURL(old);retired.clear();opener.disabled=true;}};
}
if(typeof document!=='undefined')mountTownPostcard(document.getElementById('town-card-dialog'));
