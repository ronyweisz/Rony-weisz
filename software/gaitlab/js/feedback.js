// The place where a stimulation controller will connect in the future. Nothing here reaches any device.
//
//   sensor.js  ->  timing.js / signal.js  ->  FeedbackController  ->  SafetyMonitor  ->  output
//   acquisition    motion processing          decides               may only block       a simulation log
//
// The app never opens the command characteristic of the controller, so there is no output to connect by mistake.
export class SafetyMonitor{
  constructor({maxAge=100,maxRate=5,minHz=50,maxHz=160}={}){Object.assign(this,{maxAge,maxRate,minHz,maxHz,events:[]});this.last=-Infinity}
  check(command,sample,now){
    const reason=!Number.isFinite(sample.angle)?'no-angle':now-sample.t>this.maxAge?'stale-sample'
      :command.hz<this.minHz||command.hz>this.maxHz?'out-of-range':now-this.last<1000/this.maxRate?'rate-limit':null;
    if(reason){this.events.push({t:now,reason});return false}
    this.last=now;
    return true;
  }
}
// Same mapping as the firmware: -60° -> 50 Hz, 0° -> 80 Hz, +90° -> 160 Hz, in steps of 5 Hz.
export function targetFrequency(angle){
  const a=Math.max(-60,Math.min(90,angle));
  return a<0?80-5*Math.round(-a/10):80+5*Math.round(a*16/90);
}
export class FeedbackController{
  constructor(safety=new SafetyMonitor()){this.safety=safety;this.hz=null;this.log=[]}
  // Feeds one angle sample; returns the log entry when the simulated frequency changes.
  step(t,angle,velocity,now=t){
    const hz=Number.isFinite(angle)?targetFrequency(angle):null;
    if(hz===this.hz && hz!==null) return null;
    if(!this.safety.check({hz},{t,angle},now)) return null;
    this.hz=hz;
    const entry={t_ms:t,shank_deg:angle,velocity_deg_s:velocity,command:'set-frequency',frequency_hz:hz,intensity:null,output:'simulated'};
    this.log.push(entry);
    return entry;
  }
}
export function simulate(t,v,w){
  const c=new FeedbackController();
  t.forEach((x,i)=>c.step(x,v[i],w?.[i]));
  return {log:c.log,blocked:c.safety.events};
}
