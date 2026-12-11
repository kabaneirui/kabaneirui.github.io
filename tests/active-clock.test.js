import test from 'node:test';
import assert from 'node:assert/strict';
import {createActiveClock} from '../assets/arcade/active-clock.js';
function fixture(onTick){
  let active=false,id=0,ticks=0;const pending=new Map(),all=new Map();
  const clock=createActiveClock({allowed:()=>active,onTick:()=>{ticks++;onTick?.(clock);},setTimer:(fn,delay)=>{const n=++id;pending.set(n,{fn,delay});all.set(n,fn);return n;},clearTimer:n=>pending.delete(n)});
  return {clock,pending,all,set active(v){active=v;},get ticks(){return ticks;},fire(){const [n,{fn}]=pending.entries().next().value;pending.delete(n);fn();return n;}};
}
test('idle clock schedules nothing; repeated sync creates only one active timer',()=>{const f=fixture();f.clock.sync();assert.equal(f.pending.size,0);f.active=true;for(let i=0;i<30;i++)f.clock.sync();assert.equal(f.pending.size,1);assert.equal([...f.pending.values()][0].delay,250);f.fire();assert.equal(f.ticks,1);assert.equal(f.pending.size,1);});
test('hiding cancels the timer and foregrounding starts a fresh interval without catch-up',()=>{const f=fixture();f.active=true;f.clock.sync();const old=[...f.all.values()][0];f.active=false;f.clock.sync();assert.equal(f.pending.size,0);old();assert.equal(f.ticks,0);f.active=true;f.clock.sync();assert.equal(f.pending.size,1);assert.equal(f.ticks,0);f.fire();assert.equal(f.ticks,1);});
test('a late canceled callback never clears a replacement timer',()=>{const f=fixture();f.active=true;f.clock.sync();const old=[...f.all.values()][0];f.clock.stop();f.clock.sync();old();f.clock.sync();assert.equal(f.pending.size,1);assert.equal(f.ticks,0);f.fire();assert.equal(f.ticks,1);assert.equal(f.pending.size,1);});
test('sync inside onTick does not double-schedule',()=>{const f=fixture(c=>{c.sync();c.sync();});f.active=true;f.clock.sync();for(let i=0;i<100;i++){f.fire();assert.equal(f.pending.size,1);}assert.equal(f.ticks,100);});
test('stop inside onTick wins over automatic rescheduling',()=>{const f=fixture(c=>c.stop());f.active=true;f.clock.sync();f.fire();assert.equal(f.ticks,1);assert.equal(f.pending.size,0);});
test('activity changing without sync is checked again before ticking',()=>{const f=fixture();f.active=true;f.clock.sync();f.active=false;f.fire();assert.equal(f.ticks,0);assert.equal(f.pending.size,0);});
test('dispose inside a tick and repeated disposal leave no further timer',()=>{const f=fixture(c=>c.dispose());f.active=true;f.clock.sync();f.fire();f.clock.dispose();f.clock.sync();assert.equal(f.pending.size,0);assert.equal(f.ticks,1);});
test('save clock honors its separate five-second interval',()=>{let delay;const c=createActiveClock({allowed:()=>true,onTick:()=>{},interval:5000,setTimer:(_fn,ms)=>{delay=ms;return 1;},clearTimer:()=>{}});c.sync();assert.equal(delay,5000);c.dispose();});
