import assert from 'node:assert/strict';
/** Deterministic single-page timer harness, including callbacks already queued before cancellation. */
export function deliveryClock(start=0) {
  let time=start,id=0;const timers=new Map(),history=[];
  function setTimer(fn,delay=0){const key=++id;timers.set(key,{fn,at:time+delay,delay});history.push({key,fn,delay});return key;}
  function clearTimer(key){timers.delete(key);}
  function advance(ms){const end=time+ms;let count=0;while(true){const next=[...timers.entries()].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;assert.ok(++count<10000,'timer loop is bounded');const [key,v]=next;time=v.at;timers.delete(key);v.fn();}time=end;}
  return {now:()=>time,setTimer,clearTimer,advance,timers,history};
}
