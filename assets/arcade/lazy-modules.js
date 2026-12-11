/** Memoized module loading only: no polling, storage, backend or audio ownership. */
export function createLazyModules({loaders,onState=()=>{},onReady=()=>{}}){
  const slots=new Map();let disposed=false;
  const state=key=>slots.get(key)?.state??'idle';
  function load(key,{retry=false}={}){
    if(disposed||!Object.hasOwn(loaders,key))return Promise.resolve(false);
    const old=slots.get(key);
    if(old?.state==='ready')return Promise.resolve(true);
    if(old?.state==='loading')return old.promise;
    if(old?.state==='error'&&!retry)return Promise.resolve(false);
    const slot={state:'loading',promise:null};slots.set(key,slot);
    // Set the promise before notifying observers; reentrant calls share the same attempt.
    slot.promise=Promise.resolve().then(()=>disposed?false:loaders[key]()).then(result=>{
      if(disposed)return false;
      if(result===false){slot.state='error';onState(key,'error');return false;}
      slot.state='ready';onState(key,'ready');if(!disposed)onReady(key);return true;
    },()=>{if(!disposed){slot.state='error';onState(key,'error');}return false;});
    onState(key,'loading');return slot.promise;
  }
  return {load,state,dispose(){disposed=true;}};
}
