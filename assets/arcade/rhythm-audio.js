/** Synth-only local audio. Scheduling uses the audio clock, never setTimeout or frame counts. */
export function heardAudioTime(ctx,now){
  const stamp=ctx.getOutputTimestamp?.();
  if(stamp&&stamp.contextTime>0&&Number.isFinite(stamp.performanceTime)&&stamp.performanceTime<=now&&now-stamp.performanceTime<1000)return stamp.contextTime+(now-stamp.performanceTime)/1000;
  const latency=Number.isFinite(ctx.outputLatency)?ctx.outputLatency:Number.isFinite(ctx.baseLatency)?ctx.baseLatency:0;
  return Math.max(0,ctx.currentTime-Math.min(.5,Math.max(0,latency)));
}
export function rhythmClockTime(originElapsed,originAudio,heardTime){return originElapsed+Math.max(0,heardTime-originAudio)*1000;}
export class RhythmAudio {
  constructor(ctx){this.ctx=ctx;this.nodes=new Set();this.master=ctx.createGain();this.master.gain.value=0;this.master.connect(ctx.destination);this.origin=0;this.elapsed=0;}
  tone(at,hz,duration,kind='cue'){
    const ctx=this.ctx,osc=ctx.createOscillator(),gain=ctx.createGain(),length=Math.max(.025,duration);osc.type=kind==='bass'?'sine':kind==='melody'?'triangle':'sine';osc.frequency.setValueAtTime(hz,at);
    gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(kind==='cue'?.5:kind==='count'?.3:kind==='hit'?.55:.15,at+.004);gain.gain.exponentialRampToValueAtTime(.001,at+length);
    osc.connect(gain);gain.connect(this.master);const node={osc,gain};this.nodes.add(node);osc.onended=()=>{osc.disconnect();gain.disconnect();this.nodes.delete(node);};osc.start(at);osc.stop(at+length+.02);
  }
  start(chart,elapsedMs,volume,leadBeats=0){
    this.stop();const beat=chart.phrases.find(p=>p.start===elapsedMs)?.beatMs??chart.phrases[0].beatMs;
    this.origin=this.ctx.currentTime+.2+leadBeats*beat/1000;this.elapsed=elapsedMs;this.master.gain.setValueAtTime(volume/100*.4,this.ctx.currentTime);
    for(let i=0;i<leadBeats;i++)this.tone(this.origin-(leadBeats-i)*beat/1000,620,.05,'count');
    for(const cue of chart.cues)if(cue.at>=elapsedMs)this.tone(this.origin+(cue.at-elapsedMs)/1000,cue.kind==='count'?620:cue.beat===1?880:740,.055,cue.kind);
    for(const note of chart.music)if(note.at>=elapsedMs)this.tone(this.origin+(note.at-elapsedMs)/1000,note.hz,note.duration/1000,note.kind);
    return this.origin;
  }
  hit(){this.tone(this.ctx.currentTime+.005,1046.5,.12,'hit');}
  stop(){this.master.gain.setValueAtTime(0,this.ctx.currentTime);for(const node of this.nodes){node.osc.onended=null;try{node.osc.stop();}catch{/* Already ended. */}node.osc.disconnect();node.gain.disconnect();}this.nodes.clear();}
  dispose(){this.stop();this.master.disconnect();}
}
