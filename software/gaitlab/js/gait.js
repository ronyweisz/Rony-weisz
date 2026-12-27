// Gait measures from the shank angle of one leg.
import {mean,sd,smooth,velocity,extent} from './signal.js';

// One event per stride: the largest backward shank angle (foot behind the knee), near toe-off.
export function strides(t,v){
  const s=smooth(t,v,60),[lo,hi]=extent(s),out=[];
  if(!(hi-lo>20)) return out;
  const mid=(lo+hi)/2,band=(hi-lo)*.15;
  let best=-1;
  for(let i=0;i<s.length;i++){
    if(!Number.isFinite(s[i])) continue;
    if(s[i]>mid+band){if(best<0 || s[i]>s[best]) best=i}
    else if(best>=0 && s[i]<mid-band){
      if(!out.length || t[best]-t[out.at(-1)]>400) out.push(best);
      best=-1;
    }
  }
  return out;
}
export function gaitMeasures(t,v){
  const peaks=strides(t,v),w=velocity(t,v),durations=[],ranges=[];
  for(let k=1;k<peaks.length;k++){
    const d=t[peaks[k]]-t[peaks[k-1]];
    if(d>2500) continue; // a pause or a turn, not a stride
    durations.push(d/1000);
    const [a,b]=extent(v.slice(peaks[k-1],peaks[k]+1));
    ranges.push(b-a);
  }
  const [min,max]=extent(v),[wmin,wmax]=extent(w),stride=mean(durations);
  // kind: measured = straight from the angle signal, derived = event detection on it, inferred = needs an assumption
  return {strides:durations.length,durations,ranges,peaks,items:[
    {key:'range',value:max-min,unit:'°',kind:'measured'},
    {key:'max',value:max,unit:'°',kind:'measured'},
    {key:'min',value:min,unit:'°',kind:'measured'},
    {key:'vmax',value:wmax,unit:'°/s',kind:'derived'},
    {key:'vmin',value:wmin,unit:'°/s',kind:'derived'},
    {key:'stride_range',value:mean(ranges),unit:'°',kind:'derived'},
    {key:'stride_time',value:stride,unit:'s',kind:'derived'},
    {key:'stride_sd',value:sd(durations),unit:'s',kind:'derived'},
    {key:'stride_cv',value:sd(durations)/stride*100,unit:'%',kind:'derived'},
    {key:'cadence',value:120/stride,unit:'steps/min',kind:'inferred'},
    {key:'step_time',value:stride/2,unit:'s',kind:'inferred'}]};
}
// |R-L| / mean of R and L, in percent. 0 is symmetric.
export const symmetry=(right,left)=>Math.abs(right-left)/((Math.abs(right)+Math.abs(left))/2)*100;
