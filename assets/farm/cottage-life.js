import {COTTAGE_EXIT,cottageFurniture,roomPointWalkable} from './cottage-layout.js?furnish-v1';

/** Presentation only: the caller supplies Beijing weather and visible, active frame time. */
export function cottageLifePlan(index,{layout,night=false,weather='unknown'}={}){
  const items=cottageFurniture(layout),cycle=['desk','rug','window','bookshelf','walk','fireplace'];
  const n=Number.isSafeInteger(index)&&index>=0?index:0;
  const id=night?'bed':n%4===0&&weather==='rain'?'window':n%4===0&&weather==='snow'?'fireplace':cycle[n%cycle.length];
  const moods={bed:'晚安，庄园还在慢慢长大。',desk:'今天的童话里也有胡萝卜。',rug:'软软的地毯，适合发呆。',bookshelf:'再找一本小小的冒险。',fireplace:'暖暖的，爪爪也放松了。',window:weather==='rain'?'雨点在窗边轻轻敲门。':weather==='snow'?'窗外飘着小雪花。':'看看窗外，再慢慢出发。'};
  const labels={bed:'安静休息',desk:'读一本童话',rug:'坐下理毛',bookshelf:'翻翻故事书',fireplace:'暖暖爪子',window:'看看窗外'};
  if(id==='walk'){
    const points=[{x:280,y:352},{x:568,y:320},{x:288,y:272},{x:440,y:352}],start=n%points.length;
    const goal=points.slice(start).concat(points.slice(0,start)).find(p=>roomPointWalkable(p.x,p.y,items))??{x:COTTAGE_EXIT.x,y:COTTAGE_EXIT.y-16};
    return {kind:'walk',goal:{...goal},label:'慢慢散步',mood:'走两步，伸伸小爪爪。'};
  }
  const furniture=items.find(i=>i.id===id);
  return {kind:'furniture',furniture:{...furniture,automatic:true},goal:{x:furniture.x+furniture.width/2,y:furniture.y+furniture.height/2},label:labels[id],mood:moods[id]};
}

/** No timers or catch-up loops. Hidden/disabled/manual scenes do not advance this local clock. */
export function createCottageLife(){
  let elapsed=0,index=0,nextAt=8,pending=null,active=null,until=0,mood=null,nextMoodAt=0;
  const copy=value=>value===null?null:structuredClone(value);
  function interrupt(delay=30){pending=null;active=null;mood=null;nextAt=elapsed+(Number.isFinite(delay)?Math.max(0,delay):30);}
  return {
    tick(dt,{enabled=true,blocked=false,...environment}={}){
      if(!enabled||blocked)return null;
      elapsed+=Number.isFinite(dt)?Math.max(0,Math.min(.05,dt)):0;
      if(mood&&elapsed>=mood.expiresAt)mood=null;
      if(pending)return null;
      if(active){
        if(active.furniture?.id==='bed'&&environment.night)return null;
        if(elapsed<until)return null;
        active=null;mood=null;nextAt=elapsed+16+(index%3)*4;return {type:'finish'};
      }
      if(elapsed<nextAt)return null;
      pending=cottageLifePlan(index++,environment);return {type:'start',plan:copy(pending)};
    },
    arrive(reached){
      if(!pending)return null;const plan=pending;pending=null;
      if(!reached){nextAt=elapsed+24;return null;}
      active=plan;until=elapsed+(plan.kind==='walk'?6:14);
      if(elapsed>=nextMoodAt){mood={text:plan.mood,expiresAt:elapsed+5};nextMoodAt=elapsed+65;}
      return copy(active);
    },
    interrupt,
    reset(){elapsed=0;index=0;nextAt=8;pending=null;active=null;mood=null;until=0;nextMoodAt=0;},
    get(){return {elapsed,nextAt,pending:copy(pending),active:copy(active),mood:copy(mood)};},
  };
}
